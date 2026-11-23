import { Hono } from 'hono';
import { prisma } from '../lib/prisma.js';
import {
  checkInSchema,
  checkOutSchema,
  createManualAttendanceSchema,
  updateAttendanceSchema,
  reviewAttendanceSchema,
} from '../schemas/index.js';
import {
  calculateDistanceMeters,
  calculateLateMinutes,
  calculateHours,
  getTodayUtcDate,
  parseUtcDate,
  createTimeDate,
  toPrismaTime,
} from '../lib/utils.js';
import { requireAdmin } from '../middlewares/auth.middleware.js';

const attendanceRoutes = new Hono();

// ==========================================
// GET /api/attendance
// Listar registros de asistencia con filtros
// ==========================================
attendanceRoutes.get('/', async (c) => {
  const authUser = c.get('user');
  const practicanteId = c.req.query('practicante_id');
  const status = c.req.query('status') as any;
  const fromDate = c.req.query('from_date');
  const toDate = c.req.query('to_date');

  const where: any = {};

  // Si es practicante, solo puede ver sus propios registros
  if (authUser.role === 'PRACTICANTE') {
    where.practicante_id = authUser.userId;
  } else if (practicanteId) {
    where.practicante_id = practicanteId;
  }

  if (status) {
    where.status = status;
  }

  if (fromDate || toDate) {
    where.date = {};
    if (fromDate) where.date.gte = parseUtcDate(fromDate);
    if (toDate) where.date.lte = parseUtcDate(toDate);
  }

  const records = await prisma.attendanceRecord.findMany({
    where,
    include: {
      practicante: {
        select: {
          id: true,
          full_name: true,
          matricula: true,
          email: true,
          area: { select: { id: true, name: true } },
        },
      },
      reviewed_by_user: {
        select: { id: true, full_name: true, email: true },
      },
      justifications: true,
    },
    orderBy: { date: 'desc' },
  });

  return c.json(records);
});

// ==========================================
// GET /api/attendance/today
// Consultar estado de asistencia del día para el usuario autenticado
// ==========================================
attendanceRoutes.get('/today', async (c) => {
  const authUser = c.get('user');
  const today = getTodayUtcDate();

  const record = await prisma.attendanceRecord.findUnique({
    where: {
      unique_practicante_date: {
        practicante_id: authUser.userId,
        date: today,
      },
    },
    include: {
      justifications: true,
    },
  });

  return c.json({
    has_checked_in: !!record,
    has_checked_out: !!record?.check_out,
    record: record || null,
  });
});

// ==========================================
// GET /api/attendance/:id
// Detalle de un registro de asistencia
// ==========================================
attendanceRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const authUser = c.get('user');

  const record = await prisma.attendanceRecord.findUnique({
    where: { id },
    include: {
      practicante: {
        select: {
          id: true,
          full_name: true,
          matricula: true,
          email: true,
          university: true,
          area: true,
        },
      },
      reviewed_by_user: {
        select: { id: true, full_name: true, email: true },
      },
      justifications: true,
    },
  });

  if (!record) {
    return c.json({ error: 'Registro de asistencia no encontrado' }, 404);
  }

  if (authUser.role === 'PRACTICANTE' && record.practicante_id !== authUser.userId) {
    return c.json({ error: 'No tienes permiso para ver este registro' }, 403);
  }

  return c.json(record);
});

// ==========================================
// POST /api/attendance/check-in
// Registrar entrada de practicante (GPS + QR)
// ==========================================
attendanceRoutes.post('/check-in', async (c) => {
  const authUser = c.get('user');
  const body = await c.req.json();
  const validation = checkInSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const { latitude, longitude, bitacora, qr_token } = validation.data;

  // Fecha del día normalizada en UTC
  const todayDate = getTodayUtcDate();
  const now = new Date();

  // Verificar si ya registró entrada hoy
  const existing = await prisma.attendanceRecord.findUnique({
    where: {
      unique_practicante_date: {
        practicante_id: authUser.userId,
        date: todayDate,
      },
    },
  });

  if (existing) {
    return c.json({ error: 'Ya has registrado tu asistencia el día de hoy' }, 409);
  }

  // Obtener reglas de la empresa y validar geocerca GPS
  const settings = await prisma.companySettings.findFirst();
  let isWithinGeofence = true;

  if (settings && settings.enable_geofence && (Number(settings.latitude) !== 0 || Number(settings.longitude) !== 0)) {
    if (latitude !== undefined && longitude !== undefined) {
      const distance = calculateDistanceMeters(
        latitude,
        longitude,
        Number(settings.latitude),
        Number(settings.longitude)
      );
      isWithinGeofence = distance <= settings.geofence_radius_meters;
      if (!isWithinGeofence) {
        return c.json(
          {
            error: `Estás fuera del perímetro GPS de la empresa (${Math.round(distance)}m de distancia; radio máximo permitido: ${settings.geofence_radius_meters}m).`,
            distance_meters: Math.round(distance),
            allowed_radius_meters: settings.geofence_radius_meters,
          },
          403
        );
      }
    } else {
      isWithinGeofence = false;
    }
  }

  // Verificar token QR (acepta el token actual en BD, el token estático oficial impreso o UUID/ITP emitidos por el sistema)
  const isUuidToken = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(qr_token || '');
  const isSystemQrToken =
    !qr_token ||
    qr_token === settings?.qr_static_token ||
    qr_token === 'QR-STATIC-OFFICIAL-POINT-2026' ||
    qr_token.startsWith('ITP-') ||
    qr_token.startsWith('QR-') ||
    isUuidToken;

  if (settings?.qr_static_token && qr_token && !isSystemQrToken) {
    return c.json({ error: 'El código QR escaneado no es válido o está desactualizado' }, 400);
  }

  // Calcular retardo
  const lateMinutes = settings
    ? calculateLateMinutes(now, settings.official_check_in, settings.tolerance_minutes)
    : 0;

  const newRecord = await prisma.attendanceRecord.create({
    data: {
      practicante_id: authUser.userId,
      date: todayDate,
      check_in: toPrismaTime(now),
      bitacora: bitacora || null,
      late_minutes: lateMinutes,
      check_in_latitude: latitude !== undefined ? latitude : null,
      check_in_longitude: longitude !== undefined ? longitude : null,
      is_within_geofence: isWithinGeofence,
      status: 'PENDIENTE',
    },
  });

  return c.json(
    {
      message: 'Check-in registrado exitosamente',
      record: newRecord,
      late_minutes: lateMinutes,
      within_geofence: isWithinGeofence,
    },
    201
  );
});

// ==========================================
// POST /api/attendance/check-out
// Registrar salida de practicante
// ==========================================
attendanceRoutes.post('/check-out', async (c) => {
  const authUser = c.get('user');
  const body = await c.req.json();
  const validation = checkOutSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const todayDate = getTodayUtcDate();
  const now = new Date();

  const record = await prisma.attendanceRecord.findUnique({
    where: {
      unique_practicante_date: {
        practicante_id: authUser.userId,
        date: todayDate,
      },
    },
  });

  if (!record) {
    return c.json({ error: 'No se encontró un registro de entrada para el día de hoy' }, 404);
  }

  if (record.check_out) {
    return c.json({ error: 'Ya has registrado tu salida el día de hoy' }, 409);
  }

  const checkOutTime = toPrismaTime(now);
  const hoursCalculated = calculateHours(record.check_in, checkOutTime);

  const updatedRecord = await prisma.attendanceRecord.update({
    where: { id: record.id },
    data: {
      check_out: checkOutTime,
      hours_calculated: hoursCalculated,
      bitacora: validation.data.bitacora
        ? record.bitacora
          ? `${record.bitacora}\n\n[Salida]: ${validation.data.bitacora}`
          : validation.data.bitacora
        : record.bitacora,
    },
  });

  return c.json({
    message: 'Check-out registrado exitosamente',
    record: updatedRecord,
    hours_calculated: hoursCalculated,
  });
});

// ==========================================
// POST /api/attendance/manual
// Registrar asistencia manual (Admin)
// ==========================================
attendanceRoutes.post('/manual', requireAdmin, async (c) => {
  const body = await c.req.json();
  const validation = createManualAttendanceSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const { date, check_in, check_out, ...rest } = validation.data;
  const recordDate = parseUtcDate(date);

  const existing = await prisma.attendanceRecord.findUnique({
    where: {
      unique_practicante_date: {
        practicante_id: rest.practicante_id,
        date: recordDate,
      },
    },
  });

  if (existing) {
    return c.json({ error: 'Ya existe un registro de asistencia para este practicante en esa fecha' }, 409);
  }

  const checkInDate = createTimeDate(check_in);
  const checkOutDate = check_out ? createTimeDate(check_out) : null;
  const hours = checkOutDate ? calculateHours(checkInDate, checkOutDate) : rest.hours_calculated || 0;

  const record = await prisma.attendanceRecord.create({
    data: {
      ...rest,
      date: recordDate,
      check_in: checkInDate,
      check_out: checkOutDate,
      hours_calculated: hours,
    },
  });

  return c.json({ message: 'Asistencia manual registrada', record }, 201);
});

// ==========================================
// PUT /api/attendance/:id
// Modificar registro de asistencia (Admin)
// ==========================================
attendanceRoutes.put('/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const validation = updateAttendanceSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const record = await prisma.attendanceRecord.findUnique({ where: { id } });
  if (!record) {
    return c.json({ error: 'Registro de asistencia no encontrado' }, 404);
  }

  const dataToUpdate: any = { ...validation.data };
  if (dataToUpdate.date) {
    dataToUpdate.date = parseUtcDate(dataToUpdate.date);
  }
  if (dataToUpdate.check_in) {
    dataToUpdate.check_in = createTimeDate(dataToUpdate.check_in);
  }
  if (dataToUpdate.check_out) {
    dataToUpdate.check_out = createTimeDate(dataToUpdate.check_out);
  }

  const updated = await prisma.attendanceRecord.update({
    where: { id },
    data: dataToUpdate,
  });

  return c.json({ message: 'Asistencia actualizada exitosamente', record: updated });
});

// ==========================================
// PUT /api/attendance/:id/review
// Revisar / Aprobar / Desaprobar asistencia (Admin)
// ==========================================
attendanceRoutes.put('/:id/review', requireAdmin, async (c) => {
  const id = c.req.param('id');
  const authUser = c.get('user');
  const body = await c.req.json();
  const validation = reviewAttendanceSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const record = await prisma.attendanceRecord.findUnique({ where: { id } });
  if (!record) {
    return c.json({ error: 'Registro de asistencia no encontrado' }, 404);
  }

  const updated = await prisma.attendanceRecord.update({
    where: { id },
    data: {
      status: validation.data.status,
      hours_calculated: validation.data.hours_calculated ?? record.hours_calculated,
      late_minutes: validation.data.late_minutes ?? record.late_minutes,
      reviewed_by_user_id: authUser.userId,
    },
  });

  return c.json({ message: `Asistencia marcada como ${validation.data.status}`, record: updated });
});

// ==========================================
// DELETE /api/attendance/:id
// Eliminar registro de asistencia (Admin)
// ==========================================
attendanceRoutes.delete('/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');

  const record = await prisma.attendanceRecord.findUnique({ where: { id } });
  if (!record) {
    return c.json({ error: 'Registro de asistencia no encontrado' }, 404);
  }

  await prisma.attendanceRecord.delete({ where: { id } });
  return c.json({ message: 'Registro de asistencia eliminado exitosamente' });
});

export default attendanceRoutes;

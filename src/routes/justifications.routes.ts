import { Hono } from 'hono';
import { prisma } from '../lib/prisma.js';
import { createJustificationSchema, reviewJustificationSchema } from '../schemas/index.js';
import { requireAdmin } from '../middlewares/auth.middleware.js';
import { parseUtcDate } from '../lib/utils.js';

const justificationRoutes = new Hono();

// ==========================================
// GET /api/justifications
// Listar justificantes con filtros
// ==========================================
justificationRoutes.get('/', async (c) => {
  const authUser = c.get('user');
  const practicanteId = c.req.query('practicante_id');
  const status = c.req.query('status') as any;
  const type = c.req.query('type') as any;

  const where: any = {};

  if (authUser.role === 'PRACTICANTE') {
    where.practicante_id = authUser.userId;
  } else if (practicanteId) {
    where.practicante_id = practicanteId;
  }

  if (status) where.status = status;
  if (type) where.type = type;

  const justifications = await prisma.justification.findMany({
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
      attendance_record: true,
      reviewed_by_user: {
        select: { id: true, full_name: true, email: true },
      },
    },
    orderBy: { created_at: 'desc' },
  });

  return c.json(justifications);
});

// ==========================================
// GET /api/justifications/:id
// Detalle de un justificante por ID
// ==========================================
justificationRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const authUser = c.get('user');

  const justification = await prisma.justification.findUnique({
    where: { id },
    include: {
      practicante: {
        select: {
          id: true,
          full_name: true,
          matricula: true,
          email: true,
          area: true,
        },
      },
      attendance_record: true,
      reviewed_by_user: {
        select: { id: true, full_name: true, email: true },
      },
    },
  });

  if (!justification) {
    return c.json({ error: 'Justificante no encontrado' }, 404);
  }

  if (authUser.role === 'PRACTICANTE' && justification.practicante_id !== authUser.userId) {
    return c.json({ error: 'No tienes permiso para ver este justificante' }, 403);
  }

  return c.json(justification);
});

// ==========================================
// POST /api/justifications
// Crear solicitud de justificante (Practicante)
// ==========================================
justificationRoutes.post('/', async (c) => {
  const authUser = c.get('user');
  const body = await c.req.json();
  const validation = createJustificationSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const { date, attendance_record_id, ...rest } = validation.data;
  const justificationDate = parseUtcDate(date);

  // Si se envió un attendance_record_id, validar que exista
  if (attendance_record_id) {
    const record = await prisma.attendanceRecord.findUnique({
      where: { id: attendance_record_id },
    });
    if (!record) {
      return c.json({ error: 'El registro de asistencia vinculado no existe' }, 404);
    }
  }

  const newJustification = await prisma.justification.create({
    data: {
      ...rest,
      date: justificationDate,
      attendance_record_id: attendance_record_id || null,
      practicante_id: authUser.userId,
      status: 'PENDIENTE',
    },
    include: {
      attendance_record: true,
    },
  });

  return c.json(
    { message: 'Justificante enviado exitosamente', justification: newJustification },
    201
  );
});

// ==========================================
// PUT /api/justifications/:id
// Editar justificante mientras esté pendiente
// ==========================================
justificationRoutes.put('/:id', async (c) => {
  const id = c.req.param('id');
  const authUser = c.get('user');

  const justification = await prisma.justification.findUnique({ where: { id } });
  if (!justification) {
    return c.json({ error: 'Justificante no encontrado' }, 404);
  }

  if (authUser.role === 'PRACTICANTE' && justification.practicante_id !== authUser.userId) {
    return c.json({ error: 'No tienes permiso para modificar este justificante' }, 403);
  }

  if (justification.status !== 'PENDIENTE') {
    return c.json({ error: 'No puedes editar un justificante que ya fue revisado' }, 400);
  }

  const body = await c.req.json();
  const validation = createJustificationSchema.partial().safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const dataToUpdate: any = { ...validation.data };
  if (dataToUpdate.date) {
    dataToUpdate.date = parseUtcDate(dataToUpdate.date);
  }

  const updated = await prisma.justification.update({
    where: { id },
    data: dataToUpdate,
  });

  return c.json({ message: 'Justificante modificado exitosamente', justification: updated });
});

// ==========================================
// PUT /api/justifications/:id/review
// Revisar / Aprobar / Rechazar justificante (Admin)
// ==========================================
justificationRoutes.put('/:id/review', requireAdmin, async (c) => {
  const id = c.req.param('id');
  const authUser = c.get('user');
  const body = await c.req.json();
  const validation = reviewJustificationSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const justification = await prisma.justification.findUnique({
    where: { id },
    include: { attendance_record: true },
  });

  if (!justification) {
    return c.json({ error: 'Justificante no encontrado' }, 404);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const just = await tx.justification.update({
      where: { id },
      data: {
        status: validation.data.status,
        reviewed_by_user_id: authUser.userId,
      },
    });

    // Si se aprueba y está vinculado a un registro de asistencia desaprobado o pendiente
    if (validation.data.status === 'APROBADO' && justification.attendance_record_id) {
      await tx.attendanceRecord.update({
        where: { id: justification.attendance_record_id },
        data: {
          status: 'APROBADO',
          reviewed_by_user_id: authUser.userId,
        },
      });
    }

    return just;
  });

  return c.json({
    message: `Justificante actualizado a estado ${validation.data.status}`,
    justification: updated,
  });
});

// ==========================================
// DELETE /api/justifications/:id
// Eliminar justificante (Admin o Practicante si pendiente)
// ==========================================
justificationRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const authUser = c.get('user');

  const justification = await prisma.justification.findUnique({ where: { id } });
  if (!justification) {
    return c.json({ error: 'Justificante no encontrado' }, 404);
  }

  if (authUser.role === 'PRACTICANTE' && (justification.practicante_id !== authUser.userId || justification.status !== 'PENDIENTE')) {
    return c.json({ error: 'No tienes permiso para eliminar este justificante' }, 403);
  }

  await prisma.justification.delete({ where: { id } });
  return c.json({ message: 'Justificante eliminado exitosamente' });
});

export default justificationRoutes;

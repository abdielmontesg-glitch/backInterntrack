import { Hono } from 'hono';
import { prisma } from '../lib/prisma.js';
import { createUserSchema, updateUserSchema } from '../schemas/index.js';
import { hashPassword } from '../lib/utils.js';
import { requireAdmin } from '../middlewares/auth.middleware.js';

const userRoutes = new Hono();

// ==========================================
// GET /api/users
// Listar usuarios con filtros y búsqueda
// ==========================================
userRoutes.get('/', async (c) => {
  const role = c.req.query('role') as 'ADMIN' | 'PRACTICANTE' | undefined;
  const areaId = c.req.query('area_id');
  const search = c.req.query('search');
  const isActive = c.req.query('is_active');

  const where: any = {};

  if (role) where.role = role;
  if (areaId) where.area_id = areaId;
  if (isActive !== undefined) where.is_active = isActive === 'true';

  if (search) {
    where.OR = [
      { full_name: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
      { matricula: { contains: search, mode: 'insensitive' } },
    ];
  }

  const users = await prisma.user.findMany({
    where,
    select: {
      id: true,
      full_name: true,
      email: true,
      role: true,
      matricula: true,
      university: true,
      total_hours_required: true,
      avatar_url: true,
      is_active: true,
      created_at: true,
      updated_at: true,
      area: {
        select: {
          id: true,
          name: true,
          career: true,
        },
      },
    },
    orderBy: { created_at: 'desc' },
  });

  return c.json(users);
});

// ==========================================
// GET /api/users/:id
// Detalle de usuario por ID con métricas
// ==========================================
userRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');

  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      full_name: true,
      email: true,
      role: true,
      matricula: true,
      university: true,
      total_hours_required: true,
      avatar_url: true,
      is_active: true,
      created_at: true,
      updated_at: true,
      area: true,
      _count: {
        select: {
          attendance_records: true,
          justifications: true,
          reports: true,
        },
      },
    },
  });

  if (!user) {
    return c.json({ error: 'Usuario no encontrado' }, 404);
  }

  return c.json(user);
});

// ==========================================
// GET /api/users/:id/progress
// Progreso y cálculo de estadías del practicante
// ==========================================
userRoutes.get('/:id/progress', async (c) => {
  const id = c.req.param('id');

  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      area: true,
      attendance_records: {
        where: { status: 'APROBADO' },
      },
    },
  });

  if (!user) {
    return c.json({ error: 'Usuario no encontrado' }, 404);
  }

  if (user.role !== 'PRACTICANTE') {
    return c.json({ error: 'El usuario especificado no es un practicante' }, 400);
  }

  const totalRequired = user.total_hours_required || 480;
  const horasAcumuladas = user.attendance_records.reduce((acc, curr) => {
    return acc + Number(curr.hours_calculated || 0);
  }, 0);

  const porcentajeAvance = Number(((horasAcumuladas / totalRequired) * 100).toFixed(1));
  const estadoEstadia = porcentajeAvance >= 90 ? 'Por concluir' : 'Activo';

  const totalAsistencias = await prisma.attendanceRecord.count({
    where: { practicante_id: id },
  });

  const asistenciasAprobadas = user.attendance_records.length;

  return c.json({
    practicante_id: user.id,
    full_name: user.full_name,
    matricula: user.matricula,
    email: user.email,
    university: user.university,
    area_id: user.area_id,
    area_name: user.area?.name || null,
    career: user.area?.career || null,
    total_hours_required: totalRequired,
    horas_acumuladas: Number(horasAcumuladas.toFixed(2)),
    porcentaje_avance: porcentajeAvance,
    estado_estadia: estadoEstadia,
    total_asistencias_registradas: totalAsistencias,
    asistencias_aprobadas: asistenciasAprobadas,
  });
});

// ==========================================
// POST /api/users
// Crear usuario (Admin)
// ==========================================
userRoutes.post('/', requireAdmin, async (c) => {
  const body = await c.req.json();
  const validation = createUserSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const existingEmail = await prisma.user.findUnique({
    where: { email: validation.data.email },
  });

  if (existingEmail) {
    return c.json({ error: 'El correo electrónico ya está registrado' }, 409);
  }

  if (validation.data.matricula) {
    const existingMatricula = await prisma.user.findFirst({
      where: { matricula: validation.data.matricula },
    });
    if (existingMatricula) {
      return c.json({ error: 'La matrícula ya se encuentra registrada' }, 409);
    }
  }

  const hashedPassword = await hashPassword(validation.data.password);

  const settings = await prisma.companySettings.findFirst();
  const defaultHours = settings?.total_hours_required || 480;

  const newUser = await prisma.user.create({
    data: {
      ...validation.data,
      total_hours_required: validation.data.total_hours_required || defaultHours,
      password_hash: hashedPassword,
    },
    include: {
      area: true,
    },
  });

  const { password_hash, ...userProfile } = newUser;
  return c.json({ message: 'Usuario creado exitosamente', user: userProfile }, 201);
});

// ==========================================
// PUT /api/users/:id
// Actualizar usuario
// ==========================================
userRoutes.put('/:id', async (c) => {
  const id = c.req.param('id');
  const authUser = c.get('user');

  // Permitir si es Admin o si el usuario se edita a sí mismo
  if (authUser.role !== 'ADMIN' && authUser.userId !== id) {
    return c.json({ error: 'No tienes permisos para modificar este perfil' }, 403);
  }

  const body = await c.req.json();
  const validation = updateUserSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const dataToUpdate: any = { ...validation.data };

  // Si no es admin, no puede cambiar su rol o su estado activo
  if (authUser.role !== 'ADMIN') {
    delete dataToUpdate.role;
    delete dataToUpdate.is_active;
  }

  if (dataToUpdate.password) {
    dataToUpdate.password_hash = await hashPassword(dataToUpdate.password);
    delete dataToUpdate.password;
  }

  const updatedUser = await prisma.user.update({
    where: { id },
    data: dataToUpdate,
    include: { area: true },
  });

  const { password_hash, ...userProfile } = updatedUser;
  return c.json({ message: 'Usuario actualizado exitosamente', user: userProfile });
});

// ==========================================
// DELETE /api/users/:id
// Desactivar (soft delete) o eliminar usuario (Admin)
// ==========================================
userRoutes.delete('/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');
  const permanent = c.req.query('permanent') === 'true';

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) {
    return c.json({ error: 'Usuario no encontrado' }, 404);
  }

  if (permanent) {
    await prisma.user.delete({ where: { id } });
    return c.json({ message: 'Usuario eliminado permanentemente' });
  }

  // Soft delete desactivando cuenta
  await prisma.user.update({
    where: { id },
    data: { is_active: false },
  });

  return c.json({ message: 'Usuario desactivado exitosamente' });
});

export default userRoutes;

import { Hono } from 'hono';
import { prisma } from '../lib/prisma.js';
import { createReportAssignmentSchema, updateReportAssignmentSchema } from '../schemas/index.js';
import { requireAdmin } from '../middlewares/auth.middleware.js';
import { parseUtcDate } from '../lib/utils.js';

const reportAssignmentRoutes = new Hono();

// ==========================================
// GET /api/report-assignments
// Listar asignaciones de reportes
// ==========================================
reportAssignmentRoutes.get('/', async (c) => {
  const authUser = c.get('user');
  const status = c.req.query('status') as any;
  const targetAreaId = c.req.query('target_area_id');

  const where: any = {};
  if (status) where.status = status;

  if (authUser.role === 'PRACTICANTE') {
    // Si es practicante, solo asignaciones generales o de su área
    const user = await prisma.user.findUnique({
      where: { id: authUser.userId },
      select: { area_id: true },
    });

    where.OR = [{ target_area_id: null }];
    if (user?.area_id) {
      where.OR.push({ target_area_id: user.area_id });
    }
  } else if (targetAreaId) {
    where.target_area_id = targetAreaId;
  }

  const assignments = await prisma.reportAssignment.findMany({
    where,
    include: {
      target_area: true,
      created_by_user: {
        select: { id: true, full_name: true, email: true },
      },
      _count: {
        select: { reports: true },
      },
    },
    orderBy: { due_date: 'asc' },
  });

  return c.json(assignments);
});

// ==========================================
// GET /api/report-assignments/:id
// Detalle de asignación de reporte
// ==========================================
reportAssignmentRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');

  const assignment = await prisma.reportAssignment.findUnique({
    where: { id },
    include: {
      target_area: true,
      created_by_user: {
        select: { id: true, full_name: true, email: true },
      },
      reports: {
        include: {
          practicante: {
            select: { id: true, full_name: true, matricula: true, email: true },
          },
        },
      },
    },
  });

  if (!assignment) {
    return c.json({ error: 'Asignación de reporte no encontrada' }, 404);
  }

  return c.json(assignment);
});

// ==========================================
// POST /api/report-assignments
// Crear asignación de reporte (Admin)
// ==========================================
reportAssignmentRoutes.post('/', requireAdmin, async (c) => {
  const authUser = c.get('user');
  const body = await c.req.json();
  const validation = createReportAssignmentSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const { due_date, ...rest } = validation.data;

  const newAssignment = await prisma.reportAssignment.create({
    data: {
      ...rest,
      due_date: parseUtcDate(due_date),
      created_by_user_id: authUser.userId,
    },
    include: {
      target_area: true,
    },
  });

  return c.json(
    { message: 'Asignación de reporte creada exitosamente', assignment: newAssignment },
    201
  );
});

// ==========================================
// PUT /api/report-assignments/:id
// Actualizar asignación de reporte (Admin)
// ==========================================
reportAssignmentRoutes.put('/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const validation = updateReportAssignmentSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const assignment = await prisma.reportAssignment.findUnique({ where: { id } });
  if (!assignment) {
    return c.json({ error: 'Asignación de reporte no encontrada' }, 404);
  }

  const dataToUpdate: any = { ...validation.data };
  if (dataToUpdate.due_date) {
    dataToUpdate.due_date = parseUtcDate(dataToUpdate.due_date);
  }

  const updated = await prisma.reportAssignment.update({
    where: { id },
    data: dataToUpdate,
    include: { target_area: true },
  });

  return c.json({ message: 'Asignación de reporte actualizada', assignment: updated });
});

// ==========================================
// DELETE /api/report-assignments/:id
// Eliminar asignación de reporte (Admin)
// ==========================================
reportAssignmentRoutes.delete('/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');

  const assignment = await prisma.reportAssignment.findUnique({ where: { id } });
  if (!assignment) {
    return c.json({ error: 'Asignación de reporte no encontrada' }, 404);
  }

  await prisma.reportAssignment.delete({ where: { id } });
  return c.json({ message: 'Asignación de reporte eliminada exitosamente' });
});

export default reportAssignmentRoutes;

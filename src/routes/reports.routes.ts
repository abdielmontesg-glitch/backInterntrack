import { Hono } from 'hono';
import { prisma } from '../lib/prisma.js';
import { createReportSchema, updateReportSchema, reviewReportSchema } from '../schemas/index.js';
import { requireAdmin } from '../middlewares/auth.middleware.js';

const reportRoutes = new Hono();

// ==========================================
// GET /api/reports
// Listar entregas de reportes con filtros
// ==========================================
reportRoutes.get('/', async (c) => {
  const authUser = c.get('user');
  const practicanteId = c.req.query('practicante_id');
  const assignmentId = c.req.query('assignment_id');
  const status = c.req.query('status') as any;

  const where: any = {};

  if (authUser.role === 'PRACTICANTE') {
    where.practicante_id = authUser.userId;
  } else if (practicanteId) {
    where.practicante_id = practicanteId;
  }

  if (assignmentId) where.assignment_id = assignmentId;
  if (status) where.status = status;

  const reports = await prisma.report.findMany({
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
      assignment: true,
      reviewed_by_user: {
        select: { id: true, full_name: true, email: true },
      },
    },
    orderBy: { upload_date: 'desc' },
  });

  return c.json(reports);
});

// ==========================================
// GET /api/reports/:id
// Detalle de una entrega de reporte
// ==========================================
reportRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const authUser = c.get('user');

  const report = await prisma.report.findUnique({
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
      assignment: true,
      reviewed_by_user: {
        select: { id: true, full_name: true, email: true },
      },
    },
  });

  if (!report) {
    return c.json({ error: 'Reporte no encontrado' }, 404);
  }

  if (authUser.role === 'PRACTICANTE' && report.practicante_id !== authUser.userId) {
    return c.json({ error: 'No tienes permisos para ver este reporte' }, 403);
  }

  return c.json(report);
});

// ==========================================
// POST /api/reports
// Subir entrega de reporte (Practicante)
// ==========================================
reportRoutes.post('/', async (c) => {
  const authUser = c.get('user');
  const body = await c.req.json();
  const validation = createReportSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const { assignment_id, ...rest } = validation.data;

  if (assignment_id) {
    const assignment = await prisma.reportAssignment.findUnique({
      where: { id: assignment_id },
    });
    if (!assignment) {
      return c.json({ error: 'La asignación de reporte especificada no existe' }, 404);
    }
  }

  const newReport = await prisma.report.create({
    data: {
      ...rest,
      assignment_id: assignment_id || null,
      practicante_id: authUser.userId,
      status: 'PENDIENTE',
    },
    include: {
      assignment: true,
    },
  });

  return c.json({ message: 'Reporte entregado exitosamente', report: newReport }, 201);
});

// ==========================================
// PUT /api/reports/:id
// Actualizar reporte (Practicante)
// ==========================================
reportRoutes.put('/:id', async (c) => {
  const id = c.req.param('id');
  const authUser = c.get('user');

  const report = await prisma.report.findUnique({ where: { id } });
  if (!report) {
    return c.json({ error: 'Reporte no encontrado' }, 404);
  }

  if (authUser.role === 'PRACTICANTE' && report.practicante_id !== authUser.userId) {
    return c.json({ error: 'No tienes permiso para modificar este reporte' }, 403);
  }

  if (report.status === 'REVISADO') {
    return c.json({ error: 'No puedes modificar un reporte que ya fue revisado' }, 400);
  }

  const body = await c.req.json();
  const validation = updateReportSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const updated = await prisma.report.update({
    where: { id },
    data: validation.data,
  });

  return c.json({ message: 'Reporte actualizado exitosamente', report: updated });
});

// ==========================================
// PUT /api/reports/:id/review
// Revisar reporte (Admin)
// ==========================================
reportRoutes.put('/:id/review', requireAdmin, async (c) => {
  const id = c.req.param('id');
  const authUser = c.get('user');
  const body = await c.req.json();
  const validation = reviewReportSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const report = await prisma.report.findUnique({ where: { id } });
  if (!report) {
    return c.json({ error: 'Reporte no encontrado' }, 404);
  }

  const updated = await prisma.report.update({
    where: { id },
    data: {
      status: validation.data.status,
      reviewed_by_user_id: authUser.userId,
    },
  });

  return c.json({
    message: `Reporte marcado como ${validation.data.status}`,
    report: updated,
  });
});

// ==========================================
// DELETE /api/reports/:id
// Eliminar entrega de reporte (Admin o Practicante si pendiente)
// ==========================================
reportRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const authUser = c.get('user');

  const report = await prisma.report.findUnique({ where: { id } });
  if (!report) {
    return c.json({ error: 'Reporte no encontrado' }, 404);
  }

  if (authUser.role === 'PRACTICANTE' && (report.practicante_id !== authUser.userId || report.status === 'REVISADO')) {
    return c.json({ error: 'No tienes permiso para eliminar este reporte' }, 403);
  }

  await prisma.report.delete({ where: { id } });
  return c.json({ message: 'Reporte eliminado exitosamente' });
});

export default reportRoutes;

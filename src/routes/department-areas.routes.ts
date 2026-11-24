import { Hono } from 'hono';
import { prisma } from '../lib/prisma.js';
import { createDepartmentAreaSchema, updateDepartmentAreaSchema } from '../schemas/index.js';
import { requireAdmin } from '../middlewares/auth.middleware.js';

const departmentAreaRoutes = new Hono();

// ==========================================
// GET /api/department-areas
// Listar todas las áreas con conteo de usuarios y reportes
// ==========================================
departmentAreaRoutes.get('/', async (c) => {
  const areas = await prisma.departmentArea.findMany({
    include: {
      _count: {
        select: {
          users: true,
          report_assignments: true,
          invitation_codes: true,
        },
      },
    },
    orderBy: { name: 'asc' },
  });

  return c.json(
    areas.map((a) => ({
      ...a,
      practicantes_count: a._count?.users ?? 0,
    }))
  );
});

// ==========================================
// GET /api/department-areas/:id
// Detalle de un área por ID con sus practicantes
// ==========================================
departmentAreaRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');

  const area = await prisma.departmentArea.findUnique({
    where: { id },
    include: {
      users: {
        select: {
          id: true,
          full_name: true,
          email: true,
          role: true,
          matricula: true,
          is_active: true,
        },
      },
      report_assignments: true,
    },
  });

  if (!area) {
    return c.json({ error: 'Área departamental no encontrada' }, 404);
  }

  return c.json(area);
});

// ==========================================
// POST /api/department-areas
// Crear nueva área departamental (Admin)
// ==========================================
departmentAreaRoutes.post('/', requireAdmin, async (c) => {
  const body = await c.req.json();
  const validation = createDepartmentAreaSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const existing = await prisma.departmentArea.findUnique({
    where: { name: validation.data.name },
  });

  if (existing) {
    return c.json({ error: 'Ya existe un área con este nombre' }, 409);
  }

  const newArea = await prisma.departmentArea.create({
    data: validation.data,
  });

  return c.json({ message: 'Área departamental creada exitosamente', area: newArea }, 201);
});

// ==========================================
// PUT /api/department-areas/:id
// Actualizar área departamental (Admin)
// ==========================================
departmentAreaRoutes.put('/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const validation = updateDepartmentAreaSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const area = await prisma.departmentArea.findUnique({ where: { id } });
  if (!area) {
    return c.json({ error: 'Área departamental no encontrada' }, 404);
  }

  if (validation.data.name && validation.data.name !== area.name) {
    const existing = await prisma.departmentArea.findUnique({
      where: { name: validation.data.name },
    });
    if (existing) {
      return c.json({ error: 'Ya existe otra área con este nombre' }, 409);
    }
  }

  const updatedArea = await prisma.departmentArea.update({
    where: { id },
    data: validation.data,
  });

  return c.json({ message: 'Área actualizada exitosamente', area: updatedArea });
});

// ==========================================
// DELETE /api/department-areas/:id
// Eliminar área departamental (Admin)
// ==========================================
departmentAreaRoutes.delete('/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');

  const area = await prisma.departmentArea.findUnique({ where: { id } });
  if (!area) {
    return c.json({ error: 'Área departamental no encontrada' }, 404);
  }

  await prisma.departmentArea.delete({
    where: { id },
  });

  return c.json({ message: 'Área eliminada exitosamente' });
});

export default departmentAreaRoutes;

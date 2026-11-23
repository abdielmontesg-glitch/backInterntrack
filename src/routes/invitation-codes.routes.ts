import { Hono } from 'hono';
import crypto from 'crypto';
import { InvitationStatus, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { createInvitationCodeSchema, updateInvitationCodeSchema } from '../schemas/index.js';
import { requireAdmin } from '../middlewares/auth.middleware.js';

const invitationCodeRoutes = new Hono();

// ==========================================
// GET /api/invitation-codes/validate/:code
// Validar código de invitación antes del registro (público)
// ==========================================
invitationCodeRoutes.get('/validate/:code', async (c) => {
  const code = c.req.param('code');

  const record = await prisma.invitationCode.findUnique({
    where: { code },
    include: {
      area: {
        select: {
          id: true,
          name: true,
          career: true,
        },
      },
    },
  });

  if (!record) {
    return c.json({ valid: false, error: 'Código de invitación no encontrado' }, 404);
  }

  if ((record.status as string) !== InvitationStatus.DISPONIBLE) {
    return c.json(
      {
        valid: false,
        error: `El código se encuentra ${record.status.toLowerCase()}`,
      },
      400
    );
  }

  return c.json({
    valid: true,
    code: record.code,
    area: record.area,
  });
});

// ==========================================
// GET /api/invitation-codes
// Listar códigos de invitación (Admin)
// ==========================================
invitationCodeRoutes.get('/', requireAdmin, async (c) => {
  const status = c.req.query('status') as any;
  const areaId = c.req.query('area_id');

  const where: any = {};
  if (status) where.status = status;
  if (areaId) where.area_id = areaId;

  const codes = await prisma.invitationCode.findMany({
    where,
    include: {
      area: true,
      assigned_to_user: {
        select: { id: true, full_name: true, email: true, matricula: true },
      },
      created_by_user: {
        select: { id: true, full_name: true, email: true },
      },
    },
    orderBy: { created_at: 'desc' },
  });

  return c.json(codes);
});

// ==========================================
// GET /api/invitation-codes/:id
// Detalle de un código de invitación (Admin)
// ==========================================
invitationCodeRoutes.get('/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');

  const record = await prisma.invitationCode.findUnique({
    where: { id },
    include: {
      area: true,
      assigned_to_user: {
        select: { id: true, full_name: true, email: true, matricula: true },
      },
      created_by_user: {
        select: { id: true, full_name: true, email: true },
      },
    },
  });

  if (!record) {
    return c.json({ error: 'Código de invitación no encontrado' }, 404);
  }

  return c.json(record);
});

// ==========================================
// POST /api/invitation-codes
// Crear nuevo código de invitación (Admin)
// ==========================================
invitationCodeRoutes.post('/', requireAdmin, async (c) => {
  const authUser = c.get('user');
  const body = await c.req.json();
  const validation = createInvitationCodeSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  // Generar código único si no se proporcionó (ej. ITP-2026-X89A)
  const code =
    validation.data.code ||
    `ITP-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const existing = await prisma.invitationCode.findUnique({
    where: { code },
  });

  if (existing) {
    return c.json({ error: 'Ya existe un código de invitación con esa clave' }, 409);
  }

  const newCode = await prisma.invitationCode.create({
    data: {
      code,
      area_id: validation.data.area_id || null,
      assigned_to_user_id: validation.data.assigned_to_user_id || null,
      created_by_user_id: authUser.userId,
      status: InvitationStatus.DISPONIBLE,
    },
    include: {
      area: true,
    },
  });

  return c.json({ message: 'Código de invitación generado', invitation: newCode }, 201);
});

// ==========================================
// PUT /api/invitation-codes/:id
// Actualizar estado de código (ej. REVOCADO) (Admin)
// ==========================================
invitationCodeRoutes.put('/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const validation = updateInvitationCodeSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const record = await prisma.invitationCode.findUnique({ where: { id } });
  if (!record) {
    return c.json({ error: 'Código de invitación no encontrado' }, 404);
  }

  const dataToUpdate: Prisma.InvitationCodeUncheckedUpdateInput = {};
  if (validation.data.status) dataToUpdate.status = validation.data.status;
  if (validation.data.area_id !== undefined) dataToUpdate.area_id = validation.data.area_id;

  const updated = await prisma.invitationCode.update({
    where: { id },
    data: dataToUpdate,
  });

  return c.json({ message: 'Código de invitación actualizado', invitation: updated });
});

// ==========================================
// DELETE /api/invitation-codes/:id
// Eliminar código de invitación (Admin)
// ==========================================
invitationCodeRoutes.delete('/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');

  const record = await prisma.invitationCode.findUnique({ where: { id } });
  if (!record) {
    return c.json({ error: 'Código de invitación no encontrado' }, 404);
  }

  await prisma.invitationCode.delete({ where: { id } });
  return c.json({ message: 'Código de invitación eliminado' });
});

export default invitationCodeRoutes;

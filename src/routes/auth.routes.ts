import { Hono } from 'hono';
import { InvitationStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { loginSchema, registerWithInvitationSchema } from '../schemas/index.js';
import { comparePassword, generateToken, hashPassword } from '../lib/utils.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

const authRoutes = new Hono();

// ==========================================
// POST /api/auth/login
// Iniciar sesión (Admin o Practicante)
// ==========================================
authRoutes.post('/login', async (c) => {
  const body = await c.req.json();
  const validation = loginSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const { email, password } = validation.data;

  const user = await prisma.user.findUnique({
    where: { email },
    include: { area: true },
  });

  if (!user) {
    return c.json({ error: 'Credenciales inválidas' }, 401);
  }

  if (!user.is_active) {
    return c.json({ error: 'La cuenta se encuentra inactiva. Contacta al administrador.' }, 403);
  }

  const isValidPassword = await comparePassword(password, user.password_hash);
  if (!isValidPassword) {
    return c.json({ error: 'Credenciales inválidas' }, 401);
  }

  const token = generateToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  const { password_hash, ...userProfile } = user;

  return c.json({
    message: 'Inicio de sesión exitoso',
    token,
    user: userProfile,
  });
});

// ==========================================
// POST /api/auth/register-practicante
// Auto-registro de practicante mediante código de invitación
// ==========================================
authRoutes.post('/register-practicante', async (c) => {
  const body = await c.req.json();
  const validation = registerWithInvitationSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const { invitation_code, full_name, email, password, matricula, university } = validation.data;

  // 1. Verificar si el código existe y está disponible
  const codeRecord = await prisma.invitationCode.findUnique({
    where: { code: invitation_code },
  });

  if (!codeRecord || (codeRecord.status as string) !== InvitationStatus.DISPONIBLE) {
    return c.json({ error: 'Código de invitación inválido, expirado o ya utilizado' }, 400);
  }

  // 2. Verificar que el email no esté ya registrado
  const existingEmail = await prisma.user.findUnique({
    where: { email },
  });

  if (existingEmail) {
    return c.json({ error: 'El correo electrónico ya está registrado' }, 409);
  }

  // 3. Verificar que la matrícula no esté repetida si se proporcionó
  if (matricula) {
    const existingMatricula = await prisma.user.findFirst({
      where: { matricula },
    });
    if (existingMatricula) {
      return c.json({ error: 'La matrícula ya se encuentra registrada' }, 409);
    }
  }

  const hashedPassword = await hashPassword(password);

  // 4. Crear usuario y actualizar código en una transacción
  const newUser = await prisma.$transaction(async (tx) => {
    const currentSettings = await tx.companySettings.findFirst();
    const totalHoursRequired = currentSettings?.total_hours_required || 480;

    const user = await tx.user.create({
      data: {
        full_name,
        email,
        password_hash: hashedPassword,
        role: 'PRACTICANTE',
        area_id: codeRecord.area_id,
        matricula: matricula || null,
        university: university || null,
        total_hours_required: totalHoursRequired,
      },
      include: {
        area: true,
      },
    });

    await tx.invitationCode.update({
      where: { id: codeRecord.id },
      data: {
        status: InvitationStatus.USADO,
        assigned_to_user_id: user.id,
        used_at: new Date(),
      },
    });

    return user;
  });

  const token = generateToken({
    userId: newUser.id,
    email: newUser.email,
    role: newUser.role,
  });

  const { password_hash, ...userProfile } = newUser;

  return c.json(
    {
      message: 'Practicante registrado exitosamente',
      token,
      user: userProfile,
    },
    201
  );
});

// ==========================================
// POST /api/auth/seed-admin
// Crear cuenta inicial de administrador si no existe ninguna
// ==========================================
authRoutes.post('/seed-admin', async (c) => {
  const existingAdmin = await prisma.user.findFirst({
    where: { role: 'ADMIN' },
  });

  if (existingAdmin) {
    return c.json({ message: 'Ya existe un usuario administrador en el sistema' }, 200);
  }

  const defaultPassword = 'admin123456';
  const hashedPassword = await hashPassword(defaultPassword);

  const admin = await prisma.user.create({
    data: {
      full_name: 'Administrador del Sistema',
      email: 'admin@interntrack.com',
      password_hash: hashedPassword,
      role: 'ADMIN',
    },
  });

  return c.json(
    {
      message: 'Administrador inicial creado exitosamente',
      credentials: {
        email: 'admin@interntrack.com',
        defaultPassword,
      },
      user: {
        id: admin.id,
        full_name: admin.full_name,
        email: admin.email,
        role: admin.role,
      },
    },
    201
  );
});

// ==========================================
// GET /api/auth/me
// Obtener perfil del usuario autenticado
// ==========================================
authRoutes.get('/me', authMiddleware, async (c) => {
  const authUser = c.get('user');

  const user = await prisma.user.findUnique({
    where: { id: authUser.userId },
    include: {
      area: true,
    },
  });

  if (!user) {
    return c.json({ error: 'Usuario no encontrado' }, 404);
  }

  const { password_hash, ...userProfile } = user;
  return c.json({ user: userProfile });
});

export default authRoutes;

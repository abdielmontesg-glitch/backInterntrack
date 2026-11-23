import { Context, Next } from 'hono';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { env } from '../config/env.js';

export interface UserPayload {
  userId: string;
  email: string;
  role: UserRole;
}

declare module 'hono' {
  interface ContextVariableMap {
    user: UserPayload;
  }
}

export const authMiddleware = async (c: Context, next: Next) => {
  const authHeader = c.req.header('Authorization');

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ error: 'No autorizado: Token no proporcionado o formato inválido' }, 401);
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as UserPayload;
    c.set('user', decoded);
    await next();
  } catch (err) {
    return c.json({ error: 'No autorizado: Token inválido o expirado' }, 401);
  }
};

export const requireAdmin = async (c: Context, next: Next) => {
  const user = c.get('user');
  if (!user || user.role !== 'ADMIN') {
    return c.json({ error: 'Acceso denegado: Se requieren permisos de Administrador' }, 403);
  }
  await next();
};

export const requireRole = (roles: UserRole[]) => {
  return async (c: Context, next: Next) => {
    const user = c.get('user');
    if (!user || !roles.includes(user.role)) {
      return c.json({ error: 'Acceso denegado: No tienes los permisos requeridos' }, 403);
    }
    await next();
  };
};

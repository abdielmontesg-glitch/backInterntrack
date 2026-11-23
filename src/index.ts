import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { env } from './config/env.js';
import { authMiddleware } from './middlewares/auth.middleware.js';
import { createRateLimiter, securityHeadersMiddleware } from './middlewares/rate-limit.middleware.js';
import { serveStatic } from '@hono/node-server/serve-static';

// Rutas
import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/users.routes.js';
import departmentAreaRoutes from './routes/department-areas.routes.js';
import companySettingsRoutes from './routes/company-settings.routes.js';
import attendanceRoutes from './routes/attendance.routes.js';
import justificationRoutes from './routes/justifications.routes.js';
import invitationCodeRoutes from './routes/invitation-codes.routes.js';
import reportAssignmentRoutes from './routes/report-assignments.routes.js';
import reportRoutes from './routes/reports.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import uploadRoutes from './routes/upload.routes.js';

const app = new Hono();

// Middlewares globales
app.use('*', logger());
app.use('*', securityHeadersMiddleware);

// Configuración de CORS permitiendo local y dominios desplegados en Vercel
const allowedOrigins = [
  'http://localhost:3001',
  'http://127.0.0.1:3001',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

app.use(
  '*',
  cors({
    origin: (origin) => {
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        origin.endsWith(':3001') ||
        origin.endsWith('.vercel.app')
      ) {
        return origin || process.env.FRONTEND_URL || 'http://localhost:3001';
      }
      return origin;
    },
    allowHeaders: ['Content-Type', 'Authorization', 'Accept', 'X-Requested-With'],
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: true,
  })
);

// Servir archivos estáticos subidos públicamente (en entorno local)
if (!process.env.VERCEL) {
  app.use('/uploads/*', serveStatic({ root: './' }));
}

// Endpoint raíz informativo para Vercel
app.get('/', (c) => {
  return c.json({
    status: 'ok',
    service: 'InternTrack Pro API',
    environment: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
    health: '/health',
    timestamp: new Date().toISOString(),
  });
});

// Endpoint de salud
app.get('/health', (c) => {
  return c.json({ status: 'ok', service: 'InternTrack API', timestamp: new Date().toISOString() });
});

// Rate Limiters contra Fuerza Bruta, Enumeración de Códigos y DoS
const authRateLimiter = createRateLimiter({
  name: 'auth-endpoints',
  windowMs: 60 * 1000,
  maxRequests: 15,
  message: 'Demasiados intentos de autenticación o validación. Espera 1 minuto antes de volver a intentar.',
});

const apiRateLimiter = createRateLimiter({
  name: 'general-api',
  windowMs: 60 * 1000,
  maxRequests: 180,
});

app.use('/api/auth/login', authRateLimiter);
app.use('/api/auth/register-practicante', authRateLimiter);
app.use('/api/invitation-codes/validate/*', authRateLimiter);
app.use('/api/*', apiRateLimiter);

// Middleware de autenticación selectivo para /api/*
app.use('/api/*', async (c, next) => {
  // Permitir preflight CORS siempre
  if (c.req.method === 'OPTIONS') {
    return next();
  }

  const path = c.req.path;

  // Rutas públicas que no requieren token JWT (/api/upload exige autenticación JWT)
  const publicPaths = [
    '/api/auth/login',
    '/api/auth/register-practicante',
    '/api/auth/seed-admin',
  ];

  if (
    publicPaths.some((p) => path.startsWith(p)) ||
    path.startsWith('/api/invitation-codes/validate/') ||
    (path === '/api/company-settings' && c.req.method === 'GET')
  ) {
    return next();
  }

  return authMiddleware(c, next);
});

// Montar rutas de la API
app.route('/api/auth', authRoutes);
app.route('/api/upload', uploadRoutes);
app.route('/api/users', userRoutes);
app.route('/api/department-areas', departmentAreaRoutes);
app.route('/api/company-settings', companySettingsRoutes);
app.route('/api/attendance', attendanceRoutes);
app.route('/api/justifications', justificationRoutes);
app.route('/api/invitation-codes', invitationCodeRoutes);
app.route('/api/report-assignments', reportAssignmentRoutes);
app.route('/api/reports', reportRoutes);
app.route('/api/dashboard', dashboardRoutes);

// Manejador 404
app.notFound((c) => {
  return c.json({ error: 'Ruta no encontrada', path: c.req.path }, 404);
});

// Manejador global de errores
app.onError((err, c) => {
  console.error('Error no controlado:', err);
  return c.json(
    {
      error: 'Error interno del servidor',
      message: err.message || 'Ha ocurrido un error inesperado',
    },
    500
  );
});

// Solo levantar el servidor HTTP persistente cuando se ejecuta en local / contenedor (no en Vercel Serverless)
if (!process.env.VERCEL) {
  const port = Number(env.PORT) || 3000;
  console.log(`🚀 InternTrack API corriendo en http://localhost:${port}`);
  serve({
    fetch: app.fetch,
    port,
  });
}

export { app };
export default app;

import { Context, Next } from 'hono';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const stores = new Map<string, Map<string, RateLimitEntry>>();

/**
 * Middleware de Rate Limiting en memoria (ventana fija/deslizante por IP)
 * Protege contra ataques de fuerza bruta, enumeración de códigos y denegación de servicio (DoS).
 */
export const createRateLimiter = (options: {
  name: string;
  windowMs: number;
  maxRequests: number;
  message?: string;
}) => {
  const {
    name,
    windowMs,
    maxRequests,
    message = 'Demasiadas peticiones desde esta dirección IP. Por favor intenta nuevamente en un momento.',
  } = options;

  if (!stores.has(name)) {
    stores.set(name, new Map());
  }
  const store = stores.get(name)!;

  return async (c: Context, next: Next) => {
    const forwardedFor = c.req.header('x-forwarded-for');
    const realIp = c.req.header('x-real-ip');
    const ip = (forwardedFor ? forwardedFor.split(',')[0].trim() : realIp) || 'local-ip';

    const now = Date.now();
    let entry = store.get(ip);

    if (!entry || now >= entry.resetAt) {
      entry = {
        count: 1,
        resetAt: now + windowMs,
      };
      store.set(ip, entry);
    } else {
      entry.count++;
    }

    const remaining = Math.max(0, maxRequests - entry.count);
    const retryAfterSeconds = Math.ceil((entry.resetAt - now) / 1000);

    c.header('X-RateLimit-Limit', String(maxRequests));
    c.header('X-RateLimit-Remaining', String(remaining));
    c.header('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > maxRequests) {
      c.header('Retry-After', String(retryAfterSeconds));
      return c.json(
        {
          error: ' límite de peticiones excedido (Rate Limit)',
          message,
          retry_after_seconds: retryAfterSeconds,
        },
        429
      );
    }

    // Limpieza periódica de entradas expiradas para evitar consumo de RAM
    if (store.size > 1000) {
      for (const [k, v] of store.entries()) {
        if (now >= v.resetAt) store.delete(k);
      }
    }

    await next();
  };
};

/**
 * Middleware de cabeceras de seguridad HTTP (equivalente a Helmet)
 */
export const securityHeadersMiddleware = async (c: Context, next: Next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-XSS-Protection', '1; mode=block');
};

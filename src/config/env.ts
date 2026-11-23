import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default('3000'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es requerido en las variables de entorno'),
  JWT_SECRET: z.string().min(8).default('interntrack_pro_super_secret_jwt_key_2026'),
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error('❌ Variables de entorno inválidas:', _env.error.format());
  throw new Error('Configuración de variables de entorno inválida (verifica DATABASE_URL)');
}

export const env = _env.data;

import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const DEFAULT_SUPABASE_URL =
  'postgresql://postgres.uvmpscjbffbnlbupfefc:s6CmFePz%5ELVwo7*a%26@aws-0-us-east-2.pooler.supabase.com:5432/postgres';
const DEFAULT_JWT_SECRET = 'your-super-secret-jwt-key';

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = DEFAULT_SUPABASE_URL;
}
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = DEFAULT_JWT_SECRET;
}

const envSchema = z.object({
  PORT: z.string().default('3000'),
  DATABASE_URL: z.string().min(1).default(DEFAULT_SUPABASE_URL),
  JWT_SECRET: z.string().min(8).default(DEFAULT_JWT_SECRET),
});

export const env = envSchema.parse({
  PORT: process.env.PORT,
  DATABASE_URL: process.env.DATABASE_URL,
  JWT_SECRET: process.env.JWT_SECRET,
});

import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UserPayload } from '../middlewares/auth.middleware.js';

// ==========================================
// 1. PASSWORD HASHING
// ==========================================
export const hashPassword = async (password: string): Promise<string> => {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
};

export const comparePassword = async (password: string, hash: string): Promise<boolean> => {
  return bcrypt.compare(password, hash);
};

// ==========================================
// 2. JWT TOKEN GENERATION
// ==========================================
export const generateToken = (payload: UserPayload): string => {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: '7d' });
};

// ==========================================
// 3. DATE & TIME NORMALIZATION (PRISMA & POSTGRESQL)
// ==========================================

/**
 * Retorna la fecha de hoy a las 00:00:00 UTC para columnas PostgreSQL @db.Date
 */
export const getTodayUtcDate = (): Date => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
};

/**
 * Convierte un string "YYYY-MM-DD" en Date UTC a las 00:00:00
 */
export const parseUtcDate = (dateStr: string): Date => {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

/**
 * Convierte un string "HH:mm", "HH:mm:ss" o ISO a Date UTC (1970-01-01) para columnas PostgreSQL @db.Time
 */
export const createTimeDate = (timeStr: string): Date => {
  let cleaned = timeStr || '08:00:00';
  if (cleaned.includes('T')) {
    cleaned = cleaned.split('T')[1].replace('Z', '');
  }
  const parts = cleaned.split(':').map((v) => parseInt(v, 10) || 0);
  const hours = Math.min(23, Math.max(0, parts[0] ?? 8));
  const minutes = Math.min(59, Math.max(0, parts[1] ?? 0));
  const seconds = Math.min(59, Math.max(0, parts[2] ?? 0));
  return new Date(Date.UTC(1970, 0, 1, hours, minutes, seconds));
};

/**
 * Convierte un Date a Date UTC (1970-01-01) con la hora local actual para columnas PostgreSQL @db.Time
 */
export const toPrismaTime = (date: Date = new Date()): Date => {
  return new Date(Date.UTC(1970, 0, 1, date.getHours(), date.getMinutes(), date.getSeconds()));
};

/**
 * Obtiene horas y minutos tanto de objetos Date @db.Time (UTC 1970) como de Dates estándar
 */
export const getTimeFromDate = (date: Date): { hours: number; minutes: number } => {
  if (date.getUTCFullYear() === 1970) {
    return { hours: date.getUTCHours(), minutes: date.getUTCMinutes() };
  }
  return { hours: date.getHours(), minutes: date.getMinutes() };
};

// ==========================================
// 4. HAVERSINE FORMULA (DISTANCIA GPS EN METROS)
// ==========================================
export const calculateDistanceMeters = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371e3; // Radio de la Tierra en metros
  const toRad = (angle: number) => (angle * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

// ==========================================
// 5. CÁLCULO DE MINUTOS DE RETARDO
// ==========================================
export const calculateLateMinutes = (
  checkInDate: Date,
  officialCheckInTime: Date | string,
  toleranceMinutes: number
): number => {
  let officialHours = 8;
  let officialMinutes = 0;

  if (typeof officialCheckInTime === 'string') {
    const parts = officialCheckInTime.split(':');
    officialHours = parseInt(parts[0], 10);
    officialMinutes = parseInt(parts[1], 10);
  } else if (officialCheckInTime instanceof Date) {
    const time = getTimeFromDate(officialCheckInTime);
    officialHours = time.hours;
    officialMinutes = time.minutes;
  }

  const checkInMinutesTotal = checkInDate.getHours() * 60 + checkInDate.getMinutes();
  const officialMinutesTotal = officialHours * 60 + officialMinutes;
  const diffMinutes = checkInMinutesTotal - officialMinutesTotal;

  if (diffMinutes > toleranceMinutes) {
    return diffMinutes;
  }
  return 0;
};

// ==========================================
// 6. CÁLCULO DE HORAS ENTRE CHECK-IN Y CHECK-OUT
// Maneja correctamente campos PostgreSQL @db.Time sin desbordar NUMERIC(5, 2)
// ==========================================
export const calculateHours = (checkIn: Date, checkOut: Date): number => {
  const timeIn = getTimeFromDate(checkIn);
  const timeOut = getTimeFromDate(checkOut);

  const totalMinutesIn = timeIn.hours * 60 + timeIn.minutes;
  const totalMinutesOut = timeOut.hours * 60 + timeOut.minutes;

  const diffMinutes = totalMinutesOut - totalMinutesIn;
  if (diffMinutes <= 0) return 0;

  const hours = diffMinutes / 60;
  return Math.round(hours * 100) / 100;
};

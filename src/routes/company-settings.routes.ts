import { Hono } from 'hono';
import crypto from 'crypto';
import { prisma } from '../lib/prisma.js';
import { updateCompanySettingsSchema } from '../schemas/index.js';
import { requireAdmin } from '../middlewares/auth.middleware.js';
import { createTimeDate } from '../lib/utils.js';

const companySettingsRoutes = new Hono();

// Helper para obtener o inicializar la configuración de la empresa
const getOrCreateSettings = async () => {
  let settings = await prisma.companySettings.findFirst();
  if (!settings) {
    settings = await prisma.companySettings.create({
      data: {
        company_name: 'Tech Solutions S.A.',
        official_check_in: createTimeDate('08:00:00'),
        tolerance_minutes: 10,
        official_check_out: createTimeDate('17:00:00'),
        total_hours_required: 480,
        standard_daily_hours: 8.0,
        work_days_per_week: 5,
        enable_ninety_percent_alert: true,
        company_address: null,
        latitude: 0,
        longitude: 0,
        enable_geofence: false,
        geofence_radius_meters: 100,
        qr_mode: 'DINAMICO',
        qr_static_token: crypto.randomUUID(),
      },
    });
  }
  return settings;
};

// ==========================================
// GET /api/company-settings
// Obtener la configuración actual de la empresa
// ==========================================
companySettingsRoutes.get('/', async (c) => {
  const settings = await getOrCreateSettings();
  return c.json(settings);
});

// ==========================================
// PUT /api/company-settings
// Actualizar la configuración de la empresa (Admin)
// ==========================================
companySettingsRoutes.put('/', requireAdmin, async (c) => {
  const body = await c.req.json();
  const validation = updateCompanySettingsSchema.safeParse(body);

  if (!validation.success) {
    return c.json({ error: 'Datos inválidos', details: validation.error.format() }, 400);
  }

  const currentSettings = await getOrCreateSettings();

  const dataToUpdate: any = { ...validation.data };

  // Parsear tiempos correctamente a UTC 1970-01-01 para PostgreSQL @db.Time
  if (validation.data.official_check_in) {
    dataToUpdate.official_check_in = createTimeDate(validation.data.official_check_in);
  }

  if (validation.data.official_check_out) {
    dataToUpdate.official_check_out = createTimeDate(validation.data.official_check_out);
  }

  const updatedSettings = await prisma.companySettings.update({
    where: { id: currentSettings.id },
    data: dataToUpdate,
  });

  // Si se actualizó la meta de horas totales requeridas, sincronizar inmediatamente a todos los practicantes
  if (validation.data.total_hours_required !== undefined) {
    await prisma.user.updateMany({
      where: { role: 'PRACTICANTE' },
      data: { total_hours_required: validation.data.total_hours_required },
    });
  }

  return c.json({
    message: 'Configuración actualizada exitosamente',
    settings: updatedSettings,
  });
});

// ==========================================
// POST /api/company-settings/refresh-qr
// Generar un nuevo token QR (Admin o Terminal)
// ==========================================
companySettingsRoutes.post('/refresh-qr', requireAdmin, async (c) => {
  const currentSettings = await getOrCreateSettings();
  const newToken = crypto.randomUUID();

  const updated = await prisma.companySettings.update({
    where: { id: currentSettings.id },
    data: {
      qr_static_token: newToken,
    },
  });

  return c.json({
    message: 'Token QR renovado exitosamente',
    qr_mode: updated.qr_mode,
    qr_token: updated.qr_static_token,
  });
});

export default companySettingsRoutes;

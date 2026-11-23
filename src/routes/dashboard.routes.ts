import { Hono } from 'hono';
import { prisma } from '../lib/prisma.js';
import { requireAdmin } from '../middlewares/auth.middleware.js';
import { getTodayUtcDate } from '../lib/utils.js';

const dashboardRoutes = new Hono();

// ==========================================
// GET /api/dashboard/stats
// Estadísticas generales para el panel administrativo
// ==========================================
dashboardRoutes.get('/stats', requireAdmin, async (c) => {
  const today = getTodayUtcDate();

  const [
    totalPracticantes,
    totalAreas,
    asistenciasHoy,
    justificantesPendientes,
    reportesPendientes,
    aprobados,
  ] = await Promise.all([
    prisma.user.count({ where: { role: 'PRACTICANTE', is_active: true } }),
    prisma.departmentArea.count(),
    prisma.attendanceRecord.count({ where: { date: today } }),
    prisma.justification.count({ where: { status: 'PENDIENTE' } }),
    prisma.report.count({ where: { status: 'PENDIENTE' } }),
    prisma.attendanceRecord.findMany({
      where: { status: 'APROBADO' },
      select: { hours_calculated: true },
    }),
  ]);

  const totalHorasGlobales = aprobados.reduce(
    (acc, curr) => acc + Number(curr.hours_calculated || 0),
    0
  );

  return c.json({
    total_practicantes: totalPracticantes,
    total_areas: totalAreas,
    asistencias_hoy: asistenciasHoy,
    justificantes_pendientes: justificantesPendientes,
    reportes_pendientes: reportesPendientes,
    total_horas_aprobadas_globales: Number(totalHorasGlobales.toFixed(2)),
  });
});

// ==========================================
// GET /api/dashboard/progress
// Vista consolidada de avance de todos los practicantes
// Equivalente a view_practicante_progress
// ==========================================
dashboardRoutes.get('/progress', async (c) => {
  const authUser = c.get('user');

  const where: any = { role: 'PRACTICANTE' };

  // Si es practicante, solo su propio progreso
  if (authUser.role === 'PRACTICANTE') {
    where.id = authUser.userId;
  }

  const practicantes = await prisma.user.findMany({
    where,
    select: {
      id: true,
      full_name: true,
      matricula: true,
      email: true,
      university: true,
      area_id: true,
      total_hours_required: true,
      area: {
        select: {
          name: true,
          career: true,
        },
      },
      attendance_records: {
        select: {
          id: true,
          status: true,
          hours_calculated: true,
        },
      },
    },
    orderBy: { full_name: 'asc' },
  });

  const progressList = practicantes.map((u) => {
    const required = u.total_hours_required || 480;
    const aprobadas = u.attendance_records.filter((a) => a.status === 'APROBADO');
    const horasAcumuladas = aprobadas.reduce(
      (sum, curr) => sum + Number(curr.hours_calculated || 0),
      0
    );
    const porcentaje = Number(((horasAcumuladas / required) * 100).toFixed(1));
    const estadoEstadia = porcentaje >= 90 ? 'Por concluir' : 'Activo';

    return {
      practicante_id: u.id,
      full_name: u.full_name,
      matricula: u.matricula,
      email: u.email,
      university: u.university,
      area_id: u.area_id,
      area_name: u.area?.name || null,
      career: u.area?.career || null,
      total_hours_required: required,
      horas_acumuladas: Number(horasAcumuladas.toFixed(2)),
      porcentaje_avance: porcentaje,
      estado_estadia: estadoEstadia,
      total_asistencias_registradas: u.attendance_records.length,
      asistencias_aprobadas: aprobadas.length,
    };
  });

  return c.json(progressList);
});

export default dashboardRoutes;

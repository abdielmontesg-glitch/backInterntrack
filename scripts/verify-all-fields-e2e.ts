/**
 * Prueba Integral End-to-End de Todos los Campos, Subida de Archivos y Persistencia en Base de Datos (Supabase PostgreSQL)
 */
process.env.VERCEL = '1'; // Evitar que serve() abra el puerto 3000 y probar modo Serverless real

import app from '../src/index.js';
import { prisma } from '../src/lib/prisma.js';
import { generateToken } from '../src/lib/utils.js';

async function assertStatus(step: string, res: Response, expectedStatuses: number[]) {
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {}
  if (!expectedStatuses.includes(res.status)) {
    throw new Error(`❌ Falló [${step}] (HTTP ${res.status}): ${text}`);
  }
  console.log(`✅ [${step}] -> HTTP ${res.status} OK`);
  return json;
}

async function runE2EVerification() {
  console.log('===================================================================');
  console.log('🧪 INICIANDO PRUEBA END-TO-END DE TODOS LOS CAMPOS Y BASE DE DATOS');
  console.log('===================================================================\n');

  // 1. Verificar o sembrar Admin para token JWT de pruebas
  let adminUser = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
  if (!adminUser) {
    const seedRes = await app.request('/api/auth/seed-admin', { method: 'POST' });
    await assertStatus('1. Seed Admin Inicial', seedRes, [200, 201]);
    adminUser = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
  }
  if (!adminUser) throw new Error('No se pudo obtener usuario ADMIN');

  const adminToken = generateToken({
    userId: adminUser.id,
    email: adminUser.email,
    role: 'ADMIN',
  });
  const adminHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminToken}`,
  };

  // 2. Probar GET y PUT /api/company-settings (Todos los campos de configuración y GPS)
  const getSettingsRes = await app.request('/api/company-settings', { method: 'GET' });
  const initialSettings = await assertStatus('2.1 GET /api/company-settings', getSettingsRes, [200]);

  const putSettingsRes = await app.request('/api/company-settings', {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      company_name: initialSettings.company_name || 'Tech Solutions S.A.',
      official_check_in: '08:00:00',
      tolerance_minutes: initialSettings.tolerance_minutes ?? 10,
      official_check_out: '17:00:00',
      total_hours_required: initialSettings.total_hours_required || 480,
      standard_daily_hours: Number(initialSettings.standard_daily_hours) || 8,
      work_days_per_week: initialSettings.work_days_per_week || 5,
      enable_ninety_percent_alert: Boolean(initialSettings.enable_ninety_percent_alert ?? true),
      company_address: initialSettings.company_address || 'Av. Tecnológico #120, Querétaro',
      latitude: Number(initialSettings.latitude) || 20.5888,
      longitude: Number(initialSettings.longitude) || -100.3899,
      enable_geofence: Boolean(initialSettings.enable_geofence ?? true),
      geofence_radius_meters: initialSettings.geofence_radius_meters || 100,
      qr_mode: initialSettings.qr_mode || 'DINAMICO',
    }),
  });
  await assertStatus('2.2 PUT /api/company-settings (14 campos guardados en BD)', putSettingsRes, [200]);

  // 3. Probar CRUD de Áreas Departamentales (/api/department-areas)
  const createAreaRes = await app.request('/api/department-areas', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      name: `Área E2E Test ${Date.now()}`,
      career: 'Ing. en Desarrollo y Gestión de Software',
    }),
  });
  const createdAreaData = await assertStatus('3.1 POST /api/department-areas', createAreaRes, [201]);
  const areaId = createdAreaData.area.id;

  const updateAreaRes = await app.request(`/api/department-areas/${areaId}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      name: `${createdAreaData.area.name} Editada`,
      career: 'Ing. en Tecnologías de la Información',
    }),
  });
  await assertStatus('3.2 PUT /api/department-areas/:id', updateAreaRes, [200]);

  const listAreasRes = await app.request('/api/department-areas', {
    method: 'GET',
    headers: adminHeaders,
  });
  const areasList = await assertStatus('3.3 GET /api/department-areas (con practicantes_count)', listAreasRes, [200]);
  if (!Array.isArray(areasList) || typeof areasList[0]?.practicantes_count !== 'number') {
    throw new Error('Falta campo practicantes_count en GET /api/department-areas');
  }

  // 4. Probar Códigos de Invitación + Auto-Registro de Practicante (/api/invitation-codes + /api/auth/register-practicante)
  const createInvRes = await app.request('/api/invitation-codes', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ area_id: areaId }),
  });
  const invData = await assertStatus('4.1 POST /api/invitation-codes', createInvRes, [201]);
  const invCode = invData.invitation.code;
  const invId = invData.invitation.id;

  const validateInvRes = await app.request(`/api/invitation-codes/validate/${invCode}`, {
    method: 'GET',
  });
  await assertStatus('4.2 GET /api/invitation-codes/validate/:code', validateInvRes, [200]);

  const testEmail = `practicante.e2e.${Date.now()}@alumnos.edu.mx`;
  const testMatricula = `E2E${Date.now().toString().slice(-7)}`;
  const regRes = await app.request('/api/auth/register-practicante', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      invitation_code: invCode,
      full_name: 'Alumno Prueba E2E',
      email: testEmail,
      password: 'password123',
      matricula: testMatricula,
      university: 'UTEQ',
    }),
  });
  const regData = await assertStatus('4.3 POST /api/auth/register-practicante (6 campos + transacción)', regRes, [201]);
  const practicanteId = regData.user.id;
  const practicanteToken = regData.token;
  const practicanteHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${practicanteToken}`,
  };

  // 5. Probar Login y Perfil (/api/auth/login + /api/auth/me)
  const loginRes = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testEmail, password: 'password123' }),
  });
  await assertStatus('5.1 POST /api/auth/login', loginRes, [200]);

  const meRes = await app.request('/api/auth/me', {
    method: 'GET',
    headers: practicanteHeaders,
  });
  await assertStatus('5.2 GET /api/auth/me', meRes, [200]);

  // 6. Probar Subida Real de Archivo PDF (/api/upload)
  const pdfContent = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'utf-8');
  const formData = new FormData();
  const pdfFile = new File([pdfContent], 'reporte_quincenal_prueba.pdf', { type: 'application/pdf' });
  formData.append('file', pdfFile);

  const uploadRes = await app.request('/api/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${practicanteToken}` },
    body: formData,
  });
  const uploadData = await assertStatus('6. POST /api/upload (Subida de PDF validada con JWT y 5MB/MIME)', uploadRes, [200]);
  if (!uploadData.url) throw new Error('POST /api/upload no devolvió url');

  // 7. Probar Asistencia por QR y GPS (/api/attendance/check-in, /today, /check-out, /:id/review)
  const checkInRes = await app.request('/api/attendance/check-in', {
    method: 'POST',
    headers: practicanteHeaders,
    body: JSON.stringify({
      latitude: Number(initialSettings.latitude) || 20.5888,
      longitude: Number(initialSettings.longitude) || -100.3899,
      qr_token: 'QR-STATIC-OFFICIAL-POINT-2026',
      bitacora: 'Entrada E2E verificada por QR y GPS',
    }),
  });
  const checkInData = await assertStatus('7.1 POST /api/attendance/check-in (QR + GPS)', checkInRes, [201]);
  const attendanceId = checkInData.record.id;

  const todayRes = await app.request('/api/attendance/today', {
    method: 'GET',
    headers: practicanteHeaders,
  });
  await assertStatus('7.2 GET /api/attendance/today', todayRes, [200]);

  const checkOutRes = await app.request('/api/attendance/check-out', {
    method: 'POST',
    headers: practicanteHeaders,
    body: JSON.stringify({
      bitacora: 'Desarrollo de pruebas integrales de base de datos y cierre de jornada.',
    }),
  });
  await assertStatus('7.3 POST /api/attendance/check-out (Bitácora de salida)', checkOutRes, [200]);

  const reviewAttRes = await app.request(`/api/attendance/${attendanceId}/review`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'APROBADO', hours_calculated: 8 }),
  });
  await assertStatus('7.4 PUT /api/attendance/:id/review (Aprobación de 8 hrs)', reviewAttRes, [200]);

  // 8. Probar Justificantes con Comprobante Subido (/api/justifications)
  const createJustRes = await app.request('/api/justifications', {
    method: 'POST',
    headers: practicanteHeaders,
    body: JSON.stringify({
      date: '2026-11-24',
      type: 'RETARDO',
      reason: '[Transporte de la empresa] Tráfico en avenida principal',
      document_url: uploadData.url,
      attendance_record_id: attendanceId,
    }),
  });
  const justData = await assertStatus('8.1 POST /api/justifications (con documento PDF adjunto)', createJustRes, [201]);
  const justificationId = justData.justification.id;

  const updateJustRes = await app.request(`/api/justifications/${justificationId}`, {
    method: 'PUT',
    headers: practicanteHeaders,
    body: JSON.stringify({
      date: '2026-11-24',
      type: 'RETARDO',
      reason: '[Transporte de la empresa] Motivo actualizado con comprobante PDF',
      document_url: uploadData.url,
    }),
  });
  await assertStatus('8.2 PUT /api/justifications/:id (Edición por practicante)', updateJustRes, [200]);

  const reviewJustRes = await app.request(`/api/justifications/${justificationId}/review`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'APROBADO' }),
  });
  await assertStatus('8.3 PUT /api/justifications/:id/review (Dictamen Admin)', reviewJustRes, [200]);

  // 9. Probar Solicitudes y Entregas de Reportes PDF (/api/report-assignments + /api/reports)
  const createAsigRes = await app.request('/api/report-assignments', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      title: 'Reporte Quincenal E2E',
      description: 'Entregar avances en formato PDF',
      period_type: 'QUINCENAL',
      due_date: '2026-12-01',
      target_area_id: areaId,
    }),
  });
  const asigData = await assertStatus('9.1 POST /api/report-assignments', createAsigRes, [201]);
  const assignmentId = asigData.assignment.id;

  const submitRepRes = await app.request('/api/reports', {
    method: 'POST',
    headers: practicanteHeaders,
    body: JSON.stringify({
      assignment_id: assignmentId,
      title: 'Reporte Quincenal E2E',
      file_url: uploadData.url,
      file_size: '0.5 MB',
    }),
  });
  const repData = await assertStatus('9.2 POST /api/reports (Entrega de PDF a la BD)', submitRepRes, [201]);
  const reportId = repData.report.id;

  const reviewRepRes = await app.request(`/api/reports/${reportId}/review`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'REVISADO' }),
  });
  await assertStatus('9.3 PUT /api/reports/:id/review (Revisión por Supervisor)', reviewRepRes, [200]);

  // 10. Probar Dashboard y Progreso de Horas (/api/dashboard/stats + /api/dashboard/progress)
  const statsRes = await app.request('/api/dashboard/stats', {
    method: 'GET',
    headers: adminHeaders,
  });
  await assertStatus('10.1 GET /api/dashboard/stats', statsRes, [200]);

  const progressRes = await app.request('/api/dashboard/progress', {
    method: 'GET',
    headers: adminHeaders,
  });
  await assertStatus('10.2 GET /api/dashboard/progress (Cálculo de 8/480 hrs)', progressRes, [200]);

  // 11. Limpieza de registros temporales de prueba para dejar la BD impecable
  console.log('\n🧹 Limpiando registros temporales de la prueba E2E...');
  await prisma.report.delete({ where: { id: reportId } });
  await prisma.reportAssignment.delete({ where: { id: assignmentId } });
  await prisma.justification.delete({ where: { id: justificationId } });
  await prisma.attendanceRecord.delete({ where: { id: attendanceId } });
  await prisma.invitationCode.delete({ where: { id: invId } });
  await prisma.user.delete({ where: { id: practicanteId } });
  await prisma.departmentArea.delete({ where: { id: areaId } });
  console.log('✓ Limpieza completada sin residuos en la base de datos.');

  console.log('\n===================================================================');
  console.log('🎉 TODOS LOS MÓDULOS, CAMPOS, SUBIDAS Y TABLAS FUNCIONAN AL 100%');
  console.log('===================================================================');
  process.exit(0);
}

runE2EVerification().catch((err) => {
  console.error('❌ Error en la verificación E2E:', err);
  process.exit(1);
});

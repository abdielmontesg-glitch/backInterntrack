import { z } from 'zod';

// ==========================================
// 1. ENUMS SCHEMAS
// ==========================================
export const UserRoleEnum = z.enum(['ADMIN', 'PRACTICANTE']);
export const InvitationStatusEnum = z.enum(['DISPONIBLE', 'USADO', 'REVOCADO']);
export const AttendanceStatusEnum = z.enum(['PENDIENTE', 'APROBADO', 'DESAPROBADO']);
export const JustificationTypeEnum = z.enum(['RETARDO', 'FALTA']);
export const JustificationStatusEnum = z.enum(['PENDIENTE', 'APROBADO', 'RECHAZADO']);
export const PeriodTypeEnum = z.enum(['SEMANAL', 'QUINCENAL', 'MENSUAL', 'FINAL']);
export const AssignmentStatusEnum = z.enum(['ACTIVA', 'CERRADA']);
export const ReportStatusEnum = z.enum(['PENDIENTE', 'REVISADO']);
export const QrModeTypeEnum = z.enum(['DINAMICO', 'ESTATICO']);

// ==========================================
// 2. AUTH SCHEMAS
// ==========================================
export const loginSchema = z.object({
  email: z.string().email('Formato de correo electrónico inválido'),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
});

export const registerWithInvitationSchema = z.object({
  invitation_code: z.string().min(3, 'El código de invitación es requerido'),
  full_name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres'),
  email: z.string().email('Formato de correo electrónico inválido'),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
  matricula: z.string().optional(),
  university: z.string().optional(),
});

// ==========================================
// 3. COMPANY SETTINGS SCHEMAS
// ==========================================
export const updateCompanySettingsSchema = z.object({
  company_name: z.string().min(1).max(150).optional(),
  official_check_in: z.string().optional(), // "HH:mm" o "HH:mm:ss"
  tolerance_minutes: z.coerce.number().int().min(0).optional(),
  official_check_out: z.string().optional(),
  total_hours_required: z.coerce.number().int().positive().optional(),
  standard_daily_hours: z.coerce.number().positive().optional(),
  work_days_per_week: z.coerce.number().int().min(1).max(7).optional(),
  enable_ninety_percent_alert: z.boolean().optional(),
  company_address: z.string().optional().nullable(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional(),
  enable_geofence: z.boolean().optional(),
  geofence_radius_meters: z.coerce.number().int().positive().optional(),
  qr_mode: QrModeTypeEnum.optional(),
  qr_static_token: z.string().optional(),
});

// ==========================================
// 4. DEPARTMENT AREAS SCHEMAS
// ==========================================
export const createDepartmentAreaSchema = z.object({
  name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres').max(100),
  career: z.string().min(2, 'La carrera debe tener al menos 2 caracteres').max(120),
});

export const updateDepartmentAreaSchema = createDepartmentAreaSchema.partial();

// ==========================================
// 5. USER SCHEMAS
// ==========================================
export const createUserSchema = z.object({
  full_name: z.string().min(2, 'El nombre es obligatorio').max(150),
  email: z.string().email('Correo electrónico inválido').max(150),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
  role: UserRoleEnum.default('PRACTICANTE'),
  area_id: z.string().uuid('ID de área inválido').optional().nullable(),
  matricula: z.string().max(50).optional().nullable(),
  university: z.string().max(150).optional().nullable(),
  total_hours_required: z.number().int().positive().optional(),
  avatar_url: z.string().optional().nullable(),
  is_active: z.boolean().optional().default(true),
});

export const updateUserSchema = createUserSchema.partial().omit({ password: true }).extend({
  password: z.string().min(6).optional(),
});

// ==========================================
// 6. INVITATION CODE SCHEMAS
// ==========================================
export const createInvitationCodeSchema = z.object({
  code: z.string().max(20).optional(),
  area_id: z.string().uuid().optional().nullable(),
  assigned_to_user_id: z.string().uuid().optional().nullable(),
});

export const updateInvitationCodeSchema = z.object({
  status: InvitationStatusEnum.optional(),
  area_id: z.string().uuid().optional().nullable(),
});

// ==========================================
// 7. ATTENDANCE RECORD SCHEMAS
// ==========================================
export const checkInSchema = z.object({
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  bitacora: z.string().optional(),
  qr_token: z.string().optional(),
});

export const checkOutSchema = z.object({
  bitacora: z.string().optional(),
});

export const createManualAttendanceSchema = z.object({
  practicante_id: z.string().uuid('ID de practicante inválido'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha YYYY-MM-DD'),
  check_in: z.string(), // "08:00:00" o "08:00"
  check_out: z.string().optional().nullable(),
  bitacora: z.string().optional().nullable(),
  late_minutes: z.number().int().min(0).optional(),
  hours_calculated: z.number().min(0).optional(),
  status: AttendanceStatusEnum.default('PENDIENTE'),
  check_in_latitude: z.number().optional().nullable(),
  check_in_longitude: z.number().optional().nullable(),
  is_within_geofence: z.boolean().optional(),
});

export const updateAttendanceSchema = createManualAttendanceSchema.partial();

export const reviewAttendanceSchema = z.object({
  status: AttendanceStatusEnum,
  hours_calculated: z.number().min(0).optional(),
  late_minutes: z.number().int().min(0).optional(),
});

// ==========================================
// 8. JUSTIFICATION SCHEMAS
// ==========================================
export const createJustificationSchema = z.object({
  attendance_record_id: z.string().uuid().optional().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha YYYY-MM-DD'),
  type: JustificationTypeEnum,
  reason: z.string().min(5, 'El motivo debe tener al menos 5 caracteres'),
  document_url: z.string().optional().nullable(),
});

export const reviewJustificationSchema = z.object({
  status: JustificationStatusEnum,
});

// ==========================================
// 9. REPORT ASSIGNMENT SCHEMAS
// ==========================================
export const createReportAssignmentSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().optional().nullable(),
  period_type: PeriodTypeEnum,
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha YYYY-MM-DD'),
  target_area_id: z.string().uuid().optional().nullable(),
  status: AssignmentStatusEnum.default('ACTIVA'),
});

export const updateReportAssignmentSchema = createReportAssignmentSchema.partial();

// ==========================================
// 10. REPORT SCHEMAS
// ==========================================
export const createReportSchema = z.object({
  assignment_id: z.string().uuid().optional().nullable(),
  title: z.string().min(3).max(200),
  file_url: z.string().min(1, 'La URL o ruta del archivo es requerida'),
  file_size: z.string().max(20).optional().nullable(),
});

export const updateReportSchema = z.object({
  title: z.string().min(3).max(200).optional(),
  file_url: z.string().min(1).optional(),
  file_size: z.string().max(20).optional().nullable(),
});

export const reviewReportSchema = z.object({
  status: ReportStatusEnum,
});

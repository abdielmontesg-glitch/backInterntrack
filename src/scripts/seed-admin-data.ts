import { PrismaClient, PeriodType, AssignmentStatus, InvitationStatus } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('--- Iniciando carga de datos de configuración y administración ---');

  // 1. Obtener usuario Administrador
  const admin = await prisma.user.findFirst({
    where: { role: 'ADMIN' },
  });

  if (!admin) {
    throw new Error('No se encontró un usuario ADMIN en la base de datos.');
  }

  console.log(`✓ Administrador encontrado: ${admin.full_name} (${admin.email})`);

  // 2. Configuración Empresarial (company_settings)
  const existingSettings = await prisma.companySettings.findFirst();
  if (existingSettings) {
    await prisma.companySettings.update({
      where: { id: existingSettings.id },
      data: {
        company_name: 'InternTrack Solutions S.A. de C.V.',
        company_address: 'Av. Tecnológico #120, Col. Centro, Querétaro, Qro.',
        tolerance_minutes: 10,
        total_hours_required: 480,
        standard_daily_hours: 8.0,
        work_days_per_week: 5,
        enable_ninety_percent_alert: true,
        latitude: 20.5888,
        longitude: -100.3899,
        enable_geofence: true,
        geofence_radius_meters: 100,
        qr_mode: 'DINAMICO',
      },
    });
    console.log('✓ Configuración empresarial actualizada.');
  } else {
    await prisma.companySettings.create({
      data: {
        company_name: 'InternTrack Solutions S.A. de C.V.',
        company_address: 'Av. Tecnológico #120, Col. Centro, Querétaro, Qro.',
        tolerance_minutes: 10,
        total_hours_required: 480,
        standard_daily_hours: 8.0,
        work_days_per_week: 5,
        enable_ninety_percent_alert: true,
        latitude: 20.5888,
        longitude: -100.3899,
        enable_geofence: true,
        geofence_radius_meters: 100,
        qr_mode: 'DINAMICO',
      },
    });
    console.log('✓ Configuración empresarial creada.');
  }

  // 3. Eliminar área 'prueba' si existe y no tiene relaciones
  const pruebaArea = await prisma.departmentArea.findUnique({
    where: { name: 'prueba' },
    include: { users: true, invitation_codes: true, report_assignments: true },
  });

  if (pruebaArea && pruebaArea.users.length === 0 && pruebaArea.invitation_codes.length === 0 && pruebaArea.report_assignments.length === 0) {
    await prisma.departmentArea.delete({ where: { id: pruebaArea.id } });
    console.log('✓ Área temporal "prueba" eliminada.');
  }

  // 4. Áreas Departamentales y Carreras
  const areasData = [
    {
      name: 'Desarrollo de Software',
      career: 'Ing. en Tecnologías de la Información / Software',
    },
    {
      name: 'Mantenimiento y Automatización Industrial',
      career: 'Ing. Mecatrónica / Mantenimiento Industrial',
    },
    {
      name: 'Calidad y Mejora Continua',
      career: 'Ing. Industrial / Gestión Empresarial',
    },
    {
      name: 'Redes e Infraestructura de TI',
      career: 'Ing. en Redes y Ciberseguridad',
    },
  ];

  const createdAreas: Record<string, string> = {};

  for (const item of areasData) {
    const area = await prisma.departmentArea.upsert({
      where: { name: item.name },
      update: { career: item.career },
      create: { name: item.name, career: item.career },
    });
    createdAreas[item.name] = area.id;
    console.log(`✓ Área lista: ${area.name}`);
  }

  // 5. Asignar el practicante existente (Abdiel) al área de Desarrollo de Software si no tiene área
  const abdiel = await prisma.user.findFirst({
    where: { email: 'abdielmontesg@gmail.com' },
  });

  if (abdiel && !abdiel.area_id && createdAreas['Desarrollo de Software']) {
    await prisma.user.update({
      where: { id: abdiel.id },
      data: { area_id: createdAreas['Desarrollo de Software'] },
    });
    console.log(`✓ Practicante ${abdiel.full_name} asignado a "Desarrollo de Software".`);
  }

  // 6. Códigos de Invitación Disponibles para el Admin
  const invitationsToSeed = [
    {
      code: 'ITP-2026-DEV1',
      area_id: createdAreas['Desarrollo de Software'],
    },
    {
      code: 'ITP-2026-MNT1',
      area_id: createdAreas['Mantenimiento y Automatización Industrial'],
    },
    {
      code: 'ITP-2026-CAL1',
      area_id: createdAreas['Calidad y Mejora Continua'],
    },
    {
      code: 'ITP-2026-TI01',
      area_id: createdAreas['Redes e Infraestructura de TI'],
    },
    {
      code: 'ITP-2026-GEN1',
      area_id: null,
    },
  ];

  for (const inv of invitationsToSeed) {
    const exists = await prisma.invitationCode.findUnique({
      where: { code: inv.code },
    });

    if (!exists) {
      await prisma.invitationCode.create({
        data: {
          code: inv.code,
          area_id: inv.area_id,
          created_by_user_id: admin.id,
          status: InvitationStatus.DISPONIBLE,
        },
      });
      console.log(`✓ Código de invitación creado: ${inv.code}`);
    }
  }

  // 7. Solicitudes de Reportes (Creadas por el Administrador)
  const reportAssignments = [
    {
      title: 'Reporte Inicial y Plan de Trabajo',
      description: 'Subir cronograma de actividades inicial autorizado por el asesor empresarial y metas del proyecto de estadías.',
      period_type: PeriodType.SEMANAL,
      due_date: new Date('2026-11-03'),
      target_area_id: null,
      status: AssignmentStatus.ACTIVA,
    },
    {
      title: 'Reporte Quincenal de Actividades I',
      description: 'Documentar avances técnicos, tareas concluidas y bitácoras de horas acumuladas del primer periodo quincenal.',
      period_type: PeriodType.QUINCENAL,
      due_date: new Date('2026-11-15'),
      target_area_id: null,
      status: AssignmentStatus.ACTIVA,
    },
    {
      title: 'Reporte Mensual de Desempeño',
      description: 'Resumen mensual de cumplimiento de objetivos, competencias desarrolladas y firma de visto bueno de supervisor.',
      period_type: PeriodType.MENSUAL,
      due_date: new Date('2026-11-30'),
      target_area_id: null,
      status: AssignmentStatus.ACTIVA,
    },
    {
      title: 'Memoria Técnica y Reporte Final de Estadía',
      description: 'Entrega del informe final completo de estadías profesionales en formato PDF institucional para acreditación y liberación de horas.',
      period_type: PeriodType.FINAL,
      due_date: new Date('2026-12-18'),
      target_area_id: null,
      status: AssignmentStatus.ACTIVA,
    },
  ];

  for (const rep of reportAssignments) {
    const exists = await prisma.reportAssignment.findFirst({
      where: { title: rep.title },
    });

    if (!exists) {
      await prisma.reportAssignment.create({
        data: {
          title: rep.title,
          description: rep.description,
          period_type: rep.period_type,
          due_date: rep.due_date,
          target_area_id: rep.target_area_id,
          created_by_user_id: admin.id,
          status: rep.status,
        },
      });
      console.log(`✓ Solicitud de reporte creada: ${rep.title}`);
    }
  }

  console.log('--- Carga de datos administrativos completada exitosamente ---');
}

main()
  .catch((e) => {
    console.error('Error durante la carga:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

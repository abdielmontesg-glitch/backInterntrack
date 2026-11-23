# 🚀 InternTrack Pro - Backend API

Backend completo y modular construido con **Node.js**, **TypeScript**, **Hono.js**, **Prisma ORM**, **PostgreSQL**, **JWT** y **Zod**.

---

## 📦 Tecnologías

- **Runtime & Servidor**: Node.js & Hono.js (`@hono/node-server`)
- **Lenguaje**: TypeScript
- **Base de Datos & ORM**: PostgreSQL & Prisma ORM
- **Validación de Datos**: Zod
- **Autenticación**: JSON Web Tokens (JWT) & bcryptjs
- **Motor de Desarrollo**: TSX (TypeScript Execute & Watch)

---

## 🛠️ Instalación y Configuración

1. **Variables de Entorno**:
   Copia el archivo `.env.example` a `.env` y configura la conexión a PostgreSQL:
   ```env
   PORT=3000
   DATABASE_URL="postgresql://usuario:contraseña@localhost:5432/interntrack_db?schema=public"
   JWT_SECRET="tu-clave-secreta-jwt-super-segura"
   ```

2. **Creación de Tablas**:
   Puedes ejecutar directamente el script SQL ubicado en `prisma/schema.sql` en tu PostgreSQL (pgAdmin, psql, DBeaver) o usar Prisma:
   ```bash
   npm run prisma:generate
   npx prisma db push
   ```

3. **Iniciar en Desarrollo**:
   ```bash
   npm run dev
   ```

4. **Crear Administrador Inicial**:
   Haz una petición POST a:
   ```http
   POST http://localhost:3000/api/auth/seed-admin
   ```
   Credenciales creadas por defecto:
   - **Email**: `admin@interntrack.com`
   - **Password**: `admin123456`

---

## 📡 Catálogo Completo de Endpoints (CRUD)

### 1. 🔐 Autenticación (`/api/auth`)
| Método | Endpoint | Roles | Descripción |
|---|---|---|---|
| `POST` | `/api/auth/login` | Público | Iniciar sesión y obtener token JWT |
| `POST` | `/api/auth/register-practicante` | Público | Auto-registro de practicante con código de invitación |
| `POST` | `/api/auth/seed-admin` | Público | Crear admin inicial si no existe |
| `GET` | `/api/auth/me` | Autenticado | Perfil del usuario autenticado |

### 2. 👥 Usuarios (`/api/users`)
| Método | Endpoint | Roles | Descripción |
|---|---|---|---|
| `GET` | `/api/users` | Autenticado | Listar usuarios (filtros: `role`, `area_id`, `search`, `is_active`) |
| `GET` | `/api/users/:id` | Autenticado | Detalle de usuario por ID con conteo de asistencias y reportes |
| `GET` | `/api/users/:id/progress` | Autenticado | Cálculo de avance de estadía, horas acumuladas y estado |
| `POST` | `/api/users` | Admin | Crear usuario directamente |
| `PUT` | `/api/users/:id` | Admin / Propio | Modificar perfil o contraseña |
| `DELETE` | `/api/users/:id` | Admin | Desactivación (soft delete) o eliminación (`?permanent=true`) |

### 3. 🏢 Departamentos / Áreas (`/api/department-areas`)
| Método | Endpoint | Roles | Descripción |
|---|---|---|---|
| `GET` | `/api/department-areas` | Autenticado | Listar áreas con conteo de usuarios y reportes |
| `GET` | `/api/department-areas/:id` | Autenticado | Detalle del área con sus practicantes asociados |
| `POST` | `/api/department-areas` | Admin | Crear nueva área departamental |
| `PUT` | `/api/department-areas/:id` | Admin | Actualizar nombre y carrera del área |
| `DELETE` | `/api/department-areas/:id` | Admin | Eliminar área departamental |

### 4. ⚙️ Configuración Empresarial (`/api/company-settings`)
| Método | Endpoint | Roles | Descripción |
|---|---|---|---|
| `GET` | `/api/company-settings` | Autenticado | Obtener reglas de tolerancia, horarios, GPS y modo QR |
| `PUT` | `/api/company-settings` | Admin | Actualizar configuración y coordenadas GPS |
| `POST` | `/api/company-settings/refresh-qr` | Admin | Regenerar token de QR dinámico para recepción |

### 5. ⏱️ Asistencias y GPS (`/api/attendance`)
| Método | Endpoint | Roles | Descripción |
|---|---|---|---|
| `GET` | `/api/attendance` | Autenticado | Listar asistencias (filtros: `practicante_id`, `status`, `from_date`, `to_date`) |
| `GET` | `/api/attendance/today` | Practicante | Consultar si ya registró entrada o salida el día de hoy |
| `GET` | `/api/attendance/:id` | Autenticado | Detalle de un registro de asistencia |
| `POST` | `/api/attendance/check-in` | Practicante | Check-in con validación GPS (geocerca) y QR |
| `POST` | `/api/attendance/check-out` | Practicante | Check-out y cálculo automático de horas efectivas |
| `POST` | `/api/attendance/manual` | Admin | Registrar asistencia manual |
| `PUT` | `/api/attendance/:id` | Admin | Modificar horas, fechas o bitácora de asistencia |
| `PUT` | `/api/attendance/:id/review` | Admin | Revisar asistencia (`APROBADO`, `DESAPROBADO`) |
| `DELETE` | `/api/attendance/:id` | Admin | Eliminar registro de asistencia |

### 6. 📝 Justificantes (`/api/justifications`)
| Método | Endpoint | Roles | Descripción |
|---|---|---|---|
| `GET` | `/api/justifications` | Autenticado | Listar justificantes (filtros: `status`, `type`, `practicante_id`) |
| `GET` | `/api/justifications/:id` | Autenticado | Detalle de un justificante con registro de asistencia vinculado |
| `POST` | `/api/justifications` | Practicante | Solicitar justificante (`RETARDO` o `FALTA`) |
| `PUT` | `/api/justifications/:id` | Practicante | Editar justificante si aún se encuentra en estado `PENDIENTE` |
| `PUT` | `/api/justifications/:id/review` | Admin | Aprobar o Rechazar justificante |
| `DELETE` | `/api/justifications/:id` | Admin/Propio | Eliminar justificante |

### 7. 🎟️ Códigos de Invitación (`/api/invitation-codes`)
| Método | Endpoint | Roles | Descripción |
|---|---|---|---|
| `GET` | `/api/invitation-codes/validate/:code` | Público | Validar código de invitación antes del registro |
| `GET` | `/api/invitation-codes` | Admin | Listar códigos generados |
| `GET` | `/api/invitation-codes/:id` | Admin | Detalle de código de invitación |
| `POST` | `/api/invitation-codes` | Admin | Generar nuevo código para un departamento |
| `PUT` | `/api/invitation-codes/:id` | Admin | Actualizar estado (`DISPONIBLE`, `REVOCADO`, `USADO`) |
| `DELETE` | `/api/invitation-codes/:id` | Admin | Eliminar código de invitación |

### 8. 📋 Asignaciones de Reportes (`/api/report-assignments`)
| Método | Endpoint | Roles | Descripción |
|---|---|---|---|
| `GET` | `/api/report-assignments` | Autenticado | Listar asignaciones activas (filtradas por área del practicante) |
| `GET` | `/api/report-assignments/:id` | Autenticado | Detalle de la asignación y entregas de alumnos |
| `POST` | `/api/report-assignments` | Admin | Crear asignación con fecha límite y área objetivo |
| `PUT` | `/api/report-assignments/:id` | Admin | Modificar asignación |
| `DELETE` | `/api/report-assignments/:id` | Admin | Eliminar asignación |

### 9. 📤 Entregas de Reportes (`/api/reports`)
| Método | Endpoint | Roles | Descripción |
|---|---|---|---|
| `GET` | `/api/reports` | Autenticado | Listar reportes entregados |
| `GET` | `/api/reports/:id` | Autenticado | Detalle de una entrega con enlace al archivo |
| `POST` | `/api/reports` | Practicante | Subir reporte vinculado a una asignación |
| `PUT` | `/api/reports/:id` | Practicante | Modificar entrega mientras esté pendiente |
| `PUT` | `/api/reports/:id/review` | Admin | Calificar/Revisar entrega (`PENDIENTE`, `REVISADO`) |
| `DELETE` | `/api/reports/:id` | Admin/Propio | Eliminar entrega |

### 10. 📊 Dashboard y Progreso (`/api/dashboard`)
| Método | Endpoint | Roles | Descripción |
|---|---|---|---|
| `GET` | `/api/dashboard/stats` | Admin | Métricas globales (practicantes, asistencias hoy, pendientes) |
| `GET` | `/api/dashboard/progress` | Autenticado | Vista calculada de estadías y avance de horas (equiv. a `view_practicante_progress`) |

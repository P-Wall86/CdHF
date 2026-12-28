# AGENTS.md

## Objetivo del proyecto

Aplicación web interna de agenda para el Centro de Historia Familiar (CdHF) de la Estaca Posadas, en español. Permite reservar turnos del CdHF (presencial/online) y turnos itinerantes, con gestión de horarios/temporadas, bloqueo de fechas, cancelaciones con motivo, administración de viajes al templo vigentes y un historial de auditoría de solo lectura para administración.

## Stack y arquitectura actual

- **Frontend:** Vite + React 18 + TypeScript, Tailwind CSS 3, shadcn/ui (`src/components/ui/*`: button, card, input, label, select, textarea, tabs, badge, dialog) y `lucide-react`.
- **Backend:** Supabase (PostgreSQL, Auth, Row Level Security y Edge Functions).
- **Despliegue:** Vercel (variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY`).
- **Alias de rutas:** `@/` → `src/`.
- **Esquema y migraciones:** `supabase/schema.sql` (esquema base) y `supabase/migrations/` (migraciones incrementales idempotentes; aplicar en el SQL Editor de Supabase o con `supabase db push`).
- **Edge Function `quick-task`** (`supabase/functions/quick-task/index.ts`): única vía para crear usuarios. Requiere `SUPABASE_URL`, `SUPABASE_ANON_KEY` (o `SUPABASE_PUBLISHABLE_KEY`) y `SUPABASE_SERVICE_ROLE_KEY` como secrets del servidor. Verifica el JWT del solicitante, exige `profiles.role = 'admin'`, valida el rol solicitado contra `['admin', 'consultant', 'thf_leader']`, crea el usuario en Auth con `service_role`, guarda el perfil con ese rol y registra el evento `user.created` en `public.audit_logs` mediante `public.write_audit_log`. **No existe auto-registro** desde el cliente.
- **Sin persistencia local:** no usar `localStorage`/`sessionStorage` para datos de negocio ni autenticación; toda persistencia y auth pasa por Supabase (con RLS).
- **Inicio de sesión por usuario (sin correo visible):** `src/utils/auth.ts` define `toAuthEmail` (si no contiene `@`, agrega `@cdhf.local`; si contiene `@`, lo deja igual tras `trim().toLowerCase()`) y `displayUsername` (quita `@cdhf.local` para mostrar solo el usuario). El login y `quick-task` usan esta normalización, manteniendo compatibilidad con cuentas de correo real existentes.

## Roles y permisos

`public.profile_role` define tres roles (`admin`, `consultant`, `thf_leader`), almacenados en `public.profiles` y verificados por RLS:

| Capacidad | `admin` | `consultant` | `thf_leader` |
|---|---|---|---|
| Reservar turnos CdHF (presencial/online) y gestionarlos por teléfono | ✅ | ✅ | ✅ |
| Solicitar y consultar turnos itinerantes propios | ✅ | ✅ | ✅ |
| Aprobar / rechazar / cancelar turnos itinerantes y citas CdHF | ✅ | ❌ | ❌ |
| Cargar o editar horarios, temporadas, fechas bloqueadas y viajes al templo | ✅ | ❌ | ❌ |
| Crear usuarios (`quick-task`) | ✅ | ❌ | ❌ |
| Consultar `public.audit_logs` | ✅ | ❌ | ❌ |

- `consultant` y `thf_leader` tienen **los mismos permisos**: pueden solicitar turnos itinerantes pero **no pueden aprobarlos, rechazarlos ni cancelarlos**, ni gestionar cuentas u horarios. La función SQL `public.can_request_itinerant()` y el hook `useAuth().canRequestItinerant` reflejan esta regla.
- **Navegación según rol (`App.tsx`):** las pestañas principales son «Solicitar cita» (`RequestForm`, exclusivamente CdHF con subpestañas «Solicitar CdHF» y «Gestionar mi cita»), «Itinerantes» (visible para `admin`, `consultant` y `thf_leader` —`canRequestItinerant`— con insignia contadora; monta `ItinerantPanel`, que incluye en línea la disponibilidad de sábados «No disponible» y el formulario de solicitud itinerante mediante `ItinerantRequestForm`, además del listado con todas las filas devueltas por RLS sin filtrar en el cliente por `user_id` ni estado) y «Administración» (`admin` ve `AdminPanel` con creación de usuarios, horarios y pestaña «Historial»; sin sesión se muestra `AdminLogin`). `consultant` y `thf_leader` aterrizan en «Itinerantes» al iniciar sesión. `useAuth` se instancia una sola vez en `App.tsx` y se pasa a `useItinerantAppointments` para evitar estados de perfil desincronizados. La aprobación y cancelación siguen siendo exclusivas de `admin` (verificado en cliente, en `AdminPanel` y por RLS).
- Los 2 admins se identifican por `profiles.role = 'admin'` en base de datos (`public.is_admin()`), nunca por contraseñas en el cliente.
- El usuario general sin login reserva y gestiona sus citas CdHF mediante búsqueda por teléfono y RPCs `SECURITY DEFINER`, sin abrir SELECT/UPDATE público sobre `cdhf_appointments`.
- La aprobación y cancelación de turnos itinerantes, la gestión de horarios/bloqueos y la creación de usuarios son exclusivas de `admin`. Las cancelaciones conservan el registro y exigen `cancellation_reason`.
- **RLS de lectura por unidad:** la política `"Authorized roles can read unit itinerant appointments"` (`SELECT` para `authenticated` con `can_request_itinerant()`) permite leer los turnos propios (`user_id = auth.uid()`) y los de la misma unidad comparando `lower(btrim(itinerant_appointments.unit)) = lower(btrim(p.unit))` con `public.profiles` (ambos no vacíos). Sincronizada en `supabase/schema.sql` y `supabase/migrations/20261228000001_itinerant_exclusivity_and_unit_rls.sql`. No existen políticas `UPDATE`/`DELETE` para no-admins.

## Exclusividad de turnos itinerantes por día

- **Un solo turno itinerante activo por fecha:** índice único parcial `itinerant_appointments_active_date_unique` en `itinerant_appointments (date)` con `where status::text not in ('cancelled', 'rejected')`. Los turnos cancelados/rechazados conservan su fila pero liberan la fecha.
- **Fechas ocupadas en cliente:** la RPC `SECURITY DEFINER` `public.get_taken_itinerant_dates(p_from, p_to)` (ejecutable solo por `authenticated`) devuelve únicamente fechas activas, sin datos personales. `useItinerantAppointments.fetchTakenItinerantDates` la consume (con fallback a consulta directa si falta la RPC).
- **UI y envío:** `ItinerantRequestForm` (montado únicamente dentro de `ItinerantPanel` en la pestaña principal «Itinerantes») muestra los próximos sábados y el selector de fecha, marca y deshabilita las fechas ocupadas, vuelve a verificar disponibilidad en vivo antes de enviar (usando `useItinerantAppointments.fetchTakenItinerantDates` como única fuente) y traduce violaciones `23505` del índice único a mensajes claros en español.

## Horarios y temporadas

| Turno | Días | Verano | Invierno |
|---|---|---|---|
| CdHF | Miércoles | 10:00–11:30 (todo el año) | 10:00–11:30 (todo el año) |
| CdHF | Jueves y viernes | 17:00–20:00 (reapertura 7 de enero) | 16:00–19:00 |
| Itinerante | Sábados (y excepcionalmente domingos) | 17:00–19:00 | 16:00–18:00 |

Los horarios, temporadas, excepciones y fechas bloqueadas se almacenan y configuran en Supabase (`schedule_configs`, `blocked_dates`), no como constantes rígidas en el cliente.

## Datos por tipo de turno

- **CdHF:** nombre, teléfono, cuenta LDS (sí/no), llamamiento, cantidad de personas, modalidad (presencial/online).
- **Itinerante:** nombre, llamamiento (HF o consultor), unidad, teléfono.

## Requisitos adicionales obligatorios

- Mostrar los **viajes al templo vigentes** en la app (`temple_trips`, gestionados por administración).
- Guardar y mostrar el **motivo de cancelación** cuando un turno se cancela; los turnos cancelados conservan su registro con motivo.

## Historial de auditoría (`public.audit_logs`)

- Columnas: `id`, `actor_user_id`, `actor_email`, `actor_full_name`, `actor_role`, `action`, `target_entity`, `target_id`, `details (jsonb)` y `created_at`.
- **RLS de solo lectura para administración:** única política `SELECT` con `public.is_admin()`. No hay políticas de `INSERT`, `UPDATE` ni `DELETE` para roles cliente; se revocan todos los permisos de cliente y solo se otorga `SELECT` a `authenticated`.
- **Append-only estricto:** triggers `BEFORE UPDATE OR DELETE` bloquean cualquier modificación o eliminación incluso para roles privilegiados en runtime.
- **Identidad del actor infalsificable:** los writes se realizan server-side vía `public.write_audit_log` (`SECURITY DEFINER`, ejecutable solo por `service_role` y triggers), que resuelve `actor_email`, `actor_full_name` y `actor_role` desde `public.profiles`. Ningún cliente puede enviar la identidad del actor.
- **Eventos registrados:** creación de usuarios en `quick-task`; creación, aprobación, cancelación y cambios de estado de citas CdHF y turnos itinerantes; altas, ediciones y bajas de horarios, fechas bloqueadas y viajes al templo.
- **Interfaz:** pestaña «Historial» de solo lectura dentro de `AdminPanel`, protegida por el chequeo `isAdmin` (no se renderiza para otros roles), con `useAuditLogs` y `AuditHistory` en estética emerald/teal/slate y textos en español.

## Convenciones

- TypeScript + componentes funcionales de React; componentes en `src/components/`, hooks en `src/hooks/`, tipos en `src/types/`, utilidades en `src/utils/`.
- UI y mensajes en español.
- Fechas en `YYYY-MM-DD` en base de datos y `<input type="date">` (meses en `YYYY-MM`); helpers `currentMonthKey`, `monthKeyFromDate` y `monthLabel` (`src/utils/dates.ts`).
- En la UI las fechas de turnos se muestran como `DD-MM-YYYY` mediante `formatDateDMY` (`src/utils/dates.ts`) sin desfase de zona horaria. Las tarjetas de pedido/turnos itinerantes no muestran teléfono ni etiqueta de día de la semana.
- Mantener la estética emerald/teal/slate (gradientes, cards `rounded-2xl`, encabezados `font-serif`) e iconos `lucide-react`.

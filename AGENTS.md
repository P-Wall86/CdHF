# AGENTS.md

## Objetivo del proyecto

Aplicación web interna de agenda para el Centro de Historia Familiar (CdHF) de la Estaca Posadas, en español. Permite reservar turnos del CdHF (presencial/online) y turnos itinerantes, con gestión de horarios/temporadas, bloqueo de fechas, cancelaciones con motivo y administración de viajes al templo vigentes.

## Stack objetivo

- **React + Vite + TypeScript**
- **Tailwind CSS**
- **shadcn/ui** (`src/components/ui/*`: button, card, input, label, select, textarea, tabs, badge, dialog, etc.)
- **lucide-react** para iconos
- **Supabase** como backend: PostgreSQL, Auth y Row Level Security (RLS)
- Alias de rutas `@/` → `src/`

## Estado actual del repo (pre-app)

El repo solo contiene `src/` (un commit `pre-app model`): no hay `package.json`, configuración de Vite/TS, `index.html`, CSS/Tailwind ni los primitivos de `src/components/ui/*`. Esa pre-app es **solo una referencia visual/de layout** para la estética, componentes y estructura de pantallas.

**No conservar de la pre-app:**
- Persistencia en `localStorage` (`fs-agenda-posadas`, `fs-agenda-posadas-archive`).
- Autenticación local con contraseña hardcodeada en `useAdminAuth.ts` / sesión en `localStorage`/`sessionStorage`.
- El modelo de un único admin sin roles ni RLS.

**Sí conservar de la pre-app:**
- Estética emerald/teal/slate (gradientes, cards `rounded-2xl`, encabezados `font-serif`).
- Todo el texto de la interfaz en español.
- Iconos `lucide-react`.
- Helpers de fecha/mes de `src/hooks/useAppointments.ts`: `currentMonthKey`, `monthKeyFromDate`, `monthLabel` (formato `YYYY-MM`, etiquetas tipo "Enero 2026").

## Roles y permisos

1. **Usuario general (sin login)**
   - Reserva turnos del CdHF, presenciales u online.
   - Puede consultar, modificar o cancelar su propio turno mediante un código o link de gestión (sin cuenta).
2. **Líder T&HF (con login/registro en Supabase Auth)**
   - Solicita turnos itinerantes.
   - **No puede cancelar** turnos itinerantes.
3. **Administración (2 cuentas admin)**
   - Vista mensual de turnos.
   - Carga manual de turnos.
   - Editar horarios y temporadas.
   - Bloquear fechas.
   - Cancelar turnos indicando **motivo de cancelación**.
   - Administrar viajes al templo vigentes.

El acceso debe implementarse con Supabase Auth + políticas RLS por rol; los 2 admins se identifican por rol/lista en base de datos, no por contraseña cliente.

## Horarios y temporadas

| Turno | Días | Verano | Invierno |
|---|---|---|---|
| CdHF | Miércoles | 10:00–11:30 (todo el año) | 10:00–11:30 (todo el año) |
| CdHF | Jueves y viernes | 17:00–20:00 (reapertura 7 de enero) | 16:00–19:00 |
| Itinerante | Sábados (y excepcionalmente domingos) | 17:00–19:00 | 16:00–18:00 |

Los horarios, temporadas, excepciones y fechas bloqueadas deben ser configurables/almacenables en Supabase, no constantes rígidas en el cliente.

## Datos por tipo de turno

- **CdHF:** nombre, teléfono, cuenta LDS (sí/no), llamamiento, cantidad de personas, modalidad (presencial/online).
- **Itinerante:** nombre, llamamiento (HF o consultor), unidad, teléfono.

## Requisitos adicionales obligatorios

- Mostrar los **viajes al templo vigentes** en la app (gestionados por administración).
- Guardar y mostrar el **motivo de cancelación** cuando un turno se cancela (por administración u otros roles habilitados).
- Turnos cancelados deben conservar su registro con motivo; el modelo de datos y RLS deben reflejarlo.

## Convenciones

- TypeScript + componentes funcionales de React; componentes en `src/components/`, hooks en `src/hooks/`, tipos en `src/types/`.
- UI y mensajes en español.
- Fechas en `YYYY-MM-DD`, meses en `YYYY-MM`.
- No usar `localStorage`/`sessionStorage` para datos de negocio ni autenticación; toda persistencia y auth pasa por Supabase (con RLS).
- Mantener la estética emerald/teal/slate y los helpers de fecha/mes existentes.

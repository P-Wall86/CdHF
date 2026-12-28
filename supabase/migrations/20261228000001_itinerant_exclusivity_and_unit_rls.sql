-- Itinerant same-day exclusivity, unit-based SELECT RLS, and audit-log hardening.
-- Idempotent: safe to run multiple times in the Supabase SQL Editor.

-- ============================================================================
-- 1. Ensure public.profiles.unit exists
-- ============================================================================

alter table public.profiles add column if not exists unit text;

-- ============================================================================
-- 2. Itinerant same-day exclusivity (partial unique index on active dates)
--    Cancelled/rejected rows are excluded so their date can be booked again.
--    Note: if legacy data already contains two active appointments on the same
--    date, cancel or reschedule the duplicates before running this script.
-- ============================================================================

create unique index if not exists itinerant_appointments_active_date_unique
  on public.itinerant_appointments (date)
  where (status::text not in ('cancelled', 'rejected'));

-- Returns only the dates of active itinerant appointments (never personal data),
-- so any signed-in requester can mark taken dates as unavailable in the UI even
-- when RLS only lets them read their own / their unit's appointment details.
create or replace function public.get_taken_itinerant_dates(
  p_from date default null,
  p_to date default null
)
returns setof date
language sql
stable
security definer
set search_path = public
as $$
  select distinct a.date
  from public.itinerant_appointments a
  where a.status::text not in ('cancelled', 'rejected')
    and (p_from is null or a.date >= p_from)
    and (p_to is null or a.date <= p_to)
  order by a.date;
$$;

revoke all on function public.get_taken_itinerant_dates(date, date)
  from public, anon;
grant execute on function public.get_taken_itinerant_dates(date, date)
  to authenticated;

-- ============================================================================
-- 3. Unit-based itinerant SELECT RLS (profiles.unit matched case-insensitively)
--    Approval / update / cancellation remain admin-only: no non-admin UPDATE or
--    DELETE policies exist on itinerant_appointments.
-- ============================================================================

drop policy if exists "THF leaders can create own itinerant appointments"
  on public.itinerant_appointments;
drop policy if exists "Authorized roles can create own itinerant appointments"
  on public.itinerant_appointments;
create policy "Authorized roles can create own itinerant appointments"
  on public.itinerant_appointments
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and public.can_request_itinerant()
    and status = 'pending'
  );

drop policy if exists "THF leaders can read own itinerant appointments"
  on public.itinerant_appointments;
drop policy if exists "Authorized roles can read own itinerant appointments"
  on public.itinerant_appointments;
drop policy if exists "Authorized roles can read unit itinerant appointments"
  on public.itinerant_appointments;
create policy "Authorized roles can read unit itinerant appointments"
  on public.itinerant_appointments
  for select
  to authenticated
  using (
    public.can_request_itinerant()
    and (
      user_id = auth.uid()
      or (
        nullif(btrim(itinerant_appointments.unit), '') is not null
        and exists (
          select 1
          from public.profiles p
          where p.id = auth.uid()
            and nullif(btrim(p.unit), '') is not null
            and lower(btrim(p.unit)) =
                lower(btrim(itinerant_appointments.unit))
        )
      )
    )
  );

drop policy if exists "Admins have full access to itinerant appointments"
  on public.itinerant_appointments;
create policy "Admins have full access to itinerant appointments"
  on public.itinerant_appointments
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ============================================================================
-- 4. audit_logs stays strictly admin-readable and append-only
--    (SELECT only for admins; no INSERT/UPDATE/DELETE policies for client roles;
--    BEFORE UPDATE/DELETE triggers block mutations for all roles)
-- ============================================================================

alter table public.audit_logs enable row level security;

drop policy if exists "Admins can read audit logs" on public.audit_logs;
create policy "Admins can read audit logs"
  on public.audit_logs
  for select
  to authenticated
  using (public.is_admin());

revoke all on public.audit_logs from anon, authenticated;
grant select on public.audit_logs to authenticated;

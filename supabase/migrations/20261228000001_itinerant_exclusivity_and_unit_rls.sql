-- Itinerant same-day exclusivity, unit-based SELECT RLS, role matrix alignment
-- (itinerant + CdHF) and audit-log hardening.
--
-- Self-contained and idempotent: safe to paste and run multiple times in the
-- Supabase SQL Editor even if a previous attempt failed partway through.
--
-- Fixes:
--   * 42P17 on itinerant_appointments_active_date_unique: enum_out (status::text)
--     is STABLE, not IMMUTABLE. The index predicate now uses enum_ne directly
--     (status <> 'cancelled'::public.appointment_status), which IS immutable.
--   * get_taken_itinerant_dates: drops stale 0-arg overloads so there is a single
--     function (p_from date default null, p_to date default null) with
--     status::text casts (never coalesce(status, '') on the enum).
--   * can_request_itinerant() now matches useAuth.canRequestItinerant:
--     admin, consultant and thf_leader can all request itinerants.
--   * Explicit itinerant role matrix in RLS:
--       - admin (public.is_admin()): full access (request, approve, reject/cancel,
--         edit, read all rows).
--       - consultant / thf_leader: SELECT own rows (user_id = auth.uid()) plus
--         rows of their unit (lower(btrim(profiles.unit)) =
--         lower(btrim(itinerant_appointments.unit))), and INSERT own rows with
--         user_id = auth.uid(), status = 'pending' and can_request_itinerant().
--       - No non-admin UPDATE or DELETE policies on itinerant_appointments.
--   * CdHF RLS: public INSERT only with status = 'pending' (phone management via
--     SECURITY DEFINER RPCs); admin-only SELECT/UPDATE via is_admin().
--
-- Explicit decision on consultant / thf_leader submissions:
--   They CAN submit new itinerant requests (always status = 'pending' and
--   user_id = auth.uid()), matching public.can_request_itinerant(), the RLS
--   INSERT policy below and the UI guards in ItinerantRequestForm. They cannot
--   approve, reject, edit or cancel any request.

begin;

-- ============================================================================
-- 1. Role enum label, profiles.unit, profile helpers and missing profile rows
-- ============================================================================

-- Uses role::text comparisons below so the new enum label is never referenced
-- as an enum literal inside this transaction (avoids 55P04).
alter type public.profile_role add value if not exists 'consultant';

alter table public.profiles add column if not exists unit text;
alter table public.profiles
  add column if not exists full_name text;
alter table public.profiles
  add column if not exists role public.profile_role not null default 'thf_leader';
alter table public.profiles
  alter column role set default 'thf_leader'::public.profile_role;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, unit, role)
  values (
    new.id,
    coalesce(new.email, ''),
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'unit',
    'thf_leader'::public.profile_role
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profile rows for auth users created before the trigger existed
-- (keeps their existing role if a profile row already exists).
insert into public.profiles (id, email, full_name, unit, role)
select
  u.id,
  coalesce(u.email, ''),
  u.raw_user_meta_data ->> 'full_name',
  u.raw_user_meta_data ->> 'unit',
  'thf_leader'::public.profile_role
from auth.users u
where not exists (
  select 1 from public.profiles p where p.id = u.id
)
on conflict (id) do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role::text = 'admin'
  );
$$;

create or replace function public.can_request_itinerant()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role::text in ('admin', 'consultant', 'thf_leader')
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

revoke all on function public.can_request_itinerant() from public, anon;
grant execute on function public.can_request_itinerant() to authenticated, service_role;

-- ============================================================================
-- 2. Taken itinerant dates RPC (single signature, no stale overloads)
--    security definer bypasses per-unit SELECT RLS so "No disponible" cards show
--    every occupied date across all units without exposing personal data.
-- ============================================================================

drop function if exists public.get_taken_itinerant_dates();
drop function if exists public.get_taken_itinerant_dates(date, date);

create function public.get_taken_itinerant_dates(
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
  to authenticated, service_role;

-- ============================================================================
-- 3. Itinerant same-day exclusivity (IMMUTABLE partial unique index)
--    Cancelled (and future rejected) rows are excluded so their date is free.
-- ============================================================================

-- Ensure audit table, append-only guards and helper functions exist before any
-- data-changing statement so audit triggers never fail mid-migration.
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_email text,
  actor_full_name text,
  actor_role public.profile_role,
  action text not null check (char_length(trim(action)) > 0),
  target_entity text not null check (char_length(trim(target_entity)) > 0),
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_at_idx
  on public.audit_logs (created_at desc);
create index if not exists audit_logs_actor_user_id_idx
  on public.audit_logs (actor_user_id, created_at desc);
create index if not exists audit_logs_target_idx
  on public.audit_logs (target_entity, target_id);

create or replace function public.prevent_audit_logs_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'El historial de auditoría es de solo lectura.'
    using errcode = '42501';
end;
$$;

drop trigger if exists audit_logs_no_update on public.audit_logs;
create trigger audit_logs_no_update
  before update on public.audit_logs
  for each row execute function public.prevent_audit_logs_mutation();

drop trigger if exists audit_logs_no_delete on public.audit_logs;
create trigger audit_logs_no_delete
  before delete on public.audit_logs
  for each row execute function public.prevent_audit_logs_mutation();

create or replace function public.write_audit_log(
  p_actor_user_id uuid,
  p_action text,
  p_target_entity text,
  p_target_id uuid,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_full_name text;
  v_role public.profile_role;
begin
  if p_actor_user_id is not null then
    select email, full_name, role
      into v_email, v_full_name, v_role
      from public.profiles
      where id = p_actor_user_id;

    if not found then
      v_email := auth.jwt() ->> 'email';
    end if;
  else
    v_email := auth.jwt() ->> 'email';
  end if;

  insert into public.audit_logs (
    actor_user_id,
    actor_email,
    actor_full_name,
    actor_role,
    action,
    target_entity,
    target_id,
    details
  ) values (
    p_actor_user_id,
    v_email,
    v_full_name,
    v_role,
    p_action,
    p_target_entity,
    p_target_id,
    coalesce(p_details, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.write_audit_log(uuid, text, text, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.write_audit_log(uuid, text, text, uuid, jsonb)
  to service_role;

create or replace function public.log_appointment_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entity text := tg_table_name;
  v_action text;
  v_details jsonb;
begin
  if tg_op = 'INSERT' then
    v_action := v_entity || '.created';
    v_details := jsonb_build_object(
      'date', new.date,
      'time', new.time,
      'status', new.status
    );
  elsif tg_op = 'UPDATE'
    and (
      old.status is distinct from new.status
      or old.cancellation_reason is distinct from new.cancellation_reason
    )
  then
    if new.status = 'confirmed' then
      v_action := v_entity || '.approved';
    elsif new.status = 'cancelled' then
      v_action := v_entity || '.cancelled';
    else
      v_action := v_entity || '.status_changed';
    end if;

    v_details := jsonb_build_object(
      'date', new.date,
      'time', new.time,
      'status_before', old.status,
      'status_after', new.status,
      'cancellation_reason', new.cancellation_reason
    );
  else
    return null;
  end if;

  perform public.write_audit_log(
    auth.uid(),
    v_action,
    v_entity,
    new.id,
    v_details
  );

  return null;
end;
$$;

drop trigger if exists audit_itinerant_appointments on public.itinerant_appointments;
create trigger audit_itinerant_appointments
  after insert or update on public.itinerant_appointments
  for each row execute function public.log_appointment_audit();

-- If the previous index attempt failed with 42P17, live data may already have
-- duplicate active appointments on the same date. Keep the confirmed (or first
-- created) one and cancel extras preserving their row and recording a reason,
-- so the unique index always builds cleanly and cancelled dates are freed.
with ranked as (
  select
    id,
    row_number() over (
      partition by date
      order by
        case when status::text = 'confirmed' then 0 else 1 end,
        created_at asc,
        id asc
    ) as rn
  from public.itinerant_appointments
  where status::text not in ('cancelled', 'rejected')
)
update public.itinerant_appointments as a
   set status = 'cancelled'::public.appointment_status,
       cancellation_reason = case
         when nullif(btrim(coalesce(a.cancellation_reason, '')), '') is not null
           then a.cancellation_reason
         else 'Cancelado automáticamente por duplicidad de fecha al activar la regla de un turno itinerante por día.'
       end
  from ranked r
 where a.id = r.id
   and r.rn > 1;

drop index if exists public.itinerant_appointments_active_date_unique;

create unique index itinerant_appointments_active_date_unique
  on public.itinerant_appointments (date)
  where (status <> 'cancelled'::public.appointment_status);

-- ============================================================================
-- 4. Canonical RLS policies (removes stale/conflicting leftover policies)
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.itinerant_appointments enable row level security;
alter table public.cdhf_appointments enable row level security;
alter table public.audit_logs enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'profiles',
        'itinerant_appointments',
        'cdhf_appointments'
      )
  loop
    execute format(
      'drop policy if exists %I on %I.%I',
      pol.policyname,
      pol.schemaname,
      pol.tablename
    );
  end loop;
end;
$$;

-- profiles: own row + admin full access (no recursive policies) ---------------

create policy "Users can read own profile"
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid());

create policy "Admins have full access to profiles"
  on public.profiles
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- itinerant_appointments: role matrix -----------------------------------------

-- consultant / thf_leader submit ONLY their own pending requests; admin also
-- passes can_request_itinerant() and additionally has full access below.
create policy "Authorized roles can create own itinerant appointments"
  on public.itinerant_appointments
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and public.can_request_itinerant()
    and status = 'pending'::public.appointment_status
  );

-- Unit-scoped SELECT: own rows or rows whose unit matches profiles.unit
-- case-insensitively and ignoring surrounding whitespace (non-empty units).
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

-- Admin-only full access: approval, rejection/cancellation and edits. There
-- are deliberately NO non-admin UPDATE or DELETE policies on this table.
create policy "Admins have full access to itinerant appointments"
  on public.itinerant_appointments
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- cdhf_appointments: public create (pending) + phone RPCs; admin manages --------

create policy "Public can create cdhf appointments"
  on public.cdhf_appointments
  for insert
  to anon, authenticated
  with check (status = 'pending'::public.appointment_status);

create policy "Admins have full access to cdhf appointments"
  on public.cdhf_appointments
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- audit_logs: admin read-only; writes only from server-side triggers/service --

drop policy if exists "Admins can read audit logs" on public.audit_logs;
create policy "Admins can read audit logs"
  on public.audit_logs
  for select
  to authenticated
  using (public.is_admin());

-- ============================================================================
-- 5. Table privileges (RLS still governs every row and operation)
-- ============================================================================

revoke all on public.profiles from public, anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;

revoke all on public.itinerant_appointments from public, anon, authenticated;
grant select, insert, update on public.itinerant_appointments to authenticated;
grant all on public.itinerant_appointments to service_role;

revoke all on public.cdhf_appointments from public, anon, authenticated;
grant insert on public.cdhf_appointments to anon;
grant select, insert, update on public.cdhf_appointments to authenticated;
grant all on public.cdhf_appointments to service_role;

revoke all on public.audit_logs from public, anon, authenticated;
grant select on public.audit_logs to authenticated;
grant select, insert on public.audit_logs to service_role;

-- Keep public CdHF phone RPCs executable by anon/authenticated.
do $$
begin
  if to_regprocedure('public.create_cdhf_appointment(date,time,public.modality_type,text,text,boolean,text,integer)') is not null then
    execute 'revoke all on function public.create_cdhf_appointment(date, time, public.modality_type, text, text, boolean, text, integer) from public';
    execute 'grant execute on function public.create_cdhf_appointment(date, time, public.modality_type, text, text, boolean, text, integer) to anon, authenticated, service_role';
  end if;
  if to_regprocedure('public.get_cdhf_appointments_by_phone(text)') is not null then
    execute 'revoke all on function public.get_cdhf_appointments_by_phone(text) from public';
    execute 'grant execute on function public.get_cdhf_appointments_by_phone(text) to anon, authenticated, service_role';
  end if;
  if to_regprocedure('public.update_cdhf_appointment_by_id(uuid,text,date,time,public.modality_type,text,text,boolean,text,integer)') is not null then
    execute 'revoke all on function public.update_cdhf_appointment_by_id(uuid, text, date, time, public.modality_type, text, text, boolean, text, integer) from public';
    execute 'grant execute on function public.update_cdhf_appointment_by_id(uuid, text, date, time, public.modality_type, text, text, boolean, text, integer) to anon, authenticated, service_role';
  end if;
  if to_regprocedure('public.cancel_cdhf_appointment_by_id(uuid,text,text)') is not null then
    execute 'revoke all on function public.cancel_cdhf_appointment_by_id(uuid, text, text) from public';
    execute 'grant execute on function public.cancel_cdhf_appointment_by_id(uuid, text, text) to anon, authenticated, service_role';
  end if;
end;
$$;

commit;

-- Refresh PostgREST schema cache so RPC and RLS changes take effect immediately.
notify pgrst, 'reload schema';

-- CdHF Appointment Scheduling System - Supabase schema
-- Run in the Supabase SQL editor or with `supabase db push`.

-- ============================================================================
-- Enums
-- ============================================================================

do $$
begin
  create type public.profile_role as enum ('admin', 'consultant', 'thf_leader');
exception
  when duplicate_object then null;
end $$;

alter type public.profile_role add value if not exists 'consultant';

do $$
begin
  create type public.season_type as enum ('summer', 'winter', 'all_year');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.appointment_kind as enum ('cdhf', 'itinerant');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.blocked_scope as enum ('cdhf', 'itinerant', 'both');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.modality_type as enum ('in_person', 'online');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.appointment_status as enum ('pending', 'confirmed', 'cancelled');
exception
  when duplicate_object then null;
end $$;

-- ============================================================================
-- Helper functions
-- ============================================================================

create or replace function public.generate_management_code()
returns text
language sql
volatile
as $$
  select upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
$$;

-- ============================================================================
-- Tables
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  unit text,
  role public.profile_role not null default 'thf_leader',
  created_at timestamptz not null default now()
);

create table if not exists public.schedule_configs (
  id uuid primary key default gen_random_uuid(),
  -- 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  day_of_week smallint not null check (day_of_week between 0 and 6),
  season public.season_type not null,
  appointment_type public.appointment_kind not null,
  start_time time not null,
  end_time time not null,
  host_name text,
  is_active boolean not null default true,
  constraint schedule_configs_unique_slot unique (day_of_week, season, appointment_type, start_time),
  constraint schedule_configs_time_order check (end_time > start_time)
);

create table if not exists public.blocked_dates (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  scope public.blocked_scope not null default 'both',
  reason text
);

create table if not exists public.cdhf_appointments (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  time time not null,
  modality public.modality_type not null,
  full_name text not null,
  phone text not null,
  has_lds_account boolean not null default false,
  calling text not null,
  people_count integer not null default 1 check (people_count >= 1),
  status public.appointment_status not null default 'pending',
  management_code text not null unique default public.generate_management_code(),
  cancellation_reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.itinerant_appointments (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  time time not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null,
  calling text not null,
  unit text not null,
  phone text not null,
  status public.appointment_status not null default 'pending',
  cancellation_reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.temple_trips (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  date date not null,
  time_range text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Append-only audit log: only admins can SELECT; writes come from server-side
-- triggers and the quick-task Edge Function via public.write_audit_log.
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

create index if not exists cdhf_appointments_date_idx on public.cdhf_appointments (date);
create index if not exists cdhf_appointments_management_code_idx on public.cdhf_appointments (management_code);
create index if not exists itinerant_appointments_date_idx on public.itinerant_appointments (date);
create index if not exists itinerant_appointments_user_id_idx on public.itinerant_appointments (user_id);
-- Itinerant same-day exclusivity: at most one active (non-cancelled) appointment per date.
-- Predicate uses enum comparison (IMMUTABLE); status::text is STABLE and fails 42P17.
drop index if exists public.itinerant_appointments_active_date_unique;
create unique index itinerant_appointments_active_date_unique
  on public.itinerant_appointments (date)
  where (status <> 'cancelled'::public.appointment_status);
create index if not exists blocked_dates_date_idx on public.blocked_dates (date);
create index if not exists temple_trips_date_idx on public.temple_trips (date);
create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_actor_user_id_idx on public.audit_logs (actor_user_id, created_at desc);
create index if not exists audit_logs_target_idx on public.audit_logs (target_entity, target_id);

-- Auto-create a profile row (as thf_leader) when a user signs up.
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

-- ============================================================================
-- Role helper functions (defined after tables, used by RLS policies)
-- ============================================================================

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

create or replace function public.is_thf_leader()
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
      and role = 'thf_leader'
  );
$$;

-- admin, consultant and thf_leader share itinerant-request permission.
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

-- Returns only dates of active itinerant appointments (no personal data) so the
-- UI can disable taken dates regardless of per-row unit RLS on the table.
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

-- ============================================================================
-- Audit log: append-only helpers and triggers
-- ============================================================================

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

-- Server-side writer: actor identity is resolved from public.profiles, never
-- from client-supplied fields. Only service_role and SECURITY DEFINER triggers
-- may execute it.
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

drop trigger if exists audit_cdhf_appointments on public.cdhf_appointments;
create trigger audit_cdhf_appointments
  after insert or update on public.cdhf_appointments
  for each row execute function public.log_appointment_audit();

drop trigger if exists audit_itinerant_appointments
  on public.itinerant_appointments;
create trigger audit_itinerant_appointments
  after insert or update on public.itinerant_appointments
  for each row execute function public.log_appointment_audit();

create or replace function public.log_admin_config_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_action text;
  v_target_id uuid;
  v_details jsonb;
begin
  if tg_op = 'INSERT' then
    v_action := tg_table_name || '.created';
    v_target_id := new.id;
    v_details := to_jsonb(new);
  elsif tg_op = 'UPDATE' then
    v_action := tg_table_name || '.updated';
    v_target_id := new.id;
    v_details := jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new));
  else
    v_action := tg_table_name || '.deleted';
    v_target_id := old.id;
    v_details := to_jsonb(old);
  end if;

  perform public.write_audit_log(
    auth.uid(),
    v_action,
    tg_table_name,
    v_target_id,
    v_details
  );

  return null;
end;
$$;

drop trigger if exists audit_schedule_configs on public.schedule_configs;
create trigger audit_schedule_configs
  after insert or update or delete on public.schedule_configs
  for each row execute function public.log_admin_config_audit();

drop trigger if exists audit_blocked_dates on public.blocked_dates;
create trigger audit_blocked_dates
  after insert or update or delete on public.blocked_dates
  for each row execute function public.log_admin_config_audit();

drop trigger if exists audit_temple_trips on public.temple_trips;
create trigger audit_temple_trips
  after insert or update or delete on public.temple_trips
  for each row execute function public.log_admin_config_audit();

-- ============================================================================
-- Public CdHF appointment RPCs (SECURITY DEFINER)
-- Public users manage their own appointments through their registered phone
-- number without opening public SELECT/UPDATE policies on cdhf_appointments.
-- ============================================================================

create or replace function public.create_cdhf_appointment(
  p_date date,
  p_time time,
  p_modality public.modality_type,
  p_full_name text,
  p_phone text,
  p_has_lds_account boolean default false,
  p_calling text default '',
  p_people_count integer default 1
)
returns public.cdhf_appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  created_row public.cdhf_appointments;
begin
  insert into public.cdhf_appointments (
    date,
    time,
    modality,
    full_name,
    phone,
    has_lds_account,
    calling,
    people_count,
    status
  )
  values (
    p_date,
    p_time,
    p_modality,
    p_full_name,
    p_phone,
    coalesce(p_has_lds_account, false),
    p_calling,
    coalesce(p_people_count, 1),
    'pending'
  )
  returning * into created_row;

  return created_row;
end;
$$;

drop function if exists public.get_cdhf_appointment_by_code(text);
drop function if exists public.update_cdhf_appointment_by_code(text, date, time, public.modality_type, text, text, boolean, text, integer);
drop function if exists public.cancel_cdhf_appointment_by_code(text, text);

create or replace function public.get_cdhf_appointments_by_phone(
  p_phone text
)
returns setof public.cdhf_appointments
language sql
stable
security definer
set search_path = public
as $$
  select *
  from public.cdhf_appointments
  where regexp_replace(trim(coalesce(p_phone, '')), '[^0-9]', '', 'g') <> ''
    and regexp_replace(phone, '[^0-9]', '', 'g') =
      regexp_replace(trim(p_phone), '[^0-9]', '', 'g')
  order by date asc, time asc, created_at asc;
$$;

create or replace function public.update_cdhf_appointment_by_id(
  p_id uuid,
  p_phone text,
  p_date date default null,
  p_time time default null,
  p_modality public.modality_type default null,
  p_full_name text default null,
  p_new_phone text default null,
  p_has_lds_account boolean default null,
  p_calling text default null,
  p_people_count integer default null
)
returns public.cdhf_appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_row public.cdhf_appointments;
begin
  if regexp_replace(trim(coalesce(p_phone, '')), '[^0-9]', '', 'g') = '' then
    return null;
  end if;

  update public.cdhf_appointments as appt
  set
    date = coalesce(p_date, appt.date),
    time = coalesce(p_time, appt.time),
    modality = coalesce(p_modality, appt.modality),
    full_name = coalesce(p_full_name, appt.full_name),
    phone = coalesce(nullif(trim(p_new_phone), ''), appt.phone),
    has_lds_account = coalesce(p_has_lds_account, appt.has_lds_account),
    calling = coalesce(p_calling, appt.calling),
    people_count = coalesce(p_people_count, appt.people_count)
  where appt.id = p_id
    and regexp_replace(appt.phone, '[^0-9]', '', 'g') =
      regexp_replace(trim(p_phone), '[^0-9]', '', 'g')
    and appt.status <> 'cancelled'
  returning * into updated_row;

  if not found then
    return null;
  end if;

  return updated_row;
end;
$$;

create or replace function public.cancel_cdhf_appointment_by_id(
  p_id uuid,
  p_phone text,
  p_reason text
)
returns public.cdhf_appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_row public.cdhf_appointments;
begin
  if p_reason is null or trim(p_reason) = '' then
    raise exception 'Debe indicar el motivo de cancelación.'
      using errcode = '22023';
  end if;

  if regexp_replace(trim(coalesce(p_phone, '')), '[^0-9]', '', 'g') = '' then
    return null;
  end if;

  update public.cdhf_appointments as appt
  set
    status = 'cancelled',
    cancellation_reason = trim(p_reason)
  where appt.id = p_id
    and regexp_replace(appt.phone, '[^0-9]', '', 'g') =
      regexp_replace(trim(p_phone), '[^0-9]', '', 'g')
    and appt.status <> 'cancelled'
  returning * into updated_row;

  if not found then
    return null;
  end if;

  return updated_row;
end;
$$;

-- ============================================================================
-- Seed data: schedules according to AGENTS.md
-- day_of_week: 0 = Sunday, 1 = Monday, ..., 6 = Saturday
-- ============================================================================

insert into public.schedule_configs
  (day_of_week, season, appointment_type, start_time, end_time, host_name, is_active)
values
  -- CdHF: Wednesday 10:00-11:30 all year
  (3, 'all_year', 'cdhf', '10:00', '11:30', null, true),
  -- CdHF: Thursday & Friday summer 17:00-20:00
  (4, 'summer', 'cdhf', '17:00', '20:00', null, true),
  (5, 'summer', 'cdhf', '17:00', '20:00', null, true),
  -- CdHF: Thursday & Friday winter 16:00-19:00
  (4, 'winter', 'cdhf', '16:00', '19:00', null, true),
  (5, 'winter', 'cdhf', '16:00', '19:00', null, true),
  -- Itinerant: Saturday summer 17:00-19:00
  (6, 'summer', 'itinerant', '17:00', '19:00', null, true),
  -- Itinerant: Saturday winter 16:00-18:00
  (6, 'winter', 'itinerant', '16:00', '18:00', null, true)
on conflict (day_of_week, season, appointment_type, start_time) do nothing;

-- ============================================================================
-- Row Level Security
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.schedule_configs enable row level security;
alter table public.blocked_dates enable row level security;
alter table public.cdhf_appointments enable row level security;
alter table public.itinerant_appointments enable row level security;
alter table public.temple_trips enable row level security;
alter table public.audit_logs enable row level security;

-- Audit history: admins only, strictly append-only (no client write policies) --

drop policy if exists "Admins can read audit logs" on public.audit_logs;
create policy "Admins can read audit logs"
  on public.audit_logs
  for select
  to authenticated
  using (public.is_admin());

-- Public read access --------------------------------------------------------

drop policy if exists "Public can read active schedule configs" on public.schedule_configs;
create policy "Public can read active schedule configs"
  on public.schedule_configs
  for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "Public can read blocked dates" on public.blocked_dates;
create policy "Public can read blocked dates"
  on public.blocked_dates
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Public can read active temple trips" on public.temple_trips;
create policy "Public can read active temple trips"
  on public.temple_trips
  for select
  to anon, authenticated
  using (is_active = true);

-- Clean any stale/conflicting policies on profiles, itinerant and CdHF tables --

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

-- Profiles: own row read + admin full access ---------------------------------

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

-- Itinerant role matrix: admin / consultant / thf_leader request; unit-scoped read
-- Admin alone approves, rejects, edits or cancels (no non-admin UPDATE/DELETE) --

create policy "Authorized roles can create own itinerant appointments"
  on public.itinerant_appointments
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and public.can_request_itinerant()
    and status = 'pending'::public.appointment_status
  );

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

create policy "Admins have full access to itinerant appointments"
  on public.itinerant_appointments
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- CdHF: public insert (pending), admin-only SELECT/UPDATE; phone RPCs bypass RLS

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

-- Admin full access to configuration tables ----------------------------------

drop policy if exists "Admins have full access to schedule configs" on public.schedule_configs;
create policy "Admins have full access to schedule configs"
  on public.schedule_configs
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins have full access to blocked dates" on public.blocked_dates;
create policy "Admins have full access to blocked dates"
  on public.blocked_dates
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins have full access to temple trips" on public.temple_trips;
create policy "Admins have full access to temple trips"
  on public.temple_trips
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ============================================================================
-- Grants
-- ============================================================================

grant usage on schema public to anon, authenticated;

grant select on public.schedule_configs, public.blocked_dates, public.temple_trips to anon, authenticated;

revoke all on public.profiles from public, anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;

revoke all on public.cdhf_appointments from public, anon, authenticated;
grant insert on public.cdhf_appointments to anon;
grant select, insert, update on public.cdhf_appointments to authenticated;
grant all on public.cdhf_appointments to service_role;

revoke all on public.itinerant_appointments from public, anon, authenticated;
grant select, insert, update on public.itinerant_appointments to authenticated;
grant all on public.itinerant_appointments to service_role;

grant all on public.schedule_configs,
  public.blocked_dates,
  public.temple_trips
  to authenticated;

revoke all on public.audit_logs from public, anon, authenticated;
grant select on public.audit_logs to authenticated;
grant select, insert on public.audit_logs to service_role;

grant execute on function public.generate_management_code() to anon, authenticated;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.is_thf_leader() to authenticated;
revoke all on function public.can_request_itinerant() from public, anon;
grant execute on function public.can_request_itinerant() to authenticated, service_role;

revoke all on function public.get_taken_itinerant_dates(date, date) from public, anon;
grant execute on function public.get_taken_itinerant_dates(date, date) to authenticated, service_role;

revoke all on function public.create_cdhf_appointment(date, time, public.modality_type, text, text, boolean, text, integer) from public;
grant execute on function public.create_cdhf_appointment(date, time, public.modality_type, text, text, boolean, text, integer) to anon, authenticated;

revoke all on function public.get_cdhf_appointments_by_phone(text) from public;
grant execute on function public.get_cdhf_appointments_by_phone(text) to anon, authenticated;

revoke all on function public.update_cdhf_appointment_by_id(uuid, text, date, time, public.modality_type, text, text, boolean, text, integer) from public;
grant execute on function public.update_cdhf_appointment_by_id(uuid, text, date, time, public.modality_type, text, text, boolean, text, integer) to anon, authenticated;

revoke all on function public.cancel_cdhf_appointment_by_id(uuid, text, text) from public;
grant execute on function public.cancel_cdhf_appointment_by_id(uuid, text, text) to anon, authenticated;

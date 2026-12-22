-- CdHF Appointment Scheduling System - Supabase schema
-- Run in the Supabase SQL editor or with `supabase db push`.

-- ============================================================================
-- Enums
-- ============================================================================

do $$
begin
  create type public.profile_role as enum ('admin', 'thf_leader');
exception
  when duplicate_object then null;
end $$;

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

create index if not exists cdhf_appointments_date_idx on public.cdhf_appointments (date);
create index if not exists cdhf_appointments_management_code_idx on public.cdhf_appointments (management_code);
create index if not exists itinerant_appointments_date_idx on public.itinerant_appointments (date);
create index if not exists itinerant_appointments_user_id_idx on public.itinerant_appointments (user_id);
create index if not exists blocked_dates_date_idx on public.blocked_dates (date);
create index if not exists temple_trips_date_idx on public.temple_trips (date);

-- Auto-create a profile row (as thf_leader) when a user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, unit)
  values (
    new.id,
    coalesce(new.email, ''),
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'unit'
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
      and role = 'admin'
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

-- Public CdHF appointment requests ------------------------------------------

drop policy if exists "Public can create cdhf appointments" on public.cdhf_appointments;
create policy "Public can create cdhf appointments"
  on public.cdhf_appointments
  for insert
  to anon, authenticated
  with check (status = 'pending');

-- Profiles: users can read their own profile ---------------------------------

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid());

-- THF leaders: insert and read their own itinerant appointments only --------

drop policy if exists "THF leaders can create own itinerant appointments" on public.itinerant_appointments;
create policy "THF leaders can create own itinerant appointments"
  on public.itinerant_appointments
  for insert
  to authenticated
  with check (user_id = auth.uid() and public.is_thf_leader() and status = 'pending');

drop policy if exists "THF leaders can read own itinerant appointments" on public.itinerant_appointments;
create policy "THF leaders can read own itinerant appointments"
  on public.itinerant_appointments
  for select
  to authenticated
  using (user_id = auth.uid() and public.is_thf_leader());

-- Note: THF leaders deliberately have no UPDATE or DELETE policies on
-- itinerant_appointments, so they cannot cancel or modify them.
-- Cancellation is an admin action with a cancellation_reason.

-- Admin full access to all tables -------------------------------------------

drop policy if exists "Admins have full access to profiles" on public.profiles;
create policy "Admins have full access to profiles"
  on public.profiles
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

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

drop policy if exists "Admins have full access to cdhf appointments" on public.cdhf_appointments;
create policy "Admins have full access to cdhf appointments"
  on public.cdhf_appointments
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins have full access to itinerant appointments" on public.itinerant_appointments;
create policy "Admins have full access to itinerant appointments"
  on public.itinerant_appointments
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
grant insert on public.cdhf_appointments to anon, authenticated;

grant select on public.profiles to authenticated;
grant select, insert on public.itinerant_appointments to authenticated;

grant all on public.profiles,
  public.schedule_configs,
  public.blocked_dates,
  public.cdhf_appointments,
  public.itinerant_appointments,
  public.temple_trips
  to authenticated;

grant execute on function public.generate_management_code() to anon, authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_thf_leader() to authenticated;

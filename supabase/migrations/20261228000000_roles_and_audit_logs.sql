-- Roles (consultant) + admin-only, append-only audit log.
-- Apply in the Supabase SQL Editor or with `supabase db push`.
-- Designed to be idempotent.

-- ============================================================================
-- 1. Roles: add 'consultant' and a shared itinerant-request permission helper
-- ============================================================================

-- Kept as a top-level statement (no enum literal 'consultant' is used later
-- in this transaction, avoiding PG's "unsafe use of new enum value" error).
alter type public.profile_role add value if not exists 'consultant';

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
      and role::text in ('admin', 'thf_leader', 'consultant')
  );
$$;

grant execute on function public.can_request_itinerant() to authenticated;

-- ============================================================================
-- 2. Audit log table
-- ============================================================================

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

-- ============================================================================
-- 3. Append-only enforcement (defense in depth beyond RLS)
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

-- ============================================================================
-- 4. RLS: admins may SELECT; no client INSERT/UPDATE/DELETE policies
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
grant select, insert on public.audit_logs to service_role;

-- ============================================================================
-- 5. Server-side writer (actor identity resolved from DB, never from client)
-- ============================================================================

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

-- ============================================================================
-- 6. Automatic audit triggers for appointments and admin config
-- ============================================================================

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
-- 7. Itinerant RLS: consultant and thf_leader treated equally
--    (no UPDATE/DELETE policy for either; admin retains full access)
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
create policy "Authorized roles can read own itinerant appointments"
  on public.itinerant_appointments
  for select
  to authenticated
  using (user_id = auth.uid() and public.can_request_itinerant());

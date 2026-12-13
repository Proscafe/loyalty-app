-- PRO'S Reservations: database foundation. Does not modify existing loyalty tables.
-- Review in Supabase SQL Editor before executing on production.
create extension if not exists pgcrypto;

create table if not exists public.pros_reservation_events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  subtitle text not null default '',
  description text not null default '',
  event_date date not null,
  event_time time without time zone not null,
  capacity_guests integer check (capacity_guests is null or capacity_guests >= 0),
  capacity_tables integer check (capacity_tables is null or capacity_tables >= 0),
  price_label text not null default 'Reservation only',
  image_url text,
  pinned boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pros_event_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

create table if not exists public.pros_reservations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.pros_reservation_events(id) on delete restrict,
  reservation_date date not null,
  reservation_time time without time zone not null,
  full_name text not null check (length(trim(full_name)) > 0),
  phone text not null check (length(trim(phone)) > 0),
  guest_count integer not null check (guest_count between 1 and 1000),
  table_label text not null default '',
  reservation_type text not null default 'Regular Booking' check (
    reservation_type in ('Birthday', 'Kids'' Birthday', 'Regular Booking', 'Sports Game', 'Special Occasion', 'Event')
  ),
  status text not null default 'Pending' check (
    status in ('Pending', 'Confirmed', 'Arrived', 'Late', 'No Show', 'Cancelled')
  ),
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users(id) on delete set null,
  arrived_at timestamptz,
  notes text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe additions when the starter migration was already applied.
alter table public.pros_reservations add column if not exists reservation_type text not null default 'Regular Booking';
alter table public.pros_reservations add column if not exists confirmed_by uuid references auth.users(id) on delete set null;

create index if not exists pros_reservations_date_time_idx
  on public.pros_reservations(reservation_date, reservation_time);
create index if not exists pros_reservations_event_idx
  on public.pros_reservations(event_id, reservation_date);
create index if not exists pros_reservations_status_idx
  on public.pros_reservations(status);
create index if not exists pros_events_date_idx
  on public.pros_reservation_events(event_date, event_time);

create or replace function public.pros_reservation_set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists pros_reservation_events_updated_at on public.pros_reservation_events;
create trigger pros_reservation_events_updated_at
before update on public.pros_reservation_events
for each row execute function public.pros_reservation_set_updated_at();

drop trigger if exists pros_reservations_updated_at on public.pros_reservations;
create trigger pros_reservations_updated_at
before update on public.pros_reservations
for each row execute function public.pros_reservation_set_updated_at();

-- Resolve roles on the server/database; do not trust client-side profile metadata.
create or replace function public.pros_can_manage_reservations()
returns boolean language sql stable security definer
set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and lower(trim(role)) in (
        'admin', 'master_admin', 'staff', 'supervisor', 'manager'
      )
  );
$$;

revoke all on function public.pros_can_manage_reservations() from public;
grant execute on function public.pros_can_manage_reservations() to authenticated;

alter table public.pros_reservation_events enable row level security;
alter table public.pros_reservations enable row level security;

-- Table privileges are separate from RLS policies. Anonymous users get no access.
revoke all on public.pros_reservations from anon;
revoke all on public.pros_reservation_events from anon;
grant select, insert, update, delete on public.pros_reservations to authenticated;
grant select, insert, update, delete on public.pros_reservation_events to authenticated;

-- Policies intentionally allow only authenticated internal roles, not customers.
drop policy if exists pros_events_internal_select on public.pros_reservation_events;
create policy pros_events_internal_select on public.pros_reservation_events
for select to authenticated using (public.pros_can_manage_reservations());
drop policy if exists pros_events_internal_insert on public.pros_reservation_events;
create policy pros_events_internal_insert on public.pros_reservation_events
for insert to authenticated with check (public.pros_can_manage_reservations());
drop policy if exists pros_events_internal_update on public.pros_reservation_events;
create policy pros_events_internal_update on public.pros_reservation_events
for update to authenticated using (public.pros_can_manage_reservations())
with check (public.pros_can_manage_reservations());
drop policy if exists pros_events_internal_delete on public.pros_reservation_events;
create policy pros_events_internal_delete on public.pros_reservation_events
for delete to authenticated using (public.pros_can_manage_reservations());

drop policy if exists pros_bookings_internal_select on public.pros_reservations;
create policy pros_bookings_internal_select on public.pros_reservations
for select to authenticated using (public.pros_can_manage_reservations());
drop policy if exists pros_bookings_internal_insert on public.pros_reservations;
create policy pros_bookings_internal_insert on public.pros_reservations
for insert to authenticated with check (public.pros_can_manage_reservations());
drop policy if exists pros_bookings_internal_update on public.pros_reservations;
create policy pros_bookings_internal_update on public.pros_reservations
for update to authenticated using (public.pros_can_manage_reservations())
with check (public.pros_can_manage_reservations());
drop policy if exists pros_bookings_internal_delete on public.pros_reservations;
create policy pros_bookings_internal_delete on public.pros_reservations
for delete to authenticated using (public.pros_can_manage_reservations());

-- SELECT-only verification after applying:
-- select table_name from information_schema.tables
-- where table_schema = 'public' and table_name in ('pros_reservations','pros_reservation_events');

-- TeeSlot schema v1: clubs, members, bookings, players, blocked times.
create extension if not exists pgcrypto;

create table clubs (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name        text not null,
  brand_color text not null default '#1f6f43',
  desk_phone  text,
  timezone    text not null default 'Asia/Kolkata',
  rules       jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create table members (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  name       text not null,
  phone      text not null check (phone ~ '^[0-9]{10}$'),
  category   text not null default 'Member',
  role       text not null default 'member' check (role in ('member', 'staff', 'admin')),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (club_id, phone)
);

create table bookings (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs(id) on delete cascade,
  play_date    date not null,
  tee_time     time not null,
  start_tee    text not null,
  booked_by    uuid not null references members(id),
  made_by      uuid not null references members(id),
  status       text not null default 'booked' check (status in ('booked', 'checked_in', 'cancelled')),
  notes        text,
  created_at   timestamptz not null default now(),
  cancelled_at timestamptz
);

-- One live booking per slot.
create unique index bookings_one_per_slot
  on bookings (club_id, play_date, tee_time, start_tee)
  where status <> 'cancelled';
create index bookings_by_day on bookings (club_id, play_date);

create table booking_players (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references bookings(id) on delete cascade,
  member_id   uuid references members(id),
  guest_name  text,
  guest_fee   integer,
  fee_settled boolean not null default false,
  check ((member_id is null) <> (guest_name is null))
);
create index booking_players_member on booking_players (member_id);

create table blocks (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  play_date  date not null,
  start_time time not null,
  end_time   time not null,
  start_tee  text,               -- null means both tees
  reason     text not null,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index blocks_by_day on blocks (club_id, play_date);

-- The app talks to the database from the server only. Lock out Supabase's public API.
alter table clubs enable row level security;
alter table members enable row level security;
alter table bookings enable row level security;
alter table booking_players enable row level security;
alter table blocks enable row level security;

-- On Supabase, also remove the public API roles' access entirely.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on clubs, members, bookings, booking_players, blocks from anon, authenticated;
  end if;
end $$;

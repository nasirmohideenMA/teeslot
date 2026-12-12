-- Booking, complete: holes, buggies and caddies, arrivals and no-shows, waitlists, course closures,
-- weekly reserved times and regular groups, member profiles and privacy requests.

-- Per-club secret keys: the clubhouse TV link and the daily check-in QR code.
alter table clubs add column if not exists tv_key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
alter table clubs add column if not exists checkin_key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

-- Member profile and privacy.
alter table members add column if not exists photo text;                 -- small JPEG data URL (max ~100 KB)
alter table members add column if not exists show_phone boolean not null default false;
alter table members add column if not exists consent_at timestamptz;      -- privacy notice accepted
alter table members add column if not exists anonymised_at timestamptz;   -- data deleted on request

-- Bookings: 9 or 18 holes, buggies and caddies, and markers so scheduled messages go out once.
alter table bookings add column if not exists holes integer not null default 18;
alter table bookings add column if not exists buggies integer not null default 0;
alter table bookings add column if not exists caddies integer not null default 0;
alter table bookings add column if not exists cancel_reason text;
alter table bookings add column if not exists reminder_sent_at timestamptz;
alter table bookings add column if not exists score_nudge_sent_at timestamptz;
alter table bookings add column if not exists reserved_time_id uuid;
do $$ begin
  alter table bookings add constraint bookings_holes_check check (holes in (9, 18));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table bookings add constraint bookings_extras_check check (buggies >= 0 and caddies >= 0);
exception when duplicate_object then null; end $$;

-- Players: guest's phone (for the repeat-guest limit), arrival and no-show.
alter table booking_players add column if not exists guest_phone text;
alter table booking_players add column if not exists arrived_at timestamptz;
alter table booking_players add column if not exists no_show_at timestamptz;
alter table booking_players add column if not exists no_show_by uuid references members(id);
create index if not exists booking_players_booking on booking_players (booking_id);

-- Buggy and caddie charges belong to a booking, so they can be credited when it is cancelled.
alter table charges add column if not exists booking_id uuid references bookings(id) on delete set null;
create index if not exists charges_booking on charges (booking_id) where booking_id is not null;

-- A block can close the course: bookings in those hours are cancelled.
alter table blocks add column if not exists closure boolean not null default false;

-- Waitlist for a full tee time.
create table if not exists waitlist (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  play_date   date not null,
  tee_time    time not null,
  start_tee   text not null,
  member_id   uuid not null references members(id),
  status      text not null default 'waiting' check (status in ('waiting', 'offered', 'taken', 'expired', 'left')),
  offered_at  timestamptz,
  offer_until timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists waitlist_slot on waitlist (club_id, play_date, tee_time, start_tee, created_at);
create unique index if not exists waitlist_one_per_member on waitlist (club_id, play_date, tee_time, start_tee, member_id)
  where status in ('waiting', 'offered');

-- Groups: reserved groups set by the secretary (e.g. Ladies) and members' own regular four-balls.
create table if not exists player_groups (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  name       text not null,
  kind       text not null check (kind in ('reserved', 'regular')),
  owner_id   uuid references members(id),          -- the member who made a regular group
  created_at timestamptz not null default now()
);
create table if not exists player_group_members (
  club_id   uuid not null references clubs(id) on delete cascade,
  group_id  uuid not null references player_groups(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  primary key (group_id, member_id)
);

-- Weekly reserved times: only the group can book. auto_book = a standing slot the app books each week.
create table if not exists reserved_times (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  group_id   uuid not null references player_groups(id) on delete cascade,
  weekday    integer not null check (weekday between 0 and 6),   -- 0 = Sunday
  start_time time not null,
  end_time   time not null,
  start_tee  text,                                               -- null means both tees
  holes      integer not null default 18 check (holes in (9, 18)),
  auto_book  boolean not null default false,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists reserved_times_club on reserved_times (club_id, weekday);

-- A regular group asks for a standing weekly slot; the secretary approves or declines.
create table if not exists standing_requests (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  group_id    uuid not null references player_groups(id) on delete cascade,
  weekday     integer not null check (weekday between 0 and 6),
  tee_time    time not null,
  start_tee   text not null,
  holes       integer not null default 18 check (holes in (9, 18)),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  reserved_time_id uuid references reserved_times(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- One automatic attempt per standing slot and date, so the weekly job is safe to run twice.
create table if not exists standing_runs (
  club_id          uuid not null references clubs(id) on delete cascade,
  reserved_time_id uuid not null references reserved_times(id) on delete cascade,
  play_date        date not null,
  booking_id       uuid references bookings(id) on delete set null,
  note             text,
  created_at       timestamptz not null default now(),
  primary key (reserved_time_id, play_date)
);

-- Requests from members to the club: change of name/mobile/category, or deletion of their data.
create table if not exists member_requests (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  member_id   uuid not null references members(id),
  kind        text not null check (kind in ('change', 'delete')),
  details     text,
  status      text not null default 'open' check (status in ('open', 'done', 'declined')),
  handled_by  uuid references members(id),
  handled_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists member_requests_club on member_requests (club_id, status, created_at);

alter table waitlist enable row level security;
alter table player_groups enable row level security;
alter table player_group_members enable row level security;
alter table reserved_times enable row level security;
alter table standing_requests enable row level security;
alter table standing_runs enable row level security;
alter table member_requests enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on waitlist, player_groups, player_group_members, reserved_times, standing_requests, standing_runs,
      member_requests from anon, authenticated;
  end if;
end $$;

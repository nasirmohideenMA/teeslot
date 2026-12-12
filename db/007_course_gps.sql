-- Course map and GPS: hole positions mapped by the secretary, player settings, live positions for pace of play.

-- One row per hole: tees, green front/middle/back and named hazards, as points on the map.
create table if not exists course_holes (
  club_id    uuid not null references clubs(id) on delete cascade,
  hole       integer not null check (hole between 1 and 18),
  tees       jsonb not null default '[]'::jsonb,   -- [{name, lat, lng}]
  green      jsonb not null default '{}'::jsonb,   -- {front: {lat, lng}, middle: {...}, back: {...}}
  hazards    jsonb not null default '[]'::jsonb,   -- [{type: bunker|water|dogleg|other, label, lat, lng}]
  updated_at timestamptz not null default now(),
  primary key (club_id, hole)
);

-- Club pace of play for 18 holes, in minutes (4h15 by default).
alter table clubs add column if not exists pace_minutes integer not null default 255;

-- Each player's choices: yards or metres, and whether they share their position with the club.
alter table members add column if not exists distance_unit text not null default 'yd';
alter table members add column if not exists share_location boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'members_distance_unit_check') then
    alter table members add constraint members_distance_unit_check check (distance_unit in ('yd', 'm'));
  end if;
end $$;

-- Where players are on the course (only when they opted in). Deleted after a day by runGpsJobs.
create table if not exists gps_positions (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  member_id   uuid not null references members(id) on delete cascade,
  booking_id  uuid references bookings(id) on delete set null,
  lat         double precision not null,
  lng         double precision not null,
  accuracy    real,
  hole        integer check (hole between 1 and 18),
  recorded_at timestamptz not null default now()
);
create index if not exists gps_positions_recent on gps_positions (club_id, recorded_at desc);
create index if not exists gps_positions_member on gps_positions (member_id, recorded_at desc);

alter table course_holes enable row level security;
alter table gps_positions enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on course_holes, gps_positions from anon, authenticated;
  end if;
end $$;

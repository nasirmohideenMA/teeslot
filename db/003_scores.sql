-- TeeSlot scores and club handicaps.

-- A set of tees on the course, with its rating and the par and stroke index of each hole.
create table if not exists tee_sets (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  name       text not null,                 -- e.g. "White"
  rating     numeric(4, 1) not null,        -- course rating, e.g. 70.4
  slope      integer not null check (slope between 55 and 155),
  par        integer[] not null check (array_length(par, 1) = 18),
  stroke_index integer[] not null check (array_length(stroke_index, 1) = 18),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (club_id, name)
);

create table if not exists rounds (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  member_id   uuid not null references members(id),
  tee_set_id  uuid not null references tee_sets(id),
  played_on   date not null,
  start_hole  integer not null default 1 check (start_hole in (1, 10)), -- for 9-hole rounds: front or back nine
  holes       integer not null check (holes in (9, 18)),
  scores      integer[] not null,            -- strokes per hole played, in order
  marker_id   uuid not null references members(id),   -- the playing partner who confirms
  status      text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  booking_id  uuid references bookings(id) on delete set null,
  confirmed_at timestamptz,
  created_at  timestamptz not null default now(),
  check (marker_id <> member_id),
  check (array_length(scores, 1) = holes)
);
create index if not exists rounds_member on rounds (member_id, played_on);
create index if not exists rounds_marker on rounds (marker_id, status);
create unique index if not exists rounds_one_per_booking on rounds (member_id, booking_id) where booking_id is not null;

alter table tee_sets enable row level security;
alter table rounds enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on tee_sets, rounds from anon, authenticated;
  end if;
end $$;

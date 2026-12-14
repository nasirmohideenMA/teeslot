-- Group scoring on the course: one live card per group that anyone in it can score, seen live on every phone.
create table if not exists play_groups (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  played_on   date not null,
  tee_set_id  uuid not null references tee_sets(id),
  holes       integer not null check (holes in (9, 18)),
  nine        integer not null default 1 check (nine in (1, 10)),
  start_hole  integer not null default 1 check (start_hole between 1 and 18),
  booking_id  uuid references bookings(id) on delete set null,
  created_by  uuid not null references members(id),
  status      text not null default 'playing' check (status in ('playing', 'finished', 'abandoned')),
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists play_groups_club on play_groups (club_id, played_on);

-- Players on the card: members, or guests by name (guests' scores show but never count for handicap).
create table if not exists play_players (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  group_id   uuid not null references play_groups(id) on delete cascade,
  member_id  uuid references members(id),
  guest_name text,
  position   integer not null default 0,
  round_id   uuid references rounds(id) on delete set null,
  check (member_id is not null or guest_name is not null),
  unique (group_id, member_id)
);
create index if not exists play_players_member on play_players (member_id);

-- One line per player, hole and person entering it. Two people entering different strokes = flagged until agreed.
create table if not exists play_scores (
  club_id    uuid not null references clubs(id) on delete cascade,
  player_id  uuid not null references play_players(id) on delete cascade,
  hole       integer not null check (hole between 1 and 18),
  entered_by uuid not null references members(id),
  strokes    integer not null check (strokes between 1 and 20),
  putts      integer check (putts between 0 and 10),
  updated_at timestamptz not null default now(),
  primary key (player_id, hole, entered_by)
);

-- Rounds from a group card; a round with no member partner has no marker and goes to the secretary.
alter table rounds add column if not exists play_group_id uuid references play_groups(id) on delete set null;
alter table rounds alter column marker_id drop not null;
alter table rounds add column if not exists reminded_at timestamptz;   -- partner reminded, now with the secretary
alter table rounds add column if not exists approved_by uuid references members(id); -- secretary approved it
alter table rounds add column if not exists edited_by uuid references members(id);   -- changed after confirming
alter table rounds add column if not exists edited_at timestamptz;

-- Competition cards: a marker in the group confirms each player's card.
alter table comp_entries add column if not exists card_confirmed_by uuid references members(id);
alter table comp_entries add column if not exists card_confirmed_at timestamptz;

alter table play_groups enable row level security;
alter table play_players enable row level security;
alter table play_scores enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on play_groups, play_players, play_scores from anon, authenticated;
  end if;
end $$;

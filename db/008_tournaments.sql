-- TeeSlot competitions: entries, draw, hole-by-hole scores, prizes and match play brackets.

create table if not exists competitions (
  id            uuid primary key default gen_random_uuid(),
  club_id       uuid not null references clubs(id) on delete cascade,
  name          text not null,
  play_date     date not null,
  format        text not null default 'individual' check (format in ('individual', 'fourball', 'scramble', 'matchplay')),
  scoring       text not null default 'stroke' check (scoring in ('stroke', 'stableford')),
  tee_set_id    uuid references tee_sets(id),
  allowance     numeric(5, 1) not null default 95,      -- % of course handicap
  team_allowances integer[] not null default '{}',     -- scramble: % per player, low handicap first
  team_size     integer not null default 1 check (team_size between 1 and 4),
  group_size    integer not null default 4 check (group_size between 2 and 5),
  max_field     integer check (max_field > 0),          -- null = no limit
  entry_fee     integer not null default 0,             -- paise, members (on their bill)
  visitor_fee   integer not null default 0,             -- paise, non-members
  open          boolean not null default false,         -- non-members can enter through the public link
  entries_open  boolean not null default true,
  start_time    time not null default '07:00',
  interval_min  integer not null default 10 check (interval_min between 1 and 60),
  shotgun       boolean not null default false,
  start_tee     text not null default '1',
  divisions     jsonb not null default '[]'::jsonb,     -- [{name, min, max}] by playing handicap
  main_prize_first text not null default 'gross' check (main_prize_first in ('gross', 'net')),
  seeding       text not null default 'handicap' check (seeding in ('handicap', 'random')),
  sponsor_name  text,
  sponsor_logo  bytea,
  sponsor_logo_type text,
  notes         text,
  block_id      uuid references blocks(id) on delete set null,
  draw_published_at    timestamptz,
  results_published_at timestamptz,
  created_by    uuid references members(id),
  created_at    timestamptz not null default now()
);
create index if not exists competitions_by_date on competitions (club_id, play_date);

-- One line per player entered. Members link to members; non-members are kept here only.
create table if not exists comp_entries (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references clubs(id) on delete cascade,
  competition_id uuid not null references competitions(id) on delete cascade,
  member_id      uuid references members(id),
  name           text,                         -- non-members
  phone          text,                         -- non-members
  home_club      text,
  declared_index numeric(4, 1),                -- member's club index when entered/drawn, or the visitor's own
  index_override numeric(4, 1),                -- set by staff for this event
  hcp_confirmed  boolean not null default true,
  status         text not null default 'entered' check (status in ('entered', 'waitlist', 'withdrawn')),
  charge_id      uuid references charges(id) on delete set null,
  paid           boolean not null default false, -- non-members
  paid_method    text,
  payment_ref    text,
  gateway_order_id text unique,
  group_no       integer,
  team_no        integer,
  round_id       uuid references rounds(id) on delete set null,
  entered_by     uuid references members(id),
  created_at     timestamptz not null default now(),
  withdrawn_at   timestamptz,
  check ((member_id is null) = (name is not null))
);
create index if not exists comp_entries_comp on comp_entries (competition_id, status);
create unique index if not exists comp_entries_one_member on comp_entries (competition_id, member_id)
  where member_id is not null and status <> 'withdrawn';
create unique index if not exists comp_entries_one_phone on comp_entries (competition_id, phone)
  where member_id is null and status <> 'withdrawn';

create table if not exists comp_groups (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references clubs(id) on delete cascade,
  competition_id uuid not null references competitions(id) on delete cascade,
  group_no       integer not null,
  tee_time       time not null,
  start_hole     integer not null default 1 check (start_hole between 1 and 18),
  scorer_id      uuid references members(id),
  unique (competition_id, group_no)
);

create table if not exists comp_scores (
  club_id        uuid not null references clubs(id) on delete cascade,
  competition_id uuid not null references competitions(id) on delete cascade,
  entry_id       uuid not null references comp_entries(id) on delete cascade,
  hole           integer not null check (hole between 1 and 18),
  strokes        integer not null check (strokes between 1 and 20),
  updated_by     uuid references members(id),
  updated_at     timestamptz not null default now(),
  primary key (entry_id, hole)
);
create index if not exists comp_scores_comp on comp_scores (competition_id);

create table if not exists comp_prizes (
  id              uuid primary key default gen_random_uuid(),
  club_id         uuid not null references clubs(id) on delete cascade,
  competition_id  uuid not null references competitions(id) on delete cascade,
  kind            text not null check (kind in ('gross', 'net', 'longest_drive', 'nearest_pin')),
  division        text,                       -- null = whole field
  place           integer not null default 1 check (place between 1 and 10),
  hole            integer check (hole between 1 and 18),
  winner_entry_id uuid references comp_entries(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists comp_prizes_comp on comp_prizes (competition_id);

create table if not exists comp_matches (
  id              uuid primary key default gen_random_uuid(),
  club_id         uuid not null references clubs(id) on delete cascade,
  competition_id  uuid not null references competitions(id) on delete cascade,
  round           integer not null,
  slot            integer not null,
  a_entry_id      uuid references comp_entries(id) on delete set null,
  b_entry_id      uuid references comp_entries(id) on delete set null,
  winner_entry_id uuid references comp_entries(id) on delete set null,
  result          text,
  unique (competition_id, round, slot)
);

-- Secret key for the big-screen leaderboard link (no sign-in needed with it).
create table if not exists tv_keys (
  club_id    uuid primary key references clubs(id) on delete cascade,
  key        text not null,
  created_at timestamptz not null default now()
);

alter table competitions enable row level security;
alter table comp_entries enable row level security;
alter table comp_groups enable row level security;
alter table comp_scores enable row level security;
alter table comp_prizes enable row level security;
alter table comp_matches enable row level security;
alter table tv_keys enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on competitions, comp_entries, comp_groups, comp_scores, comp_prizes, comp_matches, tv_keys
      from anon, authenticated;
  end if;
end $$;

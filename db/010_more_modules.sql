-- TeeSlot module E: events, find a game, leagues and interclub matches, membership applications,
-- accounts settings (Tally export) and UPI Autopay mandates. Safe to run more than once.

-- Club settings for these modules (kept apart from billing so each module owns its own settings).
alter table clubs add column if not exists membership jsonb not null default '{}'::jsonb; -- required documents etc.
alter table clubs add column if not exists accounts jsonb not null default '{}'::jsonb;   -- Tally ledger names

-- ---------- events ----------
create table if not exists events (
  id            uuid primary key default gen_random_uuid(),
  club_id       uuid not null references clubs(id) on delete cascade,
  title         text not null,
  description   text not null default '',
  event_date    date not null,
  start_time    time not null,
  end_time      time,
  venue         text,
  capacity      integer not null default 0 check (capacity >= 0),     -- people, 0 = no limit
  price_member  integer not null default 0 check (price_member >= 0), -- paise per person, before GST
  price_family  integer not null default 0 check (price_family >= 0),
  price_guest   integer not null default 0 check (price_guest >= 0),
  rsvp_by       date not null,                                         -- last day to reply or cancel
  status        text not null default 'open' check (status in ('open', 'cancelled')),
  created_by    uuid references members(id),
  created_at    timestamptz not null default now()
);
create index if not exists events_by_date on events (club_id, event_date);

create table if not exists event_rsvps (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  event_id    uuid not null references events(id) on delete cascade,
  member_id   uuid not null references members(id),
  family_ids  uuid[] not null default '{}',     -- family members coming along
  guests      text[] not null default '{}',     -- guest names
  people      integer not null check (people >= 1),
  amount      integer not null default 0,       -- paise before GST
  pay         text not null default 'bill' check (pay in ('bill', 'online')),
  charge_id   uuid references charges(id) on delete set null,
  status      text not null default 'going' check (status in ('going', 'cancelled')),
  created_at  timestamptz not null default now(),
  cancelled_at timestamptz
);
create unique index if not exists event_rsvps_one_each on event_rsvps (event_id, member_id) where status = 'going';
create index if not exists event_rsvps_event on event_rsvps (event_id);

-- ---------- find a game ----------
create table if not exists game_posts (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  member_id   uuid not null references members(id),
  play_date   date not null,
  from_time   time not null,
  to_time     time not null,
  holes       integer not null default 18 check (holes in (9, 18)),
  note        text,
  status      text not null default 'open' check (status in ('open', 'closed')),
  created_at  timestamptz not null default now(),
  check (to_time >= from_time)
);
create index if not exists game_posts_by_date on game_posts (club_id, play_date);

create table if not exists game_post_players (
  post_id    uuid not null references game_posts(id) on delete cascade,
  club_id    uuid not null references clubs(id) on delete cascade,
  member_id  uuid not null references members(id),
  joined_at  timestamptz not null default now(),
  primary key (post_id, member_id)
);

-- ---------- leagues, order of merit, interclub ----------
create table if not exists league_seasons (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  name       text not null,
  starts_on  date not null,
  ends_on    date not null,
  points     integer[] not null default '{100,80,65,55,50,45,40,36,32,29,26,24,22,20,18,16,14,12,10,8}',
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  unique (club_id, name)
);

-- One line per player per event. Filled from the results screen, or by addLeagueResults() from tournaments.
create table if not exists league_results (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  event_name  text not null,
  played_on   date not null,
  member_id   uuid not null references members(id),
  position    integer not null check (position >= 1),
  points      integer not null default 0,
  created_by  uuid references members(id),
  created_at  timestamptz not null default now(),
  unique (club_id, event_name, played_on, member_id)
);
create index if not exists league_results_by_date on league_results (club_id, played_on);

create table if not exists interclub_matches (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  played_on   date not null,
  opponent    text not null,
  venue       text not null default '',
  home_away   text not null default 'home' check (home_away in ('home', 'away')),
  result      text not null default 'pending' check (result in ('won', 'lost', 'halved', 'pending')),
  our_points  numeric(5, 1) not null default 0,
  their_points numeric(5, 1) not null default 0,
  notes       text,
  created_by  uuid references members(id),
  created_at  timestamptz not null default now()
);
create index if not exists interclub_by_date on interclub_matches (club_id, played_on);

create table if not exists interclub_games (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  match_id    uuid not null references interclub_matches(id) on delete cascade,
  game_no     integer not null,
  our_players uuid[] not null default '{}',
  opponents   text not null default '',
  result      text not null check (result in ('won', 'lost', 'halved')),
  score       text
);
create index if not exists interclub_games_match on interclub_games (match_id);

-- ---------- membership applications ----------
create table if not exists membership_applications (
  id              uuid primary key default gen_random_uuid(),
  club_id         uuid not null references clubs(id) on delete cascade,
  token           text not null unique,             -- for the applicant's status link
  name            text not null,
  phone           text not null check (phone ~ '^[0-9]{10}$'),
  email           text,
  address         text not null default '',
  date_of_birth   date,
  occupation      text,
  category        text not null,
  proposer_id     uuid not null references members(id),
  seconder_id     uuid not null references members(id),
  proposer_status text not null default 'pending' check (proposer_status in ('pending', 'approved', 'declined')),
  seconder_status text not null default 'pending' check (seconder_status in ('pending', 'approved', 'declined')),
  proposer_at     timestamptz,
  seconder_at     timestamptz,
  status          text not null default 'sponsors'
                  check (status in ('sponsors', 'committee', 'approved', 'declined')),
  decision_note   text,
  decided_by      uuid references members(id),
  decided_at      timestamptz,
  member_id       uuid references members(id),      -- the member created on approval
  joining_charge_id uuid references charges(id) on delete set null,
  created_at      timestamptz not null default now(),
  check (proposer_id <> seconder_id)
);
create index if not exists membership_applications_club on membership_applications (club_id, created_at desc);
create index if not exists membership_applications_sponsors on membership_applications (proposer_id, seconder_id);

create table if not exists application_documents (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references clubs(id) on delete cascade,
  application_id uuid not null references membership_applications(id) on delete cascade,
  doc_name       text not null,          -- which required document, e.g. "Photo ID"
  filename       text not null,
  mime           text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png')),
  size           integer not null check (size > 0 and size <= 2097152),
  data           bytea not null,
  created_at     timestamptz not null default now()
);
create index if not exists application_documents_app on application_documents (application_id);

-- ---------- UPI Autopay ----------
create table if not exists autopay_mandates (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs(id) on delete cascade,
  account_id   uuid not null references members(id),   -- the family head who pays
  set_up_by    uuid references members(id),
  scope        text not null default 'dues' check (scope in ('dues', 'dues_and_balance')),
  max_amount   integer not null check (max_amount > 0), -- paise per debit
  upi_id       text,
  status       text not null default 'pending' check (status in ('pending', 'active', 'paused', 'cancelled')),
  mode         text not null default 'test' check (mode in ('test', 'live')),
  gateway_ref  text,                                    -- Razorpay token / subscription id when live
  created_at   timestamptz not null default now(),
  activated_at timestamptz,
  cancelled_at timestamptz
);
create unique index if not exists autopay_one_live on autopay_mandates (account_id) where status <> 'cancelled';

create table if not exists autopay_attempts (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  mandate_id  uuid not null references autopay_mandates(id) on delete cascade,
  account_id  uuid not null references members(id),
  kind        text not null check (kind in ('dues', 'monthly')),
  period      text not null,                 -- dues invoice number, or 'YYYY-MM' for the monthly balance
  due_date    date not null,
  amount      integer not null,
  status      text not null check (status in ('success', 'failed')),
  payment_id  uuid references payments(id) on delete set null,
  reference   text,
  note        text,
  created_at  timestamptz not null default now(),
  unique (mandate_id, kind, period)
);

alter table events enable row level security;
alter table event_rsvps enable row level security;
alter table game_posts enable row level security;
alter table game_post_players enable row level security;
alter table league_seasons enable row level security;
alter table league_results enable row level security;
alter table interclub_matches enable row level security;
alter table interclub_games enable row level security;
alter table membership_applications enable row level security;
alter table application_documents enable row level security;
alter table autopay_mandates enable row level security;
alter table autopay_attempts enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on events, event_rsvps, game_posts, game_post_players, league_seasons, league_results,
      interclub_matches, interclub_games, membership_applications, application_documents,
      autopay_mandates, autopay_attempts from anon, authenticated;
  end if;
end $$;

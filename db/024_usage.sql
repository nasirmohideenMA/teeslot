-- Who uses the app, when, which parts, and roughly how much data: small counters per person per day per area.
-- Filled in batches by the Worker (worker.ts, src/lib/usage-track.ts), about one write per 10 s while people are active.
-- Seen only by the product owner (members.is_owner), on /<club>/usage.
alter table members add column if not exists is_owner boolean not null default false;

create table if not exists usage_daily (
  member_id uuid not null references members(id) on delete cascade,
  club_id   uuid not null references clubs(id) on delete cascade,
  day       date not null,            -- the club's (India) date
  area      text not null,            -- home, booking, play, competitions, bill, club, me, manage, desk, other, signin
  requests  int not null default 0,   -- pages and actions; for area 'signin', the number of sign-ins
  bytes     bigint not null default 0, -- what the app sent back (before compression), so approximate
  first_at  timestamptz not null default now(),
  last_at   timestamptz not null default now(),
  primary key (member_id, day, area)
);
create index if not exists usage_daily_club_day on usage_daily (club_id, day);
alter table usage_daily enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on usage_daily from anon, authenticated;
  end if;
end $$;

-- Shots a player chooses to mark on the GPS screen (optional): where the ball ended up and,
-- if they say, which club they hit. Used only to show the player their own real club distances.
create table if not exists shots (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  played_on  date not null,
  hole       smallint not null check (hole between 1 and 18),
  from_lat   double precision,
  from_lng   double precision,
  to_lat     double precision not null,
  to_lng     double precision not null,
  metres     real check (metres is null or metres > 0),
  golf_club  text,
  created_at timestamptz not null default now()
);
create index if not exists shots_member on shots (member_id, golf_club);
alter table shots enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on shots from anon, authenticated;
  end if;
end $$;

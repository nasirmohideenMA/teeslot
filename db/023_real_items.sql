-- The club's own competitions, events, notices and order of merit, kept apart from sample data.
-- real = true rows are left alone by db/wipe_sample.sql and the sample refresh.
-- Also: results typed from a paper sheet (no hole-by-hole scores), order-of-merit lines for players
-- who are not on the member list, and events whose start time is not fixed yet. Safe to run more than once.
alter table competitions add column if not exists real boolean not null default false;
alter table events add column if not exists real boolean not null default false;
alter table notices add column if not exists real boolean not null default false;
alter table league_seasons add column if not exists real boolean not null default false;
alter table league_results add column if not exists real boolean not null default false;

-- [{title, award, rows: [{place, name, member_id?, hcp?, gross?, net?, points?, note?, award?}]}]
alter table competitions add column if not exists paper_results jsonb;

alter table events alter column start_time drop not null;

alter table league_results add column if not exists player_name text;
alter table league_results alter column member_id drop not null;
do $$ begin
  alter table league_results drop constraint if exists league_results_player;
  alter table league_results add constraint league_results_player check ((member_id is null) = (player_name is not null));
end $$;
create unique index if not exists league_results_by_name on league_results (club_id, event_name, played_on, player_name)
  where member_id is null;

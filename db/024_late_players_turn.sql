-- A player who joins a group's card part way round: the hole they joined on (null = from the start).
alter table play_players add column if not exists from_hole integer;
do $$ begin
  alter table play_players add constraint play_players_from_hole check (from_hole is null or from_hole between 1 and 18);
exception when duplicate_object then null; end $$;

-- An 18-hole card the group chose to finish after nine holes, and whether the "play on or finish?" question was answered.
alter table play_groups add column if not exists ended_after integer;
do $$ begin
  alter table play_groups add constraint play_groups_ended_after check (ended_after is null or ended_after = 9);
exception when duplicate_object then null; end $$;
alter table play_groups add column if not exists turn_answered boolean not null default false;

-- Start a round on any hole (shotgun competitions).
-- straight: holes run on by number from the start (7..18, then 1..6) instead of round the starting nine first.
-- competition: a competition round, which never asks "play on or finish after 9?".
alter table play_groups add column if not exists straight boolean not null default false;
alter table play_groups add column if not exists competition boolean not null default false;

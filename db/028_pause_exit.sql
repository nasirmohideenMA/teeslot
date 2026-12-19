-- Exit a round part way: the player's last hole (null = still playing). Their holes stay on the card.
alter table play_players add column if not exists to_hole integer;
do $$ begin
  alter table play_players add constraint play_players_to_hole check (to_hole is null or to_hole between 1 and 18);
exception when duplicate_object then null; end $$;

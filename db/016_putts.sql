-- Putts per hole, recorded with the strokes when a round is scored on the phone (optional).
alter table rounds add column if not exists putts integer[];
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'rounds_putts_len') then
    alter table rounds add constraint rounds_putts_len check (putts is null or array_length(putts, 1) = holes);
  end if;
end $$;

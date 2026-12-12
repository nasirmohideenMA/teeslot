-- Course maps: where each hole's positions came from, so players can be told when a map is only a rough estimate.
--   estimate = traced from a satellite photo, not yet checked on the ground
--   map      = placed on the map by the club
--   walk     = recorded by someone standing on the spot with a phone
alter table course_holes add column if not exists source text not null default 'map';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'course_holes_source_check') then
    alter table course_holes add constraint course_holes_source_check check (source in ('estimate', 'map', 'walk'));
  end if;
end $$;

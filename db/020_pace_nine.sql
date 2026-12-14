-- Pace of play: a separate target for 9-hole rounds (null = half of the 18-hole target).
alter table clubs add column if not exists pace9_minutes integer;
do $$ begin
  alter table clubs add constraint clubs_pace9_check check (pace9_minutes is null or pace9_minutes between 60 and 240);
exception when duplicate_object then null; end $$;

-- Pilikula's own card: 2:07 for nine holes, 4:14 for eighteen.
update clubs set pace_minutes = 254, pace9_minutes = 127 where slug = 'pilikula';

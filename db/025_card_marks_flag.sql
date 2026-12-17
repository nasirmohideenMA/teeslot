-- Score card marks and today's flag (pin) position.
-- card_marks: 'standard' = usual marks (circle birdie, square bogey); 'club' = the club's own card (circle par, triangle birdie).
alter table clubs add column if not exists card_marks text not null default 'standard';
do $$ begin
  alter table clubs add constraint clubs_card_marks_check check (card_marks in ('standard', 'club'));
exception when duplicate_object then null; end $$;

-- The flag the desk set for a day (front / middle / back of every green). Only used on that day (flag_on, the club's
-- own date 'YYYY-MM-DD'); on any other day distances are to the middle of the green as before.
alter table clubs add column if not exists flag text;
alter table clubs add column if not exists flag_on text;
do $$ begin
  alter table clubs add constraint clubs_flag_check check (flag is null or flag in ('front', 'middle', 'back'));
exception when duplicate_object then null; end $$;

-- Pilikula's own card: circle = par, triangle = birdie.
update clubs set card_marks = 'club' where slug = 'pilikula';

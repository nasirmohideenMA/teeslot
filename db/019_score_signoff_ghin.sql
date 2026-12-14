-- The player accepts their own score ("This is my score") before a partner confirms it, as the
-- Rules of Handicapping ask. Rounds already in are treated as accepted.
alter table rounds add column if not exists attested_at timestamptz;
alter table rounds add column if not exists disputed_at timestamptz; -- the player said the card is wrong: secretary fixes it
update rounds set attested_at = created_at where attested_at is null and disputed_at is null;

-- Official handicap from GHIN (the IGU's system), kept up to date by the secretary until there is a link.
alter table members add column if not exists ghin_number text;
alter table members add column if not exists official_index numeric(4,1);
alter table members add column if not exists official_index_on date;

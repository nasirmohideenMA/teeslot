-- Past rounds brought in from a club's previous scoring app: totals only, no hole-by-hole scores.
-- They count for the handicap with the differential and index the old app gave.
alter table rounds add column if not exists source text not null default 'app';
alter table rounds add column if not exists gross_total integer;
alter table rounds add column if not exists adjusted_total integer;
alter table rounds add column if not exists given_diff numeric(4,1);
alter table rounds add column if not exists given_index numeric(4,1);
alter table rounds add column if not exists course_name text;  -- played at another course
alter table rounds add column if not exists tee_label text;    -- tees as the old app named them
do $$ begin
  alter table rounds drop constraint if exists rounds_check1;
  alter table rounds drop constraint if exists rounds_scores_len;
  alter table rounds add constraint rounds_scores_len check (source = 'history' or array_length(scores, 1) = holes);
  alter table rounds drop constraint if exists rounds_source_check;
  alter table rounds add constraint rounds_source_check check (source in ('app', 'history') and (source = 'app' or gross_total is not null));
end $$;
-- One past round per member, day and score, so loading the same list twice adds nothing.
create unique index if not exists rounds_history_once on rounds (member_id, played_on, gross_total, coalesce(given_diff, 0), coalesce(course_name, ''))
  where source = 'history';

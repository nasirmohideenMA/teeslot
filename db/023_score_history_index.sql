-- Two past rounds on one day can share a score and differential (they differ in the index after).
drop index if exists rounds_history_once;
create unique index if not exists rounds_history_once on rounds (member_id, played_on, gross_total, coalesce(given_diff, 0), coalesce(given_index, 0), coalesce(course_name, ''))
  where source = 'history';

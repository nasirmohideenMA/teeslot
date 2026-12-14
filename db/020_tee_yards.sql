-- Official scorecard figures per set of tees: yards per hole (shown as the hole length instead of the
-- straight line measured on the map, which is shorter on doglegs) and the ladies' course rating and slope.
alter table tee_sets add column if not exists yards int[];
alter table tee_sets add column if not exists ladies_rating numeric(4,1);
alter table tee_sets add column if not exists ladies_slope int;

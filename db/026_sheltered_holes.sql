-- Holes the club marks as sheltered by trees: the wind felt there is taken lower than on an open hole.
alter table clubs add column if not exists sheltered_holes int[] not null default '{}';

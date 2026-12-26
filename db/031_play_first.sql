-- Play first: a club can show its ordinary members only Play (the course map with distances, and scoring if they
-- want it). The committee and staff (anyone with a staff or secretary role) always see the whole app, and the
-- secretary can give the whole app to any other member by name.
alter table clubs add column if not exists play_only boolean not null default false;
alter table members add column if not exists full_app boolean not null default false;

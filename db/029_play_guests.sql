-- Guests from other clubs who play here: they sign in with name and mobile, see only Play, and give their
-- own club handicap. Kept as members rows (so the on-course screens work unchanged) but never active, so they
-- never show in member lists, billing, bookings or competitions. Their rounds are casual: no handicap rounds.
alter table members add column if not exists play_guest boolean not null default false;
alter table members add column if not exists own_handicap numeric(4,1);  -- the guest's club handicap, typed by them
create index if not exists members_play_guest on members (club_id) where play_guest;

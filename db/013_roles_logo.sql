-- Club titles (Captain, Secretary, Treasurer, committees, Manager, Coach), the privacy consent switch and club logos.
-- Display title shown with the person's name. Null = ordinary member. What they may do is still role + permissions.
alter table members add column if not exists club_role text;
-- Ask each person for privacy consent at first sign-in. Off until the club rolls the app out to members.
alter table clubs add column if not exists consent_required boolean not null default false;
-- Folder in /public with the club's logo and app icons, e.g. '/clubs/pilikula'. Null = TeeSlot's own icons.
alter table clubs add column if not exists logo text;

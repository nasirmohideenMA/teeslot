-- Sample people for local testing only. Do not load in production.
insert into members (club_id, name, phone, category, role)
select c.id, v.name, v.phone, v.category, v.role from clubs c,
  (values ('Ravi Shetty', '9000000001', 'Life Member', 'member'),
          ('Anita Rao', '9000000002', 'Member', 'member'),
          ('Kiran Pai', '9000000003', 'Member', 'member'),
          ('Desk Staff', '9000000010', 'Staff', 'staff'),
          ('Club Secretary', '9000000020', 'Staff', 'admin')) as v(name, phone, category, role)
where c.slug = 'pilikula'
on conflict (club_id, phone) do nothing;

-- Ravi's wife, on his family account (for family billing tests).
insert into members (club_id, name, phone, category, role, family_of)
select c.id, 'Meera Shetty', '9000000004', 'Life Member', 'member', r.id
from clubs c join members r on r.club_id = c.id and r.phone = '9000000001'
where c.slug = 'pilikula'
on conflict (club_id, phone) do nothing;

-- One fake person for each club role, so every landing screen can be tried (numbers 90000000 41-47).
insert into members (club_id, name, phone, category, role, permissions, club_role)
select c.id, v.name, v.phone, v.category, 'staff', v.perms::text[], v.title from clubs c,
  (values ('Demo Captain', '9000000041', 'Member', '{teesheet,tournaments,events,reports}', 'Captain'),
          ('Demo Treasurer', '9000000042', 'Member', '{billing,reports}', 'Treasurer'),
          ('Demo Committee', '9000000043', 'Member', '{reports}', 'Committee member'),
          ('Demo Tournaments', '9000000044', 'Member', '{tournaments}', 'Tournament committee'),
          ('Demo Food', '9000000045', 'Member', '{charges}', 'F&B committee'),
          ('Demo Manager', '9000000046', 'Staff', '{}', 'Manager'),
          ('Demo Coach', '9000000047', 'Staff', '{academy}', 'Coach')) as v(name, phone, category, perms, title)
where c.slug = 'pilikula'
on conflict (club_id, phone) do nothing;
update members set club_role = 'Secretary'
where phone = '9000000020' and club_role is null and club_id = (select id from clubs where slug = 'pilikula');
-- The demo coach signs in with his member number and sees his own lessons.
insert into coaches (club_id, name, phone, member_id)
select m.club_id, m.name, m.phone, m.id from members m join clubs c on c.id = m.club_id
where c.slug = 'pilikula' and m.phone = '9000000047'
  and not exists (select 1 from coaches x where x.member_id = m.id);

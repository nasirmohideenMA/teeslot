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

-- Give the club's real coach the first sample coach's lessons, hours and batches (so his screen shows data).
with k as (select c.id cid, (select id from coaches where club_id=c.id and member_id is not null order by created_at limit 1) real_id,
  (select id from coaches where club_id=c.id and member_id is null order by name limit 1) sample_id from clubs c where c.slug='pilikula')
, a as (update lessons l set coach_id=k.real_id from k where l.coach_id=k.sample_id and k.real_id is not null returning 1)
, b as (update coach_hours h set coach_id=k.real_id from k where h.coach_id=k.sample_id and k.real_id is not null returning 1)
, d as (update batches x set coach_id=k.real_id from k where x.coach_id=k.sample_id and k.real_id is not null returning 1)
select (select count(*) from a) lessons,(select count(*) from b) hours,(select count(*) from d) batches;

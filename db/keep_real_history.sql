-- Members whose real past rounds were brought in from the previous app keep only real rounds:
-- sample rounds given to them by the sample data are removed. Run after any sample load.
begin;
delete from rounds r using clubs c
where c.id = r.club_id and c.slug = 'pilikula' and r.source <> 'history'
  and exists (select 1 from rounds h where h.member_id = r.member_id and h.source = 'history');
commit;

-- Once the club has its own competitions, the sample ones go: members see only the club's real events.
-- Run after any sample load (the sample refresh does). Entry fees the sample put on bills stay as sample bill lines.
begin;
delete from competitions s using clubs c
where c.id = s.club_id and c.slug = 'pilikula' and not s.real
  and exists (select 1 from competitions r where r.club_id = s.club_id and r.real);
commit;

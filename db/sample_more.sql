-- More sample activity for club 'pilikula' (test mode), run straight after db/sample_activity.sql (and sample_real_coach.sql).
-- Fills what the first load leaves empty: the secretary's, committee's and staff's own golf (bookings, rounds, bill,
-- competitions, lessons, events, family), scores waiting at every step, a drawn competition, an on-course round in play,
-- shots for My bag, visitors, applications at every stage, requests and a test outbox. Real members' own details are not
-- changed. New sample people are marked: family members have phones 0999xxxxxx, visitors 0998xxxxxx, applicants
-- 0997xxxxxx, and every invented name ends in "(sample)". Remove everything with db/wipe_sample.sql.
begin;
set local timezone='Asia/Kolkata';
create function pg_temp.r(s text)returns float8 language sql immutable as $$select('x'||substr(md5(s),1,8))::bit(32)::bigint/4294967296.0$$;
create function pg_temp.u()returns uuid language sql as $$select gen_random_uuid()$$;
create function pg_temp.c(d date,t time)returns timestamptz language sql as $$select least(now()-interval'1 hour',d+t)$$;
create function pg_temp.fy(d date)returns text language sql immutable as $$select y||'-'||lpad(((y+1)%100)::text,2,'0')from(select extract(year from d)::int-(extract(month from d)<4)::int y)x$$;
create function pg_temp.ds(d date,t time default null)returns text language sql immutable as $$select to_char(d,'DD Mon YYYY')||coalesce(to_char(t,' HH24:MI'),'')$$;
create function pg_temp.st(par int,sk float8,s text)returns int language sql immutable as $$select greatest(par-1,least(par+5,par+floor(sk/18.0+pg_temp.r(s)*2.2-0.6)::int))$$;

create temp table k as select c.id cid,current_date t,(billing->>'gstRate')::numeric rate,billing->'fees'fees,pg_temp.fy(current_date)fy,make_date(left(pg_temp.fy(current_date),4)::int,4,1)fs,
  (rules->>'guestFeeWeekday')::int gwd,(extras#>>'{range,slotPrice}')::int rsp,(extras#>>'{range,bucketPrice}')::int rbp,coalesce((extras#>>'{range,bays}')::int,8)bays,
  (select id from members where club_id=c.id and role='admin'and active order by created_at limit 1)adm,
  (select id from members where club_id=c.id and role<>'member'and active order by role desc,created_at limit 1)desk
  from clubs c where slug='pilikula';
do $$begin
  if not exists(select from bookings join k on club_id=cid)then raise exception'Run db/sample_activity.sql first';end if;
  if exists(select from members join k on club_id=cid where phone like'0999%')then raise exception'Already loaded. Run db/wipe_sample.sql, then load again';end if;
end$$;
create temp table ts as select id,par,rating::float8 rating,slope from tee_sets,k where club_id=cid and active order by name in('White','Blue')desc,rating desc limit 1;

-- Rounds loaded without a player's acceptance step count as accepted (the step came later).
update rounds set attested_at=coalesce(confirmed_at,created_at)from k where club_id=cid and attested_at is null and disputed_at is null;

-- People who run the club and also play: the secretary(s) first, then office-bearers and staff with a title.
create temp table p as select id,name,coalesce(family_of,id)acc,category cat,joined_on jo,role='admin'or name=any('{Abdul Saleem}')adm,
  row_number()over(order by role='admin'desc,name=any('{Abdul Saleem}')desc,created_at)::int j from members,k
  where club_id=cid and active and family_of is null and(role<>'member'or club_role is not null
    or name=any('{Abdul Saleem}'));  -- members the secretary tests with: as full as the office-bearers
alter table p add sk float8;
update p set sk=case when adm then 13+j else 8+floor(pg_temp.r(id||'psk')*16)end;
-- regular members, for partners
create temp table m as select id,name,coalesce(family_of,id)acc,row_number()over(order by pg_temp.r(id||'more'))::int hn from members,k where club_id=cid and role='member'and active and family_of is null;
-- the n-th member in a fixed shuffled order (wraps round on a short list)
create function pg_temp.mm(n int)returns uuid language sql as $$select id from m where hn=1+(n-1)%(select count(*)from m)::int$$;

-- Family members: two for each secretary, one for some members (marked phones 0999xxxxxx).
create temp table fam as select pg_temp.u()id,x.id of,x.cat,x.jo,v.w||' of '||split_part(x.name,' ',1)||' (sample)'name from p x,(values('Spouse'),('Junior'))v(w)where adm
  union all select pg_temp.u(),id,category,joined_on,'Spouse of '||split_part(name,' ',1)||' (sample)'from members,k where club_id=cid and role='member'and active and family_of is null and pg_temp.r(id||'fam')<.03;
insert into members(id,club_id,name,phone,category,family_of,joined_on,member_no)select f.id,cid,f.name,'0999'||lpad(row_number()over(order by f.name,f.id)::text,6,'0'),f.cat,f.of,f.jo,null from fam f,k;

-- Put them in real tee times: past rounds and the coming week (swap one non-booker member out of a booking).
create temp table cand as select distinct on(p.id,b.play_date)p.id pid,p.adm,p.j,b.id bid,b.play_date d,b.tee_time tt,x.id xid,x.member_id old,b.status
  from p,k,bookings b join booking_players x on x.booking_id=b.id
  where b.club_id=cid and b.status<>'cancelled'and b.reserved_time_id is null and b.tee_time between'05:30'and'09:30'and x.member_id is not null and x.member_id<>b.booked_by
    and x.member_id not in(select id from p)and b.play_date between t-58 and t+7 and b.play_date not in(t,t-14,t+4)
    and(b.play_date>t or b.status='checked_in')
  order by p.id,b.play_date,pg_temp.r(p.id||''||x.id);
delete from cand using k where not case when d>t then d-t in(1,2,3,5,6)and(cand.adm or d-t in(2,5))
  else pg_temp.r(pid||''||d)<case when cand.adm then .33 else .12 end end;
delete from cand where xid in(select xid from cand c group by xid having count(*)>1)and pid<>(select pid from cand c2 where c2.xid=cand.xid order by j limit 1);
delete from cand c where exists(select from cand o where o.bid=c.bid and o.j<c.j);
update booking_players b set member_id=pid from cand where b.id=xid;
update rounds r set member_id=pid from cand where r.booking_id=bid and r.member_id=old;
update rounds r set marker_id=pid from cand where r.booking_id=bid and r.marker_id=old;
-- the secretaries booked two of their coming tee times themselves (ones with no guests)
update bookings b set booked_by=pid,made_by=pid from(select distinct on(pid)pid,bid from cand c where adm and d>(select t from k)
  and not exists(select from booking_players g where g.booking_id=c.bid and g.guest_name is not null)order by pid,d)z where b.id=z.bid;
-- one waiting for a full tee time
insert into waitlist(club_id,play_date,tee_time,start_tee,member_id,status,created_at)select cid,b.play_date,b.tee_time,b.start_tee,p.id,'waiting',now()-interval'5 hours'
  from p,k,lateral(select*from bookings b where b.club_id=cid and b.play_date=t+3 and b.status='booked'and b.tee_time between'06:30'and'08:00'
    and(select count(*)from booking_players where booking_id=b.id)=4 and not exists(select from booking_players x where x.booking_id=b.id and x.member_id in(select id from p))order by b.tee_time limit 1)b where p.adm;

-- Their rounds: one per past round played, an improving trend, plus three older cards.
create temp table pr as select pg_temp.u()id,c.pid,c.bid,c.d,(select x.member_id from booking_players x where x.booking_id=c.bid and x.member_id is not null and x.member_id<>c.pid order by x.id limit 1)mk
  from cand c where c.d<(select t from k)and not exists(select from rounds r where r.booking_id=c.bid and r.member_id=c.pid)
  union all select pg_temp.u(),p.id,null,t-o,pg_temp.mm(1+(p.j*7+o)%50)from p,k,unnest('{75,100,130}'::int[])o;
delete from pr where mk is null;
insert into rounds(id,club_id,member_id,tee_set_id,played_on,holes,scores,marker_id,status,booking_id,confirmed_at,created_at,attested_at)
  select pr.id,cid,pid,ts.id,d,18,array(select pg_temp.st(par[h],sk+(t-d)/25.0,pr.id||''||h)from generate_series(1,18)h order by h),mk,'confirmed',bid,d+1+time'09:00',pg_temp.c(d,'13:00'),pg_temp.c(d,'13:05')
  from pr join p on p.id=pid,k,ts;
-- latest round of each secretary: the partner sent it and they still have to check it
update rounds r set status='pending',confirmed_at=null,attested_at=null,created_at=pg_temp.c(r.played_on,'12:40')
  from(select distinct on(member_id)id from rounds where member_id in(select id from p where adm)and booking_id is not null order by member_id,played_on desc)z where r.id=z.id;
-- partners' cards waiting for a secretary to confirm (their last two rounds together)
create temp table tc as select distinct on(c.pid,c.bid)c.pid,c.bid,c.d,x.member_id who from cand c join booking_players x on x.booking_id=c.bid
  where c.adm and c.d<(select t from k)and x.member_id is not null and x.member_id<>c.pid and x.member_id not in(select id from p)
  order by c.pid,c.bid,x.id;
delete from tc where bid not in(select bid from(select bid,row_number()over(partition by pid order by d desc)n from tc)z where n<=2);
delete from rounds r using tc where r.booking_id=tc.bid and r.member_id=tc.who;
insert into rounds(club_id,member_id,tee_set_id,played_on,holes,scores,marker_id,status,booking_id,created_at,attested_at)
  select cid,who,ts.id,d,18,array(select pg_temp.st(par[h],12+pg_temp.r(who||'k')*14,who||''||d||h)from generate_series(1,18)h order by h),pid,'pending',bid,pg_temp.c(d,'12:50'),pg_temp.c(d,'13:30')from tc,k,ts;
-- cards with the secretary: a disputed one, partners who never confirmed, one with no partner
insert into rounds(club_id,member_id,tee_set_id,played_on,holes,scores,marker_id,status,created_at,attested_at,disputed_at,reminded_at)
  select cid,m.id,ts.id,t-v.ago,18,array(select pg_temp.st(par[h],10+pg_temp.r(m.id||'k')*16,m.id||'ap'||h)from generate_series(1,18)h order by h),
    case when v.kind='nomark'then null else pg_temp.mm(m.hn+30)end,'pending',pg_temp.c(t-v.ago,'13:00'),
    case when v.kind in('remind','nomark')then pg_temp.c(t-v.ago,'13:10')end,case when v.kind='dispute'then pg_temp.c(t-v.ago,'18:00')end,
    case when v.kind='remind'then pg_temp.c(t-v.ago+2,'09:00')end
  from k,ts,(values(1,'dispute',2),(2,'remind',4),(3,'remind',5),(4,'nomark',3))v(n,kind,ago)join m on m.id=pg_temp.mm(300+v.n);

-- Every member gets rounds and a handicap: their last five rounds played (from the tee sheet) and three older cards.
create temp table nr as select m.id,9+floor(pg_temp.r(m.id||'sk')*22)::int sk from members m,k where m.club_id=cid and m.active and m.family_of is null
  and not exists(select from rounds r where r.member_id=m.id and r.status='confirmed');
create temp table nrr as select pg_temp.u()id,nr.id mid,nr.sk,b.id bid,b.play_date d,(select x.member_id from booking_players x where x.booking_id=b.id and x.member_id is not null and x.member_id<>nr.id order by x.id limit 1)mk
  from nr,k,lateral(select b.* from bookings b join booking_players x on x.booking_id=b.id and x.member_id=nr.id where b.club_id=cid and b.status='checked_in'and b.play_date<t
    and not exists(select from rounds r where r.booking_id=b.id and r.member_id=nr.id)order by b.play_date desc limit 5)b
  union all select pg_temp.u(),nr.id,nr.sk,null,t-o,(select x.id from members x where x.club_id=cid and x.role='member'and x.active and x.family_of is null and x.id<>nr.id order by pg_temp.r(x.id||''||nr.id||o)limit 1)
  from nr,k,unnest('{70,95,120}'::int[])o;
delete from nrr where mk is null;
insert into rounds(id,club_id,member_id,tee_set_id,played_on,holes,scores,marker_id,status,booking_id,confirmed_at,created_at,attested_at)
  select nrr.id,cid,mid,ts.id,d,18,array(select pg_temp.st(par[h],sk,nrr.id||''||h)from generate_series(1,18)h order by h),mk,'confirmed',bid,d+1+time'09:00',pg_temp.c(d,'13:00'),pg_temp.c(d,'13:05')
  from nrr,k,ts;

-- Competitions: the secretaries and committee enter today's, the finished medal and the Open; a drawn one in four days.
create temp table cs as select id,name,play_date d from competitions,k where club_id=cid;
create temp table sw as select e.id eid,e.member_id old,p.id pid,e.competition_id cid2 from p,k,lateral(select e.*from comp_entries e join cs on cs.id=e.competition_id
  where e.club_id=cid and e.status='entered'and e.member_id not in(select id from p)and(cs.d=t or cs.d=t-14 or cs.d=t+14 and p.adm)
  order by cs.id,e.created_at)e where false;
do $$declare x record;begin
  for x in select p.id,p.j from p order by j loop
    insert into sw select e.id,e.member_id,x.id,e.competition_id from comp_entries e join cs on cs.id=e.competition_id,k
      where e.club_id=cid and e.status='entered'and e.member_id not in(select id from p)and e.id not in(select eid from sw)
        and(cs.d=t and x.j<=6 or cs.d=t-14 and x.j<=10 or cs.d=t+14 and x.j<=2)
        and not exists(select from sw s where s.pid=x.id and s.cid2=e.competition_id)
        and not exists(select from comp_entries o where o.competition_id=e.competition_id and o.member_id=x.id)
      and e.id=(select e2.id from comp_entries e2 where e2.competition_id=e.competition_id and e2.status='entered'and e2.member_id not in(select id from p)
        and e2.id not in(select eid from sw)order by e2.group_no nulls last,e2.created_at limit 1);
  end loop;end$$;
update comp_entries e set member_id=pid,entered_by=pid from sw where e.id=eid;
update rounds r set member_id=pid from sw join comp_entries e on e.id=eid where r.id=e.round_id;
update rounds r set marker_id=pid from sw where r.marker_id=old and r.id in(select round_id from comp_entries where competition_id=sw.cid2);
update comp_scores s set updated_by=pid from sw where s.entry_id=eid and s.updated_by=old;
update comp_groups g set scorer_id=pid from sw where g.competition_id=cid2 and g.scorer_id=old;
update league_results l set member_id=pid from sw,cs where cs.id=cid2 and l.member_id=old and l.event_name=cs.name;
-- secretaries near the top of the order of merit: swap their league place with a high one
do $$declare x record;b record;a uuid;begin
  for x in select id,j from p where adm order by j loop
    select l.* into b from league_results l join k on l.club_id=cid where l.points>0 and l.member_id not in(select id from p)order by l.points desc,l.id offset x.j*2 limit 1;
    if b.id is null then continue;end if;
    select l.id into a from league_results l where l.club_id=b.club_id and l.event_name=b.event_name and l.played_on=b.played_on and l.member_id=x.id;
    if a is null then update league_results set member_id=x.id where id=b.id;
    else update league_results l set position=o.position,points=o.points from league_results o where(l.id,o.id)in((a,b.id),(b.id,a));end if;
  end loop;end$$;
update charges c set member_id=pid,account_id=p.acc from sw join p on p.id=pid join comp_entries e on e.id=eid where c.id=e.charge_id;

create temp table cp as select pg_temp.u()id,'Captain''s Prize'name,t+4 d,pg_temp.u()blk from k;
update bookings b set status='cancelled',cancelled_at=now()-interval'1 day',cancel_reason='Course closed for the Captain''s Prize'from cp,k
  where b.club_id=cid and b.play_date=cp.d and b.start_tee='1'and b.tee_time>='14:00'and b.tee_time<'15:00'and b.status<>'cancelled';
insert into blocks(id,club_id,play_date,start_time,end_time,start_tee,reason)select blk,cid,d,'14:00','15:00','1',name from cp,k;
insert into competitions(id,club_id,name,play_date,format,scoring,tee_set_id,max_field,entry_fee,open,entries_open,start_time,interval_min,start_tee,block_id,draw_published_at,sponsor_name,notes,created_by,created_at)
  select cp.id,cid,name,d,'individual','stableford',ts.id,24,50000,false,false,'14:00',10,'1',blk,now()-interval'1 day','Sample Sponsor (sample)','Prize-giving at the clubhouse after play.',adm,now()-interval'20 days'from cp,k,ts;
create temp table ce as select pg_temp.u()id,x.id mid,x.acc,row_number()over(order by x.o)::int-1 i,pg_temp.u()chg from(
  select id,acc,j o from p where j<=8 union all(select id,acc,100+n from generate_series(400,415)n join m on m.id=pg_temp.mm(n)order by n))x;

-- Bills: yearly dues (paid in part), a bar tab, range and lessons, the event and the Captain's Prize entry.
create temp table ch(id uuid,acc uuid,mid uuid,kind text,descr text,amt int,due date,ca timestamptz,per text);
insert into ch select pg_temp.u(),acc,null,'dues','Yearly dues '||fy,(fees->cat->>'yearly')::int*100,fs,greatest(fs,jo)+time'10:00',fy from p,k where fees->cat->>'yearly'>''and jo<=t
  and not exists(select from charges x where x.account_id=p.acc and x.kind='dues'and x.period=fy);
insert into ch select chg,acc,mid,'entry_fee','Entry fee: Captain''s Prize, '||pg_temp.ds(cp.d),50000,cp.d,now()-(14-i%10)*interval'1 day',null from ce,cp;
create temp table co as select id,name,lesson_minutes mins,coalesce(nullif(lesson_fee,0),150000)fee from coaches,k where club_id=cid and active order by member_id is null,created_at limit 1;
create temp table ls as select pg_temp.u()chg,p.id mid,p.acc,t+v.o d,v.tm st from p,k,(values(-9,'07:00'::time),(2,'16:00'),(6,'07:00'))v(o,tm)where p.adm;
alter table ls add done bool default false;
-- move each lesson to the nearest free hour of the coach's day (the real coach may already have one then)
do $$declare x record;begin
  for x in select*from ls order by d,mid loop
    update ls set st=(select h from generate_series(timestamp'2000-01-01 06:00',timestamp'2000-01-01 18:00',interval'1 hour')g,lateral(select g::time h)z
      where not exists(select from lessons l,co where l.coach_id=co.id and l.lesson_date=x.d and l.start_time=h)
        and not exists(select from ls o where o.done and o.d=x.d and o.st=h)
      order by abs(extract(epoch from h-x.st)),h limit 1),done=true where chg=x.chg;
  end loop;end$$;
insert into ch select chg,acc,mid,'lesson','Lesson with '||co.name||', '||pg_temp.ds(d,st),co.fee,d,pg_temp.c(d-3,'18:00'),null from ls,co;
create temp table rb as select pg_temp.u()chg,p.id mid,p.acc,t+v.o d,v.tm+(p.j-1)*interval'30 min'st,0 bay,v.bu from p,k,(values(-6,'06:30'::time,2),(-2,'17:00',1),(1,'17:30',2))v(o,tm,bu)where p.adm;
update rb set bay=coalesce((select b from generate_series(1,(select bays from k))b where not exists(select from range_bookings x,k where x.club_id=cid and x.play_date=rb.d and x.start_time=rb.st and x.bay=b)order by b limit 1),1);
insert into ch select chg,acc,mid,'range','Driving range bay '||bay||', '||pg_temp.ds(d,st)||', '||bu||' bucket'||case when bu>1 then's'else''end,100*(rsp+rbp*bu),d,pg_temp.c(d-1,'20:00'),null from rb,k;
create temp table sp as select pg_temp.u()chg,p.id mid,p.acc,t-i d,it.name n,it.price pr,1+(i%2)q from p,k,generate_series(1,25,4)i,
  lateral(select name,price from charge_items where club_id=cid order by pg_temp.r(p.id||'it'||i||name)limit 1)it where p.adm or i<10;
insert into ch select chg,acc,mid,'clubhouse','Clubhouse: '||n||case when q>1 then' × '||q else''end,pr*q,d,pg_temp.c(d,'13:00'),null from sp;
create temp table er as select pg_temp.u()chg,e.id ev,e.title,e.event_date d,p.id mid,p.acc,e.price_member pm,e.price_family pf,
  array(select f.id from members f where f.family_of=p.id)fm from p join events e on true,k where e.club_id=cid and e.event_date>=t and(p.adm or p.j%2=0)
  and not exists(select from event_rsvps r where r.event_id=e.id and r.member_id=p.id);
insert into ch select chg,acc,mid,'event',title||', '||pg_temp.ds(d)||' ('||(1+cardinality(fm))||' people)',pm+pf*cardinality(fm),d,now()-interval'2 days',null from er where pm>0;
create temp table cn as select*,case when kind='credit_note'then'CN/'else'INV/'end||pg_temp.fy(ca::date)ser from ch;
insert into charges(id,club_id,account_id,member_id,kind,description,amount,gst_rate,gst,doc_no,period,due_date,created_by,created_at)
  select cn.id,cid,acc,mid,kind,descr,amt,rate,round(amt*rate/100),ser||'/'||lpad((coalesce(last_no,0)+row_number()over(partition by ser order by ca,cn.id))::text,4,'0'),per,due,case when kind='dues'then adm end,ca
  from cn join k on true left join doc_counters on club_id=cid and series=ser;
insert into doc_counters(club_id,series,last_no)select cid,ser,count(*)from cn,k group by cid,ser on conflict(club_id,series)do update set last_no=doc_counters.last_no+excluded.last_no;
insert into comp_entries(id,club_id,competition_id,member_id,declared_index,status,charge_id,group_no,entered_by,created_at)
  select ce.id,cid,cp.id,mid,round((8+pg_temp.r(mid||'ix')*20)::numeric,1),'entered',chg,1+i/4,mid,now()-(14-i%10)*interval'1 day'from ce,cp,k;
insert into comp_groups(club_id,competition_id,group_no,tee_time,start_hole,scorer_id)select cid,cp.id,g,'14:00'::time+(g-1)*interval'10 min',1,(select mid from ce where i=(g-1)*4)from cp,k,generate_series(1,6)g;
insert into comp_prizes(club_id,competition_id,kind,place)select cid,cp.id,u,1 from cp,k,unnest('{gross,net}'::text[])u;
insert into lessons(club_id,coach_id,lesson_date,start_time,minutes,member_id,fee,status,charge_id,made_by,created_at)select cid,co.id,d,st,co.mins,mid,co.fee,'booked',chg,mid,pg_temp.c(d-3,'18:00')from ls,co,k;
insert into range_bookings(club_id,play_date,start_time,bay,buckets,member_id,amount,charge_id,made_by,created_at)select cid,d,st,bay,bu,mid,100*(rsp+rbp*bu),chg,mid,pg_temp.c(d-1,'20:00')from rb,k;
insert into charge_slips(club_id,member_id,item,quantity,unit_price,amount,charge_id,slip_date,created_by,created_at)select cid,mid,n,q,pr,pr*q,chg,d,desk,pg_temp.c(d,'13:00')from sp,k;
insert into event_rsvps(club_id,event_id,member_id,family_ids,people,amount,charge_id,created_at)select cid,ev,mid,fm,1+cardinality(fm),pm+pf*cardinality(fm),case when pm>0 then chg end,now()-interval'2 days'from er,k;
insert into payments(club_id,account_id,amount,method,reference,recorded_by,created_at)
  select cid,acc,round(sum(amt*(1+rate/100))*case when bool_or(p.adm)then .5 else 1 end)::int,'upi','UPI'||floor(pg_temp.r(acc||'pp')*1e12)::bigint,desk,now()-interval'20 days'
  from ch join p using(acc),k where kind='dues'group by cid,acc,desk;

-- Autopay: the first secretary has a mandate and one collection.
insert into autopay_mandates(id,club_id,account_id,set_up_by,scope,max_amount,status,gateway_ref,created_at,activated_at)
  select pg_temp.u(),cid,id,id,'dues_and_balance',5000000,'active','TEST-MANDATE-'||upper(left(md5(id::text),8)),now()-interval'40 days',now()-interval'40 days'from p,k where j=1
  and not exists(select from autopay_mandates a where a.account_id=p.id);

-- On the course right now: each secretary's four-ball, nine holes in.
create temp table pgp as select pg_temp.u()gid,p.id pid,p.sk from p where adm;
insert into play_groups(id,club_id,played_on,tee_set_id,holes,start_hole,created_by,status,created_at)select gid,cid,t,ts.id,18,1,pid,'playing',now()-interval'2 hours'from pgp,k,ts;
create temp table pp as select pg_temp.u()id,gid,pid,mid,pos,coalesce((select sk from p where id=mid),10+pg_temp.r(mid||'k')*14)sk from(
  select gid,pid,pid mid,0 pos from pgp union all select gid,pid,pg_temp.mm(500+(select j from p where id=pid)*3+n),n from pgp,generate_series(1,3)n)z;
insert into play_players(id,club_id,group_id,member_id,position)select id,cid,gid,mid,pos from pp,k;
insert into play_scores(club_id,player_id,hole,entered_by,strokes,putts,updated_at)
  select cid,pp.id,h,pid,pg_temp.st(par[h],pp.sk,pp.id||''||h),1+(pg_temp.r(pp.id||'pt'||h)<.55)::int+(pg_temp.r(pp.id||'p3'||h)<.08)::int,now()-(9-h)*interval'12 min'
  from pp,k,ts,generate_series(1,9)h;

-- My bag: marked shots, so each club shows the player's own distance.
insert into shots(club_id,member_id,played_on,hole,from_lat,from_lng,to_lat,to_lng,metres,golf_club,created_at)
  select cid,p.id,t-1-(i%40),1+i%18,lat,lng,lat+mt/111320.0,lng,round((mt)::numeric,1),c.n,now()-(1+i%40)*interval'1 day'
  from p,k,generate_series(0,79)i,
    lateral(select(array['Driver','3 wood','Hybrid','5 iron','6 iron','7 iron','8 iron','9 iron','Pitching wedge','Sand wedge'])[1+i%10]n,(array[225,205,178,165,155,146,136,126,114,85])[1+i%10]y)c,
    lateral(select c.y*.9144*(.86+pg_temp.r(p.id||'d'||i)*.2)mt)d,
    lateral(select coalesce((select(tees->0->>'lat')::float8 from course_holes where club_id=cid and hole=1+i%18),12.9276)lat,coalesce((select(tees->0->>'lng')::float8 from course_holes where club_id=cid and hole=1+i%18),74.8937)lng)g
  where p.adm;

-- Games looking for players: one posted by each secretary.
insert into game_posts(club_id,member_id,play_date,from_time,to_time,holes,note,status,created_at)select cid,id,t+2+j,'06:00','07:30',18,'Looking for two more','open',now()-interval'6 hours'from p,k where p.adm;
insert into game_post_players(post_id,club_id,member_id,joined_at)select g.id,g.club_id,g.member_id,g.created_at from game_posts g,k where g.club_id=cid and g.member_id in(select id from p where adm)
  union all select g.id,g.club_id,pg_temp.mm(600),g.created_at+interval'2 hours'from game_posts g,k where g.club_id=cid and g.member_id=(select id from p where j=1);

-- Visitors with coaching (pay at the desk).
create temp table vi as select pg_temp.u()id,n,'0998'||lpad(i::text,6,'0')ph,i from(values(1,'Rahul Menon (sample)'),(2,'Priya Nair (sample)'),(3,'Arun Iyer (sample)'),(4,'Sneha Kulkarni (sample)'),(5,'Vikram Das (sample)'))v(i,n);
insert into visitors(id,club_id,name,phone,created_at)select id,cid,n,ph,now()-i*interval'3 days'from vi,k;
create temp table vl as select pg_temp.u()fid,vi.id vid,co.id coach,co.mins,co.fee,t+(i-3)d,('07:00'::time+i*interval'1 hour')st,i from vi,co,k;
do $$declare x record;begin
  for x in select*from vl order by d,vid loop
    update vl set st=(select h from generate_series(timestamp'2000-01-01 06:00',timestamp'2000-01-01 18:00',interval'1 hour')g,lateral(select g::time h)z
      where not exists(select from lessons l where l.coach_id=x.coach and l.lesson_date=x.d and l.start_time=h)
        and not exists(select from ls where ls.d=x.d and ls.st=h)
        and not exists(select from vl o where o.fid<>x.fid and o.d=x.d and o.st=h and o.i<x.i)
      order by abs(extract(epoch from h-x.st)),h limit 1)where fid=x.fid;
  end loop;end$$;
insert into visitor_fees(id,club_id,visitor_id,kind,description,amount,gst,status,method,paid_at,recorded_by,created_at)
  select fid,cid,vid,'lesson','Lesson with '||(select name from co)||', '||pg_temp.ds(d,st),fee,round(fee*rate/100),case when d<t then'paid'else'due'end,
    case when d<t then'cash'end,case when d<t then d+st end,case when d<t then desk end,pg_temp.c(d-2,'17:00')from vl,k;
insert into lessons(club_id,coach_id,lesson_date,start_time,minutes,visitor_id,fee,status,fee_id,made_by,created_at)select cid,coach,d,st,mins,vid,fee,'booked',fid,desk,pg_temp.c(d-2,'17:00')from vl,k;

-- Membership applications at every step (marked phones 0997xxxxxx).
insert into membership_applications(club_id,token,name,phone,email,address,occupation,category,proposer_id,seconder_id,proposer_status,seconder_status,proposer_at,seconder_at,status,decision_note,decided_by,decided_at,created_at)
  select cid,md5(cid||'app'||n),nm,'0997'||lpad(n::text,6,'0'),null,'Placeholder address, Mangalore','Business',v.cat,pg_temp.mm(700+n*2),pg_temp.mm(701+n*2),
    ps,ss,case when ps<>'pending'then now()-(ago-1)*interval'1 day'end,case when ss<>'pending'then now()-(ago-2)*interval'1 day'end,st,note,
    case when st in('approved','declined')then adm end,case when st in('approved','declined')then now()-interval'1 day'end,now()-ago*interval'1 day'
  from k,(values(1,'Karthik Shenoy (sample)','PM','pending','pending','sponsors',null,2),(2,'Nisha Fernandes (sample)','SM','approved','approved','committee',null,6),
    (3,'Manoj Bhandary (sample)','CM','approved','approved','committee',null,9),(4,'Ashwin Alva (sample)','PM','approved','approved','approved','Welcome to the club.',20),
    (5,'Rohit Suvarna (sample)','TM','approved','declined','declined','Seconder withdrew support.',15))v(n,nm,cat,ps,ss,st,note,ago);

-- Requests to the secretary.
insert into member_requests(club_id,member_id,kind,details,status,handled_by,handled_at,created_at)select cid,pg_temp.mm(v.h),v.kind,v.d,v.st,case when v.st<>'open'then adm end,case when v.st<>'open'then now()-interval'1 day'end,now()-v.ago*interval'1 day'
  from k,(values(801,'change','Please change my category to Senior.','open',1),(802,'change','New address: Kadri, Mangalore.','open',3),(803,'delete','Please remove my details; I have moved abroad.','open',2),(804,'change','Spelling of my name.','done',8))v(h,kind,d,st,ago);

-- A fresh notice.
insert into notices(club_id,title,body,pinned,expires_on,sent_to,created_by,created_at)select cid,'Course open after the rain','All 18 holes open. Buggies on paths only today.',false,t+2,'all',adm,now()-interval'5 hours'from k;

-- Message outbox (test mode: kept in the app, never sent).
insert into messages(club_id,member_id,phone,channel,kind,body,status,created_at)
  select cid,mb.id,mb.phone,case when i%5=0 then'sms'else'whatsapp'end,v.kind,v.body,'test',now()-i*interval'97 min'
  from k,generate_series(0,29)i,lateral(select id,phone from members where id=case when i%3=0 then coalesce((select id from p where j=1+i/3%2),pg_temp.mm(900+i))else pg_temp.mm(900+i)end)mb,
  lateral(select*from(values(0,'booking_confirmed','Your tee time is booked.'),(1,'booking_added','You have been added to a tee time.'),(2,'competition_draw','The draw for the Captain''s Prize is out.'),
    (3,'dues','Your yearly dues are due.'),(4,'event','Year-end Family Dinner: booking confirmed.'),(5,'game_joined','A member joined your game.'),(6,'score','Please confirm your partner''s score.'))x(n,kind,body)where n=i%7)v;

discard temp;
commit;

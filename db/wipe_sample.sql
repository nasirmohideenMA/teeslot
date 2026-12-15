-- Wipe all activity for club 'pilikula' before go-live: bookings, scores, bills and payments, competitions, leagues,
-- events, games, notices, coaching, range, clubhouse charges, applications, autopay, requests, the message outbox,
-- on-course play, marked shots and the sample family members (phones 0999xxxxxx).
-- Keeps the club and its settings, members, tee sets and course map. Resets invoice and credit note numbers.
-- Pure SQL, one transaction, safe to run on a club with no activity (it then deletes nothing).
begin;

create temp table wk on commit drop as select id from clubs where slug = 'pilikula';
-- The club's own competitions, events, notices and order of merit (real = true) stay, with members' replies to its
-- events (except replies by the sample family members, who are removed at the end).
create temp table sc on commit drop as select id from competitions where club_id in (select id from wk) and not real;

delete from autopay_attempts where club_id in (select id from wk);
delete from autopay_mandates where club_id in (select id from wk);
delete from application_documents where club_id in (select id from wk);
delete from membership_applications where club_id in (select id from wk);
delete from interclub_games where club_id in (select id from wk);
delete from interclub_matches where club_id in (select id from wk);
delete from league_results where club_id in (select id from wk) and not real;
delete from league_seasons where club_id in (select id from wk) and not real;
delete from game_post_players where club_id in (select id from wk);
delete from game_posts where club_id in (select id from wk);
delete from event_rsvps where event_id in (select id from events where club_id in (select id from wk) and not real)
  or member_id in (select id from members where club_id in (select id from wk) and phone like '0999%');
delete from events where club_id in (select id from wk) and not real;
delete from charge_slips where club_id in (select id from wk);
delete from charge_items where club_id in (select id from wk);
delete from range_bookings where club_id in (select id from wk);
delete from notices where club_id in (select id from wk) and not real;
delete from attendance where club_id in (select id from wk);
delete from academy_fees where club_id in (select id from wk);
delete from enrolments where club_id in (select id from wk);
delete from batches where club_id in (select id from wk);
delete from lessons where club_id in (select id from wk);
delete from visitor_fees where club_id in (select id from wk);
-- Sample coaches only (no member record); the club's real coaches stay.
delete from coach_hours where coach_id in (select id from coaches where club_id in (select id from wk) and member_id is null);
delete from coaches where club_id in (select id from wk) and member_id is null;
delete from visitors where club_id in (select id from wk);
delete from tv_keys where club_id in (select id from wk);
delete from comp_matches where competition_id in (select id from sc);
delete from comp_prizes where competition_id in (select id from sc);
delete from comp_scores where competition_id in (select id from sc);
delete from comp_groups where competition_id in (select id from sc);
delete from comp_entries where competition_id in (select id from sc);
delete from competitions where id in (select id from sc);
delete from gps_positions where club_id in (select id from wk);
delete from shots where club_id in (select id from wk);
delete from member_requests where club_id in (select id from wk);
delete from standing_runs where club_id in (select id from wk);
delete from standing_requests where club_id in (select id from wk);
delete from reserved_times where club_id in (select id from wk);
delete from player_group_members where club_id in (select id from wk);
delete from player_groups where club_id in (select id from wk);
delete from waitlist where club_id in (select id from wk);
delete from play_groups where club_id in (select id from wk);
-- Real past rounds brought in from the previous app (source 'history') stay.
delete from rounds where club_id in (select id from wk) and source <> 'history';
delete from payments where club_id in (select id from wk);
delete from charges where club_id in (select id from wk);
delete from doc_counters where club_id in (select id from wk);
delete from booking_players where booking_id in (select b.id from bookings b where b.club_id in (select id from wk));
delete from bookings where club_id in (select id from wk);
delete from blocks where club_id in (select id from wk);
delete from messages where club_id in (select id from wk);
-- Sample family members, visitors' and applicants' details went above; sample family members have phones 0999xxxxxx.
delete from members where club_id in (select id from wk) and phone like '0999%';

commit;

-- Club membership number, e.g. "PM.123" (category code and number), as printed on the club's member list.
alter table members add column if not exists member_no text;

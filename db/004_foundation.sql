-- Shared pieces every module uses: staff permissions and the message outbox.

-- What each staff member may do. Empty means every staff area (the default before permissions existed).
alter table members add column if not exists permissions text[] not null default '{}';

-- Every WhatsApp or SMS the app wants to send. In test mode nothing leaves the app:
-- messages are kept here with status 'test' so the secretary can see what members would get.
create table if not exists messages (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  member_id  uuid references members(id) on delete set null,
  phone      text not null,
  channel    text not null default 'whatsapp' check (channel in ('whatsapp', 'sms')),
  kind       text not null,          -- e.g. 'booking_added', 'reminder', 'notice'
  body       text not null,
  status     text not null default 'test' check (status in ('test', 'queued', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  sent_at    timestamptz
);
create index if not exists messages_club on messages (club_id, created_at desc);

alter table messages enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on messages from anon, authenticated;
  end if;
end $$;

-- Errors that happen in people's browsers, so a crash on a phone can be seen and fixed. Kept short; old rows can be deleted.
create table if not exists client_errors (
  id bigserial primary key,
  at timestamptz not null default now(),
  path text,
  message text,
  stack text,
  ua text
);
alter table client_errors enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on client_errors from anon, authenticated;
  end if;
end $$;

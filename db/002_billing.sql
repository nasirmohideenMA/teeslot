-- TeeSlot billing: family links, charges (invoices and credit notes), payments.
-- All money is stored in paise (1 rupee = 100 paise).

alter table clubs add column if not exists billing jsonb not null default '{}'::jsonb;

alter table members add column if not exists family_of uuid references members(id);
alter table members add column if not exists joined_on date not null default current_date;
alter table members add column if not exists email text;
create index if not exists members_family on members (family_of);

-- A charge is one line on a member's account. Positive charges are invoices,
-- negative ones are credit notes. Each gets its own number when it is created.
create table if not exists charges (
  id                uuid primary key default gen_random_uuid(),
  club_id           uuid not null references clubs(id) on delete cascade,
  account_id        uuid not null references members(id),  -- the member who pays (family head)
  member_id         uuid references members(id),           -- who it is for, if different
  kind              text not null check (kind in ('joining', 'dues', 'guest_fee', 'interest', 'other', 'credit_note')),
  description       text not null,
  amount            integer not null,                       -- before GST, paise; negative for credit notes
  gst_rate          numeric(5, 2) not null default 0,
  gst               integer not null default 0,             -- paise
  total             integer generated always as (amount + gst) stored,
  doc_no            text not null,                          -- invoice or credit note number
  period            text,                                   -- e.g. '2026-27' for dues, '2026-12' for interest
  due_date          date not null default current_date,
  booking_player_id uuid references booking_players(id) on delete set null,
  credit_for        uuid references charges(id),            -- the invoice a credit note reverses
  created_by        uuid references members(id),
  created_at        timestamptz not null default now(),
  unique (club_id, doc_no)
);
create index if not exists charges_account on charges (account_id, created_at);
create unique index if not exists charges_one_per_period
  on charges (account_id, kind, period) where period is not null and kind in ('dues', 'interest');
create unique index if not exists charges_one_per_guest
  on charges (booking_player_id) where booking_player_id is not null and kind = 'guest_fee';

create table if not exists payments (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  account_id  uuid not null references members(id),
  amount      integer not null check (amount > 0),        -- paise credited to the account
  fee         integer not null default 0,                 -- convenience fee paid on top, paise
  method      text not null check (method in ('cash', 'cheque', 'upi', 'card', 'online')),
  reference   text,
  status      text not null default 'paid' check (status in ('pending', 'paid', 'failed')),
  gateway_order_id text unique,
  recorded_by uuid references members(id),
  created_at  timestamptz not null default now()
);
create index if not exists payments_account on payments (account_id, created_at);

-- Running numbers for invoices and credit notes, per club and financial year.
create table if not exists doc_counters (
  club_id uuid not null references clubs(id) on delete cascade,
  series  text not null,            -- e.g. 'INV/2026-27' or 'CN/2026-27'
  last_no integer not null default 0,
  primary key (club_id, series)
);

alter table charges enable row level security;
alter table payments enable row level security;
alter table doc_counters enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on charges, payments, doc_counters from anon, authenticated;
  end if;
end $$;

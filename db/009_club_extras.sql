-- Club extras: coaching, academy, non-member logins, coach pay, notices, driving range, clubhouse charges.
-- All money in paise.

-- Settings for lessons and the driving range (see src/lib/extras.ts for the defaults).
alter table clubs add column if not exists extras jsonb not null default '{}'::jsonb;

-- Non-members who sign in: parents of non-member juniors, lesson clients and outside coaches.
-- Kept apart from members on purpose: a visitor can never reach member pages or tee bookings.
create table if not exists visitors (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  name       text not null,
  phone      text not null check (phone ~ '^[0-9]{10}$'),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (club_id, phone)
);

-- Coaches: club staff or outside pros. Linked to a member login or a visitor login so they can sign in.
create table if not exists coaches (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references clubs(id) on delete cascade,
  name           text not null,
  phone          text,
  member_id      uuid references members(id) on delete set null,
  visitor_id     uuid references visitors(id) on delete set null,
  about          text,
  lesson_minutes integer not null default 60 check (lesson_minutes between 15 and 240),
  lesson_fee     integer not null default 0 check (lesson_fee >= 0),   -- paise before GST
  pay_mode       text not null default 'percent' check (pay_mode in ('percent', 'fixed')),
  lesson_share   integer not null default 0 check (lesson_share >= 0), -- percent, or paise per lesson
  session_mode   text not null default 'fixed' check (session_mode in ('percent', 'fixed')),
  session_share  integer not null default 0 check (session_share >= 0), -- percent of academy fees, or paise per session
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

-- Weekly hours when a coach takes lessons. weekday: 0 = Sunday.
create table if not exists coach_hours (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  coach_id   uuid not null references coaches(id) on delete cascade,
  weekday    integer not null check (weekday between 0 and 6),
  start_time time not null,
  end_time   time not null,
  check (end_time > start_time)
);
create index if not exists coach_hours_coach on coach_hours (coach_id);

-- Money a visitor owes the club (lessons, academy). Paid at the desk or online.
create table if not exists visitor_fees (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  visitor_id  uuid not null references visitors(id) on delete cascade,
  kind        text not null check (kind in ('lesson', 'academy')),
  description text not null,
  amount      integer not null,           -- paise before GST
  gst         integer not null default 0, -- paise
  total       integer generated always as (amount + gst) stored,
  status      text not null default 'due' check (status in ('due', 'paid', 'void', 'refund')),
  method      text,
  reference   text,
  gateway_order_id text unique,
  paid_at     timestamptz,
  recorded_by uuid references members(id),
  created_at  timestamptz not null default now()
);
create index if not exists visitor_fees_visitor on visitor_fees (visitor_id, created_at);

create table if not exists lessons (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs(id) on delete cascade,
  coach_id     uuid not null references coaches(id) on delete cascade,
  lesson_date  date not null,
  start_time   time not null,
  minutes      integer not null,
  member_id    uuid references members(id),
  visitor_id   uuid references visitors(id),
  fee          integer not null,          -- paise before GST
  status       text not null default 'booked' check (status in ('booked', 'cancelled')),
  late_cancel  boolean not null default false,
  charge_id    uuid references charges(id),
  fee_id       uuid references visitor_fees(id),
  notes        text,
  made_by      uuid,                      -- member or visitor who booked
  created_at   timestamptz not null default now(),
  cancelled_at timestamptz,
  check ((member_id is null) <> (visitor_id is null))
);
create unique index if not exists lessons_one_per_slot
  on lessons (coach_id, lesson_date, start_time) where status <> 'cancelled';
create index if not exists lessons_by_day on lessons (club_id, lesson_date);

-- Academy batches (a term of group coaching).
create table if not exists batches (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  name       text not null,
  coach_id   uuid references coaches(id) on delete set null,
  level      text not null default 'Juniors',
  days       integer[] not null,        -- weekdays, 0 = Sunday
  start_time time not null,
  end_time   time not null,
  start_date date not null,
  end_date   date not null,
  capacity   integer not null check (capacity > 0),
  fee        integer not null default 0 check (fee >= 0), -- paise before GST
  fee_mode   text not null default 'term' check (fee_mode in ('term', 'monthly')),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  check (end_date >= start_date)
);

-- A student in a batch: a member (or their family member), or a non-member junior whose parent is a visitor.
create table if not exists enrolments (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs(id) on delete cascade,
  batch_id     uuid not null references batches(id) on delete cascade,
  member_id    uuid references members(id),
  visitor_id   uuid references visitors(id),
  student_name text not null,
  birth_year   integer,
  status       text not null default 'active' check (status in ('active', 'left')),
  note         text,                    -- coach's progress note at term end
  rating       integer check (rating between 1 and 5),
  noted_at     timestamptz,
  created_by   uuid,
  created_at   timestamptz not null default now(),
  check ((member_id is null) <> (visitor_id is null))
);
create index if not exists enrolments_batch on enrolments (batch_id);
create unique index if not exists enrolments_one_member
  on enrolments (batch_id, member_id) where member_id is not null and status = 'active';

-- Each academy fee billed for an enrolment: 'term' or a month 'YYYY-MM'. Stops double billing.
create table if not exists academy_fees (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs(id) on delete cascade,
  enrolment_id uuid not null references enrolments(id) on delete cascade,
  period       text not null,
  amount       integer not null,
  charge_id    uuid references charges(id),
  fee_id       uuid references visitor_fees(id),
  created_at   timestamptz not null default now(),
  unique (enrolment_id, period)
);

create table if not exists attendance (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs(id) on delete cascade,
  enrolment_id uuid not null references enrolments(id) on delete cascade,
  session_date date not null,
  present      boolean not null,
  notified     boolean not null default false,
  marked_by    uuid,
  marked_at    timestamptz not null default now(),
  unique (enrolment_id, session_date)
);

create table if not exists notices (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs(id) on delete cascade,
  title       text not null,
  body        text not null default '',
  image       bytea,
  image_type  text,
  pinned      boolean not null default false,
  expires_on  date,
  sent_to     text,                     -- null, 'all' or a member category
  created_by  uuid references members(id),
  created_at  timestamptz not null default now(),
  check (image is null or octet_length(image) <= 102400)
);
create index if not exists notices_club on notices (club_id, created_at desc);

create table if not exists range_bookings (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  play_date  date not null,
  start_time time not null,
  bay        integer not null check (bay > 0),
  buckets    integer not null default 0 check (buckets >= 0),
  member_id  uuid references members(id),
  guest_name text,
  guest_phone text,
  amount     integer not null default 0, -- paise before GST
  charge_id  uuid references charges(id),
  paid       boolean not null default false, -- walk-ins: paid at the desk
  status     text not null default 'booked' check (status in ('booked', 'cancelled')),
  made_by    uuid references members(id),
  created_at timestamptz not null default now(),
  check ((member_id is null) <> (guest_name is null))
);
create unique index if not exists range_one_per_bay
  on range_bookings (club_id, play_date, start_time, bay) where status <> 'cancelled';

create table if not exists charge_items (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  name       text not null,
  section    text not null default 'Food',  -- Food, Drinks, Pro shop
  price      integer not null check (price >= 0), -- paise before GST
  active     boolean not null default true,
  unique (club_id, name)
);

create table if not exists charge_slips (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs(id) on delete cascade,
  member_id  uuid not null references members(id),
  item       text not null,
  quantity   integer not null default 1 check (quantity > 0),
  unit_price integer not null check (unit_price >= 0),
  amount     integer not null,
  charge_id  uuid references charges(id),
  slip_date  date not null,
  created_by uuid references members(id),
  created_at timestamptz not null default now()
);
create index if not exists charge_slips_day on charge_slips (club_id, slip_date);

alter table visitors enable row level security;
alter table coaches enable row level security;
alter table coach_hours enable row level security;
alter table visitor_fees enable row level security;
alter table lessons enable row level security;
alter table batches enable row level security;
alter table enrolments enable row level security;
alter table academy_fees enable row level security;
alter table attendance enable row level security;
alter table notices enable row level security;
alter table range_bookings enable row level security;
alter table charge_items enable row level security;
alter table charge_slips enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on visitors, coaches, coach_hours, visitor_fees, lessons, batches, enrolments, academy_fees,
      attendance, notices, range_bookings, charge_items, charge_slips from anon, authenticated;
  end if;
end $$;

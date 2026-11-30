create table repair_tender_monitor (
  recipient text primary key,
  activated_at bigint not null,
  checked_through bigint,
  initialized boolean not null default false
);

create table repair_tender_notice_cache (
  notice_id text primary key,
  revision text not null,
  summary jsonb,
  read_at timestamptz not null default now()
);

create table repair_tender_notifications (
  recipient text not null references repair_tender_monitor(recipient),
  notice_key text not null,
  notices jsonb not null,
  status text not null default 'pending'
    check (status in ('pending','sending','accepted','sent','failed','unknown')),
  task_id text,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (recipient, notice_key)
);

create index repair_tender_notifications_pending
  on repair_tender_notifications (recipient, next_attempt_at)
  where status in ('pending','accepted');

alter table repair_tender_monitor enable row level security;
alter table repair_tender_notice_cache enable row level security;
alter table repair_tender_notifications enable row level security;

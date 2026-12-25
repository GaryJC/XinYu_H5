-- One durable mapping per destination. Access to the target still requires
-- the normal DingTalk session and business permissions.
create table notification_short_links (
  code text primary key check (code ~ '^[A-Za-z0-9]{16}$'),
  destination text not null unique check (octet_length(destination) between 1 and 2048),
  created_at timestamptz not null default now()
);
alter table notification_short_links enable row level security;

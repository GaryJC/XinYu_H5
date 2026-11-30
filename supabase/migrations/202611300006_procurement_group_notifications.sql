alter table procurement_notification_jobs
  add column group_destination text,
  add column group_status text check (group_status in ('pending','sent','failed','unknown')),
  add column group_attempts integer not null default 0,
  add column group_next_attempt_at timestamptz,
  add column group_error text;

create index procurement_group_notifications_due
  on procurement_notification_jobs (shop_id, group_destination, group_next_attempt_at, created_at, id)
  where group_status = 'pending';

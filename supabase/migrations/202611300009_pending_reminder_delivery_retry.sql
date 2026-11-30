alter table personal_pending_deliveries
  add column attempts integer not null default 0,
  add column next_attempt_at timestamptz not null default now();

create index personal_pending_delivery_due
  on personal_pending_deliveries(next_attempt_at,id) where status='pending';
create index personal_pending_delivery_subject_history
  on personal_pending_deliveries(subject_id,recipient_id,id desc);
create index personal_inbox_target_actions
  on personal_inbox(recipient_id,shop_id,target_id,id desc) where notice_kind='action';

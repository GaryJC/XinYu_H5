drop index repair_tender_notifications_pending;
create index repair_tender_notifications_pending
  on repair_tender_notifications (recipient,next_attempt_at) where status='pending';

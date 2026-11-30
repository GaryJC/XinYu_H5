-- The workbench badge also checks escalations while the task panel is closed.
create index personal_pending_escalated_recipient
  on personal_pending_deliveries(recipient_id, subject_id)
  where level=1 and status<>'cancelled';

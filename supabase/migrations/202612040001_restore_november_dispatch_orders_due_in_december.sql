-- Restore visibility once, just like the December 4 manual correction.
create function restore_november_dispatch_order_due_in_december() returns trigger
language plpgsql as $$
begin
  delete from dispatch_search_only_orders h
  using work_orders wo
  where h.order_id = new.order_id and wo.id = h.order_id
    and wo.created_at >= timestamptz '2026-11-01 00:00+08'
    and wo.created_at < timestamptz '2026-12-01 00:00+08';
  return null;
end;
$$;

create trigger restore_december_due_on_dispatch_insert
after insert on dispatch_tasks
for each row when (
  nullif(new.data->>'dueAt', '')::timestamptz >= timestamptz '2026-12-01 00:00+08'
  and nullif(new.data->>'dueAt', '')::timestamptz < timestamptz '2027-01-01 00:00+08'
) execute function restore_november_dispatch_order_due_in_december();

create trigger restore_december_due_on_dispatch_update
after update of data on dispatch_tasks
for each row when (
  (old.data->>'dueAt') is distinct from (new.data->>'dueAt')
  and nullif(new.data->>'dueAt', '')::timestamptz >= timestamptz '2026-12-01 00:00+08'
  and nullif(new.data->>'dueAt', '')::timestamptz < timestamptz '2027-01-01 00:00+08'
) execute function restore_november_dispatch_order_due_in_december();

-- Cover changes saved before the triggers became active.
delete from dispatch_search_only_orders h
using work_orders wo, dispatch_tasks dt
where h.order_id = wo.id and dt.order_id = wo.id
  and wo.created_at >= timestamptz '2026-11-01 00:00+08'
  and wo.created_at < timestamptz '2026-12-01 00:00+08'
  and nullif(dt.data->>'dueAt', '')::timestamptz >= timestamptz '2026-12-01 00:00+08'
  and nullif(dt.data->>'dueAt', '')::timestamptz < timestamptz '2027-01-01 00:00+08';

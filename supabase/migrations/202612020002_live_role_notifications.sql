create table dispatch_role_broadcasts (
 event_id bigint references dispatch_events(id) on delete cascade,
 order_id text not null references work_orders(id) on delete cascade,
 shop_id text not null, kind text not null, role text not null, payload jsonb not null,
 lease_id uuid, next_attempt_at timestamptz not null default now(), error text,
 primary key(event_id,kind)
);
create index dispatch_role_broadcast_due on dispatch_role_broadcasts(next_attempt_at);
alter table dispatch_role_broadcasts enable row level security;

create table dispatch_inbox_checks (
 notification_id uuid primary key references dispatch_notifications(id) on delete cascade,
 next_attempt_at timestamptz not null default now(),lease_id uuid
);
create index dispatch_inbox_check_due on dispatch_inbox_checks(next_attempt_at);
alter table dispatch_inbox_checks enable row level security;

-- Existing development fixtures exercise the synchronous, local audience.
-- Live job rows must never create mail ahead of role resolution.
drop trigger inbox_scheduler on dispatch_scheduler_notifications;
drop trigger inbox_inspection on dispatch_inspection_notifications;
drop trigger inbox_procurement on procurement_notification_jobs;
drop trigger inbox_trip on vehicle_trip_notification_jobs;
drop trigger inbox_dispatch on dispatch_notifications;
create trigger inbox_scheduler after insert on dispatch_scheduler_notifications for each row
 when(current_setting('repair.live_roles',true) is distinct from 'on') execute function capture_personal_inbox();
create trigger inbox_inspection after insert on dispatch_inspection_notifications for each row
 when(current_setting('repair.live_roles',true) is distinct from 'on') execute function capture_inspection_inbox();
create trigger inbox_procurement after insert on procurement_notification_jobs for each row
 when(current_setting('repair.live_roles',true) is distinct from 'on') execute function capture_personal_inbox();
create trigger inbox_trip after insert on vehicle_trip_notification_jobs for each row
 when(current_setting('repair.live_roles',true) is distinct from 'on' or new.action not in ('create','cancel','depart')) execute function capture_personal_inbox();
create trigger inbox_dispatch after insert on dispatch_notifications for each row
 when(current_setting('repair.live_roles',true) is distinct from 'on' or current_setting('repair.verified_inbox',true)='on') execute function capture_personal_inbox();

create function queue_dispatch_inbox_check() returns trigger language plpgsql as $$
begin
 insert into dispatch_inbox_checks(notification_id) values(new.id);
 return new;
end $$;
create trigger check_dispatch_inbox after insert on dispatch_notifications for each row
 when(current_setting('repair.live_roles',true)='on' and current_setting('repair.verified_inbox',true) is distinct from 'on'
 and new.kind not in ('纸质委托书已创建','维修暂停','即将到期','检验项目待定','维修已提检','回审已提交'))
 execute function queue_dispatch_inbox_check();

create function capture_resolved_role_inbox() returns trigger language plpgsql as $$
begin
 if tg_table_name='procurement_notifications' then
  insert into personal_inbox(event_key,recipient_id,shop_id,title,summary,plate,target_key,target_id)
  select 'procurement:'||(new.payload->>'notificationBatchId'),new.recipient_id,new.shop_id,new.payload->>'title',
    coalesce(new.payload->>'summary',''),coalesce(new.payload->>'plate',''),
    case when new.tender_id is not null then 'procurementTender' else 'procurementReport' end,
    coalesce(new.tender_id::text,new.report_id::text)
  on conflict(recipient_id,event_key) do nothing;
 else
  insert into personal_inbox(event_key,recipient_id,shop_id,title,summary,plate,target_key,target_id)
  select 'trip:'||j.id,new.recipient_id,j.payload->>'shopId',
    case j.action when 'create' then '出车申请待审批' when 'cancel' then '出车申请已取消' when 'depart' then '车辆已出车' end,
    coalesce(j.payload->>'summary',j.payload->>'reason',''),coalesce(j.payload->'vehicle'->>'plate',''),'vehicleTrip',j.trip_id
  from vehicle_trip_notification_jobs j where j.id=new.job_id and j.action in ('create','cancel','depart')
  on conflict(recipient_id,event_key) do nothing;
 end if;
 return new;
end $$;
create trigger resolved_procurement_inbox after insert on procurement_notifications for each row
 when(current_setting('repair.live_roles',true)='on' and current_setting('repair.verified_inbox',true)='on') execute function capture_resolved_role_inbox();
create trigger resolved_trip_inbox after insert on vehicle_trip_notifications for each row
 when(current_setting('repair.live_roles',true)='on' and current_setting('repair.verified_inbox',true)='on') execute function capture_resolved_role_inbox();

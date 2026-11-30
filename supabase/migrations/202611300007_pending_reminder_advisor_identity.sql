-- Keep the original migrations compatible with databases already running the reminder branch.
-- Resolve recipients by the order owner ID when one exists.
create or replace function pending_order_snapshot(target text) returns jsonb language sql stable as $$
 select jsonb_build_object('order',jsonb_build_object('id',w.id,'shop_id',w.shop_id,'status',w.status,'advisor',w.advisor,'advisor_user_id',w.advisor_user_id,
 'vehicle_plate',w.vehicle_plate,'dispatch_no',w.dispatch_no,'customer_signature_review',w.customer_signature_review,
 'paper_order',w.paper_order,'legacy_sync_status',w.legacy_sync_status,'legacy_sync_error',w.legacy_sync_error),
 'dispatch',jsonb_build_object('stage',d.stage,'technician_id',d.technician_id,'inspector_id',d.inspector_id,'data',coalesce((select jsonb_object_agg(key,value) from jsonb_each(d.data) where key=any(array['items','technicianIds','participantIds','repairRound','assignedAt','executionMode','assignedBy','needsReview','workerSubmissions','repairPhotoWaivers'])), '{}'::jsonb)))
 from work_orders w left join dispatch_tasks d on d.order_id=w.id where w.id=target
$$;

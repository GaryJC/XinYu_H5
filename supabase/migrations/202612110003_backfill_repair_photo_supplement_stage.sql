set local lock_timeout = '2s';

do $$
declare
  retired_migration_at timestamptz;
begin
  -- Development databases that ran the retired migration need their inferred
  -- values reconsidered. Uploads recorded after that migration already carry
  -- the state that was saved by the upload service.
  if to_regclass('schema_migrations') is not null then
    select applied_at into retired_migration_at
    from schema_migrations
    where filename='202612110001_repair_photo_supplement_stage.sql';
  end if;

  with candidates as (
    select f.id, f.repair_photo_supplement_stage as previous_stage,
      case when state.detail->>'stage'='维修完成'
        and coalesce(state.detail->>'repairRound','0')=coalesce(f.repair_round,0)::text
        then '维修完成'
      end as upload_stage
    from files f
    left join lateral (
      select e.detail
      from dispatch_events e
      where e.order_id=f.order_id and e.at<f.created_at and e.detail->>'stage' is not null
      order by e.at desc,e.id desc
      limit 1
    ) state on true
    where f.kind='repair_progress_photo' and f.order_id is not null and f.upload_request_id is not null
      and (f.repair_photo_supplement_stage is null or f.created_at<retired_migration_at)
  )
  update files f set repair_photo_supplement_stage=c.upload_stage
  from candidates c
  where f.id=c.id
    and f.repair_photo_supplement_stage is not distinct from c.previous_stage
    and c.previous_stage is distinct from c.upload_stage;
end $$;

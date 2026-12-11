alter table files add column repair_photo_supplement_stage text;

-- Backfill uploads whose original workflow context identifies them as supplements.
-- A null value keeps older photographs with ambiguous provenance eligible as evidence.
with candidates as (
  select f.id, coalesce(event.detail->>'stage',
    case when r.completed_at < f.created_at then '维修完成' end, 'unknown') as stage,
    case when cardinality(u.roles)>0 then u.roles else array[u.role] end as roles,
    event.detail->>'executionMode' as execution_mode,
    event.detail->'projectExecutions' as project_executions
  from files f
  left join users u on u.id=f.uploaded_by
  left join dispatch_repair_rounds r on r.order_id=f.order_id and r.round_no=coalesce(f.repair_round,0)
  left join lateral (
    select e.detail
    from dispatch_events e
    where e.order_id=f.order_id and e.at<=f.created_at
      and coalesce(e.detail->>'repairRound','0')=coalesce(f.repair_round,0)::text
      and e.detail->>'stage' is not null
    order by e.id desc
    limit 1
  ) event on true
  where f.kind='repair_progress_photo' and f.order_id is not null and f.upload_request_id is not null
)
update files f set repair_photo_supplement_stage=c.stage
from candidates c
where f.id=c.id and (
  c.stage='维修完成'
  or (c.roles @> array['frontdesk'] and not (c.roles && array['technician','advisor','manager']))
  or (c.roles && array['advisor','manager'] and not (c.roles @> array['technician'])
    and c.execution_mode in ('internal','field')
    and coalesce(jsonb_typeof(c.project_executions->'outsourced'),'null')='null')
);

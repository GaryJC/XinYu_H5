create table dispatch_search_only_orders (
  order_id text primary key references work_orders(id) on delete cascade
);
alter table dispatch_search_only_orders enable row level security;

-- Freeze membership once. Later reviews, completions and imports do not change this cohort.
insert into dispatch_search_only_orders (order_id)
select wo.id from work_orders wo
left join dispatch_tasks dt on dt.order_id = wo.id
where wo.created_at >= timestamptz '2026-11-01 00:00:00+08'
  and wo.created_at < timestamptz '2026-12-01 00:00:00+08'
  and wo.status <> '待处理纸质委托书'
  and (wo.status in ('草稿','待客户签字') or
    coalesce(dt.stage <> '维修完成', wo.status not in ('待结算','完成')));

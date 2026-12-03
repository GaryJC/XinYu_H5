-- Add October orders to the existing frozen search-only list, regardless of repair status.
insert into dispatch_search_only_orders (order_id)
select id
from work_orders
where created_at >= timestamptz '2026-10-01 00:00:00+08'
  and created_at < timestamptz '2026-11-01 00:00:00+08'
on conflict (order_id) do nothing;

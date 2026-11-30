-- Drop the retired membership without granting advisor privileges to former inspectors.
with memberships as (
  select id, role, array_remove(case when cardinality(roles)=0 then array[role] else roles end, 'inspector') as remaining
  from users where role='inspector' or 'inspector'=any(roles)
)
update users u set
  roles=case when cardinality(m.remaining)=0 then array['employee'] else m.remaining end,
  role=case when m.role<>'inspector' then m.role else coalesce(m.remaining[1],'employee') end
from memberships m where m.id=u.id;

update users set inspector_role_member=('advisor'=any(roles) or role='advisor')
where inspector_role_member is distinct from ('advisor'=any(roles) or role='advisor');

alter table users drop constraint users_role_check, drop constraint users_roles_valid;
alter table users add constraint users_role_check check (role in ('advisor','frontdesk','manager','technician','warehouse','outsourcing','employee')),
  add constraint users_roles_valid check (roles <@ array['advisor','frontdesk','manager','technician','warehouse','outsourcing','employee']::text[]);

delete from dingtalk_role_mappings where app_role='inspector';
alter table dingtalk_role_mappings drop constraint dingtalk_role_mappings_app_role_check;
alter table dingtalk_role_mappings add constraint dingtalk_role_mappings_app_role_check check (app_role in ('advisor','frontdesk','manager','technician','warehouse','outsourcing'));

create or replace function capture_inspection_inbox() returns trigger language plpgsql as $$
begin
 insert into personal_inbox(event_key,recipient_id,shop_id,title,summary,plate,target_key,target_id)
 select 'dispatch:'||new.event_id::text||':待检验',u.id,w.shop_id,'待检验','请查看待检验维修项目',w.vehicle_plate,'dispatchOrder',w.id
 from dispatch_tasks d join work_orders w on w.id=d.order_id join users u on u.shop_id=w.shop_id
 where d.order_id=new.order_id and u.active and u.inspector_role_member is distinct from false
 and (case when cardinality(u.roles)>0 then u.roles else array[u.role] end) @> array['advisor']
 and d.stage in ('维修中','回审','待检验','暂停') and w.status not in ('草稿','待客户签字')
 and coalesce(d.data->>'executionMode','internal')<>'outsourced' and coalesce(d.data->>'needsReview','false')<>'true'
 and exists(select 1 from jsonb_array_elements(coalesce(nullif(d.data->'items','null'::jsonb),'[]'::jsonb)) i where i->>'status'='待检验')
 and (d.inspector_id is null or d.inspector_id=u.id)

 on conflict(recipient_id,event_key) do nothing;
 return new;
end $$;

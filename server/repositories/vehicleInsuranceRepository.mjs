import { vehicleManagerRoles } from '../../shared/roles.mjs';
import { randomUUID } from 'node:crypto';
import {notificationNextState} from './dispatchNotificationRepository.mjs';
export async function dueInsurance(database) {
  const { rows } = await database.query(`
    select id, shop_id, insurance_end::text as end_date, insurance_end - today as milestone
    from company_vehicles cross join (select (now() at time zone 'Asia/Shanghai')::date as today) clock
    where active and insurance_end in (today + 7, today + 1)
    union all
    select id,shop_id,previous_end::text,previous_end-today
    from company_vehicles cross join (select (now() at time zone 'Asia/Shanghai')::date as today) clock
    where active and previous_end in (today+7,today+1) and insurance_start>previous_end+1
  `);
  return rows;
}

export async function queueInsurance(database, car, ids) {
  await database.query(`
    insert into vehicle_insurance_notifications(id,vehicle_id,recipient_id,insurance_end,milestone)
    select $1 || u.id, v.id, u.id, $3::date, $4
    from company_vehicles v join users u on u.shop_id=v.shop_id
    where v.id=$2 and v.active and (v.insurance_end=$3::date or (v.previous_end=$3::date and v.insurance_start>v.previous_end+1))
      and $3::date - (now() at time zone 'Asia/Shanghai')::date=$4 and $4 in (1,7)
      and u.active and (case when $5::text[] is null then u.role=any($6::text[]) or u.roles && $6::text[]
        else u.dingtalk_user_id=any($5) end)
    on conflict(vehicle_id,insurance_end,milestone,recipient_id) do update
      set status='pending',next_attempt_at=now(),error='',retryable=false,locked_until=null,lease_id=null
      where vehicle_insurance_notifications.status='suppressed'
        and vehicle_insurance_notifications.attempts=0
        and vehicle_insurance_notifications.task_id is null
        and vehicle_insurance_notifications.delivery_submitted_at is null
  `, [randomUUID(),car.id,car.end_date,car.milestone,ids ?? null,vehicleManagerRoles]);
}

export async function claimInsurance(database) {
  const { rows } = await database.query(`
    with candidate as (
      select id from vehicle_insurance_notifications where status='pending'
        and next_attempt_at<=now() and (locked_until is null or locked_until<now())
      order by next_attempt_at,id for update skip locked limit 1
    )
    update vehicle_insurance_notifications n set lease_id=$1,locked_until=now()+interval '90 seconds'
    from candidate c where n.id=c.id returning n.*,n.insurance_end::text as end_date
  `, [randomUUID()]);
  return rows[0];
}
export async function sealInsurance(database,row,deliveryUserId){
  const {rows}=await database.query(`
    update vehicle_insurance_notifications
    set status='unknown',error='发送处理中；中断后需核对平台记录',attempts=attempts+1,
        delivery_user_id=$3,delivery_submitted_at=now()
    where id=$1 and lease_id=$2 and status='pending' and locked_until>now()
    returning *,insurance_end::text as end_date
  `,[row.id,row.lease_id,deliveryUserId||null]);
  return rows[0];
}
export async function insuranceContext(database,row){return (await database.query(`select v.plate,v.active as vehicle_active,(case when v.previous_end=$3::date and v.insurance_start>v.previous_end+1 then v.previous_end else v.insurance_end end)::text as end_date,v.shop_id as vehicle_shop,u.* from company_vehicles v join users u on u.id=$2 where v.id=$1`,[row.vehicle_id,row.recipient_id,row.end_date])).rows[0];}
export async function finishInsurance(database,row,result){
  const {status,delay}=notificationNextState(row,result);
  await database.query(`update vehicle_insurance_notifications
    set status=$3,task_id=coalesce($4,task_id),error=$5,retryable=$6,
        next_attempt_at=case when $7::integer is null then null else now()+make_interval(secs=>$7) end,
        locked_until=null,lease_id=null
    where id=$1 and lease_id=$2 and (status='unknown' or (status='pending' and locked_until>now()))`,
  [row.id,row.lease_id,status,result.taskId||null,result.error||'',!!result.retryable,delay]);
}

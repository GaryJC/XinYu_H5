import {randomUUID} from 'node:crypto';
import {pool,transaction} from '../database/pool.mjs';
import {listDingTalkRoleMembers} from '../integrations/dingtalk/liveRoles.mjs';

export async function processRoleBroadcast({db=pool,transact=transaction,list=listDingTalkRoleMembers}={}) {
  const lease=randomUUID();
  const {rows:[job]}=await db.query(`with due as (select event_id,kind from dispatch_role_broadcasts
    where next_attempt_at<=now() order by next_attempt_at for update skip locked limit 1)
    update dispatch_role_broadcasts j set lease_id=$1,next_attempt_at=now()+interval '5 minutes'
    from due where j.event_id=due.event_id and j.kind=due.kind returning j.*`,[lease]);
  if(!job)return false;
  try {
    const {ids}=await list([job.role],{coalesce:true});
    await transact(async client=>{
      const owned=await client.query('delete from dispatch_role_broadcasts where event_id=$1 and kind=$2 and lease_id=$3',[job.event_id,job.kind,lease]);
      if(!owned.rowCount)return;
      await client.query("set local repair.verified_inbox='on'");
      await client.query(`insert into dispatch_notifications(id,order_id,event_id,recipient_id,kind,payload)
        select gen_random_uuid(),w.id,$2,u.id,$3,$4 from work_orders w join users u on u.shop_id=w.shop_id
        where w.id=$1 and w.shop_id=$5 and u.active and u.dingtalk_user_id=any($6::text[])
        on conflict(event_id,recipient_id,kind) do nothing`,[job.order_id,job.event_id,job.kind,job.payload,job.shop_id,ids]);
    });
  } catch(error) {
    await db.query(`update dispatch_role_broadcasts set lease_id=null,next_attempt_at=now()+interval '1 minute',error=$4
      where event_id=$1 and kind=$2 and lease_id=$3`,[job.event_id,job.kind,lease,error.message]);
  }
  return true;
}


export async function processDispatchInboxCheck(prepare,{db=pool,transact=transaction}={}) {
  const lease=randomUUID();
  const {rows:[row]}=await db.query(`with due as (select notification_id from dispatch_inbox_checks
    where next_attempt_at<=now() order by next_attempt_at for update skip locked limit 1),
    claimed as (update dispatch_inbox_checks c set lease_id=$1,next_attempt_at=now()+interval '2 minutes'
    from due where due.notification_id=c.notification_id returning c.notification_id)
    select n.*,'pending' as previous_status from claimed join dispatch_notifications n on n.id=claimed.notification_id`,[lease]);
  if(!row)return false;
  const prepared=await prepare(row);
  if(prepared.result?.retryable){
    await db.query("update dispatch_inbox_checks set next_attempt_at=now()+interval '1 minute' where notification_id=$1 and lease_id=$2",[row.id,lease]);
    return true;
  }
  await transact(async client=>{
    const owned=await client.query('delete from dispatch_inbox_checks where notification_id=$1 and lease_id=$2',[row.id,lease]);
    if(!owned.rowCount||!prepared.notification)return;
    await client.query(`insert into personal_inbox(event_key,recipient_id,shop_id,title,summary,plate,target_key,target_id)
      select 'dispatch:'||coalesce(n.event_id::text,n.id::text)||':'||n.kind,u.id,u.shop_id,n.kind,
      coalesce(n.payload->>'summary',''),coalesce(n.payload->>'plate',''),
      case when n.kind='需确认用户签字' then 'workOrder' else 'dispatchOrder' end,w.id
      from dispatch_notifications n join work_orders w on w.id=n.order_id join users u on u.id=n.recipient_id
      where n.id=$1 and u.active and u.shop_id=w.shop_id and u.dingtalk_user_id=$2
      on conflict(recipient_id,event_key) do nothing`,[row.id,prepared.recipient]);
  });
  return true;
}

import {liveRolesEnabled} from '../config/liveRoles.mjs';
import {queueRoleBroadcast} from './dispatchRoleBroadcastRepository.mjs';
import {canInspect,technicianIds} from '../domain/dispatchPolicy.mjs';
import {dispatchReminderProjectKey,dispatchReminderProjects,dispatchReminderTargets,hasOnlyOutsourcedWorkRemaining} from '../domain/dispatchReminderTargets.mjs';
import {hasDeclinedWork,hasPendingInspection} from '../../shared/repairProgress.mjs';
import { hasAnyRole } from '../../shared/roles.mjs';
import { outsourcingMembership } from './outsourcingMembership.mjs';
import { randomUUID } from 'node:crypto';
import { pool } from '../database/pool.mjs';
import {canReceiveInspectionCompletion,inspectionCompletedKind} from '../domain/inspectionNotificationAudience.mjs';

export async function enqueueInspectionCompletion(client,task,next,eventId,actor,people,pendingItems) {
  const deferredBefore=Boolean(task.inspectionDeferredCount);
  const deferredAfter=pendingItems
    ? pendingItems.some(item=>item.source==='inspection'&&['pending','scheduled'].includes(item.inspectionState))
    : deferredBefore;
  if(next.stage!=='维修完成'||deferredAfter||(task.stage==='维修完成'&&!deferredBefore))return;
  const passedHere=next.executionMode!=='outsourced'&&next.items.some(item=>item.executionMode!=='outsourced'&&item.inspectedAt&&item.status==='已完工');
  if(!passedHere){
    if(!deferredBefore||!next.repairRound)return;
    const history=await client.query(`select 1 from dispatch_repair_rounds r
      where r.order_id=$1 and r.round_no<$2 and r.closed and coalesce(r.snapshot->>'executionMode','internal')<>'outsourced'
      and exists(select 1 from jsonb_array_elements(r.snapshot->'items') i where i->>'status'='已完工'
        and i->>'inspectedAt' is not null and coalesce(i->>'executionMode','internal')<>'outsourced') limit 1`,[next.orderId,next.repairRound]);
    if(!history.rowCount)return;
  }
  const payload={orderId:next.orderId,shopId:next.shopId,dispatchNo:next.dispatchNo,plate:next.plate,repairRound:next.repairRound||0,
    actorName:actor.name,summary:next.items.map(item=>item.name).join('、').slice(0,200)};
  if(liveRolesEnabled())return queueRoleBroadcast(client,{eventId,orderId:next.orderId,shopId:next.shopId,kind:inspectionCompletedKind,role:'frontdesk',payload});
  const recipients=people.filter(person=>canReceiveInspectionCompletion(next.shopId,person));
  if(!recipients.length)return;
  await client.query(`insert into dispatch_notifications(id,order_id,event_id,recipient_id,kind,payload)
    select recipient.id,$1,$2,recipient.user_id,$3,$4 from jsonb_to_recordset($5::jsonb) as recipient(id uuid,user_id text)
    on conflict(event_id,recipient_id,kind) do nothing`,[next.orderId,eventId,inspectionCompletedKind,JSON.stringify(payload),
    JSON.stringify(recipients.map(person=>({id:randomUUID(),user_id:person.id})))]);
}
// Claim and mark unknown BEFORE sending. A crashed send must never be blindly replayed.
export async function claimNotification(database=pool) {
  const {rows}=await database.query(`with candidate as (
    select id,status as previous_status from dispatch_notifications
    where status='pending' and next_attempt_at<=now()
      and (locked_until is null or locked_until<now())

    order by next_attempt_at,id for update skip locked limit 1
  ) update dispatch_notifications n set locked_until=now()+interval '90 seconds',lease_id=$1,
    status=case when c.previous_status='pending' then 'unknown' else n.status end,
    error=case when c.previous_status='pending' then '发送处理中；如进程中断需核对平台记录' else n.error end,
    attempts=n.attempts+case when c.previous_status='pending' then 1 else 0 end,
    polls=n.polls+case when c.previous_status='pending' then 0 else 1 end,
    updated_at=now()
    from candidate c where n.id=c.id returning n.*,c.previous_status`,[randomUUID()]);
  return rows[0];
}
export function notificationNextState(row,result) {
  if(result.roleLookupFailed)return {status:'pending',delay:60};
  let status=result.status; let delay=null;
  if(status==='failed' && result.retryable && row.attempts<5) {status='pending';delay=Math.min(3600,30*2**row.attempts);}
  // Platform acceptance is retained without paid automatic result polling.
  return {status,delay};
}
export async function finishNotification(row,result,database=pool) {
  const {status,delay}=notificationNextState(row,result);
  await database.query(`update dispatch_notifications set status=$3,attempts=greatest(0,attempts-case when $9 then 1 else 0 end),task_id=coalesce($4,task_id),error=$5,retryable=$6,
    delivery_user_id=coalesce($8::text,delivery_user_id),delivery_submitted_at=case when $8::text is not null then now() else delivery_submitted_at end,
    next_attempt_at=case when $7::integer is null then null else now()+make_interval(secs=>$7::integer) end,
    locked_until=null,lease_id=null,updated_at=now() where id=$1 and lease_id=$2`,
    [row.id,row.lease_id,status,result.taskId||null,result.error||'',Boolean(result.retryable),delay,result.deliveryUserId||null,Boolean(result.roleLookupFailed)]);
}
export async function notificationRecipient(id,database=pool) {
  const {rows}=await database.query(`select id,shop_id as "shopId",dingtalk_user_id,active,role,inspector_role_member, roles, ${outsourcingMembership} from users where id=$1`,[id]); return rows[0]?{...rows[0],inspectorRoleMember:rows[0].inspector_role_member,outsourcingRoleMember:rows[0].outsourcing_role_member}:undefined;
}

// New-project messages are actionable only while that recipient still owns the work.
export async function validateAddedRepairRecipient(row,user,database=pool) {
  if(!user?.active || user.id!==row.recipient_id || !Array.isArray(row.payload?.itemIds) || !row.payload.itemIds.length) return false;
  const {rows}=await database.query(`select w.shop_id,w.status as order_status,d.version,d.stage,d.data from work_orders w
    join dispatch_tasks d on d.order_id=w.id where w.id=$1`,[row.order_id]);
  const task=rows[0];
  if(!task || user.shopId!==task.shop_id || !['待接单','待开工','维修中','暂停','回审'].includes(task.stage)
    || (task.data.repairRound||0)!==row.payload.repairRound) return false;
  const data=task.data;
  const ids=data.technicianIds??(data.technicianId?[data.technicianId]:[]);
  const allowed=data.executionMode==='outsourced'
    ? user.id===data.assignedBy&&hasAnyRole(user,['manager','advisor'])
    : ids.includes(user.id)&&hasAnyRole(user,['technician']);
  if(!allowed||data.needsReview||['草稿','待客户签字','待处理纸质委托书'].includes(task.order_status))return false;
  const original=new Set(row.payload.itemIds);
  const items=(data.items||[]).filter(item=>original.has(item.id)
    && !['待检验','已完工'].includes(item.status) && (!item.responsibleId || item.responsibleId===user.id));
  if(!items.length)return false;
  return {...row,repairActionTaskVersion:task.version,repairActionOrderStatus:task.order_status,
    payload:{...row.payload,itemIds:items.map(item=>item.id),summary:items.map(item=>item.name).join('、').slice(0,200)}};
}

export const repairActionNotificationKinds=Object.freeze(['维修单回审','退回返工','人工催办']);

export async function validateRepairActionRecipient(row,user,database=pool) {
  if(!user?.active||user.id!==row.recipient_id)return false;
  const {rows:[record]}=await database.query(`select w.shop_id,w.status as order_status,d.stage,d.version,d.data,d.technician_id,d.inspector_id
    from work_orders w join dispatch_tasks d on d.order_id=w.id where w.id=$1`,[row.order_id]);
  if(!record||user.shopId!==record.shop_id||['草稿','待客户签字','待处理纸质委托书'].includes(record.order_status))return false;
  const task={items:[],...record.data,shopId:record.shop_id,stage:record.stage,technicianId:record.technician_id,inspectorId:record.inspector_id};
  if(task.needsReview||(task.repairRound||0)!==(row.payload?.repairRound||0))return false;
  const prepared={...row,repairActionTaskVersion:record.version,repairActionOrderStatus:record.order_status};
  if(row.kind==='人工催办'){
    if(!dispatchReminderTargets(task).includes(user.id))return false;
    const allowed=task.inspectorId===user.id&&hasPendingInspection(task)?canInspect(task,user)
      :task.executionMode==='outsourced'||hasOnlyOutsourcedWorkRemaining(task)||hasDeclinedWork(task)?hasAnyRole(user,['manager','advisor']):hasAnyRole(user,['technician']);
    if(!allowed)return false;
    const current=dispatchReminderProjects(task,user.id);
    const {reminderProjectKeys,itemIds}=row.payload||{};
    let items;
    if(Array.isArray(reminderProjectKeys)){
      const original=new Set(reminderProjectKeys);
      items=current.filter(item=>original.has(dispatchReminderProjectKey(item)));
      if(!items.length&&(original.size||current.length))return false;
    }else{
      // An older reminder has no proof that it belongs to a newer review or return.
      const original=Array.isArray(itemIds)&&itemIds.length?new Set(itemIds):undefined;
      items=current.filter(item=>(!original||original.has(item.id))&&!item.reviewRequestId&&!item.rejectionRequestId);
      if(!items.length&&(original||current.length))return false;
    }
    return {...prepared,payload:{...row.payload,itemIds:items.map(item=>item.id),summary:items.map(item=>item.name).join('、').slice(0,200)}};
  }
  if(!['待开工','维修中','暂停','回审'].includes(task.stage)||!technicianIds(task).includes(user.id)||!hasAnyRole(user,['technician']))return false;
  const review=row.kind==='维修单回审';
  if(review&&(task.stage!=='回审'||task.reviewTechnicianIds&&!task.reviewTechnicianIds.includes(user.id)))return false;
  const soleOwner=technicianIds(task).length===1?technicianIds(task)[0]:undefined;
  const {itemIds,actionRequestId,actionActorId,reason}=row.payload||{};
  const candidates=Array.isArray(itemIds)&&itemIds.length?new Set(itemIds):undefined;
  const open=task.items.filter(item=>item.executionMode!=='outsourced'&&(item.responsibleId||soleOwner)===user.id
    && !['待检验','已完工'].includes(item.status) && (!candidates||candidates.has(item.id))
    && (review?item.reviewRequestId===actionRequestId&&item.reviewActorId===actionActorId
      && !item.rejectionRequestId&&!item.rejectionActorId&&!item.rejectionReason:
      item.rejectionRequestId===actionRequestId&&item.rejectionActorId===actionActorId
      && (item.rejectionReason||task.rejectedItemIds?.includes(item.id))
      && (actionActorId||!reason||(item.rejectionReason||task.reworkReason)===reason.trim())));
  if(!open.length)return false;
  return {...prepared,payload:{...row.payload,itemIds:open.map(item=>item.id),summary:open.map(item=>item.name).join('、').slice(0,200)}};
}

// Both fanout workers call this while holding the work-order row lock. One
// submission is one notification per recipient, even with overlapping roles.
export async function hasSubmissionNotification(client,orderId,eventId,recipientId) {
 const {rows}=await client.query(`select 1 from dispatch_notifications
  where order_id=$1 and event_id=$2 and recipient_id=$3
   and kind in ('维修已提检','回审已提交','待检验') and status<>'failed' limit 1`,[orderId,eventId,recipientId]);
 return rows.length>0;
}

export async function legacyAssignmentRoles(row,db=pool) {
  const previousHandler=['任务已改派','派工已撤销','维修项目已删除'].includes(row.kind);
  const {rows:[event]}=await db.query(`select e.detail,
    (select prior.detail->>'executionMode' from dispatch_events prior
     where $3 and prior.order_id=e.order_id and prior.id<e.id and prior.detail ? 'executionMode'
     order by prior.id desc limit 1) as previous_mode
    from dispatch_events e where e.id=$1 and e.order_id=$2`,[row.event_id,row.order_id,previousHandler]);
  const mode=previousHandler?event?.previous_mode:event?.detail?.executionMode;
  if(row.kind==='维修项目已删除'&&event?.detail?.previousItems?.some(item=>item.executionMode==='outsourced'&&!event.detail.items?.some(current=>current.id===item.id))){
    return ['advisor','manager','technician'];
  }
  // Imported orders may lack the original assignment event. The existing queue
  // still identifies the recipient, who must currently hold a repair handler role.
  if(!mode&&previousHandler)return ['advisor','manager','technician'];
  return mode==='outsourced'?['advisor','manager']:['technician'];
}

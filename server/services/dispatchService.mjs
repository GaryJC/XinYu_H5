import {liveRolesEnabled} from '../config/liveRoles.mjs';
import {queueRoleBroadcast} from '../repositories/dispatchRoleBroadcastRepository.mjs';
import {dispatchReminderProjectKey,dispatchReminderProjects,dispatchReminderTargets} from '../domain/dispatchReminderTargets.mjs';
import {declinedWorkOffers} from '../../shared/repairProgress.mjs';
import {pendingPhotoWaivers} from '../../shared/repairPhotoWaiver.mjs';
import {suppressedDispatchNotificationKinds} from '../domain/notificationPolicy.mjs';
import {photoWaiverActions} from '../domain/repairPhotoWaiver.mjs';
import {sortDispatchTasks} from '../domain/dispatchTaskSort.mjs';
import { summarizeWarehouseOrder, matchesWarehouseOrderStatus, sortWarehouseRequests } from '../../shared/warehouseRequests.mjs';
import { pageResult } from '../domain/pagination.mjs';
import {filterDispatchTasks,countDispatchTaskStatuses,selectedWorkloadProjects} from '../domain/dispatchTaskFilters.mjs';
import {completedProjectMonth,technicianCompletedProjects} from '../domain/technicianCompletedProjects.mjs';
import {readCompletedProjectSnapshots} from '../repositories/technicianCompletedProjectsRepository.mjs';
import {reconcileInspectionDeferred} from '../domain/inspectionDeferred.mjs';
import {writePendingRepairs} from '../repositories/pendingRepairsRepository.mjs';
import {enqueueDeferredNotifications} from '../repositories/inspectionDeferredRepository.mjs';
import {partsSubmissionNotifications} from '../domain/partsSubmissionNotifications.mjs';
import {hasPendingInspection} from '../../shared/repairProgress.mjs';
import {canReceiveInspectionNotification} from '../domain/inspectionNotificationAudience.mjs';
import { readPendingRepairs } from '../repositories/pendingRepairsRepository.mjs';
import { inspectionReturnStats } from '../domain/inspectionReturnStats.mjs';
import { listInspectionReturns } from '../repositories/inspectionReturnRepository.mjs';
import { hasRole, hasAnyRole } from "../../shared/roles.mjs";
import {actionParts,individualRepair} from '../domain/individualRepair.mjs';
import {enqueueRepairWriteback,enqueueRoundWithdrawals} from '../repositories/repairWritebackRepository.mjs';
import {wakeRepairWriteback} from '../workers/repairWritebackWorker.mjs';
import { assertPartsPhotos, assertVehicleNameplate } from '../repositories/partsRequirementRepository.mjs';
import { repairCatalog,saveRepairRound } from '../repositories/repairRoundRepository.mjs';
import { hasActiveRepairRound } from '../domain/repairRounds.mjs';
import { markDispatchPlan } from '../repositories/dispatchPlanRepository.mjs';
import { randomUUID } from 'node:crypto';
import { transaction } from '../database/pool.mjs';
import { HttpError } from '../http/HttpError.mjs';
import { applyDispatchAction, technicianIds, validateDispatchRequest, dispatchMetric, completionRange } from '../domain/dispatchPolicy.mjs';
import { getDispatchTask, saveDispatchTask, dispatchPeople, readDispatchPeople, dispatchDetail, listDispatchTasks, assertRepairPhotoRecorded } from '../repositories/dispatchRepository.mjs';
import {enqueueInspectionCompletion} from '../repositories/dispatchNotificationRepository.mjs';
export { dispatchPeople, readDispatchPeople, dispatchDetail };
export const metricKeys=['pendingAccept','unstarted','working','paused','inspection','completed','overdue','rework'];
export async function queryDispatchTasks(actor, query={}) {
  const completedWorkload = query.workloadState==='completed' && query.counts!=='true';
  let workloadProjects;
  if(completedWorkload) {
    if(!hasAnyRole(actor,['manager','advisor'])) throw new HttpError(403,'无权查看维修工负荷');
    if(!query.technicianId || query.personal==='true' || query.partsStatus) throw new HttpError(400,'维修工项目状态筛选无效');
    const month=completedProjectMonth(query.workloadMonth);
    const snapshots=await readCompletedProjectSnapshots(actor.shopId,query.technicianId,undefined,query);
    workloadProjects=technicianCompletedProjects(snapshots,query.technicianId,month);
  }
  const tasks = await listDispatchTasks(actor,undefined,query);
  if(query.counts==='true') return {...Object.fromEntries(['待派工','维修中','待检验'].map(stage=>[stage,filterDispatchTasks(tasks,actor,{stage}).length])),photoApprovalCount:hasAnyRole(actor,['manager','advisor'])?tasks.reduce((count,task)=>count+pendingPhotoWaivers(task).filter(entry=>entry.applicantId!==actor.id).length,0):0};
  if(query.workloadState && !completedWorkload) workloadProjects=selectedWorkloadProjects(tasks,query);
  const completedOrderIds=completedWorkload?new Set(workloadProjects.map(project=>project.orderId)):undefined;
  const filtered = completedOrderIds
    ? filterDispatchTasks(tasks.filter(task=>completedOrderIds.has(task.orderId)),actor,{...query,workloadState:undefined,technicianId:undefined,includeCompleted:'true'})
    : filterDispatchTasks(tasks,actor,query,undefined,workloadProjects);
  if(query.partsStatus) {
    if(!['all','待备料','部分备齐','备料完成'].includes(query.partsStatus))throw new HttpError(400,'配件状态无效');
    const orders=filtered.flatMap(task=>{
      const warehouseSummary=summarizeWarehouseOrder(task);
      return warehouseSummary?[{...task,warehouseSummary,partsRequirement:undefined,partsRequests:undefined}]:[];
    });
    const matching=status=>orders.filter(task=>matchesWarehouseOrderStatus(task.warehouseSummary,status));
    const counts=Object.fromEntries(['待备料','部分备齐','备料完成'].map(status=>[status,matching(status).length]));
    if(query.search||query.partsStatus==='all')counts.all=orders.length;
    const items=sortWarehouseRequests(matching(query.partsStatus),query.partsSort,task=>task.warehouseSummary.recordedAt);
    return {...pageResult(items,query),counts};
  }
  const sorted=sortDispatchTasks(filtered,actor,query);
  if(query.page===undefined) return sorted;
  const page=pageResult(sorted,query);
  if(query.workloadDetails==='true' && workloadProjects) {
    const namesByOrder=new Map(page.items.map(task=>[task.orderId,[]]));
    for(const {orderId,name} of workloadProjects) namesByOrder.get(orderId)?.push(name);
    page.items=page.items.map(task=>({...task,workloadProjectNames:namesByOrder.get(task.orderId)}));
  }
  return {...page,counts:countDispatchTaskStatuses(tasks,actor,query)};
}
export async function myRepairCounts(actor) {
  if(!hasAnyRole(actor, ['technician','outsourcing'])&&!actor.outsourcingRoleMember) throw new HttpError(403,'仅维修工可查看本人任务数量');
  const tasks=await listDispatchTasks(actor,undefined,{personal:'true'});
  const count=stage=>filterDispatchTasks(tasks,actor,{personal:'true',stage}).length;
  return {
    pendingAccept:count('待接单'),
    inProgress:count('进行中'),
    inspection:count('待检验'),
    review:count('回审'),
    completed:count('维修完成')
  };
}
export async function technicianSummaries(actor,query={}) {
  if(!hasAnyRole(actor, ['manager','advisor'])) throw new HttpError(403,'无权查看维修工负荷');
  const range=completionRange(query.from,query.to);
  const [tasks,people]=await Promise.all([listDispatchTasks(actor),readDispatchPeople(actor)]);
  const returns = inspectionReturnStats(await listInspectionReturns(actor.shopId, range));
  return people.filter(p=>hasRole(p, 'technician') || returns.has(p.id) || tasks.some(t=>technicianIds(t).includes(p.id))).map(p=> {
    const own=tasks.filter(t=>technicianIds(t).includes(p.id));
    return {id:p.id,name:p.name,active:p.active,...(returns.get(p.id) || {returnedItemCount:0,returnedItemOccurrences:0}),current:own.filter(t=>t.stage!=='维修完成').length,
      ...Object.fromEntries(metricKeys.map(k=>[k,own.filter(t=>dispatchMetric(t,k,range.from,range.to)).length]))};
  });
}
export async function executeDispatchAction(actor,id,raw,runTransaction=transaction) {
  const input=validateDispatchRequest(raw);
  await runTransaction(client=>executeDispatchActionInTransaction(client,actor,id,input));
  wakeRepairWriteback();
  return dispatchDetail(actor,id);
}
export async function executeDispatchActionInTransaction(client,actor,id,raw,pendingRepair) {
    const input=validateDispatchRequest(raw);
    const task=await getDispatchTask(client,id,actor,true);
    const previous=await client.query('select request_body from dispatch_events where order_id=$1 and actor_id=$2 and request_id=$3',[id,actor.id,input.requestId]);
    if(previous.rows[0]) {
      // JSONB normalizes key order. Compare canonical values rather than raw serialization.
      const normalize=value=>Array.isArray(value)?value.map(normalize):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,normalize(item)])):value;
      const canonical=value=>JSON.stringify(normalize(value));
      if(canonical(previous.rows[0].request_body)!==canonical(input)) throw new HttpError(409,'请求编号已用于其他操作');
      return;
    }
    await client.query('select id from users where shop_id=$1 order by id for share',[actor.shopId]);
    const people=await dispatchPeople(actor,client);
    const currentActor=people.find(p=>p.id===actor.id);
    if(!currentActor?.active || currentActor.role!==actor.role) throw new HttpError(403,'当前员工权限已变化，请重新登录');
    if(input.action==='retry-inspection-notifications') {
      const {rows:jobs}=await client.query('select status,error from dispatch_inspection_notifications where order_id=$1 order by event_id desc limit 1',[id]);
      if(task.inspectorId || !jobs[0]?.error || jobs[0].status==='ready') throw new HttpError(409,'当前无需重试检验通知');
    }
    if(input.action==='reopen-repair'||input.action==='edit-repair-items'||input.repairItems!==undefined) task.repairCatalog=await repairCatalog(client,task);
    if(input.reworkItemIds?.length){
      const pending=await readPendingRepairs(client,id,true);
      if(pending.items.some(p=>p.source==='inspection'&&p.inspectionState!=='completed'&&input.reworkItemIds.includes(p.itemId)))throw new HttpError(409,'待定或已撤销项目不能通过普通返工恢复，请使用待定项目入口');
    }
    const next=applyDispatchAction(task,input,currentActor,people);
    let inspectionPendingItems;
    if(['inspect','complete-outsourced'].includes(input.action)) {
      const pending=await readPendingRepairs(client,id,true);
      const updated=reconcileInspectionDeferred(pending.items,task,next,input,currentActor,new Date().toISOString());
      if(JSON.stringify(updated)!==JSON.stringify(pending.items))await writePendingRepairs(client,id,updated);
      inspectionPendingItems=updated;
    }
    const remainingIds=input.repairItems ? new Set(next.items.map(item=>item.id)) : undefined;
    const removedProjects=remainingIds ? task.items.filter(item=>!remainingIds.has(item.id)) : [];
    let removedConfirmations=[];
    if(removedProjects.length) {
      const pending=await readPendingRepairs(client,id);
      const removedById=new Map(removedProjects.map(item=>[item.id,item]));
      removedConfirmations=pending.items.filter(entry=>entry.scheduled&&removedById.has(entry.itemId));
      for(const entry of removedConfirmations) {
        if(entry.source==='inspection') throw new HttpError(409,'请通过检验待定项目的撤销入口处理');
        const item=removedById.get(entry.itemId);
        if(!['待开工','待领料'].includes(item.status)||item.startAt||item.startedBy||item.finishAt||item.finishedBy||item.inspectedAt||item.inspectedBy)
          throw new HttpError(409,'仅待开工的客户确认项目可直接删除');
      }
      if(removedConfirmations.length) {
        const retained=pending.items.filter(entry=>!removedConfirmations.includes(entry));
        await writePendingRepairs(client,id,retained);
      }
    }

    if(pendingRepair) {
      const added=next.items.find(i=>!task.items.some(old=>old.id===i.id));
      if(!added)throw new HttpError(409,'追加项目生成失败');
      added.id=pendingRepair.itemId;
      if(pendingRepair.additional){next.roundKind='additional';next.rework=false;}
      if(!pendingRepair.additional&&task.stage!=='待派工'&&task.executionMode!=='outsourced'&&!people.some(p=>p.id===added.responsibleId&&p.active&&hasRole(p,'technician')))throw new HttpError(400,'请选择本店有效维修工');
      next.repairItemIdFloor=Math.min(next.repairItemIdFloor||0,added.id);
    }

    if(['complete-outsourced','submit-review','submit-order','submit'].includes(input.action)) {
      const mixedOutsourced=input.action==='complete-outsourced'&&Boolean(task.projectExecutions?.outsourced);
      const personalPhoto=input.action==='complete-outsourced'?mixedOutsourced:individualRepair(task);
      await assertRepairPhotoRecorded(client,task,personalPhoto?actor.id:undefined,actor.id,next,mixedOutsourced);
    }
    const parts=actionParts(next,input,actor);
    const preparationGroups=input.preparationGroups?.map(group=>({...group,partsRequirement:actionParts(next,{partsOwnerId:group.partsOwnerId},actor)}));
    const preparedForRecipient=recipient=>preparationGroups?.map(group=>({...group,items:group.items.filter(item=>item.recipientId===recipient)})).filter(group=>group.items.length);
    // Reacceptance preserves an existing request; only new/edited applications require a nameplate.
    if(input.action==='record-parts'||input.action==='accept'&&!actionParts(task,input,actor))await assertVehicleNameplate(client,task,parts);
    if(['accept','record-parts','edit-parts'].includes(input.action))await assertPartsPhotos(client,task,parts,input.action==='edit-parts'?undefined:actor.id);
    if(input.action!=='update-technicians') await saveRepairRound(client,task,next,currentActor,input.action);
    await saveDispatchTask(client,next,{metadataOnly:input.action==='update-due'||photoWaiverActions.includes(input.action),techniciansOnly:input.action==='update-technicians'});
    if(input.action==='assign') await markDispatchPlan(client,id);
    const detail={photoWaiver:photoWaiverActions.includes(input.action)?next.repairPhotoWaivers?.find(entry=>input.action==='request-photo-waiver'?entry.applicantId===actor.id:entry.id===input.waiverId):undefined,deferredItemIds:input.deferredItemIds,deferredReason:input.deferredReason,preparationGroups,partsPreparation:input.partsPreparation,partsIssue:input.partsIssue,reassignItemIds:input.reassignItemIds,previousItems:input.repairItems||['send-review','reassign','inspect'].includes(input.action)?task.items:undefined,partsRequirement:parts,roundKind:next.roundKind,repairRound:next.repairRound,items:next.items,reworkItemIds:input.reworkItemIds,additionalItems:input.additionalItems,workHours:next.workHours,previousWorkHours:task.workHours,executionMode:next.executionMode,projectExecutions:next.projectExecutions,contractor:next.contractor,outsourcingMode:next.outsourcingMode,stage:next.stage,note:input.note,reason:input.reason,pauseReason:input.pauseReason,itemId:input.itemId,rejectedItemIds:input.rejectedItemIds,
      technicianName:next.technicianName,previousTechnicianName:task.technicianName,inspectorName:next.inspectorName,dueAt:next.dueAt,urgent:next.urgent,previousDueAt:task.dueAt};
    if(removedConfirmations.length) detail.removedConfirmations=removedConfirmations;
    const {rows:[event]}=await client.query(`insert into dispatch_events(order_id,actor_id,actor_name,request_id,request_body,action,detail) values($1,$2,$3,$4,$5,$6,$7) returning id`,[id,actor.id,actor.name,input.requestId,JSON.stringify(input),input.action,JSON.stringify(detail)]);
    if(input.deferredItemIds?.length)await enqueueDeferredNotifications(client,task,next,event.id,currentActor,'deferred',input.deferredItemIds,input.deferredReason,people,input.requestId);
    if(['inspect','complete-outsourced'].includes(input.action)&&next.stage==='维修完成')await enqueueRepairWriteback(client,next,event.id);
    if(input.action==='inspect'&&next.stage!=='维修完成'&&next.repairRound) {
      const withdrawn=[...(input.deferredItemIds??[]),...(input.rejectedItemIds??[])];
      if(withdrawn.length)await enqueueRoundWithdrawals(client,next,event.id,withdrawn);
    }
    if(input.action==='edit-repair-items'&&task.stage!=='维修完成'&&next.stage==='维修完成')await enqueueRepairWriteback(client,next,event.id,{deferValidation:true});
    if(['inspect','complete-outsourced','edit-repair-items'].includes(input.action))
      await enqueueInspectionCompletion(client,task,next,event.id,currentActor,people,inspectionPendingItems);
    await client.query('insert into audit_logs(order_id,actor,action) values($1,$2,$3)',[id,actor.name,`派工：${input.action}${input.reason?` · ${input.reason}`:''}`]);
    if(input.action==='retry-scheduler-notifications') {
      if(!input.notificationJobId) throw new HttpError(400,'请选择派工通知任务');
      const result=await client.query(`update dispatch_scheduler_notifications set status='pending',error='',attempts=0,next_attempt_at=now(),locked_until=null,lease_id=null,updated_at=now()
        where event_id::text=$1 and order_id=$2 and kind<>all($3::text[]) and error<>'' and status in ('pending','failed') and (locked_until is null or locked_until<now()) returning event_id`,[input.notificationJobId,id,suppressedDispatchNotificationKinds]);
      if(!result.rowCount) throw new HttpError(409,'该通知任务已停用、无需重试或正在处理中');
      return;
    }
    if(input.action==='retry-notification') {
      if(!input.notificationId) throw new HttpError(400,'请选择通知');
      const result=await client.query(`update dispatch_notifications n set status='pending',error='',attempts=0,polls=0,task_id=null,delivery_user_id=null,delivery_submitted_at=null,result_queried_at=null,next_attempt_at=now(),updated_at=now(),locked_until=null,lease_id=null
        where n.id::text=$1 and n.order_id=$2 and n.status='failed' and (n.locked_until is null or n.locked_until<now())
        and n.kind<>all($3::text[])
        and not (n.kind in ('维修已提检','回审已提交','待检验') and exists(
          select 1 from dispatch_notifications sibling where sibling.order_id=n.order_id and sibling.event_id=n.event_id
          and sibling.recipient_id=n.recipient_id and sibling.id<>n.id
          and sibling.kind in ('维修已提检','回审已提交','待检验') and sibling.status<>'failed')) returning n.id`,[input.notificationId,id,suppressedDispatchNotificationKinds]);
      if(!result.rowCount) throw new HttpError(409,'已停用的通知不能重试；其他通知仅明确失败且没有同次提检通知在发送或已送达时可重试');
      return;
    }
    const recipients=[];
    const add=(recipient,kind)=>{ if(recipient) recipients.push({recipient,kind}); };
    const handlers=t=>t.executionMode==='outsourced' ? people.filter(p=>p.active && p.id===t.assignedBy).map(p=>p.id) : technicianIds(t);
    const addHandlers=(t,kind)=>handlers(t).forEach(id=>add(id,kind));
    const assignmentSummary=(t,recipient)=>t.items.filter(item=>!t.projectExecutions||item.responsibleId===recipient).map(item=>item.name).join('、').slice(0,200);
    const removedProjectHandlers=item=>task.executionMode==='outsourced'||item.executionMode==='outsourced'
      ? [task.assignedBy].filter(Boolean)
      : item.responsibleId?[item.responsibleId]:technicianIds(task);
    const removedFor=recipient=>removedProjects.filter(item=>removedProjectHandlers(item).includes(recipient));
    const removedRecipients=new Set(removedProjects.flatMap(removedProjectHandlers));
    removedRecipients.forEach(recipient=>add(recipient,'维修项目已删除'));
    const addedProjects=input.action==='edit-repair-items'?next.items.filter(item=>!task.items.some(previous=>previous.id===item.id)):[];
    const additionalFor=recipient=>next.items.filter(item=>!item.responsibleId||item.responsibleId===recipient);
    const addedFor=recipient=>addedProjects.filter(item=>item.responsibleId?item.responsibleId===recipient:handlers(next).includes(recipient));
    if(task.stage!=='待派工') {
      const addedRecipients=new Set(addedProjects.flatMap(item=>item.responsibleId?[item.responsibleId]:handlers(next)));
      addedRecipients.forEach(recipient=>add(recipient,'新增维修项目'));
    }
    const changedProjectIds=input.reassignItemIds??(input.action==='edit-repair-items'?next.items.filter(item=>{
      const previous=task.items.find(previous=>previous.id===item.id);
      return previous&&item.responsibleId&&item.responsibleId!==previous.responsibleId;
    }).map(item=>item.id):[]);
    const projectReassignment=changedProjectIds.length>0;
    if(projectReassignment) {
      const affected=new Set([...task.items,...next.items].filter(i=>changedProjectIds.includes(i.id)).map(i=>i.responsibleId).filter(Boolean));
      affected.forEach(id=>add(id,'项目改派'));
    } else {
      if(input.action==='reoffer'&&declinedWorkOffers(task).length&&!task.feedback)declinedWorkOffers(task).forEach(([id])=>recipients.push({recipient:id,kind:'新派工',payload:{summary:next.items.filter(item=>item.responsibleId===id).map(item=>item.name).join('、').slice(0,200),notice:'请重新确认本人接单。'}}));
      else if(input.action==='assign'&&next.projectExecutions)handlers(next).forEach(recipient=>recipients.push({recipient,kind:'新派工',payload:{summary:assignmentSummary(next,recipient)}}));
      else if(['assign','reassign','reoffer','reconcile','reopen-repair'].includes(input.action) && next.stage!=='维修完成') addHandlers(next,input.action==='reopen-repair'?(next.roundKind==='additional'?'追加维修派工':'返工派工'):'新派工');
      if(['reassign','cancel'].includes(input.action)) addHandlers(task,input.action==='cancel'?'派工已撤销':'任务已改派');
    }
    const schedulerKind={decline:'无法接单'}[input.action];
    if(schedulerKind) {
      const payload={orderId:id,plate:next.plate,dispatchNo:next.dispatchNo,summary:next.items.filter(i=>next.workerOffers?.[actor.id]?i.responsibleId===actor.id:true).map(i=>i.name).join('、').slice(0,200),dueAt:next.dueAt,actorId:actor.id,actorName:actor.name,reason:input.reason||input.note||''};
      await client.query('insert into dispatch_scheduler_notifications(event_id,order_id,kind,payload) values($1,$2,$3,$4)',[event.id,id,schedulerKind,JSON.stringify(payload)]);
    }
    if(hasPendingInspection(next)&&(['submit-review','submit-order','retry-inspection-notifications'].includes(input.action)
      ||task.inspectorId&&!next.inspectorId)) {
      await client.query(`insert into dispatch_inspection_notifications(event_id,order_id) values($1,$2) on conflict do nothing`,[event.id,id]);
    }
    recipients.push(...partsSubmissionNotifications(task,next,input,actor,people,{roleBroadcast:liveRolesEnabled()}));
    const addPartsHandlers=kind=>next.executionMode!=='outsourced'&&parts?.ownerId?add(parts.ownerId,kind):next.projectExecutions?.outsourced?add(next.assignedBy,kind):addHandlers(next,kind);
    if(input.action==='edit-parts') addPartsHandlers('配件需求已调整');
    if(input.action==='accept'&&parts?.preparedAt&&!parts?.issuedAt) addPartsHandlers('配件可领取');
    if(input.action==='confirm-parts') {if(input.preparationGroups)[...new Set(input.preparationGroups.flatMap(group=>group.items.map(row=>row.recipientId)))].forEach(id=>add(id,'配件可领取'));else if(input.partsPreparation)[...new Set(input.partsPreparation.map(row=>row.recipientId))].forEach(id=>add(id,'配件可领取'));else addPartsHandlers('配件可领取');}
    if(input.action==='issue-parts') {
      const issuedIds=input.partsIssue?[...new Set(input.partsIssue.map(row=>row.recipientId))]:parts?.recipientIds||[];
      issuedIds.forEach(id=>add(id,'配件已出库'));
    }
    if((input.action==='submit' || input.action==='reassign-inspection')
      && (liveRolesEnabled()?Boolean(next.inspectorId):canReceiveInspectionNotification(next,people.find(person=>person.id===next.inspectorId)))) add(next.inspectorId,'待检验');
    if(input.action==='send-review') {
      for(const recipient of next.reviewTechnicianIds??handlers(next)){
        const items=next.items.filter(item=>item.executionMode!=='outsourced'&&item.responsibleId===recipient);
        recipients.push({recipient,kind:'维修单回审',payload:{actionRequestId:input.requestId,actionActorId:actor.id,itemIds:items.map(item=>item.id),summary:items.map(item=>item.name).join('、').slice(0,200)}});
      }
    }
    if(input.action==='inspect' && input.rejectedItemIds?.length) {
      const rejected=next.items.filter(item=>input.rejectedItemIds.includes(item.id)&&item.responsibleId);
      for(const recipient of new Set(rejected.map(item=>item.responsibleId))){
        const items=rejected.filter(item=>item.responsibleId===recipient);
        recipients.push({recipient,kind:'退回返工',payload:{actionRequestId:input.requestId,actionActorId:actor.id,itemIds:items.map(item=>item.id),summary:items.map(item=>item.name).join('、').slice(0,200)}});
      }
    }
    if(['submit-order','submit-review'].includes(input.action)&&hasPendingInspection(next)
      && (liveRolesEnabled()?Boolean(next.inspectorId):canReceiveInspectionNotification(next,people.find(person=>person.id===next.inspectorId)))) add(next.inspectorId,'待检验');
    if(input.action==='remind') {
      const targets=dispatchReminderTargets(task);
      if(!targets.length) throw new HttpError(409,'没有可催办的处理人');
      if(targets.some(recipient=>!people.some(p=>p.id===recipient&&p.active)))
        throw new HttpError(409,'当前处理人已停用或不存在，请先调整责任人');
      const {rows:recent}=await client.query("select distinct recipient_id from dispatch_notifications where order_id=$1 and recipient_id=any($2::text[]) and kind='人工催办' and created_at>now()-interval '10 minutes'",[id,targets]);
      const limited=new Set(recent.map(row=>row.recipient_id));
      const eligible=targets.filter(recipient=>!limited.has(recipient));
      if(!eligible.length)throw new HttpError(429,'同一任务对同一人十分钟内只能催办一次');
      for(const recipient of eligible) {
        const items=dispatchReminderProjects(task,recipient);
        recipients.push({recipient,kind:'人工催办',payload:{reminderProjectKeys:items.map(dispatchReminderProjectKey),
          itemIds:items.map(item=>item.id),summary:items.map(item=>item.name).join('、').slice(0,200)}});
      }
    }
    for(const {recipient,role,kind,payload} of recipients) {
      const message={shopId:next.shopId,repairRound:next.repairRound||0,orderId:id,plate:next.plate,dispatchNo:next.dispatchNo,actorName:actor.name,itemIds:kind==='新增维修项目'?addedFor(recipient).map(i=>i.id):kind==='追加维修派工'?additionalFor(recipient).map(i=>i.id):undefined,summary:(kind==='配件可领取'&&preparationGroups?preparedForRecipient(recipient).flatMap(group=>group.items.map(row=>{const item=group.partsRequirement.items[row.index];return `${item.name} ${item.quantity}${item.unit}`;})):kind==='配件可领取'&&input.partsPreparation?input.partsPreparation.filter(row=>row.recipientId===recipient).map(row=>{const item=parts.items[row.index];return `${item.name} ${item.quantity}${item.unit}`;}):kind==='配件已出库'&&input.partsIssue?input.partsIssue.filter(row=>row.recipientId===recipient).map(row=>{const item=parts.items[row.index];return `${item.name} ${item.quantity}${item.unit}`;}):kind==='追加维修派工'?additionalFor(recipient).map(i=>i.name):kind==='维修项目已删除'?removedFor(recipient).map(i=>i.name):kind==='新增维修项目'?addedFor(recipient).map(i=>i.name):kind==='项目改派'?next.items.filter(i=>changedProjectIds.includes(i.id)&&(i.responsibleId===recipient||task.items.some(old=>old.id===i.id&&old.responsibleId===recipient))).map(i=>`${i.name} → ${i.responsibleName}`):next.items.map(i=>i.name)).join('、').slice(0,200),dueAt:next.dueAt,preparationGroups:preparedForRecipient(recipient)?.map(group=>({partsOwnerId:group.partsOwnerId,partsRecordedAt:group.partsRequirement.recordedAt,partsRevision:group.partsRequirement.revision,items:group.items.map(row=>({index:row.index,preparedAt:group.partsRequirement.items[row.index].preparedAt}))})),partsPreparation:input.partsPreparation?.filter(row=>row.recipientId===recipient).map(row=>({index:row.index,preparedAt:parts.items[row.index].preparedAt})),partsOwnerId:parts?.ownerId,partsRecordedAt:parts?.recordedAt,partsRevision:parts?.revision,notice:input.action==='send-review'?'维修单已进入回审，请重新核对并编辑本人维修项目后提交回审。':kind==='维修项目已删除'?'所列维修项目已删除，无需继续施工；其他项目按原安排执行。':kind==='新增维修项目'?'所列项目已新增，请查看并安排施工。':kind==='追加维修派工'?'客户已确认追加维修，请接单处理。':kind==='项目改派'?'仅所列项目变更负责人，其他项目及工单进度保持不变。':input.action==='edit-parts'?'仓管已整理配件需求，请查看最新清单。':input.action==='confirm-parts'?'本次所列配件已备齐，请到仓库领取；其他未通知配件仍在备料。':input.action==='issue-parts'?(parts?.issuedAt?'本批配件已全部交接出库，请查看本人领料明细。':'本次所列配件已交接出库，其余配件继续待处理。'):'',reason:input.reason||(input.action==='send-review'?input.note:'')||'',...payload};
      if(['新派工','返工派工','派工已撤销','任务已改派','项目改派','维修项目已删除'].includes(kind)){
        const source=['派工已撤销','任务已改派','维修项目已删除'].includes(kind)?task:next;
        const external=source.executionMode==='outsourced'||(kind==='维修项目已删除'&&removedFor(recipient).some(item=>item.executionMode==='outsourced'));
        message.handlerRoles=external?['manager','advisor']:['technician'];
      }
      if(role)await queueRoleBroadcast(client,{eventId:event.id,orderId:id,shopId:next.shopId,kind,role,payload:message});
      else await client.query(`insert into dispatch_notifications(id,order_id,event_id,recipient_id,kind,payload) values($1,$2,$3,$4,$5,$6) on conflict(event_id,recipient_id,kind) do nothing`,[randomUUID(),id,event.id,recipient,kind,JSON.stringify(message)]);
    }
}

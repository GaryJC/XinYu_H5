import {hasPendingInspection,allWorkersHaveItems,isIndividualRepair,hasUnpreparedSharedParts,personalWorkOffer,personalFeedback,isReworkTask} from '../../shared/repairProgress.mjs';
import { hasRole,hasAnyRole } from "../../shared/roles.mjs";
import {beginPendingItems} from './partsRequirement.mjs';
import {HttpError} from '../http/HttpError.mjs';
const workers=task=>task.technicianIds??(task.technicianId?[task.technicianId]:[]);
export const individualRepair=isIndividualRepair;
export function hasSubmittedPersonalWork(task,ownerId) {
  const own=task.items.filter(item=>item.responsibleId===ownerId);
  return individualRepair(task)&&own.length>0&&own.every(item=>['待检验','已完工'].includes(item.status))
    && Boolean(task.workerSubmissions?.[ownerId]||task.stage==='待检验'||own.every(item=>item.status==='已完工'));
}
export function personalParts(task,ownerId) {return task.partsRequests?.find(p=>p.ownerId===ownerId);}
export function actionParts(task,input,actor) {
  if(input.action==='record-parts'&&task.projectExecutions?.outsourced&&actor.id===task.assignedBy&&hasAnyRole(actor,['manager','advisor'])&&!input.partsOwnerId)return task.partsRequirement;
  const owner=input.partsOwnerId??(['accept','record-parts'].includes(input.action)&&individualRepair(task)?actor.id:undefined);
  return owner?personalParts(task,owner):task.partsRequirement;
}
// Run an existing transition against one worker's items, then merge only that scope.
export function applyIndividualAction(task,input,actor,people,now,apply,{personalEditing=false}={}) {
  const repairActions=['start-order','submit-order','start','finish','pick','edit-repair-items','pause','resume'];
  const warehouse=['edit-parts','confirm-parts','issue-parts'].includes(input.action);
  const personal=workers(task).includes(actor.id)&&(hasAnyRole(actor, ['technician','outsourcing'])||actor.outsourcingRoleMember);
  const offer=personalWorkOffer(task,actor.id);
  if(input.action==='decline'&&personal&&individualRepair(task)) {
    if(!hasRole(actor,'technician'))throw new HttpError(403,'仅当前维修工可执行此操作');
    if(task.stage!=='待接单'&&!(offer?.status==='pending'&&['待开工','维修中','回审'].includes(task.stage)))throw new HttpError(409,'任务已接单，不能拒单');
    if(personalFeedback(task,actor.id))throw new HttpError(409,'已反馈无法接单，请等待服务顾问处理');
    if(!input.reason?.trim())throw new HttpError(400,'请填写原因或交接说明');
    return {...structuredClone(task),version:task.version+1,workerOffers:{...task.workerOffers,[actor.id]:{status:'declined',name:actor.name,reason:input.reason.trim(),at:now}}};
  }
  const scopedParts=warehouse&&input.partsOwnerId || personal&&['accept','record-parts'].includes(input.action)&&individualRepair(task);
  const schedulingEdit=input.action==='edit-repair-items'&&!personalEditing&&hasAnyRole(actor,['manager','advisor']);
  if(personal&&offer&&!schedulingEdit&&[...repairActions,'record-parts','accept','submit'].includes(input.action)) {
    if(offer.status==='declined')throw new HttpError(409,'已反馈无法接单，请等待服务顾问处理');
    if(input.action!=='accept')throw new HttpError(409,'请先确认本人接单');
    if(!['待接单','待开工','维修中','回审'].includes(task.stage))throw new HttpError(409,`当前${task.stage}不能接单`);
  }
  // A legacy whole-task pause must be resumed by the whole-task transition.
  if(personal&&input.action==='resume'&&task.stage==='暂停'&&!task.workerPauses?.[actor.id])return;
  const scopedRepair=personal&&!schedulingEdit&&repairActions.includes(input.action)&&individualRepair(task);
  if(!scopedParts&&!scopedRepair)return;
  if(scopedRepair&&input.action==='finish')throw new HttpError(409,'请通过提交本人完工入口操作');
  const ownerId=warehouse?input.partsOwnerId:actor.id;
  if(input.partsOwnerId&&input.partsOwnerId!==ownerId)throw new HttpError(403,'只能操作本人的领料申请');
  const own=task.items.filter(i=>i.responsibleId===ownerId);
  if(!own.length&&!warehouse&&!['accept','record-parts','edit-repair-items'].includes(input.action))throw new HttpError(409,'尚未分配本人维修项目，请联系服务顾问');
  if(input.action==='pause'&&hasSubmittedPersonalWork(task,ownerId))throw new HttpError(409,'本人项目已提交或完成，不能暂停维修');
  if(input.action==='record-parts'&&own.length&&own.every(i=>['待检验','已完工'].includes(i.status)))throw new HttpError(409,'本人项目已提交，不能再申请领料');
  const requirement=personalParts(task,ownerId);
  if(warehouse&&!requirement)throw new HttpError(409,'领料申请不存在，请刷新');
  if(scopedRepair&&['submit-order','pick'].includes(input.action)&&hasUnpreparedSharedParts(task,ownerId))
    throw new HttpError(409,'历史共同配件尚未备齐，请等待仓库确认');
  if(input.repairItems?.some(row=>row.id!==undefined&&!own.some(i=>i.id===row.id)||row.responsibleId&&row.responsibleId!==ownerId))throw new HttpError(403,'只能编辑和提交本人负责的项目');
  if(input.itemId!==undefined&&!own.some(i=>i.id===input.itemId))throw new HttpError(403,'只能操作本人负责的项目');
  const owner=people.find(p=>p.id===ownerId);
  const scoped={...task,projectExecutions:undefined,items:own,repairCatalog:task.repairCatalog||task.items,technicianIds:[ownerId],technicianId:ownerId,technicianName:owner?.name||own[0]?.responsibleName||ownerId,partsRequirement:requirement,partsRequests:undefined,workerPauses:undefined,workerOffers:warehouse&&personalWorkOffer(task,ownerId)?{[ownerId]:task.workerOffers[ownerId]}:undefined};
  if(task.executionMode!=='outsourced')scoped.rework=isReworkTask(task,ownerId);
  if(task.workerPauses?.[ownerId])Object.assign(scoped,{stage:'暂停',...task.workerPauses[ownerId]});
  if((scopedParts||task.projectExecutions?.outsourced&&input.action==='start-order')&&!task.workerPauses?.[ownerId]&&task.stage==='维修中'&&own.length&&own.every(i=>['待开工','待派工','待领料'].includes(i.status)))scoped.stage='待开工';
  if(scopedParts&&input.action==='accept') {
    if(task.stage!=='待接单'&&offer?.status!=='pending')throw new HttpError(409,'任务已接单，请登记本人配件');
    scoped.stage='待接单';
  }
  if(scopedRepair&&input.action==='submit-order'&&own.every(i=>['待检验','已完工'].includes(i.status))&&(task.workerSubmissions?.[ownerId]||own.every(i=>i.status==='已完工')))throw new HttpError(409,'本人项目已提交，请勿重复操作');
  const changed=apply(scoped,{...input,partsOwnerId:undefined,repairItems:input.repairItems?.map(row=>({...row,responsibleId:ownerId}))},actor,people,now,warehouse?workers(task):undefined);
  if(task.executionMode==='outsourced'&&warehouse) {
    const merged=structuredClone(task);
    merged.version=changed.version;
    merged.partsRequests=(task.partsRequests||[]).map(parts=>parts.ownerId===ownerId?{...changed.partsRequirement,ownerId,ownerName:parts.ownerName}:parts);
    if(task.stage==='待开工'||task.stage==='暂停'&&task.resumeStage==='待开工') {
      beginPendingItems(merged,{id:task.assignedBy},now);
      if(task.stage==='暂停'){if(merged.stage==='维修中')merged.resumeStage='维修中';merged.stage='暂停';}
    }
    return merged;
  }
  const next={...task,version:changed.version,items:task.items.map(i=>own.some(o=>o.id===i.id)?changed.items.find(c=>c.id===i.id)||i:i)};
  if(input.action==='accept'&&task.workerOffers?.[ownerId]) {
    next.workerOffers={...task.workerOffers};delete next.workerOffers[ownerId];
  }
  next.items.push(...changed.items.filter(i=>!own.some(o=>o.id===i.id)));
  if(['pause','resume'].includes(input.action)||task.workerPauses?.[ownerId]){
    next.workerPauses={...task.workerPauses};
    if(input.action!=='resume')next.workerPauses[ownerId]={pauseReason:changed.pauseReason,pauseNote:changed.pauseNote,pausedAt:changed.pausedAt,resumeStage:changed.resumeStage};
    else delete next.workerPauses[ownerId];
  }
  next.participantIds=[...new Set([...(task.participantIds||[]),...(changed.participantIds||[])])];
  if(task.stage==='暂停'&&changed.resumeStage==='维修中')next.resumeStage='维修中';
  next.firstStartedAt=task.firstStartedAt||changed.firstStartedAt;
  next.acceptedAt=task.acceptedAt||changed.acceptedAt;
  next.repairItemIdFloor=changed.repairItemIdFloor??task.repairItemIdFloor;
  if(scopedParts)next.partsRequests=[...(task.partsRequests||[]).filter(p=>p.ownerId!==ownerId),{...changed.partsRequirement,ownerId,ownerName:scoped.technicianName}];
  if(input.action==='submit-order') {
    next.workerSubmissions={...task.workerSubmissions,[ownerId]:{at:now,note:input.note||''}};
    // Keep an active claim when a coworker joins the pending inspection batch.
    if(!hasPendingInspection(task)) {
      delete next.inspectorId;delete next.inspectorName;delete next.inspectionClaimedAt;
    }
  }
  const allDone=allWorkersHaveItems(next)&&next.items.every(i=>['待检验','已完工'].includes(i.status));
  if(input.action==='submit-order'&&allDone)Object.assign(next,{stage:'待检验',submittedAt:now,submissionNote:Object.entries(next.workerSubmissions||{}).map(([id,s])=>`${people.find(p=>p.id===id)?.name||id}：${s.note}`).join('\n')});
  else if(task.stage!=='暂停'&&['待接单','待开工','维修中'].includes(task.stage))next.stage=next.items.some(i=>['维修中','待检验','已完工'].includes(i.status))?'维修中':'待开工';
  return next;
}

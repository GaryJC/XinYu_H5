import {hasRole} from '../../shared/roles.mjs';
import {resolveRepairResponsibilities} from './repairResponsibilities.mjs';
import {HttpError} from '../http/HttpError.mjs';

export function sendReview(task,actor,canInspect,people,reviewTechnicianIds,requestId) {
  if(!['待检验','维修完成'].includes(task.stage)) throw new HttpError(409,'仅待检验或已检验的任务可发送回审');
  if(!canInspect(task,actor)) throw new HttpError(403,'仅服务顾问或管理员可发送回审');
  if(task.orderStatus==='完成'&&!task.repairRound) throw new HttpError(409,'已完结工单不能发送回审');
  if(!task.items.length) throw new HttpError(409,'没有可回审的维修项目');
  const current=task.technicianIds??(task.technicianId?[task.technicianId]:[]);
  // Completed projects retain historical owners after handover. Review must give
  // those owners access again before unlocking their work.
  // Legacy external contractors have no employee account; schedulers operate their review.
  const legacyContractor=task.executionMode==='outsourced'&&!task.contractorId;
  const next=structuredClone(task);
  const internalItems=next.items.filter(item=>item.executionMode!=='outsourced');
  if(!legacyContractor&&current.length===1){
    for(const item of internalItems)if(!item.responsibleId)item.responsibleId=current[0];
  }
  const owners=legacyContractor?[]:internalItems.map(item=>item.responsibleId);
  if(reviewTechnicianIds?.some(id=>!owners.includes(id)))throw new HttpError(400,'回审人员必须负责本单维修项目');
  const selected=reviewTechnicianIds??owners;
  const partial=Boolean(reviewTechnicianIds&&owners.some(id=>!selected.includes(id)));
  if(partial&&internalItems.some(item=>!selected.includes(item.responsibleId)&&!['待检验','已完工'].includes(item.status)))
    throw new HttpError(409,'其他维修工还有未提交项目，暂不能单独发送回审');
  for(const ownerId of selected) {
    const owner=people.find(person=>person.id===ownerId&&person.active&&person.shopId===task.shopId
      && (task.executionMode==='outsourced'?(hasRole(person,'outsourcing')||person.outsourcingRoleMember):hasRole(person,'technician')));
    if(!owner)throw new HttpError(409,'回审项目负责人已失效或未明确，请先核对人员，必要时检验完成后通过返工重新安排');
  }
  if(!legacyContractor) {
    // Roster-only additions have no review work and must not block final submission.
    next.technicianIds=[...new Set(owners)];
    next.participantIds=[...new Set([...(task.participantIds||[]),...current])];
    next.technicianId=next.technicianIds[0];
    next.technicianName=next.technicianIds.map(id=>people.find(person=>person.id===id)?.name||id).join('、');
  }
  delete next.reviewTechnicianIds;
  if(partial) {
    next.reviewTechnicianIds=selected;
    if(next.repairPhotoWaivers)next.repairPhotoWaivers=next.repairPhotoWaivers.filter(entry=>!selected.includes(entry.applicantId));
    for(const key of ['workerPauses','workerOffers','workerSubmissions']) {
      for(const id of selected)if(next[key])delete next[key][id];
    }
  } else {
    for(const key of ['repairPhotoWaivers','workerPauses','workerOffers','workerSubmissions','rejectedItemIds'])delete next[key];
  }
  next.stage='回审';
  next.version+=1;
  delete next.completedAt;
  delete next.completedBy;
  const reopened=new Set();
  for(const item of next.items) {
    if(item.executionMode==='outsourced'||partial&&!selected.includes(item.responsibleId))continue;
    reopened.add(item.id);
    item.status='维修中';
    item.reviewRequestId=requestId;
    item.reviewActorId=actor.id;
    for(const key of ['finishAt','finishedBy','inspectedBy','inspectorName','inspectedAt','completionRecordedAt','rejectionReason','rejectionRequestId','rejectionActorId']) delete item[key];
  }
  if(next.rejectedItemIds)next.rejectedItemIds=next.rejectedItemIds.filter(id=>!reopened.has(id));
  if(!next.rejectedItemIds?.length&&!next.items.some(item=>item.rejectionReason)){
    delete next.rejectedItemIds;
    delete next.reworkReason;
    if(!next.repairRound||next.roundKind==='additional')next.rework=false;
  }
  if(!partial||!next.items.some(item=>item.status==='待检验')){
    for(const key of ['inspectorId','inspectorName','inspectionClaimedAt','submittedAt','submissionNote'])delete next[key];
  }
  resolveRepairResponsibilities(next,people,{required:true});
  return next;
}

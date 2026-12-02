import {hasDeclinedWork,hasPendingInspection,hasSubmittedPersonalWork,personalFeedback} from '../../shared/repairProgress.mjs';
import {technicianIds} from './dispatchPolicy.mjs';

export function hasOnlyOutsourcedWorkRemaining(task) {
  return Boolean(task.projectExecutions?.outsourced)
    && task.items.some(item=>item.executionMode==='outsourced'&&item.status!=='已完工')
    && task.items.every(item=>item.executionMode==='outsourced'||item.status==='已完工');
}

export function dispatchReminderTargets(task) {
  if(task.needsReview||!['待接单','待开工','维修中','暂停','回审','待检验'].includes(task.stage))return [];
  const reviewWorkers=task.stage==='回审'?task.reviewTechnicianIds:undefined;
  if(hasPendingInspection(task)&&(task.inspectorId||!reviewWorkers))return task.inspectorId?[task.inspectorId]:[];
  if(hasDeclinedWork(task))return task.assignedBy?[task.assignedBy]:[];
  if(task.executionMode==='outsourced'||hasOnlyOutsourcedWorkRemaining(task))return task.assignedBy?[task.assignedBy]:[];
  const workers=reviewWorkers??technicianIds(task);
  return workers.filter(id=>!hasSubmittedPersonalWork(task,id)
    && (!reviewWorkers||task.items.some(item=>item.responsibleId===id&&item.status!=='已完工')));
}

export function dispatchReminderProjects(task,recipient) {
  if(task.inspectorId===recipient&&hasPendingInspection(task))return task.items.filter(item=>item.status==='待检验');
  const open=task.items.filter(item=>!['待检验','已完工'].includes(item.status));
  if(task.executionMode==='outsourced')return open;
  if(hasOnlyOutsourcedWorkRemaining(task))return open.filter(item=>item.executionMode==='outsourced');
  const workers=technicianIds(task);
  const soleOwner=workers.length===1?workers[0]:undefined;
  const declined=hasDeclinedWork(task);
  return open.filter(item=>{
    if(item.executionMode==='outsourced')return false;
    const owner=item.responsibleId||soleOwner;
    return declined?Boolean(personalFeedback(task,owner)):owner===recipient;
  });
}

export function dispatchReminderProjectKey(item) {
  return JSON.stringify([item.id,item.reviewActorId,item.reviewRequestId,item.rejectionActorId,item.rejectionRequestId,item.finishAt]);
}

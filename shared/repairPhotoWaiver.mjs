import {hasAnyRole,hasRole} from './roles.mjs';
import {isIndividualRepair,personalWorkOffer} from './repairProgress.mjs';

const workers=task=>task.technicianIds??(task.technicianId?[task.technicianId]:[]);
const outsourcedItems=task=>task.items.filter(item=>item.executionMode==='outsourced');
const workerItems=(task,id)=>task.items.filter(item=>item.executionMode!=='outsourced'&&(item.responsibleId===id||!item.responsibleId&&workers(task).length===1&&workers(task)[0]===id));
const scopedItems=(task,id,includesOutsourced)=>task.executionMode==='outsourced'?task.items:[
 ...workerItems(task,id),...(includesOutsourced?outsourcedItems(task):[])
];
export const canRequestMixedOutsourcedWaiver=(task,actor)=>Boolean(task.projectExecutions?.outsourced
 && hasAnyRole(actor,['manager','advisor'])&&outsourcedItems(task).some(item=>item.status!=='已完工'));
const canStillSubmit=(task,id,items)=>items.some(item=>item.status!=='已完工')
 && !(task.stage==='回审'&&task.reviewTechnicianIds&&!task.reviewTechnicianIds.includes(id)&&items.every(item=>item.executionMode!=='outsourced'))
 && !(task.workerSubmissions?.[id]&&items.every(item=>['待检验','已完工'].includes(item.status)));
// Status/timestamps change during normal repair. Assignment, projects and rework
// define the approved scope; inspection returns explicitly remove approvals
// for affected owners so one worker's rework does not invalidate a peer.
export function repairPhotoWaiverScope(task,id,includesOutsourced=false) {
 return JSON.stringify([task.orderId,task.shopId,task.repairRound||0,task.assignedAt||'',task.executionMode||'internal',
  task.executionMode==='outsourced'?task.assignedBy:workers(task).includes(id),
  scopedItems(task,id,includesOutsourced).map(item=>[item.id,item.name,item.responsibleId||id,...(item.executionMode==='outsourced'?['outsourced']:[])]).sort((a,b)=>a[0]-b[0])]);
}
export function currentPhotoWaiver(task,id) {
 const entry=task.repairPhotoWaivers?.find(row=>row.applicantId===id);
 return entry && entry.scope===repairPhotoWaiverScope(task,id,entry.includesOutsourced)?entry:undefined;
}
export function hasApprovedPhotoWaiver(task,id,requiresOutsourced=false) {
 const entry=currentPhotoWaiver(task,id);
 return Boolean(entry?.status==='approved'&&(!requiresOutsourced||entry.includesOutsourced)&&entry.decidedBy&&entry.decidedBy!==id);
}
export function canRequestPhotoWaiver(task,actor) {
 if(!actor?.active||actor.shopId!==task.shopId||task.needsReview||['草稿','待客户签字','待处理纸质委托书'].includes(task.orderStatus))return false;
 if(!['待开工','维修中','暂停','回审',...(task.executionMode==='outsourced'?['待检验']:[])].includes(task.stage))return false;
 if(task.executionMode==='outsourced')return hasAnyRole(actor,['manager','advisor'])&&task.items.length>0;
 if(canRequestMixedOutsourcedWaiver(task,actor))return true;
 if(!hasRole(actor,'technician')||!workers(task).includes(actor.id)||personalWorkOffer(task,actor.id))return false;
 const own=workerItems(task,actor.id);
 return isIndividualRepair(task)?canStillSubmit(task,actor.id,own):own.some(item=>item.status!=='已完工');
}
export function pendingPhotoWaivers(task) {
 if(task.needsReview||!['待开工','维修中','暂停','回审',...(task.executionMode==='outsourced'?['待检验']:[])].includes(task.stage))return [];
 return (task.repairPhotoWaivers||[]).filter(entry=>entry.status==='pending'&&currentPhotoWaiver(task,entry.applicantId)===entry
  && canStillSubmit(task,entry.applicantId,scopedItems(task,entry.applicantId,entry.includesOutsourced)));
}

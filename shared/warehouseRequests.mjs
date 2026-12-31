import {compareDispatchNumbers} from './dispatchNumberSort.mjs';
export function warehouseRequests(tasks) {
  return tasks.flatMap(task => [...(task.partsRequirement ? [task.projectExecutions?.outsourced ? {...task,executionMode:'outsourced',acceptedAt:task.assignedAt} : task] : []), ...(task.partsRequests || []).map(parts => ({...task, partsRequirement: parts}))]);
}
export function partsStatus(parts) {
  return !parts?'历史申请':parts.mode==='none'?'无需配件':parts.issuedAt||parts.preparedAt?'备料完成':parts.items.some(i=>i.issuedAt||i.preparedAt)?'部分备齐':'待备料';
}
export function canProcessParts(task) {
  return Boolean(!task.needsReview && task.acceptedAt && ['待开工','维修中','暂停','回审'].includes(task.stage) && task.partsRequirement && task.partsRequirement.mode!=='none' && !task.partsRequirement.issuedAt && !task.partsRequirement.preparedAt);
}
export function matchesPartsStatus(task,status) {
  if(status==='all')return Boolean(task.partsRequirement && task.partsRequirement.mode!=='none');
  if(status==='待备料')return canProcessParts(task);
  if(status==='部分备齐'&&!canProcessParts(task))return false;
  return partsStatus(task.partsRequirement)===status;
}
export function summarizeWarehouseOrder(task) {
  const requests=warehouseRequests([task]).filter(request=>matchesPartsStatus(request,'all'));
  if(!requests.length)return undefined;
  const applicants=new Map();
  let recordedAt;
  let newest=-Infinity;
  let pendingItems=0;
  let pendingPhotoRequests=0;
  let ready=false;
  let fullyPrepared=true;
  let pending=false;
  for(const request of requests) {
    const parts=request.partsRequirement;
    const name=parts.ownerName||parts.applicantName||parts.recordedName||task.technicianName||'未记录';
    applicants.set(parts.ownerId||name,name);
    const time=Date.parse(parts.recordedAt||'');
    if(time>newest){newest=time;recordedAt=parts.recordedAt;}
    const state=partsStatus(parts);
    fullyPrepared &&= state==='备料完成';
    ready ||= state==='备料完成'||state==='部分备齐';
    if(!canProcessParts(request))continue;
    pending=true;
    if(parts.mode==='photo')pendingPhotoRequests++;
    else pendingItems+=parts.items.filter(item=>!item.preparedAt&&!item.issuedAt).length;
  }
  const state=pending?(ready?'部分备齐':'待备料'):fullyPrepared?'备料完成':'暂不可备料';
  return {applicants:[...applicants.values()],recordedAt,state,pendingItems,pendingPhotoRequests};
}

export function matchesWarehouseOrderStatus(summary,status) {
  return status==='all'||summary.state===status||(status==='待备料'&&summary.state==='部分备齐');
}

export function sortWarehouseRequests(tasks,order = 'newest', recordedAt = task=>task.partsRequirement?.recordedAt) {
  const time=task=>Date.parse(recordedAt(task)||'');
  return [...tasks].sort((a,b)=>{
    if (order === 'dispatch-desc' || order === 'dispatch-asc') return compareDispatchNumbers(a,b,order);
    const left=time(a),right=time(b);
    if(!Number.isFinite(left))return Number.isFinite(right)?1:0;
    if(!Number.isFinite(right))return -1;
    return (left-right)*(order==='oldest'?1:-1) || a.orderId.localeCompare(b.orderId) || (a.partsRequirement?.ownerId||'').localeCompare(b.partsRequirement?.ownerId||'');
  });
}

// Events are expanded per applicant before matching. Batch numbers restart for each owner and round.
export function completedWarehouseBatches(task,events) {
  const current=new Map(warehouseRequests([task]).map(({partsRequirement:parts})=>[parts.ownerId,parts.batch??1]));
  const batches=new Map();
  for(const event of events) {
    const parts=event.detail.partsRequirement;
    if(!parts||(event.detail.repairRound??0)!==(task.repairRound??0))continue;
    const batch=parts.batch??1;
    if(batch>=(current.get(parts.ownerId)??1))continue;
    const key=JSON.stringify([parts.ownerId,batch]);
    if(event.action==='issue-parts'&&parts.issuedAt)batches.set(key,event);
    else if(event.action==='confirm-parts'&&parts.preparedAt&&!batches.has(key))batches.set(key,event);
  }
  return [...batches.values()].reverse();
}

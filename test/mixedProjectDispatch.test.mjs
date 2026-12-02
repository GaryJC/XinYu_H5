import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchReminderTargets,dispatchReminderProjects} from '../server/domain/dispatchReminderTargets.mjs';
import {openTaskProjects} from '../server/domain/operationsDashboard.mjs';
import {technicianCompletedProjects} from '../server/domain/technicianCompletedProjects.mjs';
import {pendingPhotoWaivers} from '../shared/repairPhotoWaiver.mjs';
import {applyDispatchAction} from '../server/domain/dispatchPolicy.mjs';
import {enqueueRepairWriteback} from '../server/repositories/repairWritebackRepository.mjs';

process.env.DATABASE_URL ||= "postgres://unused:unused@127.0.0.1:1/unused";
const {mapTask,assertRepairPhotoRecorded}=await import("../server/repositories/dispatchRepository.mjs");
const person=(id,role)=>({id,name:id,role,active:true,shopId:'shop'});
const advisor=person('advisor','advisor'), inspector=person('inspector','manager'), worker=person('worker','technician'), warehouse=person('warehouse','warehouse');
const dueAt='2026-12-01T08:00:00Z', now='2026-11-30T08:00:00Z';
const rows=[
  {id:1,name:'换机油',executionMode:'internal',responsibleId:worker.id},
  {id:2,name:'驻点检测',executionMode:'field',responsibleId:worker.id},
  {id:3,name:'钣金喷漆',executionMode:'outsourced'}
];
const task={plate:'鲁B12345',orderId:'order',shopId:'shop',stage:'待派工',orderStatus:'待派工',version:0,items:rows.map(({id,name})=>({id,name,status:'待派工'}))};
const dispatch={action:'assign',dueAt,technicianIds:[worker.id],repairItems:rows,
  projectExecutions:{field:{serviceUnit:'车队',serviceAddress:'车队库房'},outsourced:{contractor:'维修厂',outsourcingMode:'offsite'}}};
const act=(task,input,actor=advisor)=>applyDispatchAction(task,
  {requestId:'mixed-dispatch-request',expectedVersion:task.version,...input},actor,[advisor,inspector,worker,warehouse],now);
const statuses=task=>task.items.map(item=>item.status);
const none={mode:'none',items:[],photoIds:[]};

test('mixed dispatch persists all methods without giving the contractor project to the sole employee',()=>{
  const assigned=act(task,dispatch);
  const stored=mapTask({data:JSON.parse(JSON.stringify(assigned)),stage:assigned.stage,version:assigned.version,technician_id:worker.id,order_status:'待派工'});
  assert.deepEqual(stored.items.map(item=>item.executionMode),['internal','field','outsourced']);
  assert.deepEqual(stored.items.map(item=>item.responsibleId),[worker.id,worker.id,undefined]);
  assert.equal(stored.projectExecutions.outsourced.contractor,'维修厂');
  assert.equal(stored.workerOffers[worker.id].status,'pending');
  assert.throws(()=>act(task,{...dispatch,projectExecutions:{...dispatch.projectExecutions,field:{}}}),/施工地址/);
  assert.throws(()=>act(assigned,{action:'start',itemId:3},worker),error=>error.status===403);
});

test('outsourced work can start and finish independently before employee acceptance and inspection',()=>{
  const assigned=act(task,dispatch);
  const started=act(assigned,{action:'start',itemId:3});
  assert.deepEqual(statuses(started),['待开工','待开工','维修中']);
  assert.throws(()=>act(started,{action:'start-order'},worker),/确认本人接单/);
  const externalComplete=act(started,{action:'complete-outsourced'});
  assert.deepEqual(statuses(externalComplete),['待开工','待开工','已完工']);
  assert.equal(externalComplete.completedAt,undefined);
  const accepted=act(externalComplete,{action:'accept',partsRequirement:none},worker);
  assert.deepEqual(statuses(accepted),['维修中','维修中','已完工']);
  const submitted=act(accepted,{action:'submit-order'},worker);
  assert.equal(submitted.stage,'待检验');
  const completed=act(submitted,{action:'inspect'},inspector);
  assert.equal(completed.stage,'维修完成');
  assert.equal(completed.items[2].inspectedAt,undefined);
  const reviewed=act(completed,{action:'send-review'},inspector);
  assert.deepEqual(statuses(reviewed),['维修中','维修中','已完工']);
});

test('inspection can finish first and external parts cannot start or block employee work',()=>{
  const assigned=act(task,dispatch);
  const externalRequest=act(assigned,{action:'record-parts',partsRequirement:{mode:'list',items:[{name:'饰板',quantity:1,unit:'件'}],photoIds:[]}});
  const accepted=act(externalRequest,{action:'accept',partsRequirement:none},worker);
  assert.deepEqual(statuses(accepted),['维修中','维修中','待开工']);
  const submitted=act(accepted,{action:'submit-order'},worker);
  const inspected=act(submitted,{action:'inspect'},inspector);
  assert.deepEqual(statuses(inspected),['已完工','已完工','待开工']);
  assert.notEqual(inspected.stage,'维修完成');
  assert.deepEqual(dispatchReminderTargets(inspected),[advisor.id]);
  assert.deepEqual(dispatchReminderProjects(inspected,advisor.id).map(item=>item.id),[3]);
  const prepared=act(inspected,{action:'confirm-parts',partsPreparation:[{index:0,recipientId:advisor.id}]},warehouse);
  const started=prepared.items[2].startAt?prepared:act(prepared,{action:'start',itemId:3});
  const completed=act(started,{action:'complete-outsourced'});
  assert.equal(completed.stage,'维修完成');
  assert.deepEqual(completed.items.slice(0,2),inspected.items.slice(0,2));
});

test('mixed completion queues manual Runfeng reconciliation and does not replace existing rows',async()=>{
  const statements=[];
  const client={query:async(sql,params)=>{statements.push({sql,params});return {rows:sql.includes('select pending_repairs')?[{items:[]}]:[]};}};
  const assigned=act(task,dispatch);
  const completed={...assigned,items:assigned.items.map(item=>({...item,status:'已完工'}))};
  await enqueueRepairWriteback(client,completed,42);
  const job=statements.find(({sql})=>sql.startsWith('insert into repair_writebacks'));
  assert.equal(job.params[3],'manual');
  assert.equal(JSON.parse(job.params[2]).items.length,3);
  assert.match(job.params[4],/包含外包/);
});

test('schedule updates preserve project methods and validate each external handover independently',()=>{
  const assigned=act(task,dispatch);
  const updated=act(assigned,{action:'update',projectExecutions:{field:{departureAt:now,expectedReturnAt:dueAt},outsourced:{handedOverAt:now}}});
  assert.deepEqual(updated.items,assigned.items);
  assert.equal(updated.projectExecutions.field.expectedReturnAt,dueAt);
  assert.equal(updated.projectExecutions.outsourced.handedOverAt,now);
  assert.throws(()=>act(updated,{action:'update',projectExecutions:{outsourced:{contractor:'另一家'}}}),/承包方/);
  assert.throws(()=>act(assigned,{action:'update',projectExecutions:{outsourced:{receivedAt:dueAt}}}),/交车时间/);
});

const outsourcedParts={mode:'list',items:[{name:'喷漆材料',quantity:1,unit:'桶'}],photoIds:[]};

test('mixed outsourced completion honors a separately approved photo waiver for the operator',async()=>{
  const started=act(act(task,dispatch),{action:'start',itemId:3});
  const noPhotos={query:async()=>({rows:[]})};
  await assert.rejects(()=>assertRepairPhotoRecorded(noPhotos,started,advisor.id,advisor.id,started,true),{status:409});
  const requested=act(started,{action:'request-photo-waiver',reason:'现场禁止拍照'});
  const [waiver]=pendingPhotoWaivers(requested);
  assert.equal(waiver.applicantId,advisor.id);
  assert.equal(waiver.includesOutsourced,true);
  const approval={action:'approve-photo-waiver',waiverId:waiver.id};
  assert.throws(()=>act(requested,approval),{status:403});
  const approved=act(requested,approval,inspector);
  const completed=act(approved,{action:'complete-outsourced'});
  await assertRepairPhotoRecorded(noPhotos,approved,advisor.id,advisor.id,completed,true);
  await assert.rejects(()=>assertRepairPhotoRecorded(noPhotos,approved,inspector.id,inspector.id,completed,true),{status:409});
  const renamed=act(approved,{action:'edit-repair-items',repairItems:rows.map(({id,name})=>({id,name:id===3?'底漆修复':name}))});
  await assert.rejects(()=>assertRepairPhotoRecorded(noPhotos,renamed,advisor.id,advisor.id,renamed,true),{status:409});
  const workerStarted=act(started,{action:'accept',partsRequirement:none},worker);
  const workerRequest=act(workerStarted,{action:'request-photo-waiver',reason:'镜头故障'},worker);
  const workerApproval=act(workerRequest,{action:'approve-photo-waiver',waiverId:pendingPhotoWaivers(workerRequest)[0].id},inspector);
  await assertRepairPhotoRecorded(noPhotos,workerApproval,worker.id);
  await assert.rejects(()=>assertRepairPhotoRecorded(noPhotos,workerApproval,worker.id,worker.id,workerApproval,true),{status:409});
});

test('cancelled mixed outsourced parts cannot block a fresh internal assignment',()=>{
  const assigned=act(task,dispatch);
  const requested=act(assigned,{action:'record-parts',partsRequirement:outsourcedParts});
  const cancelled=act(requested,{action:'cancel',reason:'改为店内维修'});
  assert.equal(cancelled.partsRequirement,undefined);
  const internalDispatch={action:'assign',dueAt,technicianIds:[worker.id],repairItems:rows.map(({id,name})=>({id,name,responsibleId:worker.id}))};
  for(const awaitingDispatch of [cancelled,{...cancelled,partsRequirement:requested.partsRequirement}]){
    const reassigned=act(awaitingDispatch,internalDispatch);
    const accepted=act(reassigned,{action:'accept',partsRequirement:none},worker);
    assert.equal(accepted.stage,'维修中');
    assert.equal(accepted.partsRequirement.mode,'none');
    assert.deepEqual(statuses(accepted),['维修中','维修中','维修中']);
  }
});

test('mixed project workload keeps contractor assignment and parts waiting in their respective groups',()=>{
  const assigned=act(task,dispatch);
  const requested=act(assigned,{action:'record-parts',partsRequirement:outsourcedParts});
  const projects=value=>openTaskProjects(value,new Map([[worker.id,worker]]),new Date(now));
  assert.deepEqual(projects(requested).map(p=>[p.ownerId,p.ownerName,p.flags.includes('parts')]),[
    [worker.id,worker.name,false],[worker.id,worker.name,false],[undefined,'外包 · 维修厂',true]
  ]);
  const prepared=act(requested,{action:'confirm-parts',partsPreparation:[{index:0,recipientId:advisor.id}]},warehouse);
  const waiting=act(prepared,{action:'accept',partsRequirement:{...outsourcedParts,items:[{name:'机油',quantity:1,unit:'桶'}]}},worker);
  assert.deepEqual(projects(waiting).map(p=>[p.flags.includes('parts'),p.flags.includes('pickup')]),[
    [true,false],[true,false],[false,true]
  ]);
});

test('single technician completion history omits contractor work in mixed orders',()=>{
  let current=act(act(task,dispatch),{action:'start',itemId:3});
  current=act(current,{action:'complete-outsourced'});
  current=act(current,{action:'accept',partsRequirement:none},worker);
  current=act(current,{action:'submit-order'},worker);
  current=act(current,{action:'inspect'},inspector);
  const projects=technicianCompletedProjects([{snapshot:current,order_id:task.orderId,round_no:0}],worker.id,'2026-11');
  assert.deepEqual(projects.map(p=>p.itemId).sort(),[1,2]);
});

test('deleting the last unstarted contractor project restores automatic writeback',async()=>{
  const requested=act(act(task,dispatch),{action:'record-parts',partsRequirement:outsourcedParts});
  const remaining=rows.slice(0,2).map(({id,name,responsibleId})=>({id,name,responsibleId}));
  const removeExternal={action:'edit-repair-items',repairItems:remaining};
  assert.throws(()=>act(requested,removeExternal),/外包仍有未出库/);
  const withdrawn=act(requested,{action:'record-parts',partsRequirement:none});
  let current=act(withdrawn,removeExternal);
  assert.deepEqual(Object.keys(current.projectExecutions),['field']);
  assert.equal(current.partsRequirement,undefined);
  current=act(current,{action:'accept',partsRequirement:none},worker);
  current=act(current,{action:'submit-order'},worker);
  current=act(current,{action:'inspect'},inspector);
  let writes=0;
  const client={query:async(sql,params)=>{
    if(sql.startsWith('insert into repair_writebacks')){
      writes++;
      assert.equal(params[3],'pending');
      assert.deepEqual(JSON.parse(params[2]).items.map(item=>item.id),[1,2]);
      return {rows:[]};
    }
    if(sql.includes('legacy_employee_code'))return {rows:[{id:worker.id,legacy_employee_code:'T01',legacy_employee_name:'维修工'}]};
    return {rows:sql.includes('select pending_repairs')?[{items:[]}]:[]};
  }};
  await enqueueRepairWriteback(client,current,42);
  await enqueueRepairWriteback(client,{...current,projectExecutions:requested.projectExecutions},43);
  assert.equal(writes,2);
});

test('unstarted outsourcing arrangement can change after employee work starts',()=>{
  const assigned=act(task,dispatch);
  const working=act(assigned,{action:'accept',partsRequirement:none},worker);
  const updated=act(working,{action:'update',projectExecutions:{outsourced:{contractor:'  新维修厂  '}}});
  assert.equal(updated.projectExecutions.outsourced.contractor,'新维修厂');
  assert.deepEqual(updated.items,working.items);
  assert.deepEqual(updated.partsRequests,working.partsRequests);
  assert.equal(updated.stage,working.stage);
  const started=act(updated,{action:'start',itemId:3});
  assert.throws(()=>act(started,{action:'update',projectExecutions:{outsourced:{contractor:'另一家'}}}),/外包已开工/);
  const handedOver=act(updated,{action:'update',projectExecutions:{outsourced:{handedOverAt:now}}});
  assert.throws(()=>act(handedOver,{action:'update',projectExecutions:{outsourced:{contractor:'另一家'}}}),/已交车/);
});

test('deleting the last employee project moves remaining work to standalone outsourcing',()=>{
  const assigned=act(task,dispatch);
  const withoutField=act(assigned,{action:'edit-repair-items',repairItems:[{id:1,name:'换机油'},{id:3,name:'钣金喷漆'}]});
  assert.equal(withoutField.projectExecutions.field,undefined);
  const externalOnly=act(withoutField,{action:'edit-repair-items',repairItems:[{id:3,name:'钣金喷漆'}]});
  assert.equal(externalOnly.executionMode,'outsourced');
  assert.equal(externalOnly.projectExecutions,undefined);
  assert.equal(externalOnly.contractor,'维修厂');
  assert.deepEqual(externalOnly.technicianIds,[]);
  assert.equal(externalOnly.stage,'待开工');
  const started=act(externalOnly,{action:'start',itemId:3});
  assert.equal(act(started,{action:'complete-outsourced'}).stage,'维修完成');
});

test('unissued employee parts must be resolved before switching to standalone outsourcing',()=>{
  const assigned=act(task,dispatch);
  const accepted=act(assigned,{action:'accept',partsRequirement:{mode:'list',items:[{name:'机滤',quantity:1,unit:'个'}],photoIds:[]}},worker);
  const removeEmployees={action:'edit-repair-items',repairItems:[{id:3,name:'钣金喷漆'}]};
  assert.throws(()=>act(accepted,removeEmployees),error=>error.status===409&&/未出库/.test(error.message));
  const prepared=act(accepted,{action:'confirm-parts',partsOwnerId:worker.id,partsPreparation:[{index:0,recipientId:worker.id}]},warehouse);
  assert.throws(()=>act(prepared,removeEmployees),/未出库/);
  const issued=act(prepared,{action:'issue-parts',partsOwnerId:worker.id,partsIssue:[{index:0,recipientId:worker.id}]},warehouse);
  assert.equal(act(issued,removeEmployees).executionMode,'outsourced');
});

test('prepared external parts survive deletion attempts and can be issued without changing repair completion',()=>{
  const assigned=act(task,dispatch);
  const requested=act(assigned,{action:'record-parts',partsRequirement:outsourcedParts});
  const edit={action:'edit-repair-items',repairItems:rows.slice(0,2).map(({id,name,responsibleId})=>({id,name,responsibleId}))};
  let current=act(requested,{action:'confirm-parts',partsPreparation:[{index:0,recipientId:advisor.id}]},warehouse);
  assert.throws(()=>act(current,edit),/外包仍有未出库/);
  const issue={action:'issue-parts',partsIssue:[{index:0,recipientId:advisor.id}]};
  assert.equal(act(act(current,issue,warehouse),edit).partsRequirement,undefined);
  current=act(current,{action:'complete-outsourced'});
  current=act(current,{action:'accept',partsRequirement:none},worker);
  current=act(current,{action:'submit-order'},worker);
  assert.equal(act(current,issue,warehouse).stage,'待检验');
  current=act(current,{action:'inspect'},inspector);
  const issued=act(current,issue,warehouse);
  assert.equal(issued.stage,'维修完成');
  assert.equal(issued.completedAt,current.completedAt);
  assert.ok(issued.partsRequirement.issuedAt);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {applyDispatchAction} from '../server/domain/dispatchPolicy.mjs';
import {enqueueRepairWriteback} from '../server/repositories/repairWritebackRepository.mjs';

process.env.DATABASE_URL ||= "postgres://unused:unused@127.0.0.1:1/unused";
const {mapTask}=await import("../server/repositories/dispatchRepository.mjs");
const person=(id,role)=>({id,name:id,role,active:true,shopId:'shop'});
const advisor=person('advisor','advisor'), inspector=person('inspector','manager'), worker=person('worker','technician'), warehouse=person('warehouse','warehouse');
const dueAt='2026-12-01T08:00:00Z', now='2026-11-30T08:00:00Z';
const rows=[
  {id:1,name:'换机油',executionMode:'internal',responsibleId:worker.id},
  {id:2,name:'驻点检测',executionMode:'field',responsibleId:worker.id},
  {id:3,name:'钣金喷漆',executionMode:'outsourced'}
];
const task={orderId:'order',shopId:'shop',stage:'待派工',orderStatus:'待派工',version:0,items:rows.map(({id,name})=>({id,name,status:'待派工'}))};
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
  assert.throws(()=>act(assigned,{action:'update',projectExecutions:{outsourced:{contractor:'另一家'}}}),/承包方/);
  assert.throws(()=>act(assigned,{action:'update',projectExecutions:{outsourced:{receivedAt:dueAt}}}),/交车时间/);
});

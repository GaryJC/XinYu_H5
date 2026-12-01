import test from 'node:test';
import assert from 'node:assert/strict';
import {filterDispatchTasks} from '../server/domain/dispatchTaskFilters.mjs';
import {buildMonthlyOperationsDashboard,buildOperationsDashboard} from '../server/domain/operationsDashboard.mjs';
const actor={id:'manager',active:true,role:'manager'};
const item=(id,responsibleId,status)=>({id,responsibleId,name:`项目${id}`,status});
const task=(orderId,items,extra={})=>({orderId,plate:orderId,dispatchNo:orderId,stage:'维修中',orderStatus:'维修中',technicianIds:['a','b'],items,...extra});
const tasks=[task('mixed',[item(1,'a','待检验'),item(2,'b','维修中'),item(3,'a','待检验')]),task('paused',[item(4,'a','维修中'),item(5,'b','维修中')],{workerPauses:{a:{pauseReason:'等配件'}}}),task('pending',[item(6,'a','待开工')],{stage:'待接单'}),task('finished',[item(7,'a','已完工')],{stage:'维修完成'}),task('draft',[item(8,'a','待开工')],{orderStatus:'草稿'}),task('uncertain',[item(9,'a','待开工')],{needsReview:true})];
const select=(worker,state,source=tasks)=>filterDispatchTasks(source,actor,{technicianId:worker,workloadState:state});
test('chart clicks select the personal item state, not the team stage',()=>{
 assert.deepEqual(select('a','inspection').map(t=>t.orderId),['mixed']);
 assert.deepEqual(select('a','working'),[]);
 assert.deepEqual(select('b','working').map(t=>t.orderId),['mixed','paused']);
 assert.deepEqual(select('a','paused').map(t=>t.orderId),['paused']);
 assert.deepEqual(select('a','waiting').map(t=>t.orderId),['pending']);
});
test('multiple matching projects are returned as one order and agree with chart classification',()=>{
 const board=buildOperationsDashboard(tasks,[]);
 for(const worker of ['a','b'])for(const state of ['working','waiting','paused','inspection','unfinished']){
  const expected=[...new Set(board.projects.filter(p=>p.ownerId===worker&&p.flags.includes(state)).map(p=>p.orderId))].sort();
  assert.deepEqual(select(worker,state).map(t=>t.orderId).sort(),expected);
 }
 assert.equal(board.workers.find(w=>w.id==='a').counts.inspection,2);assert.equal(select('a','inspection').length,1);
});
test('zero loads, historical owners and unnamed owners are handled without guessing',()=>{
 assert.deepEqual(select('idle','unfinished'),[]);
 const historical=[task('historical',[item(1,'removed','维修中')])];
 assert.equal(select('removed','working',historical).length,1);
 assert.equal(select('a','working',[task('unowned',[item(1,undefined,'维修中')])]).length,0);
});
test('reject malformed workload filters and continue respecting ordinary search filters',()=>{
 assert.throws(()=>filterDispatchTasks(tasks,actor,{workloadState:'bad',technicianId:'a'}),{status:400});
 assert.throws(()=>filterDispatchTasks(tasks,actor,{workloadState:'working'}),{status:400});
 assert.deepEqual(filterDispatchTasks(tasks,actor,{workloadState:'working',technicianId:'b',search:'paused'}).map(t=>t.orderId),['paused']);
});

test('overdue workload counts the same active projects and drills down to distinct orders',()=>{
 const dueAt=new Date(Date.now()-86400000).toISOString();
 const source=[
  task('late',[item(1,'a','维修中'),item(2,'a','待检验'),item(3,'b','已完工')],{dueAt,arrivalDate:'2026-12-01'}),
  task('finished',[item(4,'a','已完工')],{dueAt,stage:'维修完成',arrivalDate:'2026-12-01'}),
 ];
 const worker=buildOperationsDashboard(source,[]).workers.find(w=>w.id==='a');
 assert.equal(worker.counts.overdue,2);
 assert.equal(worker.counts.unfinished,2);
 assert.deepEqual(select('a','overdue',source).map(t=>t.orderId),['late']);
 assert.deepEqual(select('b','overdue',source),[]);
});

test('selected month scopes every live status and overdue drill-down by Shanghai arrival month',()=>{
 const dueAt='2026-11-30T15:00:00Z';
 const source=[
  task('imported',[item(1,'a','维修中'),item(2,'a','待检验')],{dueAt,arrivalDate:'2026-11-30',createdAt:'2026-12-01T02:00:00Z'}),
  task('before-midnight',[item(3,'a','待开工')],{dueAt,createdAt:'2026-11-30T15:59:59Z'}),
  task('after-midnight',[item(4,'a','维修中')],{dueAt,createdAt:'2026-11-30T16:00:00Z'}),
 ];
 const november=buildMonthlyOperationsDashboard(source,[],'2026-11');
 assert.deepEqual(november.projects.map(project=>project.orderId),['imported','imported','before-midnight']);
 assert.deepEqual(november.workers.map(({counts})=>[counts.working,counts.waiting,counts.inspection]),[[1,1,1]]);
 const matches=(month,workloadState)=>filterDispatchTasks(source,actor,{technicianId:'a',workloadState,workloadMonth:month}).map(t=>t.orderId);
 assert.deepEqual(matches('2026-11','working'),['imported']);
 assert.deepEqual(matches('2026-11','waiting'),['before-midnight']);
 assert.deepEqual(matches('2026-12','working'),['after-midnight']);
 assert.deepEqual(matches('2026-11','overdue'),november.counts.overdue?['imported','before-midnight']:[]);
 assert.throws(()=>matches('2026-13','working'),{status:400});
});

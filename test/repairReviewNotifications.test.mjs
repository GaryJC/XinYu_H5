import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {personalOrderTodos} from '../server/domain/personalWorkbench.mjs';
import {filterDispatchTasks} from '../server/domain/dispatchTaskFilters.mjs';
process.env.DATABASE_URL||='postgresql://test:test@127.0.0.1:5432/test';
const {executeDispatchActionInTransaction}=await import('../server/services/dispatchService.mjs');
const {processInspectionNotifications}=await import('../server/workers/inspectionNotifications.mjs');
const {processNotification}=await import('../server/workers/dispatchNotifications.mjs');
const {applyDispatchAction}=await import('../server/domain/dispatchPolicy.mjs');
const tech={id:'t',name:'技师',role:'technician',shopId:'s',active:true};
const tech2={...tech,id:'t2',name:'技师二'};
const inspector={...tech,id:'i',name:'检验员',role:'advisor'};
const people=[tech,tech2,inspector];
function database(task,{photo=true,members=people}={}) {
 const calls=[];
 return {calls,async query(sql,params=[]) {
  calls.push({sql,params});
  if(sql.includes('from work_orders wo left join dispatch_tasks'))return {rows:[{order_id:'o',shop_id:'s',order_status:'维修中',stage:task.stage,version:task.version,technician_id:'t',inspector_id:task.inspectorId,data:task,repair_items:[]}]};
  if(sql.includes('select id,name,role,active,shop_id'))return {rows:members.map(p=>({...p,shop_id:p.shopId,inspector_role_member:p.inspectorRoleMember}))};
  if(sql.includes("kind='人工催办'"))return {rows:[],rowCount:0};
  if(sql.includes('select 1 from files'))return {rows:photo?[{}]:[]};
  if(sql.includes('select pending_repairs as items'))return {rows:[{items:[]}]};
  if(sql.includes('insert into dispatch_events'))return {rows:[{id:99}]};
  return {rows:[],rowCount:1};
 }};
}
const initial=()=>({orderId:'o',shopId:'s',stage:'待检验',version:1,technicianId:'t',technicianIds:['t','t2'],items:[{id:1,name:'项目一',responsibleId:'t',status:'待检验'},{id:2,name:'项目二',responsibleId:'t2',status:'待检验'}]});
const input=(task,action)=>({action,expectedVersion:task.version,requestId:randomUUID()});
const queued=(db,table)=>db.calls.filter(c=>c.sql.includes(`insert into ${table}(`));
test('sending review queues a notification for each worker with task link data and instructions',async()=>{
 const task=initial(),db=database(task);
 await executeDispatchActionInTransaction(db,inspector,'o',{...input(task,'send-review'),note:'请核对项目名称'});
 const notices=queued(db,'dispatch_notifications');
 assert.equal(notices.length,2);
 assert.deepEqual(notices.map(n=>n.params[3]).sort(),['t','t2']);
 for(const n of notices) {
  assert.equal(n.params[4],'维修单回审');const payload=JSON.parse(n.params[5]);
  assert.equal(payload.orderId,'o');assert.match(payload.notice,/提交回审/);assert.equal(payload.reason,'请核对项目名称');
  assert.deepEqual(payload.itemIds,[n.params[3]===tech.id?1:2]);
 }
 assert.equal(queued(db,'dispatch_inspection_notifications').length,0);
});
test('reviewing one worker preserves the other worker’s submitted project and sends one scoped notice',async()=>{
 const task=initial();
 task.items[1].finishAt='2026-12-01T02:00:00Z';
 const db=database(task);
 const review={...input(task,'send-review'),reviewTechnicianIds:[tech.id]};
 await executeDispatchActionInTransaction(db,inspector,'o',review);
 const notices=queued(db,'dispatch_notifications').filter(n=>n.params[4]==='维修单回审');
 assert.deepEqual(notices.map(n=>n.params[3]),[tech.id]);
 assert.deepEqual(JSON.parse(notices[0].params[5]).itemIds,[1]);
 const reviewed=applyDispatchAction(task,review,inspector,people);
 assert.equal(reviewed.items[0].status,'维修中');
 assert.deepEqual(reviewed.items[1],task.items[1]);
 assert.throws(()=>applyDispatchAction(reviewed,input(reviewed,'submit-review'),tech2,people),{status:403});
 assert.throws(()=>applyDispatchAction(reviewed,{...input(reviewed,'request-photo-waiver'),reason:'无照片'},tech2,people),{status:403});
 const submitted=applyDispatchAction(reviewed,input(reviewed,'submit-review'),tech,people);
 assert.equal(submitted.stage,'待检验');
 assert.deepEqual(submitted.items[1],task.items[1]);
});
test('inspection return sends only the responsible worker and names only the rejected project',async()=>{
 const task={...initial(),inspectorId:inspector.id};
 const db=database(task);
 await executeDispatchActionInTransaction(db,inspector,'o',{...input(task,'inspect'),rejectedItemIds:[1],reason:'请重新检查'});
 const notices=queued(db,'dispatch_notifications').filter(n=>n.params[4]==='退回返工');
 assert.deepEqual(notices.map(n=>n.params[3]),[tech.id]);
 const payload=JSON.parse(notices[0].params[5]);
 assert.deepEqual(payload.itemIds,[1]);
 assert.equal(payload.summary,'项目一');
});
test('each personal review submission queues only inspector notifications',async()=>{
 const task=initial();task.stage='回审';task.items.forEach(i=>i.status='维修中');
 let db=database(task);
 await executeDispatchActionInTransaction(db,tech,'o',input(task,'submit-review'));
 assert.equal(queued(db,'dispatch_inspection_notifications').length,1);
 assert.equal(queued(db,'dispatch_scheduler_notifications').length,0);
 task.items[0].status='待检验';task.workerSubmissions={t:{at:'now',note:''}};
 db=database(task);
 await executeDispatchActionInTransaction(db,tech2,'o',input(task,'submit-review'));
 assert.equal(queued(db,'dispatch_inspection_notifications').length,1);
 assert.equal(queued(db,'dispatch_scheduler_notifications').length,0);
 const missingPhoto=database(task,{photo:false});
 await assert.rejects(()=>executeDispatchActionInTransaction(missingPhoto,tech2,'o',input(task,'submit-review')),/维修照片/);
 assert.equal(queued(missingPhoto,'dispatch_inspection_notifications').length,0);
});
for(const action of ['submit','reassign-inspection'])test(`${action}: only assigned inspectors are notified without changing manager inspection permissions`,async()=>{
 for(const roles of [['manager'],['manager','advisor']]) {
  const target={...inspector,id:'manager',role:'manager',roles,inspectorRoleMember:roles.includes('advisor')};
  const task={...initial(),stage:action==='submit'?'维修中':'待检验',technicianIds:['t'],items:[{id:1,name:'项目',responsibleId:'t',status:'待检验'}]};
  const db=database(task,{members:[...people,target]});
  await executeDispatchActionInTransaction(db,action==='submit'?tech:target,'o',{...input(task,action),inspectorId:target.id,reason:'检验交接'});
  assert.equal(queued(db,'dispatch_scheduler_notifications').length,0);
  const notices=queued(db,'dispatch_notifications').filter(n=>n.params[4]==='待检验');
  assert.deepEqual(notices.map(n=>n.params[3]),roles.includes('advisor')?[target.id]:[]);
 }
});
for(const action of ['submit-order','submit-review'])for(const multi of [false,true])test(`${action}: ${multi?'multiple':'single'} worker submission retains only eligible claims and notifications`,async()=>{
 for(const [target,retained,notified] of [
  [{...inspector},true,true],
  [{...inspector,role:'manager',roles:['manager'],inspectorRoleMember:false},true,false],
  [{...inspector,role:'manager',roles:['manager','advisor'],inspectorRoleMember:true},true,true],
  [{...inspector,inspectorRoleMember:false},false,false],
  [{...inspector,roles:['technician']},false,false],
  [{...inspector,active:false},false,false],
  [{...inspector,shopId:'other'},false,false],
 ]) {
  const task={...initial(),stage:action==='submit-review'?'回审':'维修中',inspectorId:target.id,inspectorName:target.name,inspectionClaimedAt:'claimed',workerSubmissions:{t:{at:'submitted',note:''}}};
  task.items[1].status='维修中';
  if(!multi) {task.technicianIds=[tech.id];task.items[1].responsibleId=tech.id;delete task.workerSubmissions;}
  const replacement={...inspector,id:'replacement'};
  const roster=[tech,tech2,target,replacement],db=database(task,{members:roster});
  await executeDispatchActionInTransaction(db,multi?tech2:tech,'o',input(task,action));
  const save=db.calls.find(c=>c.sql.includes('insert into dispatch_tasks('));
  assert.equal(save.params[3],retained?target.id:null,'only current inspection permission preserves the claim');
  const savedData=JSON.parse(save.params[6]);
  assert.equal(savedData.inspectorName,retained?target.name:undefined);
  assert.equal(savedData.inspectionClaimedAt,retained?'claimed':undefined);
  const notices=queued(db,'dispatch_notifications').filter(n=>n.params[4]==='待检验');
  assert.deepEqual(notices.map(n=>n.params[3]),notified?[target.id]:[]);
  const saved={...savedData,orderId:'o',shopId:'s',orderStatus:'维修中',technicianId:save.params[2],inspectorId:save.params[3]||undefined,stage:save.params[4],version:save.params[5]};
  const reclaim=()=>applyDispatchAction(saved,input(saved,'claim-inspection'),replacement,roster);
  if(retained)assert.throws(reclaim,/已被领取/);
  else {
   assert.equal(queued(db,'dispatch_inspection_notifications').length,1,'released inspection returns to the audience queue');
   assert.equal(reclaim().inspectorId,replacement.id,'another eligible inspector can claim the pending work');
  }
 }
});
for(const mode of ['mock','dingtalk']) test(`inspection worker requires an active same-shop inspector role in ${mode} mode`,async()=>{
 const task=initial();const calls=[];
 const manager={...inspector,id:'manager',role:'manager',inspectorRoleMember:false};
 const dual={...manager,id:'dual',roles:['manager','advisor'],inspectorRoleMember:true};
 const audience=[...people,manager,dual,{...dual,id:'disabled',active:false},{...dual,id:'other',shopId:'other'},
  {...dual,id:'participant'},{...dual,id:'responsible'},{...dual,id:'revoked',inspectorRoleMember:false}];
 task.participantIds=['participant'];task.items.push({id:3,status:'待检验',responsibleId:'responsible'});

 const db={async query(sql,params=[]) {
  calls.push({sql,params});
  if(sql.startsWith('with candidate'))return {rows:[{event_id:99,order_id:'o',lease_id:'lease'}]};
  if(sql.includes('as notification_lease_id'))return {rows:[{order_id:'o',shop_id:'s',order_status:'维修中',technician_id:'t',stage:'待检验',data:task,latest_inspection_event_id:99,notification_lease_id:calls[0].params[0]}]};
  if(sql.includes('select shop_id'))return {rows:[{shop_id:'s'}]};
  if(sql.includes('from work_orders'))return {rows:[{id:'o',vehicle_plate:'沪ATEST',shop_id:'s',status:'维修中'}]};
  if(sql.includes('select * from dispatch_tasks'))return {rows:[{shop_id:'s',technician_id:'t',stage:'待检验',data:task}]};
  // The worker uses its generated lease to claim and then verify ownership.
  if(sql.includes('select lease_id'))return {rows:[{lease_id:calls[0].params[0]}]};
  if(sql.includes('select max(id)')){assert.match(sql,/dispatch_inspection_notifications/);return {rows:[{id:99}]};}
  if(sql.includes('select id,name,role,active,shop_id'))return {rows:audience.map(p=>({...p,shop_id:p.shopId,inspector_role_member:p.inspectorRoleMember}))};
  return {rows:[],rowCount:1};
 }};
 await processInspectionNotifications({database:db,runTransaction:callback=>callback(db),sync:async()=>audience.filter(p=>p.id!=='revoked').map(p=>p.id),env:{APP_ENV:'test',DISPATCH_NOTIFICATION_MODE:mode,DINGTALK_AGENT_ID:'1',DINGTALK_APP_KEY:'test',DINGTALK_APP_SECRET:'test',DISPATCH_APP_URL:'https://example.com'}});
 const notices=calls.filter(c=>c.sql.includes('insert into dispatch_notifications'));
 assert.deepEqual(notices.map(n=>n.params[3]),['i','dual','participant','responsible']);
});
test('legacy review submission notices recheck inspector membership before delivery',async()=>{
 const row={id:'n',kind:'回审已提交',previous_status:'pending',recipient_id:'a',attempts:1,payload:{orderId:'o'}};
 let sent=false,finished;
 await processNotification({claim:async()=>row,recipient:async()=>({active:true,role:'advisor'}),validateInspection:async()=>false,send:async()=>{sent=true;},finish:async(_row,result)=>{finished=result;}});
 assert.equal(sent,false);assert.equal(finished.status,'failed');assert.equal(finished.retryable,false);
});

test('legacy sole assignee and historical owner can each be selected independently',async()=>{
 for(const selected of [tech,tech2]){
  const task=initial();
  task.technicianIds=[tech.id];
  delete task.items[0].responsibleId;
  task.items[1].status='已完工';
  const review={...input(task,'send-review'),reviewTechnicianIds:[selected.id]};
  const db=database(task);
  await executeDispatchActionInTransaction(db,inspector,'o',review);
  const notices=queued(db,'dispatch_notifications');
  assert.deepEqual(notices.map(n=>n.params[3]),[selected.id]);
  assert.deepEqual(JSON.parse(notices[0].params[5]).itemIds,[selected===tech?1:2]);
  const next=applyDispatchAction(task,review,inspector,people);
  assert.equal(next.items[0].responsibleId,tech.id);
  assert.deepEqual(next.items.map(i=>i.status),selected===tech?['维修中','已完工']:['待检验','维修中']);
 }
});

test('manual reminders during selective review target active review workers or the assigned inspector',async()=>{
 for(const [status,claim,recipient] of [['已完工',undefined,tech.id],['待检验',inspector.id,inspector.id],['待检验',undefined,tech.id]]) {
  const task={...initial(),inspectorId:claim};
  task.items[1].status=status;
  const reviewed=applyDispatchAction(task,{...input(task,'send-review'),reviewTechnicianIds:[tech.id]},inspector,people);
  const db=database(reviewed);
  await executeDispatchActionInTransaction(db,inspector,'o',input(reviewed,'remind'));
  assert.deepEqual(queued(db,'dispatch_notifications').map(n=>[n.params[3],n.params[4]]),[[recipient,'人工催办']]);
  const {validateRepairActionRecipient}=await import('../server/repositories/dispatchNotificationRepository.mjs');
  const {messageBody}=await import('../server/integrations/dingtalk/notifications.mjs');
  const [notice]=queued(db,'dispatch_notifications');
  const payload=JSON.parse(notice.params[5]);
  const expected=recipient===tech.id?'项目一':'项目二';
  assert.equal(payload.summary,expected);
  const result=await validateRepairActionRecipient({kind:'人工催办',recipient_id:recipient,order_id:'o',
   payload:{...payload,summary:'项目一、项目二'}},people.find(p=>p.id===recipient),{
   query:async()=>({rows:[{shop_id:'s',stage:reviewed.stage,data:reviewed,technician_id:tech.id,inspector_id:reviewed.inspectorId}]})
  });
  assert.equal(result.payload.summary,expected);
  const body=messageBody(result,'mock-user',{DISPATCH_APP_URL:'https://example.com',DINGTALK_AGENT_ID:'1'});
  assert.ok(body.msg.markdown.text.includes(expected));
  assert.ok(!body.msg.markdown.text.includes(recipient===tech.id?'项目二':'项目一'));
 }
});

test('a coworker whose only project was deferred has no review todo or review-list entry',()=>{
 const task={...initial(),inspectorId:inspector.id};
 const reviewed=applyDispatchAction(task,{...input(task,'send-review'),reviewTechnicianIds:[tech.id]},inspector,people);
 const deferred=applyDispatchAction(reviewed,{...input(reviewed,'inspect'),deferredItemIds:[2],deferredReason:'等待确认'},inspector,people);
 assert.deepEqual(personalOrderTodos(deferred,tech2),[]);
 assert.deepEqual(personalOrderTodos(deferred,tech).map(todo=>todo.category),['回审']);
 assert.deepEqual(filterDispatchTasks([deferred],tech2,{personal:'true',stage:'回审'}),[]);
 assert.deepEqual(filterDispatchTasks([deferred],tech,{personal:'true',stage:'回审'}),[deferred]);
});

test('repair action delivery suppresses messages when the original recipient finishes or loses the project',async()=>{
 const {validateRepairActionRecipient}=await import('../server/repositories/dispatchNotificationRepository.mjs');
 const user={...tech,dingtalk_user_id:'mock-worker'};
 for(const kind of ['维修单回审','退回返工','人工催办']){
  const task={...initial(),stage:'回审',reviewTechnicianIds:[tech.id]};
  Object.assign(task.items[0],{status:'维修中',rejectionReason:kind==='退回返工'?'重做':undefined});
  const row={kind,order_id:'o',recipient_id:tech.id,previous_status:'pending',payload:{itemIds:[1],repairRound:0}};
  const db={query:async()=>({rows:[{shop_id:'s',stage:task.stage,data:task,technician_id:task.technicianId}]})};
  const prepare=()=>processNotification({claim:async()=>row,recipient:async()=>user,
   validateRepairAction:(n,u)=>validateRepairActionRecipient(n,u,db),prepareOnly:true});
  assert.equal((await prepare()).recipient,user.dingtalk_user_id);
  task.items[0].status='待检验';
  task.workerSubmissions={[tech.id]:{at:'submitted'}};
  assert.equal((await prepare()).result.status,'suppressed');
  task.items[0].status='维修中';
  task.items[0].responsibleId=tech2.id;
  assert.equal((await prepare()).result.status,'suppressed');
 }
});

test('return delivery retains only projects still assigned for the same return',async()=>{
 const {validateRepairActionRecipient}=await import('../server/repositories/dispatchNotificationRepository.mjs');
 const task={...initial(),inspectorId:inspector.id,technicianIds:[tech.id]};
 task.items[1].responsibleId=tech.id;
 const inspect={...input(task,'inspect'),rejectedItemIds:[1,2],reason:'重新检查'};
 const queuedDb=database(task);
 await executeDispatchActionInTransaction(queuedDb,inspector,'o',inspect);
 const [notice]=queued(queuedDb,'dispatch_notifications');
 const row={kind:notice.params[4],order_id:'o',recipient_id:tech.id,payload:JSON.parse(notice.params[5])};
 assert.equal(row.payload.actionRequestId,inspect.requestId);
 assert.equal(row.payload.actionActorId,inspector.id);
 const returned=applyDispatchAction(task,inspect,inspector,people);
 const reassigned=applyDispatchAction(returned,{...input(returned,'reassign'),reason:'交班',reassignItemIds:[2],
  repairItems:[{id:2,name:'项目二',responsibleId:tech2.id}]},inspector,people);
 const db={query:async()=>({rows:[{shop_id:'s',stage:reassigned.stage,data:reassigned,technician_id:tech.id}]})};
 const prepared=await processNotification({claim:async()=>({...row,previous_status:'pending'}),recipient:async()=>tech,
  validateRepairAction:(n,u)=>validateRepairActionRecipient(n,u,db),prepareOnly:true});
 assert.deepEqual(prepared.notification.payload.itemIds,[1]);
 assert.equal(prepared.notification.payload.summary,'项目一');
});

test('an older return cannot reactivate after a second return or a new selective review',async()=>{
 const {validateRepairActionRecipient}=await import('../server/repositories/dispatchNotificationRepository.mjs');
 let task={...initial(),inspectorId:inspector.id};
 const run=(actor,action,fields={})=>{
  const request={...input(task,action),...fields};
  task=applyDispatchAction(task,request,actor,people);
  return request.requestId;
 };
 const reject=()=>run(inspector,'inspect',{rejectedItemIds:[1],reason:'重新检查'});
 const submit=()=>{
  run(tech,'start-order');
  run(tech,'submit-order');
  run(inspector,'claim-inspection');
 };
 const check=(actionRequestId,kind='退回返工',actionActorId=inspector.id)=>validateRepairActionRecipient({
  kind,order_id:'o',recipient_id:tech.id,payload:{itemIds:[1],repairRound:0,actionRequestId,actionActorId,reason:'重新检查'}
 },tech,{query:async()=>({rows:[{shop_id:'s',stage:task.stage,data:task,technician_id:tech.id}]})});
 const first=reject();
 submit();
 const otherInspector={...inspector,id:'another-inspector',role:'manager'};
 const second=run(otherInspector,'inspect',{rejectedItemIds:[1],reason:'重新检查',requestId:first});
 assert.equal(first,second);
 assert.equal(await check(first),false);
 assert.ok(await check(second,'退回返工',otherInspector.id));
 submit();
 run(inspector,'inspect');
 const review=run(inspector,'send-review',{reviewTechnicianIds:[tech.id]});
 assert.equal(task.rework,false);
 assert.equal(task.rejectedItemIds,undefined);
 assert.deepEqual(personalOrderTodos(task,tech).map(todo=>todo.category),['回审']);
 assert.equal(await check(second,'退回返工',otherInspector.id),false);
 assert.ok(await check(review,'维修单回审'));
});

test('a legacy review message cannot deliver for a project newly returned during selective review',async()=>{
 const {validateRepairActionRecipient}=await import('../server/repositories/dispatchNotificationRepository.mjs');
 const task={...initial(),inspectorId:inspector.id};
 const review=applyDispatchAction(task,{...input(task,'send-review'),reviewTechnicianIds:[tech.id]},inspector,people);
 const request={...input(review,'inspect'),rejectedItemIds:[2],reason:'重新检查'};
 const returned=applyDispatchAction(review,request,inspector,people);
 const db={query:async()=>({rows:[{shop_id:'s',stage:returned.stage,data:returned,technician_id:tech.id}]})};
 const row={kind:'维修单回审',recipient_id:tech2.id,order_id:'o',payload:{itemIds:[2],repairRound:0}};
 assert.equal(await validateRepairActionRecipient(row,tech2,db),false);
 assert.ok(await validateRepairActionRecipient({...row,kind:'退回返工',payload:{...row.payload,
  actionRequestId:request.requestId,actionActorId:inspector.id}},tech2,db));
});

test('manual reminder cooldown skips a recently reminded worker but queues a new coworker',async()=>{
 const task={...initial(),stage:'回审',reviewTechnicianIds:[tech.id,tech2.id]};
 task.items.forEach(item=>item.status='维修中');
 const db=database(task);
 const query=db.query;
 db.query=async(sql,args)=>{
  if(!sql.includes("kind='人工催办'"))return query(sql,args);
  assert.deepEqual(args,['o',[tech.id,tech2.id]]);
  return {rows:[{recipient_id:tech.id}]};
 };
 await executeDispatchActionInTransaction(db,inspector,'o',input(task,'remind'));
 assert.deepEqual(queued(db,'dispatch_notifications').map(n=>n.params[3]),[tech2.id]);
 const limited=database(task);
 const limitedQuery=limited.query;
 limited.query=(sql,args)=>sql.includes("kind='人工催办'")
  ?Promise.resolve({rows:[{recipient_id:tech.id},{recipient_id:tech2.id}]}):limitedQuery(sql,args);
 await assert.rejects(()=>executeDispatchActionInTransaction(limited,inspector,'o',input(task,'remind')),{status:429});
 assert.equal(queued(limited,'dispatch_notifications').length,0);
});

test('manual reminder remains bound to the original review when the same project is reopened',async()=>{
 const {validateRepairActionRecipient}=await import('../server/repositories/dispatchNotificationRepository.mjs');
 const completed=initial();
 completed.stage='维修完成';
 completed.items.forEach(item=>item.status='已完工');
 const review=applyDispatchAction(completed,{...input(completed,'send-review'),reviewTechnicianIds:[tech.id]},inspector,people);
 const db=database(review);
 await executeDispatchActionInTransaction(db,inspector,'o',input(review,'remind'));
 const [notice]=queued(db,'dispatch_notifications');
 const payload=JSON.parse(notice.params[5]);
 const check=(task,body=payload)=>validateRepairActionRecipient({
  kind:'人工催办',order_id:'o',recipient_id:tech.id,payload:body
 },tech,{query:async()=>({rows:[{shop_id:'s',stage:task.stage,data:task,technician_id:tech.id,inspector_id:task.inspectorId}]})});
 assert.equal((await check(review)).payload.summary,'项目一');
 const submitted=applyDispatchAction(review,input(review,'submit-review'),tech,people);
 const claimed=applyDispatchAction(submitted,input(submitted,'claim-inspection'),inspector,people);
 const passed=applyDispatchAction(claimed,input(claimed,'inspect'),inspector,people);
 const reopened=applyDispatchAction(passed,{...input(passed,'send-review'),reviewTechnicianIds:[tech.id]},inspector,people);
 assert.equal(await check(reopened),false);
 const {reminderProjectKeys,...legacy}=payload;
 assert.equal(await check(reopened,legacy),false);
});

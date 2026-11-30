import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const adminUrl=process.env.DISPATCH_TEST_ADMIN_URL;
test('pending repairs persist, enforce ownership, schedule once, and preserve closed-order followups',{skip:!adminUrl,timeout:120000},async()=>{
 const url=new URL(adminUrl);assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));
 const admin=new pg.Client({connectionString:adminUrl});await admin.connect();
 const name=`pending_test_${process.pid}_${Date.now()}`,connectionsClosed=[];let pool;
 try{
  await admin.query(`create database "${name}"`);url.pathname=`/${name}`;process.env.DATABASE_URL=url.toString();process.env.APP_ENV='test';process.env.DISPATCH_NOTIFICATION_MODE='mock';
  pool=(await import('../server/database/pool.mjs')).pool;
  pool.on('connect',client=>connectionsClosed.push(new Promise(resolve=>client.once('end',resolve))));
  for(const file of (await fs.readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')&&f!=='202608070005_remove_obsolete_runfeng_sync_role.sql').sort())await pool.query(await fs.readFile(`supabase/migrations/${file}`,'utf8'));
  const manager={id:'p-manager',name:'顾问',role:'manager',active:true,shopId:'shop-hq'},tech={id:'p-tech',name:'维修工',role:'technician',active:true,shopId:'shop-hq'};
  for(const p of [manager,tech])await pool.query('insert into users(id,name,role,shop_id,active) values($1,$2,$3,$4,true)',[p.id,p.name,p.role,p.shopId]);
  await pool.query("update users set legacy_employee_code='001',legacy_employee_name=name,legacy_employee_department='test',legacy_employee_bound_at=now() where id='p-tech'");
  await pool.query("insert into work_orders(id,status,advisor,technician,inspector,shop_id,old_parts_handling,vehicle_plate,arrival_date) values('p-order','已委托','顾问','待派工','待检验','shop-hq','客户带走','鲁B12345','2026-10-23')");
  await pool.query("insert into repair_items(order_id,client_item_id,item_no,name,status) values('p-order',1,1,'正常维修','待派工')");
  const {saveDraftPendingRepairs,readPendingRepairs}=await import('../server/repositories/pendingRepairsRepository.mjs');
  await pool.query("insert into work_orders(id,status,advisor,technician,inspector,shop_id,old_parts_handling,vehicle_plate,arrival_date) values('p-draft','草稿','顾问','待派工','待检验','shop-hq','客户带走','鲁B00000','2026-10-23')");
  await saveDraftPendingRepairs(pool,{id:'p-draft',pendingRepairs:[{name:'【待定】接车检查',reason:'司机询问公司'}]},manager);
  let draftPending=await readPendingRepairs(pool,'p-draft');
  assert.equal(draftPending.items[0].name,'接车检查');
  const draftId=draftPending.items[0].itemId;
  await saveDraftPendingRepairs(pool,{id:'p-draft',pendingRepairs:draftPending.items},manager,draftPending.version);
  draftPending=await readPendingRepairs(pool,'p-draft');assert.equal(draftPending.items[0].itemId,draftId);
  await assert.rejects(()=>saveDraftPendingRepairs(pool,{id:'p-draft',pendingRepairs:[]},manager,0),/已更新/);
  for(const rows of [[...draftPending.items,...draftPending.items],[null],[{...draftPending.items[0],name:'名'.repeat(97)}],[{...draftPending.items[0],name:'名'.repeat(101)}]]) {
   await assert.rejects(()=>saveDraftPendingRepairs(pool,{id:'p-draft',pendingRepairs:rows},manager,draftPending.version),error=>error.status===400);
   assert.deepEqual(await readPendingRepairs(pool,'p-draft'),draftPending,'Invalid drafts must not change saved confirmation records or their version');
  }
  const notices=async()=> (await pool.query("select recipient_id,kind,payload from dispatch_notifications where order_id='p-order' order by created_at,id")).rows;
  const syncCounts=async()=>({created:(await pool.query("select count(*) from legacy_sync_outbox where order_id='p-order'")).rows[0].count,writeback:(await pool.query("select count(*) from repair_writebacks where order_id='p-order'")).rows[0].count});
  const s=await import('../server/services/pendingRepairsService.mjs');
  const {queryDispatchTasks}=await import('../server/services/dispatchService.mjs');
  const pendingTasks=()=>queryDispatchTasks(manager,{stage:'待客户确认'});
  const call=(input)=>s.pendingRepairCommand(manager,'p-order',{requestId:randomUUID(),...input});
  await assert.rejects(()=>call({action:'add',name:'名'.repeat(101),reason:'等待确认',expectedVersion:0}),error=>error.status===400);
  assert.deepEqual(await s.pendingRepairList(manager,'p-order'),{items:[],version:0});
  let data=await call({action:'add',name:'额外项目',reason:'司机回公司确认',expectedVersion:0});const id=data.items[0].id,itemId=data.items[0].itemId;
  assert.equal(data.version,1);assert.equal(data.items[0].name,'额外项目');
  assert.equal((await pendingTasks()).find(t=>t.orderId==='p-order').pendingRepairCount,1);
  assert.equal((await queryDispatchTasks(manager,{stage:'待派工'})).find(t=>t.orderId==='p-order').pendingRepairCount,1);
  assert.deepEqual(await notices(),[]);assert.deepEqual(await syncCounts(),{created:'0',writeback:'0'});
  await assert.rejects(()=>s.pendingRepairCommand(tech,'p-order',{action:'add',name:'越权',reason:'r',expectedVersion:1,requestId:randomUUID()}),/无权/);
  await assert.rejects(()=>s.pendingRepairList({...manager,shopId:'other'},'p-order'),/无权/);
  await assert.rejects(()=>call({action:'approve',id,respondent:'司机',note:'可以修',expectedVersion:0}),/已更新/);
  data=await call({action:'approve',id,respondent:'司机',note:'公司已同意',expectedVersion:1});
  const schedule={action:'schedule',id,expectedVersion:2,requestId:randomUUID()};
  data=await s.pendingRepairCommand(manager,'p-order',schedule);assert.equal(data.items[0].scheduled,true);
  await s.pendingRepairCommand(manager,'p-order',schedule);
  assert.deepEqual(await notices(),[],'待派工项目仅入清单，实际派工时再通知');
  assert.equal((await pendingTasks()).some(t=>t.orderId==='p-order'),false,'同意维修后不再属于待客户确认');
  let task=(await pool.query("select data from dispatch_tasks where order_id='p-order'")).rows[0].data;
  assert.equal(task.items.filter(i=>i.id===itemId).length,1);assert.equal(task.items.find(i=>i.id===itemId).status,'待派工');
  data=await call({action:'add',name:'后续项目',reason:'未回复',expectedVersion:data.version});let second=data.items.at(-1).id;
  await pool.query("update work_orders set status='完成' where id='p-order'");
  assert.ok((await s.pendingRepairFollowups(manager)).some(r=>r.orderId==='p-order'));
  assert.equal((await pendingTasks()).find(t=>t.orderId==='p-order').pendingRepairCount,1,'已完结工单仍可跟进待回复项目');
  assert.equal((await queryDispatchTasks(manager,{stage:'待客户确认',search:'不匹配的车牌'})).length,0);
  data=await call({action:'decline',id:second,respondent:'司机',note:'本次不修',expectedVersion:data.version});
  await assert.rejects(()=>call({action:'reconsider',id:second,expectedVersion:data.version}),/参数无效/);
  await assert.rejects(()=>call({action:'approve-and-schedule',id:second,expectedVersion:data.version}),/确认状态已变化/);
  assert.equal((await s.pendingRepairList(manager,'p-order')).items.find(i=>i.id===second).state,'declined');
  data=await call({action:'add',name:'后续项目',reason:'新增维修需求',expectedVersion:data.version});
  second=data.items.at(-1).id;
  data=await call({action:'approve',id:second,respondent:'公司',note:'同意',expectedVersion:data.version});
  await pool.query("update dispatch_tasks set stage='维修完成',data=jsonb_set(data,'{items}',(select jsonb_agg(i||'{\"status\":\"已完工\"}'::jsonb) from dispatch_tasks d,jsonb_array_elements(d.data->'items') i where d.order_id='p-order')) where order_id='p-order'");
  await call({action:'schedule',id:second,technicianId:tech.id,dueAt:new Date(Date.now()+86400000).toISOString(),expectedVersion:data.version});
  task=(await pool.query("select data from dispatch_tasks where order_id='p-order'")).rows[0].data;
  assert.equal(task.roundKind,'additional');assert.equal(task.rework,false);assert.equal(task.repairRound,1);
  assert.equal(task.items.length,1);assert.equal(task.items[0].name,'后续项目');
  assert.deepEqual((await notices()).map(n=>[n.recipient_id,n.kind]),[[tech.id,'追加维修派工']]);
  assert.equal((await notices())[0].payload.summary,'后续项目');
  assert.doesNotMatch((await notices())[0].payload.notice,/返工/);
  data=await s.pendingRepairList(manager,'p-order');
  data=await call({action:'add',name:'一步安排项目',reason:'司机确认',expectedVersion:data.version});
  const combinedId=data.items.at(-1).id;
  const combined={action:'approve-and-schedule',id:combinedId,technicianId:tech.id,expectedVersion:data.version,requestId:randomUUID()};
  await assert.rejects(()=>s.pendingRepairCommand(manager,'p-order',{...combined,note:'x'.repeat(2001)}),/备注/);
  assert.equal((await s.pendingRepairList(manager,'p-order')).items.at(-1).state,'pending');
  data=await s.pendingRepairCommand(manager,'p-order',combined);
  assert.equal(data.items.at(-1).scheduled,true);assert.equal(data.items.at(-1).state,'approved');
  assert.equal(data.items.at(-1).history.find(h=>h.action==='同意维修').note,'');
  assert.equal(data.items.at(-1).history.find(h=>h.action==='同意维修').respondent,undefined);
  await s.pendingRepairCommand(manager,'p-order',combined);
  assert.deepEqual((await notices()).map(n=>[n.recipient_id,n.kind]),[[tech.id,'追加维修派工'],[tech.id,'新增维修项目']]);
  assert.equal((await notices()).find(n=>n.kind==='新增维修项目').payload.summary,'一步安排项目');
  assert.deepEqual(await syncCounts(),{created:'0',writeback:'0'},'安排维修不会提前写回润丰');
  const noticeCount=(await notices()).length;
  data=await call({action:'add',name:'本次不修项目',reason:'司机确认',expectedVersion:data.version});
  data=await call({action:'decline',id:data.items.at(-1).id,expectedVersion:data.version});
  assert.equal(data.items.at(-1).state,'declined');
  assert.equal((await notices()).length,noticeCount,'仅登记或拒绝项目不产生施工通知');
  const secondTech={...tech,id:'p-tech-two',name:'第二维修工'};
  await pool.query("insert into users(id,name,role,shop_id,active) values($1,$2,'technician','shop-hq',true)",[secondTech.id,secondTech.name]);
  data=await call({action:'add',name:'第二人新增项目',reason:'司机同意',expectedVersion:data.version});
  const teamInput={action:'approve-and-schedule',id:data.items.at(-1).id,technicianId:secondTech.id,expectedVersion:data.version,requestId:randomUUID()};
  data=await s.pendingRepairCommand(manager,'p-order',teamInput);
  await s.pendingRepairCommand(manager,'p-order',teamInput);
  const teamNotices=(await notices()).filter(n=>n.payload.summary==='第二人新增项目');
  assert.deepEqual(teamNotices.map(n=>[n.recipient_id,n.kind]),[[secondTech.id,'新增维修项目']]);
  const {validateAddedRepairRecipient}=await import('../server/repositories/dispatchNotificationRepository.mjs');
  assert.equal(await validateAddedRepairRecipient({...teamNotices[0],order_id:'p-order'},secondTech,pool),true);
  await pool.query("insert into work_orders(id,status,advisor,technician,inspector,shop_id,old_parts_handling,vehicle_plate,arrival_date) values('p-outsourced','已委托','顾问','待派工','待检验','shop-hq','客户带走','鲁B54321','2026-10-23')");
  const {saveDispatchTask}=await import('../server/repositories/dispatchRepository.mjs');
  await saveDispatchTask(pool,{...task,orderId:'p-outsourced',shopId:'shop-hq',version:1,stage:'维修中',executionMode:'outsourced',technicianIds:[],technicianId:undefined,items:[{id:1,name:'原外包维修',status:'维修中'}]});
  const outsourced=await s.pendingRepairCommand(manager,'p-outsourced',{action:'add',name:'外包新增项目',reason:'司机同意',expectedVersion:0,requestId:randomUUID()});
  await s.pendingRepairCommand(manager,'p-outsourced',{action:'approve-and-schedule',id:outsourced.items[0].id,expectedVersion:outsourced.version,requestId:randomUUID()});
  const outsourcedNotices=(await pool.query("select * from dispatch_notifications where order_id='p-outsourced'")).rows;
  assert.deepEqual(outsourcedNotices.map(n=>[n.recipient_id,n.kind]),[[manager.id,'新增维修项目']]);
  assert.equal(await validateAddedRepairRecipient(outsourcedNotices[0],manager,pool),true);


  {
   const inspector={...manager,id:'p-inspector',role:'advisor',name:'检验员'};
   await pool.query("insert into users(id,name,role,shop_id,active) values($1,$2,$3,$4,true)",[inspector.id,inspector.name,inspector.role,inspector.shopId]);
   const before=await s.pendingRepairList(inspector,'p-order');
   const input={action:'add',name:'检验发现待确认项目',reason:'等待客户回复',expectedVersion:before.version,requestId:randomUUID()};
   for(const actor of [{...inspector,active:false},{...inspector,shopId:'other'}])await assert.rejects(()=>s.pendingRepairCommand(actor,'p-order',input),e=>e.status===403);
   const added=await s.pendingRepairCommand(inspector,'p-order',input);
   const item=added.items.at(-1);
   assert.equal(item.state,'pending');assert.equal(Boolean(item.scheduled),false);
   assert.equal(item.history[0].actor,inspector.name);
   await s.pendingRepairCommand(inspector,'p-order',input);
   assert.equal((await s.pendingRepairList(inspector,'p-order')).version,added.version);
   for(const action of ['approve','decline','schedule','approve-and-schedule'])await assert.rejects(()=>s.pendingRepairCommand({...inspector,role:'frontdesk'},'p-order',{action,id:item.id,expectedVersion:added.version,requestId:randomUUID()}),e=>e.status===403);
   const confirmed=await call({action:'decline',id:item.id,expectedVersion:added.version});
   assert.equal(confirmed.items.at(-1).state,'declined');
  }

  {
   // Pending customer work belongs to the shop, not its original registrant.
   const firstAdvisor={...manager,id:'p-advisor-first',name:'登记顾问',role:'advisor'};
   const secondAdvisor={...manager,id:'p-advisor-second',name:'接手顾问',role:'advisor'};
   for(const actor of [firstAdvisor,secondAdvisor])await pool.query('insert into users(id,name,role,shop_id,active) values($1,$2,$3,$4,true)',[actor.id,actor.name,actor.role,actor.shopId]);
   const orderId='p-shared-customer';
   await pool.query("insert into work_orders(id,status,advisor,technician,inspector,shop_id,old_parts_handling,vehicle_plate,arrival_date) values($1,'已委托',$2,'待派工','待检验','shop-hq','客户带走','鲁B22222','2026-10-23')",[orderId,firstAdvisor.name]);
   await pool.query("insert into repair_items(order_id,client_item_id,item_no,name,status) values($1,1,1,'原维修项目','待派工')",[orderId]);
   const command=async(actor,input)=>s.pendingRepairCommand(actor,orderId,{expectedVersion:(await s.pendingRepairList(firstAdvisor,orderId)).version,requestId:randomUUID(),...input});
   let result=await command(firstAdvisor,{action:'add',name:'跨顾问安排项目',reason:'等待回复'});
   const item=result.items.at(-1);
   for(const actor of [{...secondAdvisor,shopId:'other'},{...secondAdvisor,active:false}])await assert.rejects(()=>command(actor,{action:'approve',id:item.id}),e=>e.status===403);
   result=await command(secondAdvisor,{action:'approve',id:item.id});
   assert.equal(result.items.at(-1).state,'approved');
   result=await command(secondAdvisor,{action:'schedule',id:item.id});
   assert.equal(result.items.at(-1).scheduled,true);
   assert.deepEqual(result.items.at(-1).history.map(h=>h.actor),[firstAdvisor.name,secondAdvisor.name,secondAdvisor.name]);
   const sharedTask=(await pool.query('select data from dispatch_tasks where order_id=$1',[orderId])).rows[0].data;
   assert.equal(sharedTask.items.filter(i=>i.id===item.itemId).length,1);
   result=await command(firstAdvisor,{action:'add',name:'跨顾问拒绝项目',reason:'等待回复'});
   result=await command(secondAdvisor,{action:'decline',id:result.items.at(-1).id});
   assert.equal(result.items.at(-1).state,'declined');
   result=await command(firstAdvisor,{action:'add',name:'跨顾问一步安排',reason:'客户确认'});
   result=await command(secondAdvisor,{action:'approve-and-schedule',id:result.items.at(-1).id});
   assert.equal(result.items.at(-1).scheduled,true);
  }

  {
  // Full workflow: original completion, customer approval, partial inspection,
  // second additional round, stable IDs and immutable writeback snapshots.
  process.env.RUNFENG_REPAIR_WRITEBACK_ENABLED='false';
  const orderId='p-lifecycle';
  await pool.query("insert into work_orders(id,status,advisor,technician,inspector,shop_id,old_parts_handling,vehicle_plate,arrival_date) values($1,'已委托','顾问','待派工','待检验','shop-hq','客户带走','测B99999','2026-10-26')",[orderId]);
  for(const itemId of [1,2])await pool.query("insert into repair_items(order_id,client_item_id,item_no,name,status) values($1,$2::bigint,$2::integer,$3,'待派工')",[orderId,itemId,`原项目${itemId}`]);
  const {executeDispatchAction}=await import('../server/services/dispatchService.mjs');
  const {getDispatchTask}=await import('../server/repositories/dispatchRepository.mjs');
  const list=()=>s.pendingRepairList(manager,orderId);
  const pendingCommand=async input=>s.pendingRepairCommand(manager,orderId,{expectedVersion:(await list()).version,requestId:randomUUID(),...input});
  const run=async(actor,action,extra={})=>{
   const task=await getDispatchTask(pool,orderId,manager);
   const input={action,expectedVersion:task.version,requestId:randomUUID(),...extra};
   await executeDispatchAction(actor,orderId,input);return input;
  };
  const photo=async round=>pool.query("insert into files(id,order_id,kind,storage_provider,bucket,object_key,mime_type,size_bytes,uploaded_by,repair_round) values($1,$2,'repair_progress_photo','local','','fixture','image/png',8,$3,$4)",[randomUUID(),orderId,tech.id,round]);
  const jobs=async()=> (await pool.query('select snapshot from repair_writebacks where order_id=$1 order by id',[orderId])).rows.map(r=>r.snapshot);
  let pendingList=await pendingCommand({action:'add',name:'同名追加项目',reason:'首次开单待确认'});
  const first=pendingList.items.at(-1);
  const {buildLegacySyncPayload}=await import('../server/repositories/legacySyncOutboxRepository.mjs');
  const initialPayload=buildLegacySyncPayload({eventId:'fixture',revision:1,eventType:'created',order:{id:orderId,pendingRepairs:pendingList.items}});
  assert.equal(initialPayload.order.repairItems[0].name,'【待定】同名追加项目');
  pendingList=await pendingCommand({action:'add',name:'同名追加项目',reason:'开单后新增'});const second=pendingList.items.at(-1);
  pendingList=await pendingCommand({action:'add',name:'另一轮追加',reason:'后续再确认'});const third=pendingList.items.at(-1);
  pendingList=await pendingCommand({action:'add',name:'本次不修',reason:'未确认'});const declined=pendingList.items.at(-1);
  await pendingCommand({action:'decline',id:declined.id});
  assert.equal((await jobs()).length,0);
  const dueAt=new Date(Date.now()+86400000).toISOString();
  await run(manager,'assign',{technicianIds:[tech.id],dueAt});
  await run(tech,'accept',{partsRequirement:{mode:'none'}});await photo(0);
  await run(tech,'submit-order');await run(manager,'claim-inspection');await run(manager,'inspect');
  assert.equal((await pool.query('select status from work_orders where id=$1',[orderId])).rows[0].status,'待结算');
  const initialJobs=await jobs();assert.equal(initialJobs.length,1);
  assert.equal(initialJobs[0].items.length,5);assert.ok(!initialJobs[0].items.some(i=>i.id===declined.itemId));
  await pendingCommand({action:'approve-and-schedule',id:first.id,technicianId:tech.id,dueAt});
  assert.equal((await list()).items.find(i=>i.id===first.id).progress,'待接单');
  await pendingCommand({action:'approve-and-schedule',id:second.id,technicianId:tech.id});
  await run(tech,'accept',{partsRequirement:{mode:'none'}});await photo(1);
  assert.equal((await list()).items.find(i=>i.id===first.id).progress,'维修中');
  await run(tech,'submit-order');await run(manager,'claim-inspection');
  await run(manager,'inspect',{rejectedItemIds:[second.itemId],reason:'需要补修'});
  assert.equal((await jobs()).length,1,'Partial inspection must not enqueue a replacement');
  assert.equal((await list()).items.find(i=>i.id===first.id).progress,'检验通过');
  const current=await getDispatchTask(pool,orderId,manager);
  await assert.rejects(()=>run(manager,'edit-repair-items',{repairItems:current.items.map(i=>({id:i.id,name:i.id===first.itemId?'篡改已通过项目':i.name,responsibleId:i.responsibleId}))}),/不可修改/);
  await run(tech,'start-order');await run(tech,'submit-order');await run(manager,'claim-inspection');
  const passed=await run(manager,'inspect');await executeDispatchAction(manager,orderId,passed);
  const after=await jobs();assert.equal(after.length,2);assert.deepEqual(after[0],initialJobs[0]);
  assert.equal(after[1].items.length,5);assert.equal(new Set(after[1].items.map(i=>i.id)).size,5);
  for(const p of [first,second])assert.equal(after[1].items.find(i=>i.id===p.itemId).name,'同名追加项目');
  assert.equal(after[1].items.find(i=>i.id===third.itemId).name,'【待定】另一轮追加');
  await pendingCommand({action:'approve-and-schedule',id:third.id,technicianId:tech.id,dueAt});
  assert.equal((await list()).items.find(i=>i.id===first.id).progress,'检验通过','Earlier round progress survives the next additional round');
  await run(tech,'accept',{partsRequirement:{mode:'none'}});await photo(2);
  await run(tech,'submit-order');await run(manager,'claim-inspection');await run(manager,'inspect');
  const finalJobs=await jobs();assert.equal(finalJobs.length,3);
  assert.equal(finalJobs[2].items.length,5);assert.ok(finalJobs[2].items.every(i=>!i.pendingConfirmation));
  assert.equal((await list()).items.find(i=>i.id===third.id).progress,'检验通过');
  // Simulated receipts are independent from the immutable real queue.
  const {transaction}=await import('../server/database/pool.mjs');
  const {drainRepairWritebacks}=await import('../server/workers/repairWritebackWorker.mjs');
  const {readRepairWriteback,retryFailedRepairWriteback}=await import('../server/repositories/repairWritebackRepository.mjs');
  process.env.RUNFENG_REPAIR_WRITEBACK_MODE='mock';process.env.RUNFENG_REPAIR_WRITEBACK_MOCK_RESULT='failure';
  let realCalls=0;
  await drainRepairWritebacks({write:async()=>{realCalls++;throw new Error('Must never call SQL Server in simulation');}});
  let mockJob=await readRepairWriteback(pool,orderId);
  assert.equal(mockJob.status,'failed');assert.equal(mockJob.simulated,true);assert.equal(mockJob.repairRound,0);
  assert.equal((await pool.query('select count(*) from repair_writeback_simulations')).rows[0].count,'1','Older failure blocks later rounds');
  process.env.RUNFENG_REPAIR_WRITEBACK_MOCK_RESULT='success';
  await transaction(c=>retryFailedRepairWriteback(c,orderId,manager.name));
  await drainRepairWritebacks({write:async()=>{realCalls++;}});
  mockJob=await readRepairWriteback(pool,orderId);assert.equal(mockJob.status,'synced');assert.equal(mockJob.repairRound,2);
  const receipts=(await pool.query('select * from repair_writeback_simulations order by job_id')).rows;
  assert.equal(receipts.length,3);assert.ok(receipts.every(j=>j.status==='synced'));
  await drainRepairWritebacks({write:async()=>{realCalls++;}});
  assert.deepEqual((await pool.query('select * from repair_writeback_simulations order by job_id')).rows,receipts);
  assert.equal(realCalls,0);
  assert.ok((await pool.query('select status,attempts from repair_writebacks where order_id=$1',[orderId])).rows.every(j=>j.status==='pending'&&j.attempts===0));
  assert.deepEqual(await jobs(),finalJobs,'Real snapshots are untouched');
  process.env.RUNFENG_REPAIR_WRITEBACK_MODE='real';
  const realJob=await readRepairWriteback(pool,orderId);assert.equal(realJob.status,'pending');assert.equal(realJob.simulated,undefined);

  }


  {
   const {getDispatchTask}=await import('../server/repositories/dispatchRepository.mjs');
   const {executeDispatchAction}=await import('../server/services/dispatchService.mjs');
   for(const started of [false,true]) {
    const orderId='p-remove-confirmed-'+started;
    await pool.query("insert into work_orders(id,status,advisor,technician,inspector,shop_id,old_parts_handling) values($1,'维修中','顾问','维修工','检验员','shop-hq','客户带走')",[orderId]);
    const passed={id:1,name:'已通过项目',status:'已完工',responsibleId:tech.id,inspectedBy:manager.id};
    await saveDispatchTask(pool,{orderId,shopId:tech.shopId,stage:'维修中',version:1,technicianIds:[tech.id],technicianId:tech.id,items:[passed],acceptedAt:new Date().toISOString()});
    const registered=await s.pendingRepairCommand(manager,orderId,{action:'add',name:'追加工序',reason:'等待客户确认',requestId:randomUUID(),expectedVersion:0});
    const confirmed=await s.pendingRepairCommand(manager,orderId,{action:'approve-and-schedule',id:registered.items[0].id,technicianId:tech.id,requestId:randomUUID(),expectedVersion:registered.version});
    let current=await getDispatchTask(pool,orderId,manager);
    if(started) current=(await executeDispatchAction(tech,orderId,{action:'start-order',expectedVersion:current.version,requestId:randomUUID()})).task;
    const edit={action:'edit-repair-items',repairItems:[{id:passed.id,name:passed.name,responsibleId:tech.id}],expectedVersion:current.version,requestId:randomUUID()};
    if(started) {
     await assert.rejects(()=>executeDispatchAction(manager,orderId,edit),/仅待开工/);
     assert.equal((await s.pendingRepairList(manager,orderId)).version,confirmed.version);
     assert.equal((await getDispatchTask(pool,orderId,manager)).items.length,2);
     continue;
    }
    const saved=(await executeDispatchAction(manager,orderId,edit)).task;
    assert.deepEqual(saved.items,current.items.filter(item=>item.id===passed.id));
    assert.equal(saved.stage,'维修完成');
    await executeDispatchAction(manager,orderId,edit);
    assert.deepEqual(await s.pendingRepairList(manager,orderId),{items:[],version:confirmed.version+1});
    const {rows:[event]}=await pool.query('select detail from dispatch_events where order_id=$1 and request_id=$2',[orderId,edit.requestId]);
    assert.deepEqual(event.detail.removedConfirmations,confirmed.items);
    const {rows:[job]}=await pool.query('select snapshot from repair_writebacks where order_id=$1',[orderId]);
    assert.deepEqual(job.snapshot.items.map(item=>item.id),[passed.id]);
   }
  }
 }finally{if(pool)await pool.end();await Promise.all(connectionsClosed);await admin.query(`drop database if exists "${name}" with (force)`);await admin.end();}
});

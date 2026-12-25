import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
const adminUrl=process.env.NOTIFICATION_BATCH_TEST_ADMIN_URL;
test('durable notification batches preserve claims, snapshots, retries, partial results and usage', {skip:!adminUrl},async t=>{
 const url=new URL(adminUrl);assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname));
 const admin=new pg.Client({connectionString:adminUrl});await admin.connect();const name='batch_'+randomUUID().replaceAll('-','');let pool;
 try{
  await admin.query(`create database "${name}"`);url.pathname='/'+name;process.env.DATABASE_URL=url.toString();process.env.APP_ENV='test';
  ({pool}=await import('../server/database/pool.mjs'));
  for(const f of (await fs.readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')&&f!=='202608070005_remove_obsolete_runfeng_sync_role.sql').sort())await pool.query(await fs.readFile('supabase/migrations/'+f,'utf8'));
  const repo=await import('../server/repositories/notificationBatchRepository.mjs');
  const {notificationRecipient,finishNotification}=await import('../server/repositories/dispatchNotificationRepository.mjs');
  const {deliverNotificationGroup}=await import('../server/workers/notificationBatches.mjs');
  const {processNotification}=await import('../server/workers/dispatchNotifications.mjs');
  const service=await import('../server/services/notificationQueryService.mjs');
  const tracing=await import('../server/repositories/notificationUsageRepository.mjs');
  await t.test('concurrent reservations share one code per destination and preserve link order',async()=>{
   const {reserveShortCodes,findShortLink}=await import('../server/repositories/notificationShortLinks.mjs');
   const a='https://example.test/?dispatchOrder=a', b='https://example.test/?dispatchOrder=b';
   const sets=await Promise.all(Array.from({length:12},()=>reserveShortCodes([b,a,b],pool)));
   for(const codes of sets)assert.deepEqual(codes,sets[0]);
   const [first,second,third]=sets[0];
   assert.match(first,/^[a-zA-Z0-9]{16}$/);assert.equal(first,third);assert.notEqual(first,second);
   assert.equal(await findShortLink(first,pool),b);assert.equal(await findShortLink(second,pool),a);
   assert.equal(await findShortLink('x'.repeat(16),pool),undefined);
   assert.equal((await pool.query('select count(*)::int n from notification_short_links')).rows[0].n,2);
  });
  await t.test('locked links time out before sending, release the connection and allow retry',async()=>{
   const {sendWorkNotification}=await import('../server/integrations/dingtalk/notifications.mjs');
   const {findShortLink}=await import('../server/repositories/notificationShortLinks.mjs');
   const {shortLinkPool}=await import('../server/database/pool.mjs');
   const env={APP_ENV:'test',DISPATCH_NOTIFICATION_MODE:'dingtalk',DINGTALK_AGENT_ID:'1',
    DINGTALK_APP_KEY:'test',DINGTALK_APP_SECRET:'test',DISPATCH_APP_URL:'https://example.test'};
   let calls=0;
   const send=()=>sendWorkNotification({kind:'新派工',payload:{orderId:'lock-test'}},'fixture',{
    env,token:async()=>'fixture',fetcher:async()=>{calls++;return Response.json({errcode:0,task_id:1});}
   });
   const blocker=await pool.connect();
   try{
    await blocker.query('begin');
    await blocker.query('lock table notification_short_links in access exclusive mode');
    const started=Date.now();
    const [result]=await Promise.all([send(),assert.rejects(findShortLink('a'.repeat(16)),{code:'55P03'})]);
    assert.ok(Date.now()-started<4500);
    assert.equal(result.status,'failed');assert.equal(result.retryable,true);assert.equal(calls,0);
   }finally{
    await blocker.query('rollback');blocker.release();
   }
   assert.equal((await send()).status,'accepted');assert.equal(calls,1);
   assert.equal((await shortLinkPool.query('show statement_timeout')).rows[0].statement_timeout,'2s');
  });
  const actor={id:'manager',shopId:'s'};
  for(const id of ['manager','u1','u2','u3'])await pool.query("insert into users(id,name,role,roles,shop_id,dingtalk_user_id) values($1,$1,'manager',array['manager'],'s',$2)",[id,'ding-'+id]);
  for(const id of ['order','other']){
   await pool.query("insert into work_orders(id,status,advisor,technician,inspector,shop_id,old_parts_handling) values($1,'维修中','顾问','维修工','检验员',$2,'客户带走')",[id,id==='order'?'s':'other']);
   await pool.query("insert into dispatch_tasks(order_id,shop_id,stage) values($1,$2,'维修中')",[id,id==='order'?'s':'other']);
  }
  const create=async({event=true,round=1,order='order',kind='新派工',users=['u1','u2','u3']}={})=>{
   const eid=event?(await pool.query("insert into dispatch_events(order_id,actor_id,actor_name,request_id,request_body,action,detail) values($1,'manager','manager',$2,'{}','assign','{}') returning id",[order,randomUUID()])).rows[0].id:null;
   const ids=[];for(const user of users){const id=randomUUID();ids.push(id);await pool.query('insert into dispatch_notifications(id,order_id,event_id,recipient_id,kind,payload) values($1,$2,$3,$4,$5,$6)',[id,order,eid,user,kind,JSON.stringify({orderId:order,repairRound:round,summary:'same'})]);}return ids;
  };
  const get=async ids=>(await pool.query('select * from dispatch_notifications where id=any($1::uuid[]) order by recipient_id',[ids])).rows;
  const seal=async rows=>{const members=await Promise.all(rows.map(async row=>({row,recipient:(await notificationRecipient(row.recipient_id)).dingtalk_user_id})));const id=await repo.sealNotificationBatch('dispatch',members,'hash');return {id,members};};
  let batch,ids;
  await t.test('preparation crashes recover after lease expiry but stale preparers cannot seal',async()=>{
   const noticeIds=await create({users:['u1']});const first=await repo.claimNotificationGroup('dispatch');
   assert.equal(first[0].status,'pending');
   await pool.query("update dispatch_notifications set locked_until=now()-interval '1 second' where id=$1",[noticeIds[0]]);
   const recovered=await repo.claimNotificationGroup('dispatch');assert.equal(recovered.length,1);assert.notEqual(recovered[0].lease_id,first[0].lease_id);
   await assert.rejects(()=>seal(first));const current=await seal(recovered);
   await repo.finishNotificationBatch('dispatch',current.id,current.members,{status:'accepted',taskId:'recovered'});
  });
  await t.test('same event recipients are claimed once across workers; crash never reclaims unknown',async()=>{
   ids=await create();const claims=await Promise.all([repo.claimNotificationGroup('dispatch'),repo.claimNotificationGroup('dispatch')]);
   const all=claims.flat();assert.equal(all.length,3);assert.equal(new Set(all.map(r=>r.id)).size,3);
   batch=await seal(all);assert.equal((await get(ids)).every(r=>r.delivery_batch_id===batch.id&&r.status==='unknown'&&r.delivery_user_id),true);
   await pool.query("update dispatch_notifications set locked_until=now()-interval '1 second' where id=any($1::uuid[])",[ids]);
   assert.equal((await repo.claimNotificationGroup('dispatch')).length,0);
   await repo.finishNotificationBatch('dispatch',batch.id,batch.members,{status:'accepted',taskId:'task-one'});
   assert.ok((await get(ids)).every(r=>r.task_id==='task-one'&&r.status==='accepted'&&r.next_attempt_at===null));
  });
  await t.test('one manual query updates all members using original accounts; concurrent sibling click blocked',async()=>{
   await pool.query("update dispatch_notifications set delivery_submitted_at=now()-interval '1 minute' where id=any($1::uuid[])",[ids]);
   await pool.query("update users set dingtalk_user_id='changed-account' where id='u1'");
   let calls=0,release,enter;const entered=new Promise(r=>enter=r),wait=new Promise(r=>release=r);
   const query=async(_n,targets)=>{calls++;assert.deepEqual(targets.sort(),['ding-u1','ding-u2','ding-u3']);enter();await wait;return {recipients:[{recipient:'ding-u1',status:'sent'},{recipient:'ding-u2',status:'failed',error:'invalid'},{recipient:'ding-u3',status:'accepted'}]};};
   const first=service.queryNotificationDelivery(actor,'dispatch',ids[0],{query});await entered;
   await assert.rejects(()=>service.queryNotificationDelivery(actor,'dispatch',ids[1],{query}),e=>e.status===409);
   release();assert.equal((await first).status,'sent');assert.equal(calls,1);
   assert.deepEqual((await get(ids)).map(r=>r.status),['sent','failed','accepted']);
   await assert.rejects(()=>service.queryNotificationDelivery(actor,'dispatch',ids[2],{query}),e=>e.status===409);
   // Retrying only the failed member leaves successful/uncertain siblings alone.
   await pool.query("update dispatch_notifications set status='pending',next_attempt_at=now() where id=$1",[ids[1]]);
   const retry=await repo.claimNotificationGroup('dispatch');assert.deepEqual(retry.map(r=>r.id),[ids[1]]);
   assert.equal(retry[0].status,'pending');assert.equal(retry[0].task_id,null);assert.equal(retry[0].delivery_batch_id,null);assert.equal(retry[0].delivery_user_id,null);
   await pool.query("update notification_delivery_batches set result_queried_at=now()-interval '1 minute' where id=$1",[batch.id]);
   const oldQuery=await repo.claimBatchQuery('dispatch',(await get([ids[2]]))[0]);
   assert.ok(!(await repo.batchQueryMembers('dispatch',oldQuery)).some(r=>r.id===ids[1]));
   await repo.saveBatchQuery('dispatch',oldQuery,[{id:ids[1],status:'sent',error:''}]);
   assert.equal((await get([ids[1]]))[0].status,'pending');
   const next=await seal(retry);await repo.finishNotificationBatch('dispatch',next.id,next.members,{status:'accepted',taskId:'task-two'});
   assert.equal((await get(ids))[0].task_id,'task-one');assert.equal((await get(ids))[1].task_id,'task-two');
  });
  await t.test('usage counts one request but associates every recipient and never exposes credentials',async()=>{
   const trace=randomUUID();await tracing.startNotificationTrace(pool,{id:trace,source:'dispatch',notificationId:ids[0],kind:'新派工',operation:'send',batchId:batch.id});
   const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10);const usage=await tracing.readNotificationUsage(pool,'s',day,1);
   assert.equal(usage.daily.at(-1).total,1);assert.equal(usage.rows[0].recipientCount,3);assert.equal(usage.rows[0].batchId,batch.id);assert.equal(usage.recipients.length,3);assert.ok(usage.recipients.every(r=>r.total===1));
   assert.doesNotMatch(JSON.stringify(usage),/ding-u|changed-account/);
  });
  await t.test('different events, rounds, resources and legacy records never enter one claim',async()=>{
   const a=await create({users:['u1','u2']});const b=await create({users:['u1']});const c=await create({event:false,users:['u1','u2']});const d=await create({order:'other',users:['u1']});
   await pool.query("update dispatch_notifications set payload=jsonb_set(payload,'{repairRound}','2') where id=$1",[a[1]]);
   const groups=[];while(true){const next=await repo.claimNotificationGroup('dispatch');if(!next.length)break;groups.push(next);}
   assert.equal(groups.length,6);assert.equal(groups.flat().length,a.length+b.length+c.length+d.length);
  });
  await t.test('stale lease and changed binding block sealing; expired previous result cannot overwrite retry',async()=>{
   const notices=await create({users:['u1']});const rows=await repo.claimNotificationGroup('dispatch');const members=[{row:rows[0],recipient:'changed-account'}];
   await pool.query("update users set dingtalk_user_id='new-account' where id='u1'");await assert.rejects(()=>repo.sealNotificationBatch('dispatch',members,'hash'));
   members[0].recipient='new-account';await pool.query("update users set shop_id='other' where id='u1'");await assert.rejects(()=>repo.sealNotificationBatch('dispatch',members,'hash'));await pool.query("update users set shop_id='s' where id='u1'");await pool.query('update dispatch_notifications set lease_id=$2 where id=$1',[notices[0],randomUUID()]);await assert.rejects(()=>repo.sealNotificationBatch('dispatch',members,'hash'));
   const row=(await get([ids[2]]))[0];await pool.query("update notification_delivery_batches set result_queried_at=now()-interval '1 minute' where id=$1",[batch.id]);
   const claim=await repo.claimBatchQuery('dispatch',row);assert.ok(claim);
   await pool.query('update notification_delivery_batches set lease_id=$2 where id=$1',[batch.id,randomUUID()]);
   assert.equal(await repo.saveBatchQuery('dispatch',claim,[{id:row.id,status:'sent',error:''}]),false);assert.equal((await get([row.id]))[0].status,'accepted');
  });
  await t.test('procurement and vehicle requests use the same durable grouping with current audiences',async()=>{
   await pool.query("update users set active=true where id='u2'");
   const tender=randomUUID(),job=randomUUID();
   await pool.query("insert into procurement_tenders(id,shop_id,created_by,request_id,request_body,data) values($1,'s','manager',$2,'{}','{}')",[tender,randomUUID()]);
   const payload={title:'采购提报审批：测试',recipientRole:'manager',notificationBatchId:job,tenderId:tender,summary:'same'};
   for(const user of ['u1','u2'])await pool.query("insert into procurement_notifications(id,shop_id,tender_id,recipient_id,payload) values($1,'s',$2,$3,$4)",[randomUUID(),tender,user,JSON.stringify(payload)]);
   const {deliverProcurementNotification}=await import('../server/workers/procurementWorker.mjs');
   const {finishDelivery}=await import('../server/repositories/procurementNotificationRepository.mjs');
   const {procurementMessageBody}=await import('../server/integrations/dingtalk/procurementNotifications.mjs');
   let calls=0;await deliverNotificationGroup('procurement',{env:{APP_ENV:'test',DISPATCH_NOTIFICATION_MODE:'mock'},prepare:row=>deliverProcurementNotification({claim:async()=>row,prepareOnly:true}),finish:finishDelivery,buildMessage:procurementMessageBody,send:async(_n,ids)=>{calls++;assert.equal(ids.split(',').length,2);return {status:'accepted',taskId:'procurement'};}});assert.equal(calls,1);
   await pool.query("insert into company_vehicles(id,shop_id,plate,brand,model) values('car','s','TEST','test','test')");
   await pool.query("insert into vehicle_trip_requests(id,shop_id,applicant_id,applicant_name,vehicle_id,vehicle_snapshot,reason,status) values('trip','s','manager','manager','car','{}','test','待审批')");
   await pool.query("insert into vehicle_trip_operations(actor_id,request_id,fingerprint,trip_id,action,actor_name,result) values('manager','create-trip','test','trip','create','manager','{}')");
   const tripPayload={id:'trip',shopId:'s',status:'待审批',applicantName:'manager',vehicle:{plate:'TEST'},reason:'test'};
   await pool.query("insert into vehicle_trip_notification_jobs(id,trip_id,actor_id,request_id,action,payload) values('trip-job','trip','manager','create-trip','create',$1)",[JSON.stringify(tripPayload)]);
   for(const user of ['u1','u2'])await pool.query("insert into vehicle_trip_notifications(id,job_id,recipient_id) values($1,'trip-job',$2)",[randomUUID(),user]);
   const {processTripNotification}=await import('../server/workers/vehicleTripNotifications.mjs');
   const {finishTripDelivery}=await import('../server/repositories/vehicleTripNotificationRepository.mjs');
   const {vehicleTripMessageBody}=await import('../server/integrations/dingtalk/vehicleTripNotifications.mjs');
   calls=0;await deliverNotificationGroup('vehicle-trip',{env:{APP_ENV:'test',DISPATCH_NOTIFICATION_MODE:'mock'},prepare:row=>processTripNotification({claim:async()=>row,prepareOnly:true}),finish:(row,result)=>finishTripDelivery(row,result,pool),buildMessage:vehicleTripMessageBody,send:async(_n,ids)=>{calls++;assert.equal(ids.split(',').length,2);return {status:'accepted',taskId:'trip-task'};}});assert.equal(calls,1);
  });
  await t.test('real transport path records exactly one send for three recipients and no automatic query',async()=>{
   await pool.query("update users set active=true where id='u2'");const noticeIds=await create();
   const {sendWorkNotification}=await import('../server/integrations/dingtalk/notifications.mjs');
   let calls=0;const env={APP_ENV:'test',DISPATCH_NOTIFICATION_MODE:'dingtalk',DINGTALK_AGENT_ID:'1',DINGTALK_APP_KEY:'fixture',DINGTALK_APP_SECRET:'fixture',DISPATCH_APP_URL:'https://example.test'};
   await deliverNotificationGroup('dispatch',{env,prepare:row=>processNotification({claim:async()=>row,prepareOnly:true}),finish:finishNotification,send:(n,ids,options)=>sendWorkNotification(n,ids,{...options,token:async()=>'fixture',log:()=>{},recorder:{start:c=>tracing.startNotificationTrace(pool,c),finish:(id,r)=>tracing.finishNotificationTrace(pool,id,r)},fetcher:async(url,request)=>{
    calls++;assert.match(url.pathname,/asyncsend_v2$/);const body=JSON.parse(request.body);assert.equal(body.userid_list.split(',').length,3);
    assert.equal(body.msg.msgtype,'text');assert.match(body.msg.text.content,/https:\/\/example\.test\/api\/t\/[a-zA-Z0-9]{16}$/);return new Response(JSON.stringify({errcode:0,task_id:12345}));
   }})});
   assert.equal(calls,1);const delivered=await get(noticeIds);assert.ok(delivered.every(n=>n.status==='accepted'&&n.task_id==='12345'&&n.next_attempt_at===null));
   const traces=(await pool.query('select * from notification_call_traces where delivery_batch_id=$1',[delivered[0].delivery_batch_id])).rows;assert.equal(traces.length,1);assert.equal(traces[0].recipient_count,3);
   await pool.query("update dispatch_notifications set delivery_submitted_at=now()-interval '1 minute' where id=any($1::uuid[])",[noticeIds]);
   await assert.rejects(()=>service.queryNotificationDelivery(actor,'dispatch',noticeIds[0],{query:async()=>{await pool.query("update users set role='employee',roles=array['employee'] where id='manager'");return {status:'sent'};}}),e=>e.status===403);
   await pool.query("update users set role='manager',roles=array['manager'] where id='manager'");
   assert.ok((await get(noticeIds)).every(n=>n.status==='sent'));
   assert.equal((await pool.query('select lease_id from notification_delivery_batches where id=$1',[delivered[0].delivery_batch_id])).rows[0].lease_id,null);
  });
  await t.test('production dispatch preparation preserves revoked and retired notifications',async()=>{
   await create({kind:'维修暂停'});let sends=0;
   await deliverNotificationGroup('dispatch',{env:{APP_ENV:'test',DISPATCH_NOTIFICATION_MODE:'mock'},prepare:row=>processNotification({claim:async()=>row,prepareOnly:true}),finish:finishNotification,send:async()=>{sends++;return {status:'accepted'};}});
   assert.equal(sends,0);
   await create();await pool.query("update users set active=false where id='u2'");
   const start=performance.now();let recipients;
   await deliverNotificationGroup('dispatch',{env:{APP_ENV:'test',DISPATCH_NOTIFICATION_MODE:'mock'},prepare:row=>processNotification({claim:async()=>row,prepareOnly:true}),finish:finishNotification,send:async(_n,r)=>{sends++;recipients=r;return {status:'accepted',taskId:'final'};}});
   assert.equal(sends,1);assert.equal(recipients.split(',').length,2);assert.ok(!recipients.includes('ding-u2'));
   console.log('three-member batch local preparation/persistence ms',performance.now()-start);
  });
  await t.test('live front desk broadcast defers inbox, selects by shop, and checks again after queueing',async()=>{
   const {enqueueInspectionCompletion}=await import('../server/repositories/dispatchNotificationRepository.mjs');
   const {processRoleBroadcast}=await import('../server/repositories/roleNotificationRepository.mjs');
   const {transaction}=await import('../server/database/pool.mjs');
   const transact=fn=>transaction(async client=>{
    await client.query("set local repair.live_roles='on'");
    return fn(client);
   });
   const env={APP_ENV:'test',DISPATCH_NOTIFICATION_MODE:'dingtalk',DINGTALK_AGENT_ID:'1',DINGTALK_APP_KEY:'fixture',DINGTALK_APP_SECRET:'fixture',DISPATCH_APP_URL:'https://example.test'};
   const role='frontdesk',other='other';
   await pool.query("update users set dingtalk_user_id='ding-u1' where id='u1'");
   await pool.query("update users set active=true where id='u2'");
   await pool.query("insert into users(id,name,role,roles,shop_id,dingtalk_user_id) values('other','other',$1,array[$1],$2,'ding-other')",[role,other]);
   await pool.query("update users set role=$1,roles=array[$1] where id='u3'",[role]); // cached member, already revoked
   const {rows:[event]}=await pool.query("insert into dispatch_events(order_id,actor_id,actor_name,request_id,request_body,action,detail) values('order','manager','manager',$1,'{}','inspect','{}') returning id",[randomUUID()]);
   const next={orderId:'order',shopId:'s',stage:'维修完成',items:[{name:'维修',status:'已完工',inspectedAt:'2026-12-02'}]};
   const inbox=async()=>(await pool.query('select recipient_id from personal_inbox where event_key=$1 order by recipient_id',['dispatch:'+event.id+':委托单检验完成'])).rows.map(r=>r.recipient_id);
   const previous=process.env.DISPATCH_NOTIFICATION_MODE;
   try{
    process.env.DISPATCH_NOTIFICATION_MODE='dingtalk';
    await transact(client=>enqueueInspectionCompletion(client,{stage:'待检验'},next,event.id,actor,[]));
   }finally{if(previous===undefined)delete process.env.DISPATCH_NOTIFICATION_MODE;else process.env.DISPATCH_NOTIFICATION_MODE=previous;}
   let reads=0;
   await processRoleBroadcast({transact,list:async()=>{reads++;throw Error('offline');}});
   assert.deepEqual(await inbox(),[]);
   await pool.query('update dispatch_role_broadcasts set next_attempt_at=now() where event_id=$1',[event.id]);
   await processRoleBroadcast({transact,list:async keys=>{
    assert.deepEqual(keys,['frontdesk']);reads++;return {ids:['ding-u1','ding-u2','ding-other']};
   }});
   assert.equal(reads,2);assert.deepEqual(await inbox(),['u1','u2']);
   const options={env,prepare:(row,verify)=>processNotification({claim:async()=>row,verify,prepareOnly:true}),finish:finishNotification};
   await pool.query('update dispatch_notifications set attempts=6 where event_id=$1',[event.id]);
   await deliverNotificationGroup('dispatch',{...options,list:async()=>{reads++;throw Error('offline');},send:()=>assert.fail('unverified send')});
   const states=async()=>(await pool.query('select status from dispatch_notifications where event_id=$1 order by recipient_id',[event.id])).rows.map(r=>r.status);
   assert.equal(reads,3);assert.deepEqual(await states(),['pending','pending']);
   const {rows:deferred}=await pool.query('select attempts from dispatch_notifications where event_id=$1',[event.id]);
   assert.ok(deferred.every(row=>row.attempts===6),'role lookup failure must not use a delivery attempt');
   await pool.query('update dispatch_notifications set next_attempt_at=now() where event_id=$1',[event.id]);
   let sent;
   await deliverNotificationGroup('dispatch',{...options,list:async()=>{reads++;return {ids:['ding-u2']};},send:async(_row,ids)=>{sent=ids;return {status:'accepted',taskId:'test'};}});
   assert.equal(reads,4);assert.equal(sent,'ding-u2');assert.deepEqual(await states(),['suppressed','accepted']);
   assert.deepEqual(await inbox(),['u1','u2']);
  });
  await t.test('old connections still capture inbox after migration and live connections defer it',async()=>{
   const {transaction}=await import('../server/database/pool.mjs');
   for(const live of [false,true]){
    const id=randomUUID();
    await transaction(async db=>{
     if(live)await db.query("set local repair.live_roles='on'");
     await db.query("insert into dispatch_notifications(id,order_id,recipient_id,kind,payload,status) values($1,'order','u1','人工催办','{}','suppressed')",[id]);
    });
    const {rows:[counts]}=await pool.query(`select
      exists(select 1 from personal_inbox where event_key=$1) as inbox,
      exists(select 1 from dispatch_inbox_checks where notification_id=$2) as pending`,['dispatch:'+id+':人工催办',id]);
    assert.deepEqual(counts,{inbox:!live,pending:live});
   }
  });
  await t.test('legacy reassignment uses the previous execution mode',async()=>{
   const {legacyAssignmentRoles}=await import('../server/repositories/dispatchNotificationRepository.mjs');
   let event;
   for(const [action,executionMode] of [['assign','outsourced'],['reassign','internal']]){
    ({rows:[event]}=await pool.query(`insert into dispatch_events(order_id,actor_id,actor_name,request_id,request_body,action,detail)
      values('order','manager','manager',$1,'{}',$2,$3) returning id`,[randomUUID(),action,{executionMode}]));
   }
   const row={order_id:'order',event_id:event.id};
   assert.deepEqual(await legacyAssignmentRoles({...row,kind:'任务已改派'}),['advisor','manager']);
   assert.deepEqual(await legacyAssignmentRoles({...row,kind:'新派工'}),['technician']);
  });
  await t.test('tender scan can queue the fixed group and preserve unresolved staff deliveries',async()=>{
   const tender=await import('../server/repositories/repairTenderRepository.mjs');
   const group='group:fixture';
   const state='delivery:audience', now=Date.now();
   await tender.monitorState(pool,state,now);
   await pool.connect().then(async db=>{
    try{await tender.commitTenderScan(db,state,now,[{key:'initial',notices:[]}],1,[group,tender.tenderEmployeeAudience]);}
    finally{db.release();}
   });
   const [fixedGroup]=await tender.dueTenderNotifications(pool,[group]);
   assert.equal(fixedGroup.recipient,group);
   await tender.updateTenderNotification(pool,fixedGroup,'accepted','group-task');
   const resolve=async()=>{
    const db=await pool.connect();
    try{await tender.resolveTenderEmployeeAudience(db,['ding-u2']);}finally{db.release();}
   };
   await resolve();await resolve();
   const {rows}=await pool.query("select recipient,status from repair_tender_notifications where notice_key='initial' order by recipient");
   assert.deepEqual(rows,[{recipient:'ding-u2',status:'pending'},{recipient:group,status:'accepted'}]);
  });
  await t.test('an existing bearer session loses its role on the next protected request and upstream failure returns 503',async()=>{
   const {authenticateRequest,createTokenForUser}=await import('../server/auth.mjs');
   const {createAuthSession,findUserById}=await import('../server/repositories/userRepository.mjs');
   const {requireAnyRole}=await import('../server/domain/accessPolicy.mjs');
   const savedEnv={...process.env},originalFetch=globalThis.fetch;
   try{
    Object.assign(process.env,{DINGTALK_APP_KEY:'fixture',DINGTALK_APP_SECRET:'fixture',DISPATCH_NOTIFICATION_MODE:'dingtalk',JWT_SECRET:'fixture-session-secret'});
    const token=createTokenForUser('u3');
    await createAuthSession({token,userId:'u3',expiresAt:new Date(Date.now()+60000)});
    let roles=[{id:7,name:'前台业务员'}],offline=false,profiles=0;
    globalThis.fetch=async url=>{
     if(url.pathname.endsWith('/gettoken'))return Response.json({errcode:0,access_token:'fixture'});
     assert.ok(url.pathname.endsWith('/user/get'));profiles++;
     if(offline)throw Error('offline');
     return Response.json({errcode:0,result:{userid:'ding-u3',role_list:roles}});
    };
    const request={headers:{authorization:'Bearer '+token}};
    requireAnyRole(await authenticateRequest(request),['frontdesk']);
    roles=[];const user=await authenticateRequest(request);
    assert.throws(()=>requireAnyRole(user,['frontdesk']),error=>error.status===403);
    assert.deepEqual((await findUserById('u3')).roles,['employee']);
    offline=true;await assert.rejects(()=>authenticateRequest(request),error=>error.status===503);
    const {handleApiRequest}=await import('../server/routes/apiRouter.mjs');
    const get=async path=>{
     const res={setHeader(){},end(body){this.body=JSON.parse(body);}};
     await handleApiRequest({...request,method:'GET'},res,new URL(path,'https://fixture.test'));
     assert.equal(res.statusCode,200);
     return res.body;
    };
    assert.ok(Array.isArray(await get('/api/company-vehicles')));
    assert.ok(Array.isArray(await get('/api/vehicle-trip-requests?scope=mine')));
    await assert.rejects(()=>get('/api/company-vehicles?all=true'),error=>error.status===503);
    await assert.rejects(()=>get('/api/vehicle-trip-requests?scope=pending'),error=>error.status===503);
    assert.equal(profiles,5);
   }finally{
    globalThis.fetch=originalFetch;
    for(const key of ['DINGTALK_APP_KEY','DINGTALK_APP_SECRET','DISPATCH_NOTIFICATION_MODE','JWT_SECRET']){
     if(savedEnv[key]===undefined)delete process.env[key];else process.env[key]=savedEnv[key];
    }
   }
  });
 }finally{if(pool)await (await import('../server/database/pool.mjs')).closePool();await admin.query(`drop database if exists "${name}" with(force)`);await admin.end();}
});

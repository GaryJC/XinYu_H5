import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { messageBody, sendWorkNotification } from '../server/integrations/dingtalk/notifications.mjs';
import { insuranceMessageBody } from '../server/integrations/dingtalk/vehicleInsuranceNotifications.mjs';
import { procurementMessageBody } from '../server/integrations/dingtalk/procurementNotifications.mjs';
import { renderWorkText } from '../server/integrations/dingtalk/workText.mjs';
import { resolveNotificationLink, shortenNotificationLinks } from '../server/services/notificationShortLinks.mjs';
import { handleNotificationShortLink } from '../server/routes/notificationShortLinkRouter.mjs';

const env = { APP_ENV:'test', DISPATCH_NOTIFICATION_MODE:'dingtalk', DINGTALK_AGENT_ID:'7',
  DINGTALK_APP_KEY:'key', DINGTALK_APP_SECRET:'secret', DISPATCH_APP_URL:'https://repair.example/app?corpid=company&vehicleTrip=old#old' };
const code = 'Az0123456789BCde';
const notice = {kind:'新派工', payload:{orderId:'WT-1',plate:'测试车',summary:'更换机油'}};

test('one plain text request preserves recipients, full details and the enterprise from the base URL',async()=>{
  let calls=0, posted, targets;
  const result = await sendWorkNotification(notice,'a,b',{
    env, token:async()=>'token', reserve:async urls=>{targets=urls;return [code];},
    fetcher:async(_,req)=>{calls++;posted=JSON.parse(req.body);return Response.json({errcode:0,task_id:3});}
  });
  assert.equal(result.status,'accepted');
  assert.equal(calls,1);
  assert.deepEqual(targets,['https://repair.example/app?corpid=company&dispatchOrder=WT-1']);
  assert.deepEqual(posted,{agent_id:7,userid_list:'a,b',to_all_user:false,msg:{msgtype:'text',
    text:{content:'新派工 · 测试车\nWT-1\n更换机油\n预计完工：未设置\n查看维修任务\nhttps://repair.example/api/t/'+code}}});
});

test('short code failure happens before contacting DingTalk and can be retried',async()=>{
  let calls=0;
  const result=await sendWorkNotification(notice,'a',{env, reserve:async()=>{throw Error('offline');},
    token:async()=>{calls++;},fetcher:async()=>{calls++;}});
  assert.equal(calls,0);
  assert.equal(result.status,'failed');
  assert.equal(result.retryable,true);
});

test('insurance, procurement and signature links preserve corp and discard unrelated targets',async()=>{
  for(const [draft,suffix] of [
    [insuranceMessageBody({milestone:7,payload:{plate:'车'}},'a',env),''],
    [procurementMessageBody({payload:{reportId:'r1'}},'a',env),'&procurementReport=r1'],
    [messageBody({...notice,payload:{...notice.payload,customerSignature:true}},'a',env),'&workOrder=WT-1']
  ]){
    const body=await renderWorkText(draft,env,async urls=>{
      assert.deepEqual(urls,['https://repair.example/app?corpid=company'+suffix]);
      return [code];
    });
    assert.ok(body.msg.text.content.endsWith('/api/t/'+code));
  }
});

test('only configured pages can redirect and arbitrary query parameters cannot change a link',async t=>{
  for (const target of ['https://other.test/app','javascript:alert(1)','https://repair.example/api/admin',
    'https://user@repair.example/app','https://www.qdygcg.com/web-portal/#/other']) {
    await assert.rejects(shortenNotificationLinks([target],env),/无效/);
  }
  const valid='https://repair.example/app?corpid=company&dispatchOrder=WT-1';
  let reads=0;
  const db={query:async(_,params)=>{
    reads++;
    return {rows:[{destination:params[0]===code?valid:'https://other.test/app'}]};
  }};
  const server=createServer((req,res)=>handleNotificationShortLink(req,res,new URL(req.url,'http://localhost'),
    key=>resolveNotificationLink(key,env,db)));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const get=(path,method='GET')=>fetch('http://127.0.0.1:'+server.address().port+'/api/t/'+path,{method,redirect:'manual'});
  assert.equal((await get('bad')).status,404);
  assert.equal((await get(code,'POST')).status,405);
  assert.equal(reads,0);
  const response=await get(code+'?dispatchOrder=fake');
  assert.equal(response.status,302);
  assert.equal(response.headers.get('location'),valid);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal((await get('a'.repeat(16))).status,404);
  assert.equal((await get(code,'HEAD')).status,302);
});

test('long pending digests keep the count, each task, and a complete short link', async () => {
  const { pendingMessageBody } = await import('../server/integrations/dingtalk/pendingReminders.mjs');
  const items = Array.from({length: 12}, (_, i) => ({
    title: '工单' + i, kind: '派工', level: 2, waitingMinutes: 300, error: '🚙'.repeat(200)
  }));
  const draft = pendingMessageBody({payload:{items}}, 'a', env);
  const { msg } = await renderWorkText(draft, env, async () => [code]);
  const content = msg.text.content;
  assert.ok(content.length <= 500);
  assert.equal(content.toWellFormed(), content);
  assert.match(content, /共 12 项待处理/);
  for (let i=0; i<8; i++) assert.ok(content.includes('工单'+i));
  assert.ok(content.endsWith('打开我的事项\nhttps://repair.example/api/t/'+code));
});

test('large tender digest uses one link to the authorized list, not partial external links', async () => {
  const { tenderMessage } = await import('../server/services/repairTenders/message.mjs');
  const notices = Array.from({length:8}, (_, i) => ({
    title: '汽车维修保养服务采购'+i, place:'青岛市', url:'https://www.qdygcg.com/web-portal/#/trade-info-detail?id='+i
  }));
  const draft = tenderMessage({notice_key:'initial', notices}, 'a', env);
  const { msg } = await renderWorkText(draft, env, async urls => {
    assert.deepEqual(urls, ['https://repair.example/app?corpid=company&repairTenders=true']);
    return [code];
  });
  assert.ok(msg.text.content.length <= 500);
  assert.match(msg.text.content, /共 8 条公告/);
  assert.ok(msg.text.content.endsWith('打开汽修招标\nhttps://repair.example/api/t/'+code));
  const single = tenderMessage({notices:[{...notices[0],title:'招标'.repeat(500)}]},'a',env);
  assert.equal(single.sections[0].url,notices[0].url);
  assert.ok((await renderWorkText(single,env,async()=>[code])).msg.text.content.length<=500);
});

test('long dispatch summaries cannot crowd out the action or the link', async () => {
  const payload = {...notice.payload, summary:'维修说明'.repeat(500), actorName:'顾问甲'};
  const draft = messageBody({...notice,payload},'a',env);
  const {msg} = await renderWorkText(draft,env,async()=>[code]);
  assert.ok(msg.text.content.length<=500);
  assert.ok(msg.text.content.endsWith('操作人：顾问甲\n预计完工：未设置\n查看维修任务\nhttps://repair.example/api/t/'+code));
});

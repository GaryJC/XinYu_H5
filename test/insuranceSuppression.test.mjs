import test from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_URL ||= 'postgres://unused:unused@127.0.0.1/unused';
const {queueInsuranceReminders,deliverInsuranceReminder,startVehicleInsuranceNotifications}=await import('../server/workers/vehicleInsuranceNotifications.mjs');
test('disabled notification mode performs no insurance database, roster or sending work',async()=>{
 const unexpected=()=>assert.fail('insurance notifications must not perform I/O');
 const database={query:unexpected},env={DISPATCH_NOTIFICATION_MODE:'disabled'};
 await queueInsuranceReminders({database,env,list:unexpected});
 assert.equal(await deliverInsuranceReminder({database,env,send:unexpected}),false);
 await startVehicleInsuranceNotifications()();
});

test('insurance uses one combined manager and front desk roster per shop',async()=>{
 const env={DISPATCH_NOTIFICATION_MODE:'dingtalk',DINGTALK_AGENT_ID:'1',DINGTALK_APP_KEY:'test',DINGTALK_APP_SECRET:'test',DISPATCH_APP_URL:'https://example.test'};
 const calls=[];
 const database={query:async(sql,params)=>{
   if(!params) return {rows:[{id:'one',shop_id:'shop'},{id:'two',shop_id:'shop'}]};
   assert.deepEqual(params[4],['manager-id','frontdesk-id']);
 }};
 await queueInsuranceReminders({database,env,list:async roles=>{
   calls.push([...roles].sort());
   return {ids:['manager-id','frontdesk-id']};
 }});
 assert.deepEqual(calls,[['frontdesk','manager']]);
});

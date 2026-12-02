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

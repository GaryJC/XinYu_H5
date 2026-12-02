import {notificationRoleUser,liveRolesEnabled,RoleLookupError} from '../integrations/dingtalk/liveRoles.mjs';
import {deliverNotificationGroup} from './notificationBatches.mjs';
import {pool,transaction} from '../database/pool.mjs';
import {notificationConfiguration,sendWorkNotification} from '../integrations/dingtalk/notifications.mjs';
import {vehicleTripMessageBody} from '../integrations/dingtalk/vehicleTripNotifications.mjs';
import {syncManagerRoster} from '../integrations/dingtalk/managerRoster.mjs';
import {isTripNotificationSuppressed,tripNotificationRecipient,tripManagerFanout} from '../domain/vehicleTripNotifications.mjs';
import {claimTripResolution,queueTripRecipients,failTripResolution,claimTripDelivery,tripDeliveryContext,finishTripDelivery} from '../repositories/vehicleTripNotificationRepository.mjs';
export async function resolveTripRecipients({database=pool,runTransaction=transaction,sync=syncManagerRoster,env=process.env}={}) {
  const job=await claimTripResolution(database);if(!job)return false;
  try {
    const ids=tripManagerFanout(job.action)&&liveRolesEnabled(env)?await sync(job.payload.shopId):undefined;
    await queueTripRecipients(job,ids,runTransaction);
  } catch(error) {await failTripResolution(job,error.message,database,error instanceof RoleLookupError);}
  return true;
}
export async function processTripNotification({database=pool,claim=()=>claimTripDelivery(database),context=row=>tripDeliveryContext(row,database),finish=(row,result)=>finishTripDelivery(row,result,database),send=sendWorkNotification,env=process.env,verify=user=>notificationRoleUser(user,{env}),prepareOnly=false}={}) {
  const row=await claim();if(!row)return false;
  let result,deliveryUserId,started=false;
  try {
    const {job,trip,user:local}=await context(row);
    const user=row.previous_status==='pending'&&tripManagerFanout(job?.action)?await verify(local):local;
    const notification={...row,action:job?.action,payload:job?.payload};
    if(row.previous_status!=='pending')result={status:row.previous_status,error:row.error||''};
    else if(isTripNotificationSuppressed(job?.action))result={status:'suppressed',error:'',retryable:false};
    else if(user?.id!==row.recipient_id||!tripNotificationRecipient(job?.action,trip,user,job?.payload))result={status:'failed',error:'申请状态或接收人权限已变化，通知已取消',retryable:false};
    else {if(prepareOnly)return {notification,recipient:user.dingtalk_user_id};started=true;deliveryUserId=user.dingtalk_user_id;result=await send(notification,user.dingtalk_user_id,{env,buildMessage:vehicleTripMessageBody,source:'vehicle-trip'});}
  } catch(error) {result=started||row.previous_status!=='pending'?{status:'unknown',error:'发送结果不确定，请核对钉钉记录'}:{status:'failed',error:'发送前校验失败，将重试',retryable:true,...(error instanceof RoleLookupError?{roleLookupFailed:true}:{})};}
 if(prepareOnly)return {result};
 if(started && deliveryUserId) result={...result,deliveryUserId};
  await finish(row,result);return true;
}
export function startVehicleTripNotifications() {
  const mode=notificationConfiguration();
  if(mode==='disabled'&&!liveRolesEnabled())return async()=>{};
  let resolving,delivering,stopped=false;
  const reportError=e=>console.error('出车申请通知：',e.message);
  const tick=()=>{
    if(stopped)return;
    if(!resolving)resolving=(async()=>{
      for(let i=0;i<10&&!stopped;i++)if(!await resolveTripRecipients())break;
    })().catch(reportError).finally(()=>{resolving=undefined;});
    if(mode!=='disabled'&&!delivering)delivering=(async()=>{
      for(let i=0;i<10&&!stopped;i++)if(!await deliverNotificationGroup('vehicle-trip',{prepare:(row,verify)=>processTripNotification({claim:async()=>row,prepareOnly:true,verify}),finish:(row,result)=>finishTripDelivery(row,result,pool),buildMessage:vehicleTripMessageBody}))break;
    })().catch(reportError).finally(()=>{delivering=undefined;});
  };
  const timer=setInterval(tick,5000);timer.unref();tick();
  return async()=>{stopped=true;clearInterval(timer);await Promise.all([resolving,delivering]);};
}

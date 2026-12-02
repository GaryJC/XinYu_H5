import {notificationRoleUser,liveRolesEnabled,RoleLookupError} from '../integrations/dingtalk/liveRoles.mjs';
import {deliverNotificationGroup} from './notificationBatches.mjs';
import {procurementNotificationRole} from '../domain/procurementNotificationAudience.mjs';
import { hasAnyRole } from "../../shared/roles.mjs";
import { pool } from '../database/pool.mjs';
import { freezeDue } from '../repositories/procurementRepository.mjs';
import * as repository from '../repositories/procurementNotificationRepository.mjs';
import { notificationRecipient } from '../repositories/dispatchNotificationRepository.mjs';
import { notificationConfiguration,sendWorkNotification } from '../integrations/dingtalk/notifications.mjs';
import { procurementGroup, procurementGroupMarkdown, procurementMessageBody } from '../integrations/dingtalk/procurementNotifications.mjs';
import { sendGroupMarkdown } from '../integrations/dingtalk/groupMessages.mjs';
import { syncManagerRoster } from '../integrations/dingtalk/managerRoster.mjs';
export async function resolveProcurementRecipients({claim=repository.claimResolution,resolve=repository.resolveRecipients,fail=repository.failResolution,sync=syncManagerRoster,env=process.env}={}) {
  const job=await claim();if(!job)return false;
  try {const ids=liveRolesEnabled(env)?await sync(job.shop_id,{roleKeys:[procurementNotificationRole(job.payload)]}):undefined;await resolve(job,ids);}
  catch(e){await fail(job,e.message||'接收人同步失败',undefined,e instanceof RoleLookupError);}return true;
}
export async function deliverProcurementNotification({claim=repository.claimDelivery,finish=repository.finishDelivery,recipient=notificationRecipient,send=sendWorkNotification,env=process.env,verify=user=>notificationRoleUser(user,{env}),prepareOnly=false}={}) {
  const row=await claim();if(!row)return false;
  let result,deliveryUserId,started=false;
  try {
    const user=row.previous_status==='pending'?await verify(await recipient(row.recipient_id)):undefined;
    if(row.previous_status!=='pending')result={status:row.previous_status,error:row.error||''};
    else if(!user?.active||user.shopId!==row.shop_id||!hasAnyRole(user, [procurementNotificationRole(row.payload)]))result={status:'failed',error:'收件人不属于本次通知的接收岗位',retryable:false};
    else {if(prepareOnly)return {notification:row,recipient:user.dingtalk_user_id};started=true;deliveryUserId=user.dingtalk_user_id;result=await send(row,user.dingtalk_user_id,{env,buildMessage:procurementMessageBody,source:'procurement'});}
  }catch(error){result=started||row.previous_status!=='pending'?{status:'unknown',error:'发送结果不确定，请核对钉钉记录'}:{status:'failed',error:'发送前校验失败',retryable:true,...(error instanceof RoleLookupError?{roleLookupFailed:true}:{})};}
 if(prepareOnly)return {result};
 if(started && deliveryUserId) result={...result,deliveryUserId};
  await finish(row,result);return true;
}
export function startProcurementWorker() {
  const group = procurementGroup();
  let groupRunning, delivering;
  const mode=notificationConfiguration();let running,stopped=false,lastCleanup=0;
  const tick=()=>{if(running||stopped)return;running=(async()=>{
    await freezeDue(pool);
    if(Date.now()-lastCleanup>3600000){await repository.cleanupPortal();lastCleanup=Date.now();}
    if(mode!=='disabled'||liveRolesEnabled())await resolveProcurementRecipients();
  })().catch(e=>console.error('配件竞价后台任务：',e.message)).finally(()=>{running=undefined;});};
  const tickGroup = () => {
    if (!group || groupRunning || stopped) return;
    groupRunning = (async () => {
      for (let i = 0; i < 10 && !stopped; i++) {
        const job = await repository.claimGroupDelivery(group);
        if (!job) break;
        const result = await sendGroupMarkdown(group, procurementGroupMarkdown(job.payload));
        await repository.finishGroupDelivery(job, result);
      }
    })().catch(() => console.error('配件竞价群通知队列处理失败')).finally(() => { groupRunning = undefined; });
  };
  const tickDelivery=()=>{
    if(mode==='disabled'||stopped||delivering)return;
    delivering=(async()=>{
      for(let i=0;i<10&&!stopped;i++)if(!await deliverNotificationGroup('procurement',{prepare:(row,verify)=>deliverProcurementNotification({claim:async()=>row,prepareOnly:true,verify}),finish:repository.finishDelivery,buildMessage:procurementMessageBody}))break;
    })().catch(e=>console.error('配件竞价通知投递：',e.message)).finally(()=>{delivering=undefined;});
  };
  const run = () => { tick(); tickGroup(); tickDelivery(); };
  const timer=setInterval(run,5000);timer.unref();run();
  return async()=>{stopped=true;clearInterval(timer);await Promise.all([running, groupRunning, delivering]);};
}

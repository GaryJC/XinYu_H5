import {processRoleBroadcast,processDispatchInboxCheck} from '../repositories/roleNotificationRepository.mjs';
import {notificationRoleUser,liveRolesEnabled,RoleLookupError} from '../integrations/dingtalk/liveRoles.mjs';
import {deliverNotificationGroup} from './notificationBatches.mjs';
import {validateNameplateNotification} from '../repositories/vehicleNameplateRepository.mjs';
import {validatePaperNotification} from '../repositories/paperOrderRepository.mjs';
import {isDispatchNotificationSuppressed} from '../domain/notificationPolicy.mjs';
import {validateDeferredNotification} from '../repositories/inspectionDeferredRepository.mjs';
import { hasAnyRole,hasRole } from "../../shared/roles.mjs";
import {canReceiveInspectionCompletion,inspectionCompletedKind,inspectionRequestKinds} from '../domain/inspectionNotificationAudience.mjs';
import { validateSignatureReviewRecipient } from '../repositories/customerSignatureReviewRepository.mjs';
import { validateInspectionRecipient } from '../repositories/dispatchRepository.mjs';
import { pool } from '../database/pool.mjs';
import { currentPartsNotification } from '../repositories/partsRequirementRepository.mjs';
import { processSchedulerNotifications, validateSchedulerRecipient } from './schedulerNotifications.mjs';
import { processInspectionNotifications } from './inspectionNotifications.mjs';
import { notificationConfiguration,sendWorkNotification } from '../integrations/dingtalk/notifications.mjs';
import { legacyAssignmentRoles,claimNotification,finishNotification,notificationRecipient,validateAddedRepairRecipient,validateRepairActionRecipient,repairActionNotificationKinds } from '../repositories/dispatchNotificationRepository.mjs';
export async function processNotification({claim=claimNotification,finish=finishNotification,recipient=notificationRecipient,send=sendWorkNotification,validateParts=(row,user)=>currentPartsNotification(row,user,pool),validateInspection=validateInspectionRecipient,validateScheduler=validateSchedulerRecipient,validateAddedRepair=validateAddedRepairRecipient,validateRepairAction=validateRepairActionRecipient,validateNameplate=(row,user)=>validateNameplateNotification(row,user,pool),validateDeferred=(row,user)=>validateDeferredNotification(row,user,pool),validatePaper=(row,user)=>validatePaperNotification(row,user,pool),verify=notificationRoleUser,prepareOnly=false}={}) {
  const row=await claim(); if(!row) return false;
  // Do not read recipients or invoke any remote integration for retired pushes.
  // Already-submitted history keeps its actual result and remains queryable.
  if(row.previous_status!=='pending') {
    const result={status:row.previous_status,error:row.error||''};if(prepareOnly)return {result};await finish(row,result);return true;
  }
  if(isDispatchNotificationSuppressed(row.kind)) {
    const result={status:'suppressed',error:'',retryable:false};if(prepareOnly)return {result};await finish(row,result);return true;
  }
  let result,partsNotification,repairActionNotification,deliveryUserId; let sendStarted=false;
  try {
    const user=await verify(await recipient(row.recipient_id));
    const assignmentKinds=['新派工','返工派工','派工已撤销','任务已改派','项目改派','维修项目已删除'];
    const roles=row.payload?.handlerRoles||(liveRolesEnabled()&&assignmentKinds.includes(row.kind)?await legacyAssignmentRoles(row):undefined);
    if(roles&&!hasAnyRole(user,roles))result={status:'suppressed',error:'收件人已无此派工岗位'};
    else if(row.kind==='纸质委托书已创建'&&!await validatePaper(row,user)) result={status:'suppressed',error:'纸质委托书已处理或收件人已无录入权限'};
    else if(row.kind==='车辆铭牌已更新'&&!await validateNameplate(row,user)) result={status:'failed',error:'铭牌已再次更新或收件人已无仓管权限',retryable:false};
    else if(['检验项目待定','待定项目派工','待定维修已撤销','待定项目处理提醒'].includes(row.kind)&&!await validateDeferred(row,user)) result={status:'failed',error:'待定项目状态或接收人权限已变化',retryable:false};
    else if(row.kind==='需确认用户签字' && !await validateSignatureReviewRecipient(row,user)) result={status:'failed',error:'签字已确认或收件人已无权限',retryable:false};
    else if(repairActionNotificationKinds.includes(row.kind)&&!(repairActionNotification=await validateRepairAction(row,user))) result={status:'suppressed',error:'项目已处理、转交或收件人权限已变化',retryable:false};
    else if(['新增维修项目','追加维修派工'].includes(row.kind) && !(repairActionNotification=await validateAddedRepair(row,user))) result={status:'failed',error:'项目进度、维修轮次或负责人已变化，旧追加维修通知已取消',retryable:false};
    else if(inspectionRequestKinds.includes(row.kind) && !await validateInspection(row,user)) result={status:'failed',error:'任务状态、检验人或本店独立检验权限已变化，旧检验通知已取消',retryable:false};
    else if(row.kind===inspectionCompletedKind&&!canReceiveInspectionCompletion(row.payload.shopId,user)) result={status:'suppressed',error:'收件人已无本店前台业务员权限',retryable:false};
    else if(row.kind==='无法接单' && !await validateScheduler(row,user)) result={status:'failed',error:'收件人已无本店调度权限',retryable:false};
    else if(['配件申请','配件申请已更新'].includes(row.kind) && (!user?.active || !hasRole(user, 'warehouse') || user.shopId!==row.payload.shopId)) result={status:'failed',error:'收件人已无本店仓管权限',retryable:false};
    else if(['配件申请','配件申请已更新','配件需求已调整','配件可领取','配件已出库'].includes(row.kind) && !(partsNotification=await validateParts(row,user))) result={status:'failed',error:'配件申请、进度或领取人已变化，旧配件通知已取消',retryable:false};
    else if(!user?.active) result={status:'failed',error:'收件人已停用',retryable:false};
    else {
      const prepared=repairActionNotification||partsNotification;
      const notification=prepared&&typeof prepared==='object'?prepared:row;
      if(prepareOnly)return {notification,recipient:user.dingtalk_user_id};
      sendStarted=true;deliveryUserId=user.dingtalk_user_id;result=await send(notification,user.dingtalk_user_id);
    }
  } catch(error) { result=!sendStarted&&row.previous_status==='pending'?{status:'failed',error:'发送前校验失败，将重试',retryable:true,...(error instanceof RoleLookupError?{roleLookupFailed:true}:{})}:{status:'unknown',error:'通知处理异常，需查询或核对平台结果'}; }
 if(prepareOnly)return {result};
 if(sendStarted && deliveryUserId) result={...result,deliveryUserId};
  await finish(row,result); return true;
}
export function startDispatchNotifications() {
  const mode=notificationConfiguration();
  if(mode==='disabled'&&!liveRolesEnabled()) {console.log('Dispatch notifications disabled; tasks remain queued.');return async()=>{};}
  let stopped=false;
  let resolving,buildingInbox,delivering;
  const reportError=error=>console.error('Dispatch notification worker:',error.message);
  const tick=()=>{
    if(stopped)return;
    if(!resolving)resolving=(async()=>{
      if(liveRolesEnabled())for(let i=0;i<10&&!stopped;i++)if(!await processRoleBroadcast())break;
      await processInspectionNotifications();
      await processSchedulerNotifications();
    })().catch(reportError).finally(()=>{resolving=undefined;});
    if(liveRolesEnabled()&&!buildingInbox)buildingInbox=(async()=>{
      for(let i=0;i<20&&!stopped;i++)if(!await processDispatchInboxCheck(row=>processNotification({claim:async()=>row,prepareOnly:true})))break;
    })().catch(reportError).finally(()=>{buildingInbox=undefined;});
    if(mode!=='disabled'&&!delivering)delivering=(async()=>{
      for(let i=0;i<10&&!stopped;i++)if(!await deliverNotificationGroup('dispatch',{prepare:(row,verify)=>processNotification({claim:async()=>row,prepareOnly:true,verify}),finish:finishNotification}))break;
    })().catch(reportError).finally(()=>{delivering=undefined;});
  };
  const timer=setInterval(tick,5000); timer.unref(); tick();
  return async()=>{stopped=true;clearInterval(timer);await Promise.all([resolving,buildingInbox,delivering]);};
}

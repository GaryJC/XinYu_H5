import { workText, workUrl } from './workText.mjs';
import {vehicleDescription} from '../../../shared/vehicleInsurance.mjs';
import {tripNotificationKinds} from '../../domain/vehicleTripNotifications.mjs';
export function vehicleTripMessageBody(notification,recipient,env=process.env) {
  const p=notification.payload,url=workUrl(env);
  url.searchParams.set('vehicleTrip',p.id);
  const escape=value=>String(value||'').replace(/[\\`*_{}\[\]<>#|\r\n]/g,' ');
  const time=value=>value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'';
  const kind=tripNotificationKinds[notification.action];
  const details=[`申请人：${escape(p.applicantName)}`,`车辆：${escape(p.vehicle.plate)} · ${escape(vehicleDescription(p.vehicle))}`,
    `用车事由：${escape(p.reason)}`,`状态：${escape(p.status)}`,`操作人：${escape(p.actorName)}`];
  if(notification.action==='create')details.push('请查看行驶证并审批出车申请。');
  if(notification.action==='approve')details.push(p.departureAt ? `已出车，出车时间：${time(p.departureAt)}` : '历史申请已批准，请进入详情办理出车。');
  if(notification.action==='reject')details.push(`驳回原因：${escape(p.rejectionReason)}`);
  if(notification.action==='depart')details.push(`出车时间：${time(p.departureAt)}`);
  if(notification.action==='return')details.push(`收车时间：${time(p.returnAt)}`, '车辆已归还，无需再次审核。');
  if(notification.action==='approve-return')details.push(`收车审核时间：${time(p.returnReviewedAt)}`);
  if(notification.action==='reject-return')details.push(`退回原因：${escape(p.returnRejectionReason)}`, '请重新拍照并提交还车。');
  return workText(env,recipient,[kind,...details],'查看出车申请',url);
}

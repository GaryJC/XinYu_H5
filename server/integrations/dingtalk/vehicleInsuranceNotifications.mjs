import { workText, workUrl } from './workText.mjs';
export function insuranceMessageBody(notification,recipient,env=process.env){
 const p=notification.payload,escape=v=>String(v||'').replace(/[\\`*_{}\[\]<>#|\r\n]/g,' ');
 const title=`车辆保险还有 ${notification.milestone} 天到期`;
 return workText(env,recipient,[title,`车辆：${escape(p.plate)}`,`保险到期日：${escape(p.end_date)}`,
   '请续保后在车辆管理中更新保险记录。保险过期车辆不能出车。'],'打开车辆管理应用',workUrl(env));
}

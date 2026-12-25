import { workText, workUrl } from './workText.mjs';
const escape=value=>String(value||'').replace(/[\\`*_{}\[\]<>#|\r\n]/g,' ');
export function pendingMessageBody(notification,recipient,env){
 const url = workUrl(env);
 url.searchParams.set('personalTasks', 'true');
 const lines=notification.payload.items.slice(0,8).map(i=>`- ${escape(i.kind)} · ${escape(i.title)}（${i.level===1?'升级提醒':i.level>=2?'每日汇总':'超时未处理'}） · 已等待 ${i.waitingMinutes} 个工作分钟${i.error?'：'+escape(i.error):''}`);
 return workText(env,recipient,['待办处理提醒',...lines,`共 ${notification.payload.items.length} 项待处理，请及时查看。`],'打开我的事项',url);
}

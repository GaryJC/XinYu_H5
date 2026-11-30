import { signedGroupWebhook } from './groupMessages.mjs';

export function procurementGroup(env = process.env) {
  const shopId = env.PROCUREMENT_GROUP_SHOP_ID?.trim();
  const group = signedGroupWebhook(env, 'PROCUREMENT_GROUP');
  return shopId && group ? { ...group, shopId } : undefined;
}

function procurementLink(p, env) {
  const url = new URL(env.DISPATCH_APP_URL);
  url.search='';url.hash='';
  const corpId=env.DINGTALK_CORP_ID?.trim()||env.VITE_DINGTALK_CORP_ID?.trim();if(corpId)url.searchParams.set('corpid',corpId);
  if(p.tenderId)url.searchParams.set('procurementTender',p.tenderId);
  if(p.reportId)url.searchParams.set('procurementReport',p.reportId);
  return url.toString();
}

function procurementMarkdown(p, link) {
  const summary=String(p.summary||'').replace(/[\\`*_{}\[\]<>#|]/g,' ');
  const title=String(p.title||'配件竞价通知').replace(/[\\`*_{}\[\]<>#|]/g,' ');
  const action = link ? `[打开竞价后台](${link})` : '请在工作台打开「配件竞价」查看详情。';
  return {title,text:`### ${title}\n\n${summary}\n\n本公司管理员与仓管可查看实时报价、邀请链接及报告。\n\n${action}`};
}

export function procurementGroupMarkdown(payload, env = process.env) {
  const link = /^https?:\/\//i.test(env.DISPATCH_APP_URL ?? '') && URL.canParse(env.DISPATCH_APP_URL)
    ? procurementLink(payload, env) : undefined;
  return procurementMarkdown(payload, link);
}

export function procurementMessageBody(notification,recipient,env=process.env) {
  const markdown = procurementMarkdown(notification.payload, procurementLink(notification.payload, env));
  return {agent_id:Number(env.DINGTALK_AGENT_ID),userid_list:recipient,to_all_user:false,msg:{msgtype:'markdown',markdown}};
}

import {inspectionCompletedKind} from '../domain/inspectionNotificationAudience.mjs';
import {procurementNotificationRole} from '../domain/procurementNotificationAudience.mjs';
import {currentRoleUser,listDingTalkRoleMembers,RoleLookupError} from '../integrations/dingtalk/liveRoles.mjs';
import {createHash} from 'node:crypto';
import {claimNotificationGroup,sealNotificationBatch,finishNotificationBatch} from '../repositories/notificationBatchRepository.mjs';
import {messageBody,sendWorkNotification,notificationConfiguration} from '../integrations/dingtalk/notifications.mjs';

function broadcastRole(source,row) {
 if(source==='procurement')return procurementNotificationRole(row.payload);
 if(source!=='dispatch')return undefined;
 if(row.payload?.audienceRole)return row.payload.audienceRole;
 // Queued before broadcasts carried their role explicitly.
 if(row.kind===inspectionCompletedKind)return 'frontdesk';
 if(['配件申请','配件申请已更新','车辆铭牌已更新'].includes(row.kind))return 'warehouse';
}

// A provisional role is used only to group equivalent messages. The final pass
// independently reads DingTalk before any of those messages can be sealed.
function batchVerifier(source,env,list,{provisional=false}={}) {
 const rosters=new Map();
 return row=>async user=>{
  const role=broadcastRole(source,row);
  if(!role||notificationConfiguration(env)!=='dingtalk')return currentRoleUser(user,{env});
  if(!user?.active)return user;
  if(!provisional){
   if(!rosters.has(role))rosters.set(role,list([role],{coalesce:true}).then(({ids})=>new Set(ids)));
   let members;
   try {members=await rosters.get(role);}catch(cause){throw new RoleLookupError(cause);}
   if(!members.has(user.dingtalk_user_id))return {...user,active:false};
  }
  return {...user,role,roles:[role]};
 };
}

async function prepareWave(rows,prepare,verify) {
 const prepared=[];
 for(let i=0;i<rows.length;i+=4){
  prepared.push(...await Promise.all(rows.slice(i,i+4).map(async row=>{
   try{return await prepare(row,verify(row));}
   catch(error){return {result:{status:'failed',retryable:true,error:'发送前校验失败',roleLookupFailed:error instanceof RoleLookupError}};}
  })));
 }
 return prepared;
}

export async function deliverNotificationGroup(source,{prepare,finish,list=listDingTalkRoleMembers,buildMessage=messageBody,env=process.env,claim=()=>claimNotificationGroup(source),seal=(members,hash)=>sealNotificationBatch(source,members,hash),complete=(id,members,result)=>finishNotificationBatch(source,id,members,result),send=sendWorkNotification}={}){
 const rows=await claim();if(!rows.length)return false;
 const mode=notificationConfiguration(env),groups=new Map(),started=Date.now();
 const buildEnv=mode==='mock'?{...env,DISPATCH_APP_URL:env.DISPATCH_APP_URL||'http://localhost',DINGTALK_AGENT_ID:env.DINGTALK_AGENT_ID||'1'}:env;
 const preliminary=batchVerifier(source,env,list,{provisional:true});
 const candidates=await prepareWave(rows,prepare,preliminary);
 for(const [index,row] of rows.entries()){
  const prepared=candidates[index];
  if(prepared.result){await finish(row,prepared.result);continue;}
  const recipient=prepared.recipient;
  if(typeof recipient!=='string'||!recipient.trim()||recipient.includes(',')){await finish(row,{status:'failed',error:'员工未绑定有效钉钉账号',retryable:false});continue;}
  try{
   const body=buildMessage(prepared.notification,'',buildEnv),key=JSON.stringify(body);
   const group=groups.get(key)||{body,members:[]};group.members.push({row,notification:prepared.notification,recipient});groups.set(key,group);
  }catch{await finish(row,{status:'failed',error:'通知内容生成失败',retryable:false});}
 }
 for(const [key,group] of groups){
  // Do not let a slow validation wave approach the 90-second delivery lease.
  if(Date.now()-started>15000){for(const {row} of group.members)await finish(row,{status:'failed',error:'本轮校验耗时过长，稍后重试',retryable:true});continue;}
  const fresh=[];
  const verify=batchVerifier(source,env,list);
  const final=await prepareWave(group.members.map(member=>member.row),prepare,verify);
  for(const [index,member] of group.members.entries()){
   const checked=final[index];
   if(checked.result){await finish(member.row,checked.result);continue;}
   let unchanged=false;
   try{unchanged=checked.recipient===member.recipient&&JSON.stringify(buildMessage(checked.notification,'',buildEnv))===key;}catch{}
   if(!unchanged){await finish(member.row,{status:'failed',error:'通知内容或账号已变化，重新校验后发送',retryable:true});continue;}
   fresh.push({...member,notification:checked.notification,liveBroadcastRole:mode==='dingtalk'?broadcastRole(source,member.row):undefined});
  }
  if(!fresh.length)continue;
  group.members=fresh;
  if(Date.now()-started>15000){for(const {row} of fresh)await finish(row,{status:'failed',error:'本轮校验耗时过长，稍后重试',retryable:true});continue;}
  let id;
  try{id=await seal(group.members,createHash('sha256').update(key).digest('hex'));}
  catch{for(const {row} of group.members)await finish(row,{status:'failed',error:'发送前租约或人员状态变化，稍后重试',retryable:true});continue;}
  const recipients=[...new Set(group.members.map(m=>m.recipient))].join(',');
  const notification={...group.members[0].notification,delivery_batch_id:id};
  let result;
  try{result=await send(notification,recipients,{env,source,buildMessage:(_n,ids)=>({...group.body,userid_list:ids})});}
  catch{result={status:'unknown',error:'批次发送结果不确定，需核对平台记录'};}
  // A failed commit leaves the whole batch unknown; never retry the cloud call.
  await complete(id,group.members,result);
 }
 return true;
}

import {liveRolesEnabled} from '../../config/liveRoles.mjs';
export {liveRolesEnabled};
import { hasAnyRole } from "../../../shared/roles.mjs";
import {getDingTalkAccessToken} from './accessToken.mjs';
import {pendingDingTalkRead} from './pendingRead.mjs';
import {getDingTalkUserProfile,resolveDingTalkOrganizationMapping} from './organization.mjs';
import {findUserByDingTalkUserId,upsertUserFromDingTalk,saveDingTalkUserSnapshot} from '../../repositories/userRepository.mjs';
import definitions from '../../../shared/dingtalkRoles.json' with {type:'json'};
export async function listDingTalkRoleMembers(roleKeys,{fetcher=fetch,token=getDingTalkAccessToken,coalesce=false}={}) {
  const accessToken=await token();
  async function call(path,body) {
    return pendingDingTalkRead({fetcher,accessToken,endpoint:`role/${path}`,body,coalesce},async()=>{
      const url=new URL(`https://oapi.dingtalk.com/topapi/role/${path}`);url.searchParams.set('access_token',accessToken);
      const response=await fetcher(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
      const data=await response.json().catch(()=>null);
      if(!response.ok || data?.errcode!==0 || !data?.result) throw new Error('获取钉钉角色失败，请检查通讯录授权');
      return data.result;
    });
  }
  const names=definitions.filter(r=>roleKeys.includes(r.role)).flatMap(r=>r.names);
  const roles=new Set();
  for(let offset=0,pages=0;;pages++) {
    if(pages>=1000) throw new Error('钉钉角色分页过多');
    const data=await call('list',{offset,size:200});
    if(!Array.isArray(data.list)) throw new Error('钉钉角色列表格式无效');
    for(const group of data.list){
      if(!Array.isArray(group?.roles))throw new Error('钉钉角色组格式无效');
      for(const role of group.roles){
        if(!role?.id||typeof role.name!=='string')throw new Error('钉钉角色格式无效');
        if(names.includes(role.name.trim()))roles.add(role.id);
      }
    }
    if(!data.hasMore && !data.has_more) break;
    if(!data.list.length) throw new Error('钉钉角色分页未前进'); offset+=data.list.length;
  }
  const ids=new Set();
  for(const role_id of roles) for(let offset=0,pages=0;;pages++) {
    if(pages>=1000) throw new Error('钉钉成员分页过多');
    const data=await call('simplelist',{role_id,offset,size:200});
    if(!Array.isArray(data.list)) throw new Error('钉钉角色成员列表格式无效');
    for(const person of data.list){
      if(!person?.userid)throw new Error('钉钉角色成员缺少账号');
      ids.add(String(person.userid));
    }
    if(!data.hasMore && !data.has_more) break;
    if(!data.list.length) throw new Error('钉钉成员分页未前进'); offset+=data.list.length;
  }
  return {ids:[...ids],accessToken};
}
const notificationRoleTtlMs=5 * 60_000;
const notificationRosters=new WeakMap();
const notificationProfiles=new WeakMap();

function readNotificationRoles(cache,owner,accessToken,key,read) {
  let scope=cache.get(owner);
  if(!scope||scope.accessToken!==accessToken){
    scope={accessToken,entries:new Map()};
    cache.set(owner,scope);
  }
  const {entries}=scope;
  const now=Date.now();
  const previous=entries.get(key);
  if(previous?.expiresAt>now)return previous.result;
  entries.delete(key);
  if(entries.size>=1024)entries.delete(entries.keys().next().value);
  const entry={expiresAt:now+notificationRoleTtlMs,result:Promise.resolve().then(read)};
  entries.set(key,entry);
  entry.result.catch(()=>{
    if(entries.get(key)===entry)entries.delete(key);
  });
  return entry.result;
}

export async function listNotificationRoleMembers(roleKeys,{fetcher=fetch,token=getDingTalkAccessToken}={}) {
  const accessToken=await token();
  const key=JSON.stringify([...new Set(roleKeys)].sort());
  const {ids}=await readNotificationRoles(notificationRosters,fetcher,accessToken,key,
    ()=>listDingTalkRoleMembers(roleKeys,{fetcher,token:async()=>accessToken,coalesce:true}));
  return {ids:[...ids],accessToken};
}

function getNotificationRoleProfile({userId,accessToken,fetcher=fetch}) {
  return readNotificationRoles(notificationProfiles,fetcher,accessToken,userId,
    ()=>getDingTalkUserProfile({userId,accessToken,fetcher,coalesce:true}));
}

export async function syncRoleRoster(shopId,{fetcher=fetch,token=getDingTalkAccessToken,profile=getDingTalkUserProfile,find=findUserByDingTalkUserId,upsert=upsertUserFromDingTalk,snapshot=saveDingTalkUserSnapshot,roleKeys,list=()=>listNotificationRoleMembers(roleKeys,{fetcher,token})}={}) {
  const profiles=[];
  try {
    const {ids,accessToken}=await list();
    for(const userId of ids)profiles.push(await profile({userId,accessToken,coalesce:true}));
  } catch(cause){throw new RoleLookupError(cause);}
  const names=definitions.filter(r=>roleKeys.includes(r.role)).flatMap(r=>r.names);

  const eligible=[];
  for(const p of profiles) {
    const existing=await find(p.userId),mapping=resolveDingTalkOrganizationMapping(p,{shopId:existing?.shopId});
    await snapshot(p);const user=await upsert({profile:p,mapping,existingUser:existing});
    if(user?.active&&user.shopId===shopId&&hasAnyRole(user, roleKeys)&&p.roles.some(r=>names.includes(r.name)))eligible.push(user.id);
  }
  return eligible;
}

// A verifier is scoped to a single operation. Concurrent reads share only in-flight requests.
export async function currentRoleUser(user,{env=process.env,coalesce=true,profile=getDingTalkUserProfile,token=getDingTalkAccessToken}={}) {
  if(!user?.active||!liveRolesEnabled(env))return user;
  const userId=user.dingtalkUserId||user.dingtalk_user_id;
  if(!userId)return {...user,active:false};
  let current;
  try {current=await profile({userId,accessToken:await token(),coalesce});}
  catch(cause){throw new RoleLookupError(cause);}

  const mapping=resolveDingTalkOrganizationMapping(current);
  return {...user,active:current.active,role:mapping.role,roles:mapping.roles,dingTalkRoles:current.roles,
    inspectorRoleMember:mapping.roles.includes('advisor'),outsourcingRoleMember:mapping.roles.includes('outsourcing')};
}

export function notificationRoleUser(user,{env=process.env,fetcher=fetch,token=getDingTalkAccessToken}={}) {
  return currentRoleUser(user,{env,token,profile:input=>getNotificationRoleProfile({...input,fetcher})});
}

export class RoleLookupError extends Error {
  constructor(cause){super('钉钉角色查询失败，请稍后重试',{cause});}
}

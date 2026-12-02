import {pool} from '../../database/pool.mjs';
import {listDingTalkRoleMembers,syncRoleRoster} from './liveRoles.mjs';
export {listDingTalkRoleMembers};
export const listInspectorRoleMembers=options=>listDingTalkRoleMembers(['advisor'],options);
export async function syncInspectorRoster(shopId,{database=pool,...options}={}) {
  const eligible=await syncRoleRoster(shopId,{...options,roleKeys:['advisor']});
  await database.query('update users set inspector_role_member=(id=any($2::text[])) where shop_id=$1 and dingtalk_user_id is not null',[shopId,eligible]);
  return eligible;
}

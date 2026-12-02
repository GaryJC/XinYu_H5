import {syncRoleRoster} from './liveRoles.mjs';
export const syncSchedulerRoster=(shopId,options)=>syncRoleRoster(shopId,{...options,roleKeys:['advisor','manager']});

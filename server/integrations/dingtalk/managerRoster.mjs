import {syncRoleRoster} from './liveRoles.mjs';
export const syncManagerRoster=(shopId,options)=>syncRoleRoster(shopId,{roleKeys:['manager'],...options});

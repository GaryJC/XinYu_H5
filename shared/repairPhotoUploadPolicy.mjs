import { hasAnyRole } from './roles.mjs';

export const repairPhotoSupplementRoles = ['manager', 'advisor', 'frontdesk'];

export function canSupplementRepairPhotos({shopId,stage,orderStatus}, user) {
  const repairStage=stage||(['待结算','完成'].includes(orderStatus)?'维修完成':orderStatus==='维修中'?'维修中':'待派工');
  return Boolean(user?.active && user.shopId && user.shopId === shopId
    && !['草稿','待客户签字','待处理纸质委托书'].includes(orderStatus)
    && !['草稿','待客户签字','待派工'].includes(repairStage)
    && hasAnyRole(user, repairPhotoSupplementRoles));
}

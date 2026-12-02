import {hasRole} from '../../shared/roles.mjs';
import {canInspect} from './dispatchPolicy.mjs';

export const inspectionRequestKinds = Object.freeze(['待检验','维修已提检','回审已提交']);
export const isInspectionRequestRecipient = user =>
  Boolean(user?.active && user.inspectorRoleMember !== false && hasRole(user, 'advisor') && !hasRole(user, 'frontdesk'));

export const canReceiveInspectionNotification = (task, user) =>
  isInspectionRequestRecipient(user) && Boolean(canInspect(task, user));

export const inspectionCompletedKind = '委托单检验完成';
export const canReceiveInspectionCompletion = (shopId, user) =>
  Boolean(shopId && user?.active && user.shopId === shopId && hasRole(user, 'frontdesk'));

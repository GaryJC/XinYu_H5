import { RoleKey, UserProfile, WorkOrder } from "../../../../../shared/types";

import { hasAnyRole, orderCreatorRoles } from "../../../../../shared/roles.mjs";
type OrderActor = Pick<UserProfile, 'role' | 'roles'> | RoleKey | undefined;

export function canCreateOrder(actor: OrderActor) {
  return hasAnyRole(typeof actor === 'string' ? {role:actor} : actor, orderCreatorRoles);
}

export function canSendSignature(role: OrderActor, order?: WorkOrder) {
  return Boolean(order && canCreateOrder(role) && order.status === "草稿");
}

export function canSubmitDispatch(role: RoleKey, order?: WorkOrder) {
  return Boolean(order && (role === "advisor" || role === "manager") && order.status === "已委托");
}

export function canDispatch(role: RoleKey, order?: WorkOrder) {
  return Boolean(order && (role === "advisor" || role === "manager") && order.status === "待派工");
}

export function canCompleteRepair(role: RoleKey, order?: WorkOrder) {
  return Boolean(order && (role === "technician" || role === "manager") && order.status === "维修中");
}

export function canSettle(role: RoleKey, order?: WorkOrder) {
  return Boolean(order && (role === "advisor" || role === "manager") && order.status === "待结算");
}


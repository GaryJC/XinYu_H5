import { hasRole, hasAnyRole } from "./roles.mjs";
import { isOrderAdvisor } from "./orderOwnership.mjs";

export function canChangeDepartment(order, user) {
  return Boolean(user?.active && user.shopId && user.shopId === order.shop.id
    && (hasRole(user, "manager") || (hasAnyRole(user, ["advisor", "frontdesk"])
      && isOrderAdvisor(order.advisorUserId, order.advisor, user)))
    && !order.legacyApproved && order.updatedAtIso
    && (["已委托", "待派工", "维修中", "待结算"].includes(order.status)
      || (order.status === "待客户签字" && order.customerSignatureReview?.state === "pending")));
}

export function selectableDepartment(department) {
  return Boolean(department.code && department.name?.trim())
    && !["市南", "即墨", "寂寞", "机电二"].some(prefix => department.name.trim().startsWith(prefix));
}

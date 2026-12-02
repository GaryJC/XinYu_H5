// The primary role controls the landing page; authorization uses every membership.
export const vehicleManagerRoles = ['manager', 'frontdesk'];
export const repairTenderRoles = ['manager', 'frontdesk'];
export const orderCreatorRoles = ['advisor', 'frontdesk', 'manager'];
export const inspectionRoles = ['advisor', 'manager'];
export const applicationRoles = ['employee', 'manager', 'advisor', 'frontdesk', 'warehouse', 'technician', 'outsourcing'];
export function userRoles(user) {
  if (!user) return [];
  const roles = Array.isArray(user.roles) && user.roles.length ? user.roles : [user.role];
  return [...new Set([...roles, ...(user.outsourcingRoleMember ? ['outsourcing'] : [])])]
    .filter(role => applicationRoles.includes(role));
}
export function hasRole(user, role) { return userRoles(user).includes(role); }
export function hasAnyRole(user, roles) { return roles.some(role => hasRole(user, role)); }

export function hasInspectionRole(user) {
  return !hasRole(user, 'frontdesk') && (hasRole(user, 'manager') || (hasRole(user, 'advisor') && user.inspectorRoleMember !== false));
}

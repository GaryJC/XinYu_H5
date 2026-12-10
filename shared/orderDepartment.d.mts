import type { LegacyDepartment, UserProfile, WorkOrder } from "./types";
export function selectableDepartment(department: LegacyDepartment): boolean;
export function canChangeDepartment(order: WorkOrder, user?: UserProfile): boolean;

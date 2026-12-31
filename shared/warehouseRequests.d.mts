import type { DispatchEvent, DispatchTask, PartsRequirement, WarehouseRequestSort, WarehouseOrderSummary } from './types';
export function warehouseRequests(tasks:DispatchTask[]):DispatchTask[];
export function partsStatus(parts?:PartsRequirement):string;
export function canProcessParts(task:DispatchTask):boolean;
export function matchesPartsStatus(task:DispatchTask,status:string):boolean;
export function sortWarehouseRequests(tasks:DispatchTask[],order?:WarehouseRequestSort,recordedAt?:(task:DispatchTask)=>string|undefined):DispatchTask[];
export function summarizeWarehouseOrder(task:DispatchTask):WarehouseOrderSummary|undefined;
export function matchesWarehouseOrderStatus(summary:WarehouseOrderSummary,status:string):boolean;
export function completedWarehouseBatches(task:DispatchTask,events:DispatchEvent[]):DispatchEvent[];

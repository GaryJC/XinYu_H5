import type {DispatchTask,UserProfile,RepairPhotoWaiver} from './types';
export function repairPhotoWaiverScope(task:DispatchTask,id:string,includesOutsourced?:boolean):string;
export function currentPhotoWaiver(task:DispatchTask,id:string):RepairPhotoWaiver|undefined;
export function hasApprovedPhotoWaiver(task:DispatchTask,id:string,requiresOutsourced?:boolean):boolean;
export function canRequestPhotoWaiver(task:DispatchTask,actor:UserProfile):boolean;
export function pendingPhotoWaivers(task:DispatchTask):RepairPhotoWaiver[];
export function canRequestMixedOutsourcedWaiver(task:DispatchTask,actor:UserProfile):boolean;

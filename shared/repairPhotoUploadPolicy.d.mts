import type { DispatchTask, RoleKey, UserProfile } from './types';

export const repairPhotoSupplementRoles: RoleKey[];
export function canSupplementRepairPhotos(
  task: Pick<DispatchTask, 'shopId' | 'orderStatus'> & { stage?: DispatchTask['stage'] },
  user: UserProfile | undefined
): boolean;

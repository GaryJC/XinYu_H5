import {hasRole} from '../../shared/roles.mjs';
import {canInspect} from './dispatchPolicy.mjs';

// Notification membership is narrower than the permission to perform an
// inspection: a manager must also hold the advisor role to receive notices.
export const canReceiveInspectionNotification = (task, user) =>
  user?.inspectorRoleMember !== false && hasRole(user, 'advisor') && Boolean(canInspect(task, user));

import { actionLabels } from "../dispatch/dispatchLabels";

export function orderAuditLabel(action: string): string {
  const dispatch = /^派工：([a-z-]+)(.*)$/s.exec(action);
  if (!dispatch) return action;
  const label = actionLabels[dispatch[1] as keyof typeof actionLabels];
  return (label || "更新派工信息") + dispatch[2];
}

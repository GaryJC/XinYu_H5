import {hasUnpreparedParts,canStartRepairWithParts} from '../../../../shared/repairProgress.mjs';
import {Button,Space} from 'antd';
import type {DispatchItem,DispatchTask} from '../../../../shared/types';
import type {DispatchController} from './useDispatchController';

export function DispatchItemProgressActions({task,item,controller:c,enabled}:{task:DispatchTask;item:DispatchItem;controller:DispatchController;enabled:boolean}) {
  const mixedOutsourced=item.executionMode==='outsourced'&&Boolean(task.projectExecutions?.outsourced);
  const scope=mixedOutsourced?{...task,executionMode:'outsourced' as const,partsRequests:undefined}:task;
  const waitingForParts=hasUnpreparedParts(scope);
  if(!enabled||task.needsReview||!['待开工','维修中',...(mixedOutsourced?['待接单']:[])].includes(task.stage))return null;
  return <Space wrap>
    {canStartRepairWithParts(scope,item.responsibleId||task.technicianId)&&['待开工','待派工','待领料'].includes(item.status)?<Button loading={c.busy} disabled={c.busy} aria-label={`开工：${item.name}`} onClick={()=>void c.act({action:'start',itemId:item.id})}>开工</Button>:null}
    {!mixedOutsourced&&!waitingForParts&&item.status==='维修中'?<Button type="primary" loading={c.busy} disabled={c.busy} aria-label={`项目完成：${item.name}`} onClick={()=>void c.act({action:'finish',itemId:item.id})}>项目完成</Button>:null}
  </Space>;
}

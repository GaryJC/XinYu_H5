import {useState} from 'react';
import type {DispatchExecution, DispatchTask, ProjectExecutions, RepairItemEdit} from '../../../../shared/types';
import {localDateTime} from './dispatchLabels';
import type {ActionInput} from './useDispatchController';

type Mode = NonNullable<DispatchExecution['executionMode']>;
const modeFor = (row:RepairItemEdit) => row.executionMode || 'internal';
const executionKeys = ['executionMode','serviceUnit','serviceAddress','serviceContact','departureAt','expectedReturnAt','returnedAt','contractor','contractorId','outsourcingMode','agreedFee','handedOverAt','receivedAt'] as const;

export function useInlineDispatch(task:DispatchTask, rows:RepairItemEdit[], onEdit:()=>void) {
  const initial = ():ProjectExecutions => {
    if (task.projectExecutions) return task.projectExecutions;
    if (task.executionMode === 'field' || task.executionMode === 'outsourced') {
      return {[task.executionMode]:Object.fromEntries(executionKeys.map(key=>[key,task[key]]))};
    }
    return {};
  };
  const [draft,setDraft] = useState<ProjectExecutions>();
  const executions = draft ?? initial();
  const [date,setDueAt] = useState<string>();
  const [priority,setUrgent] = useState<boolean>();
  const [memo,setNote] = useState<string>();
  const dueAt = date ?? localDateTime(task.dueAt);
  const urgent = priority ?? Boolean(task.urgent);
  const note = memo ?? task.note ?? '';
  const modes = [...new Set(rows.map(modeFor))];
  const executionFor = (mode:Mode):DispatchExecution => {
    if (mode==='internal') return {executionMode:mode};
    const execution = {executionMode:mode, ...(mode==='outsourced'?{outsourcingMode:'onsite' as const}:{}), ...executions[mode]};
    if (task.repairRound) delete execution.agreedFee;
    return execution;
  };
  const valid = Boolean(dueAt) && Number.isFinite(Date.parse(`${dueAt}:00+08:00`)) && rows.length>0
    && rows.every(row=>row.name.trim()&&row.name.length<=100&&(modeFor(row)==='outsourced'||row.responsibleId))
    && modes.every(mode=>{
      const execution=executionFor(mode);
      if(mode==='field')return Boolean(execution.serviceUnit?.trim()&&execution.serviceAddress?.trim());
      if(mode==='outsourced')return Boolean(execution.contractor?.trim());
      return true;
    });
  function request():ActionInput {
    const mixed=modes.length>1;
    return {
      ...(!mixed?executionFor(modes[0]):{projectExecutions:Object.fromEntries(modes.filter(mode=>mode!=='internal').map(mode=>[mode,executionFor(mode)]))}),
      action:'assign',
      technicianIds:[...new Set(rows.flatMap(row=>modeFor(row)!=='outsourced'&&row.responsibleId?[row.responsibleId]:[]))],
      repairItems:rows.map(row=>({id:row.id,name:row.name,responsibleId:modeFor(row)==='outsourced'?undefined:row.responsibleId,
        ...(mixed?{executionMode:modeFor(row)}:{})})),
      dueAt:new Date(`${dueAt}:00+08:00`).toISOString(),urgent,note
    };
  }
  function reset() {setDraft(undefined);setDueAt(undefined);setUrgent(undefined);setNote(undefined);}
  return {executions,dueAt,urgent,note,changeExecutions:(value:ProjectExecutions)=>{onEdit();setDraft(value);},
    changeDueAt:(value:string)=>{onEdit();setDueAt(value);},changeUrgent:(value:boolean)=>{onEdit();setUrgent(value);},
    changeNote:(value:string)=>{onEdit();setNote(value);},valid,request,reset};
}

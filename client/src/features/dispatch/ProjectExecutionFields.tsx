import type {ProjectExecutions, RepairItemEdit} from '../../../../shared/types';
import {DispatchExecutionFields, executionLabels} from './DispatchExecutionFields';

export function ProjectExecutionFields({rows, value, onChange, disabled, hideFee, editableArrangement=true}:{
  rows:RepairItemEdit[];
  value:ProjectExecutions;
  onChange:(value:ProjectExecutions)=>void;
  disabled:boolean;
  hideFee:boolean;
  editableArrangement?:boolean;
}) {
  const modes = (['field', 'outsourced'] as const).filter(mode => rows.some(row => row.executionMode === mode));
  return modes.map(mode => <section key={mode} className="project-execution-group">
    <h4>{executionLabels[mode]}安排</h4>
    <DispatchExecutionFields hideMode allowModeChange={editableArrangement} value={value[mode] ?? {executionMode:mode, ...(mode==='outsourced'?{outsourcingMode:'onsite'}:{})}}
      onChange={execution => onChange({...value, [mode]:execution})} disabled={disabled} hideFee={hideFee}/>
  </section>);
}

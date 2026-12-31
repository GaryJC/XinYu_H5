import {RefreshButton} from '../../shared/ui/RefreshButton';
import {useState} from 'react';
import {Button,Card,Empty} from 'antd';
import type {DispatchTask} from '../../../../shared/types';

import {RepairStatusTag} from './RepairStatusTag';
import {ChevronDown,ChevronUp} from 'lucide-react';

type RepairGroup = {name:string; items:DispatchTask['items']};

function groupRepairs(task:DispatchTask) {
  const groups=new Map<string,RepairGroup>();
  for(const item of task.items) {
    const single=task.technicianIds?.length===1;
    const name=item.responsibleName || (single && task.technicianName) || '未分配';
    const id=item.responsibleId || (single && !item.responsibleName && task.technicianIds?.[0]) || `name:${name}`;
    const group=groups.get(id) ?? {name,items:[]};
    group.items.push(item);
    groups.set(id,group);
  }
  return groups;
}

const previewCount=3;
function RepairGroupList({name,items}:RepairGroup) {
  const [expanded,setExpanded]=useState(false);
  const statusCounts=new Map<string,number>();
  for(const {status} of items) statusCounts.set(status,(statusCounts.get(status)??0)+1);
  const sharedStatus=statusCounts.size===1;
  const canExpand=items.length>previewCount;
  const visible=canExpand&&!expanded?items.slice(0,previewCount):items;
  return <section className="warehouse-repair-group" aria-label={`${name}的维修项目`}>
    <header>
      <strong>{name}</strong>
      <span>{items.length} 项</span>
      {sharedStatus ? <RepairStatusTag status={items[0].status}/> :
        <div className="warehouse-repair-status-summary">
          {Array.from(statusCounts,([status,count])=><span key={status}>{status} {count} 项</span>)}
        </div>}
    </header>
    <ol>{visible.map(item=><li key={item.id}>
      <span>{item.name}</span>
      {!sharedStatus && <RepairStatusTag status={item.status}/>}
    </li>)}</ol>
    {canExpand && <Button type="link" block aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}
      icon={expanded?<ChevronUp size={16}/>:<ChevronDown size={16}/>}>
      {expanded?'收起':`展开其余 ${items.length-previewCount} 项`}
    </Button>}
  </section>;
}

export function WarehouseRepairItems({task,onRefresh,disabled=false}:{task:DispatchTask;onRefresh?:()=>Promise<unknown>;disabled?:boolean}) {
  const [refreshing,setRefreshing]=useState(false);
  async function refresh() {
    if(!onRefresh||refreshing)return;
    setRefreshing(true);
    try{await onRefresh();}finally{setRefreshing(false);}
  }
  return <Card className="warehouse-repair-items" size="small" title="维修项目" aria-label="维修项目"
    extra={onRefresh?<RefreshButton size="small" aria-label="刷新维修项目" loading={refreshing} disabled={disabled} onClick={()=>void refresh()} label="刷新项目"/>:null}>
    {task.items.length?Array.from(groupRepairs(task),([id,group])=>
      <RepairGroupList key={id} {...group}/>
    ):<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无维修项目"/>}
  </Card>;
}

import {useEffect,useState} from 'react';
import {Alert,Drawer} from 'antd';
import {ChevronRight,FilePenLine,Network,ClipboardCheck,Clock3} from 'lucide-react';
import {vehicleTripApi} from '../vehicle-trips/vehicleTripApi';

const todoAppearance: Record<string, { tone: string; icon: typeof Clock3 }> = {
 '待客户签字': { tone: 'amber', icon: FilePenLine },
 '待派工': { tone: 'blue', icon: Network },
 '待检验': { tone: 'teal', icon: ClipboardCheck },
 '待审批': { tone: 'violet', icon: Clock3 },
};

export function TodoOverview({counters,canApprove,canApprovePhotos=false,photoApprovalCount,onTodo,onApprovals}:{counters:{label:string;value:number|undefined}[];canApprove:boolean;canApprovePhotos?:boolean;photoApprovalCount?:number;onTodo:(label:string)=>void;onApprovals:()=>void}) {
 const [approvalsOpen,setApprovalsOpen]=useState(false);
 const [count,setCount]=useState<number>();
 const [error,setError]=useState('');
 useEffect(()=>{
  if(!canApprove)return;
  let active=true;
  const load=()=>{void vehicleTripApi.page(1,'pending').then(page=>{if(active){setCount(page.total);setError('');}}).catch(()=>{if(active){setCount(undefined);setError('待审批数量加载失败');}});};
  load();const refresh=()=>{if(document.visibilityState==='visible')load();};
  document.addEventListener('visibilitychange',refresh);
  return()=>{active=false;document.removeEventListener('visibilitychange',refresh);};
 },[canApprove]);
 const approvalCategories=[...(canApprove?[{key:'vehicle-trip',label:'出车申请',count,onOpen:onApprovals}]:[]),...(canApprovePhotos?[{key:'repair-photo',label:'无维修照片审批',count:photoApprovalCount,onOpen:()=>onTodo('无照片待审批')}]:[])];
 const approvalTotal=approvalCategories.every(category=>category.count!==undefined)?approvalCategories.reduce((sum,category)=>sum+(category.count||0),0):undefined;
 const entries=[...counters,...(canApprove||canApprovePhotos?[{label:'待审批',value:approvalTotal}]:[])];
 return <>
  <div className="workbench-section-heading"><h2>待办概览</h2></div>
  {error&&<Alert type="warning" title={error}/>}
  <section id="todo-metrics" className="workbench-metrics" aria-label="全部待办统计">
   {entries.map(counter => {
    const appearance = todoAppearance[counter.label] ?? { tone: 'blue', icon: Clock3 };
    const Icon = appearance.icon;
    return <button type="button" className={`workbench-metric metric-tone-${appearance.tone}`} key={counter.label} aria-label={`查看${counter.label}事项`} onClick={() => counter.label === '待审批' ? setApprovalsOpen(true) : onTodo(counter.label)}>
      <span className="workbench-metric-label"><span className="metric-icon"><Icon size={18} aria-hidden="true" /></span>{counter.label}<ChevronRight className="metric-arrow" size={16} aria-hidden="true" /></span>
      <strong>{counter.value ?? '—'}<small>{counter.label === '待审批' ? '项' : '单'}</small></strong>
    </button>;
   })}
  </section>
  <Drawer title="待审批" placement="bottom" size="auto" open={(canApprove||canApprovePhotos)&&approvalsOpen} onClose={()=>setApprovalsOpen(false)} styles={{wrapper:{maxHeight:'80vh'},body:{overflowY:'auto'}}}>
   <div className="approval-category-list">{approvalCategories.map(category=><button type="button" key={category.key} aria-label={`查看${category.label}待审批事项`} onClick={()=>{setApprovalsOpen(false);category.onOpen();}}><span>{category.label}</span><span><strong>{category.count??'—'}</strong> 项<span aria-hidden="true"> ›</span></span></button>)}</div>
  </Drawer>
 </>;
}

import {lazy,Suspense,useId,useState,type ReactNode} from 'react';
import {Alert,Button,DatePicker,Spin} from 'antd';
import {DownOutlined,DownloadOutlined} from '@ant-design/icons';
import dayjs from 'dayjs';
import type {DispatchFilters,WorkloadState} from '../../../../shared/types';
import {workloadLabels} from '../operations-dashboard/workloadLabels';
import {useOperationsDashboard} from '../operations-dashboard/useOperationsDashboard';
import {downloadBlob} from '../../shared/browser/downloadBlob';
import {dispatchApi} from './dispatchApi';
import './dispatch-workload-chart.css';
const WorkerLoadChart=lazy(()=>import('../operations-dashboard/WorkerLoadChart').then(m=>({default:m.WorkerLoadChart})));
export function DispatchWorkloadChart({refreshKey,filters,onSelect,onClear,children,view,collapsible=false}:{refreshKey:string;filters:DispatchFilters;onSelect:(id:string,state:WorkloadState,month?:string)=>void;onClear:()=>void;children?:ReactNode;view?:'dispatch';collapsible?:boolean}){
  const bodyId=useId();
  const [expanded,setExpanded]=useState(false);
  const visible=!collapsible||expanded;
  const [month,setMonth]=useState(()=>new Date(Date.now()+8*3600000).toISOString().slice(0,7));
  const [exporting,setExporting]=useState(false);
  const [exportError,setExportError]=useState('');
  const c=useOperationsDashboard(refreshKey,`/api/dispatch/workload?month=${month}${view?'&view=dispatch':''}`,visible);
  const select=(id:string,state:WorkloadState)=>onSelect(id,state,month);
  const person=c.data?.workers.find(w=>w.id===filters.technicianId);
  const loading=<div className="dispatch-workload-chart-loading" role="status" aria-label="正在加载维修负荷图表"><Spin/></div>;
  async function exportWorkbook() {
    setExportError('');
    setExporting(true);
    try {
      const blob=await dispatchApi.exportWorkload(month,view);
      downloadBlob(blob,`维修工项目追踪-${month}.xlsx`);
    } catch(error) {
      setExportError(error instanceof Error?error.message:'导出失败，请重试');
    } finally {
      setExporting(false);
    }
  }
  return <section className="dispatch-workload-chart-panel" aria-label="维修工项目追踪">
    <h3 className={collapsible?'dispatch-workload-chart-toggle-heading':undefined}>
      {collapsible?<button type="button" className="workload-board-toggle" aria-expanded={expanded} aria-controls={bodyId}
        onClick={()=>setExpanded(value=>!value)}>
        <span>维修工项目追踪</span>
        <span className="workload-board-toggle-hint">{expanded?'收起':'展开'}<DownOutlined aria-hidden="true" className={expanded?'is-expanded':undefined}/></span>
      </button>:'维修工项目追踪'}
    </h3>
    <div id={bodyId} hidden={!visible} className="dispatch-workload-chart-body">
      {visible&&<>
        {c.error&&<Alert type="error" showIcon title={c.error} action={<Button onClick={()=>void c.refresh()}>重试</Button>}/>}
        <div className="dispatch-workload-toolbar">
          <label className="dispatch-workload-month">
            统计月份
            <DatePicker picker="month" value={dayjs(`${month}-01`)} allowClear={false} inputReadOnly aria-label="统计月份" format="YYYY年MM月" onChange={value=>{
              if(!value)return;
              const next=value.format('YYYY-MM');
              setMonth(next);
              if(filters.workloadState&&filters.technicianId)onSelect(filters.technicianId,filters.workloadState,next);
            }}/>
          </label>
          <Button icon={<DownloadOutlined/>} loading={exporting} onClick={()=>void exportWorkbook()}>导出 Excel</Button>
        </div>
        {exportError&&<Alert type="error" showIcon title={exportError}/>}
        {filters.workloadState&&<div className="dispatch-workload-chart-selection"><span>已筛选：{person?.name||'所选维修工'} · {workloadLabels[filters.workloadState]}</span><Button size="small" onClick={onClear}>清除负荷筛选</Button></div>}
        {!c.data?c.loading?loading:null:<Suspense fallback={loading}><WorkerLoadChart hideTitle hideInstructions showTracking workers={c.data.workers} projects={c.data.projects} selected={{workerId:filters.technicianId,state:filters.workloadState}} onSelect={select}/></Suspense>}
        {children}
      </>}
    </div>
  </section>;
}

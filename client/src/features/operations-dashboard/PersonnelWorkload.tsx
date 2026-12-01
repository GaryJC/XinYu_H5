import {useState} from 'react';
import {Alert, Button, Empty, Pagination} from 'antd';
import {ChevronRight} from 'lucide-react';
import type {DispatchFilters,WorkloadState} from '../../../../shared/types';
import {LoadingState} from '../../shared/ui/LoadingState';
import {usePagedList} from '../../shared/hooks/usePagedList';
import {DispatchWorkloadChart} from '../dispatch/DispatchWorkloadChart';
import {dispatchApi} from '../dispatch/dispatchApi';

export function PersonnelWorkload({onOpenOrder,revision}:{onOpenOrder:(id:string)=>void;revision:string}) {
  const [filters,setFilters] = useState<DispatchFilters>({});
  return <DispatchWorkloadChart refreshKey={revision} filters={filters} onClear={()=>setFilters({})}
    onSelect={(technicianId:string,workloadState:WorkloadState,workloadMonth)=>setFilters({technicianId,workloadState,workloadMonth,workloadDetails:'true'})}>
    {filters.workloadState && <WorkloadOrders filters={filters} revision={revision} onOpenOrder={onOpenOrder}/>}
  </DispatchWorkloadChart>;
}

function WorkloadOrders({filters,revision,onOpenOrder}:{filters:DispatchFilters;revision:string;onOpenOrder:(id:string)=>void}) {
  const list=usePagedList(JSON.stringify([filters,revision]),(page,signal)=>dispatchApi.page(filters,page,signal),false);
  return <section className="onsite-load-selection" aria-label="所选维修工工单" aria-live="polite">
    {list.error ? <Alert type="error" showIcon title={list.error} action={<Button onClick={()=>void list.refresh()}>重试</Button>}/>
      : list.loading ? <LoadingState label="正在加载工单…"/>
      : list.total===0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="该人员在此阶段暂无工单"/>
      : <>
        <h4>{list.total} 单</h4>
        {list.items.map(order=><button className="onsite-row" type="button" key={order.orderId} onClick={()=>onOpenOrder(order.orderId)}>
          <span><strong>{order.plate || '未登记车牌'}</strong> <span>{order.dispatchNo}</span>
            <small>{order.workloadProjectNames?.join('、')}</small></span>
          <ChevronRight size={17} aria-hidden="true"/>
        </button>)}
        {list.total>list.pageSize&&<Pagination aria-label="所选维修工工单分页" size="small" simple={{readOnly:true}} showSizeChanger={false}
          current={list.page} pageSize={list.pageSize} total={list.total} onChange={list.setPage}/>}
      </>}
  </section>;
}

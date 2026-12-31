import {UserRound} from 'lucide-react';
import {RefreshButton} from '../../shared/ui/RefreshButton';
import {dispatchNumberSortOptions} from '../../../../shared/dispatchNumberSort.mjs';
import { searchAllFilters } from './useDispatchFilterDraft';
import { ListPagination } from '../../shared/ui/ListPagination';
import { Grid } from 'antd';
import { LoadingState } from "../../shared/ui/LoadingState";
import {PartsPreparationDialog} from './PartsPreparationDialog';
import {CopyTextButton} from '../../shared/ui/CopyTextButton';
import {displayTime} from './dispatchLabels';
import type {WarehouseRequestSort} from '../../../../shared/types';
import {summarizeWarehouseOrder,warehouseRequests} from '../../../../shared/warehouseRequests.mjs';
import {WarehouseWorkOrderModal} from './WarehouseWorkOrderModal';
import { useState } from 'react';
import { Alert, Button, Card, Drawer, Empty, Input, Segmented, Select, Tag } from 'antd';
import type { DispatchController } from './useDispatchController';
import { WarehousePartsDetail } from './WarehousePartsDetail';
import { canProcessParts } from './partsProgress';
import './warehouse.css';

export function WarehousePartsPage({controller:c}:{controller:DispatchController}) {
  const [issuing,setIssuing]=useState(false);
  const mobile=!Grid.useBreakpoint().md;
  const status=c.filters.partsStatus||'待备料';
  const setStatus=(partsStatus:string)=>c.setFilters(filters=>({...filters,partsStatus}));
  const [workOrderId,setWorkOrderId]=useState<string>();
  const sortOrder=c.filters.partsSort||'newest';
  const setSortOrder=(partsSort:WarehouseRequestSort)=>c.setFilters(filters=>({...filters,partsSort}));
  const [selectedOwner,setSelectedOwner]=useState<string|undefined>(()=>new URLSearchParams(location.search).get('partsOwnerId')??undefined);
  const available=c.detail?warehouseRequests([c.detail.task]):[];
  const selectedRequest=available.find(t=>(t.partsRequirement?.ownerId||'')===selectedOwner)??available.find(canProcessParts)??available[0];
  const owner=selectedRequest?.partsRequirement?.ownerId;
  function openRequest(task:typeof c.tasks[number]) {
    setSelectedOwner(undefined);
    c.select(task.orderId);
  }
  const tasks=c.tasks;
  const counts=c.list.counts||{};
  const detail=c.detail;
  const summary=detail&&summarizeWarehouseOrder(detail.task);
  const actionable=summary?.state==='待备料'||summary?.state==='部分备齐';
  const {pendingItems=0,pendingPhotoRequests=0}=summary??{};
  const footerText=actionable?[
    `${summary.applicants.length} 人申请`,
    pendingItems&&`${pendingItems} 项待备料`,
    pendingPhotoRequests&&`${pendingPhotoRequests} 份照片清单待备料`
  ].filter(Boolean).join(' · '):summary?.state??'无需配件';
  return <section className="dispatch-page warehouse-page" aria-label="配件申请">
    {c.error?<Alert type="error" showIcon title={c.error}/>:null}
    <div className="warehouse-filters">
      <div className="search-refresh-toolbar"><Input.Search aria-label="搜索配件申请" placeholder="车牌 / 委托单号 / 派工号" allowClear onSearch={search=>c.setFilters({...searchAllFilters(search),partsStatus:search.trim()?'all':'待备料',partsSort:sortOrder})}/><RefreshButton loading={c.list.loading} onClick={()=>{void c.refresh();void c.refreshDetail();}} label="刷新配件申请"/></div>
      <div className="warehouse-sort">
        <Select aria-label="配件申请排序" popupMatchSelectWidth={178}
          labelRender={({value})=>value==='newest'?'最新优先':value==='oldest'?'最早优先':value==='dispatch-desc'?'派工号↓':'派工号↑'} value={sortOrder} onChange={setSortOrder} options={[...dispatchNumberSortOptions,
          {value:'newest',label:'申请时间：最新在前'},
          {value:'oldest',label:'申请时间：最早在前'}
        ]}/>
      </div>
      <Segmented className="repair-task-tabs" block aria-label="配件申请状态" value={status} onChange={setStatus} options={[...(c.filters.search||status==='all'?['all']:[]),'待备料','部分备齐','备料完成'].map(value=>({value,label:value==='all'?'全部':value})).map(option=>({...option,className:status===option.value?'repair-tab-active':undefined,label:`${option.label}（${counts[option.value]||0}）`}))}/>
    </div>
    {c.list.loading && !tasks.length && <LoadingState label="正在加载配件申请…" />}
    {!c.list.loading && !tasks.length?<Empty description="暂无配件申请"/>:null}
    <div className="warehouse-request-list">
    {tasks.map(task=>{
      const summary=task.warehouseSummary;
      if(!summary)return null;
      const {state,pendingItems,pendingPhotoRequests}=summary;
      const progress:string[]=[state];
      if(pendingItems>0)progress.push(`${pendingItems} 项${state==='部分备齐'?'待备料':''}`);
      if(pendingPhotoRequests>0)progress.push(`${pendingPhotoRequests} 份照片清单`);
      return <Card key={task.orderId} className="warehouse-request-card" size="small" role="button" tabIndex={0} aria-label={`查看配件申请 ${task.plate||task.orderId} ${task.dispatchNo||task.orderId}`}
      onClick={event=>{if(event.target instanceof Element&&event.target.closest('button'))return;openRequest(task);}}
      onKeyDown={event=>{if(event.target===event.currentTarget&&(event.key==='Enter'||event.key===' ')){event.preventDefault();openRequest(task);}}}>
        <div className="warehouse-request-top">
          <div className="warehouse-plate" aria-label="车牌号">
            <strong>{task.plate||'未填写车牌'}</strong>
            {task.plate && <CopyTextButton key={task.plate} text={task.plate} label={`复制车牌号 ${task.plate}`}/>}
          </div>
          <Tag color={state==='备料完成'?'green':state==='部分备齐'?'blue':'orange'}>
            {progress.join(' · ')}
          </Tag>
        </div>
        <div className="warehouse-request-codes">
          {[{label:'派工号',value:task.dispatchNo,empty:'待润丰回填'},{label:'车架号',value:task.vehicleVin,empty:'未填写'}].map(({label,value,empty})=>
            <div key={label} aria-label={label}>
              <span>{label}</span>
              {value?<><b>{value}</b><CopyTextButton key={value} text={value} label={`复制${label} ${value}`}/></>:<span>{empty}</span>}
            </div>
          )}
        </div>
        <div className="warehouse-request-meta">
          <span aria-label="申请人"><UserRound size={15} aria-hidden="true"/><span>{summary.applicants.join('、')}</span></span>
          <time aria-label="最近申请时间">{displayTime(summary.recordedAt)}</time>
        </div>
    </Card>})}
    </div>
    <ListPagination mobile={mobile} page={c.list.page} total={c.list.total} loaded={tasks.length} loading={c.list.loading} onPage={c.list.setPage} onMore={c.list.loadMore}/>
    <Drawer destroyOnHidden afterOpenChange={open=>{if(!open){setWorkOrderId(undefined);setIssuing(false);}}} title="配件申请详情" className="warehouse-drawer" open={Boolean(c.selectedId)} onClose={()=>{if(!c.busy){setIssuing(false);c.select();}}} size={600} styles={{wrapper:{maxWidth:'100vw'}}}
      footer={detail?<div className="warehouse-footer"><p>{footerText}</p>{actionable?<Button block size="large" type="primary" disabled={c.busy||(!pendingItems&&!pendingPhotoRequests)} onClick={()=>setIssuing(true)}>确认备料</Button>:<Button block onClick={()=>c.select()}>关闭详情</Button>}</div>:null}>
      {c.error?<Alert type="error" showIcon title={c.error}/>:null}
      {!detail?(c.detailLoading?<LoadingState label="正在加载申请详情…" />:null):<WarehousePartsDetail key={`${detail.task.orderId}-${owner||"legacy"}`} detail={detail} ownerId={owner} state={summary?.state??'无需配件'} controller={c} onOpenOrder={()=>setWorkOrderId(detail.task.orderId)}/>}
      <WarehouseWorkOrderModal isMobile={mobile} orderId={workOrderId} onClose={()=>setWorkOrderId(undefined)}/>
      {issuing&&detail?<PartsPreparationDialog key={detail.task.orderId} controller={c} ownerId={owner} onClose={()=>{if(!c.busy)setIssuing(false);}}/>:null}
    </Drawer>
  </section>;
}

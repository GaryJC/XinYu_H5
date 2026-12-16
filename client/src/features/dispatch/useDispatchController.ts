import { Grid } from 'antd';
import { usePagedList } from '../../shared/hooks/usePagedList';
import { useActionFeedback } from "../../shared/ui/useActionFeedback";
import { hasAnyRole, hasInspectionRole } from "../../../../shared/roles.mjs";
import { createRequestId } from "../../shared/api/requestId";
import { useCallback,useEffect,useRef,useState } from 'react';
import type { RepairTaskCounts,DispatchActionRequest,DispatchDetail,DispatchPeople,DispatchTask,TechnicianSummary,UserProfile } from '../../../../shared/types';
import { dispatchApi,type DispatchFilters } from './dispatchApi';
export type ActionInput=Omit<DispatchActionRequest,'expectedVersion'|'requestId'>;
export function useDispatchController(user:UserProfile,view:string,initialOrderId?:string,initialStage?:string,mode:'list'|'detail'='list') {
  const feedback = useActionFeedback();
  const readOnly=view==='检验任务'&&!hasInspectionRole(user);
  const manager=!readOnly&&hasAnyRole(user, ['manager','advisor']);
  const inspectionLead=manager;
  const [filters,setFilters]=useState<DispatchFilters>({...(view==='配件申请'?{partsStatus:'待备料',partsSort:'newest'}:{}),stage:initialStage ?? (view==='检验任务'?'待检验':view==='我的维修'?'回审&维修中':undefined)});
  const [taskCounts,setTaskCounts]=useState<RepairTaskCounts>();
  const mobile=!Grid.useBreakpoint().md;
  const list=usePagedList(JSON.stringify({user:user.id,view,filters}),(page,signal)=>dispatchApi.page(view==='我的维修'?{...filters,personal:'true',technicianId:user.id}:view==='派工台'?{...filters,view:'dispatch'}:filters,page,signal),mobile,mode==='list',task=>`${task.orderId}-${task.partsRequirement?.ownerId||''}`);
  const tasks=list.items;
  const latestList=useRef(list);latestList.current=list;
  const [people,setPeople]=useState<DispatchPeople>({technicians:[],inspectors:[],contractors:[]});
  const [summaries,setSummaries]=useState<TechnicianSummary[]>([]);
  const [selectedId,setSelectedId]=useState<string|undefined>(()=>initialOrderId || new URLSearchParams(location.search).get('dispatchOrder') || undefined);
  const selection=useRef(selectedId);
  const [detail,setDetail]=useState<DispatchDetail>();
  const [peopleLoading,setPeopleLoading]=useState(Boolean(selectedId));
  const [peopleError,setPeopleError]=useState('');
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [detailLoading,setDetailLoading]=useState(Boolean(selectedId));
  const [busy,setBusy]=useState(false);
  const [updatedAt,setUpdatedAt]=useState('');
  const generation=useRef(0), detailGeneration=useRef(0), actionBusy=useRef(false);
  const pending=useRef<{key:string;body:DispatchActionRequest} | undefined>(undefined);
  const refreshFlights=useRef(new Map<string,Promise<void>>());
  const detailFlights=useRef(new Map<string,Promise<void>>());
  const peopleGeneration=useRef(0);
  const peopleFlights=useRef(new Map<string,Promise<void>>());
  const refreshPeople=useCallback(async()=>{
    if(!selectedId||readOnly)return;
    const key=JSON.stringify([user.id,selectedId]);
    const existing=peopleFlights.current.get(key);if(existing)return existing;
    const current=++peopleGeneration.current;setPeopleLoading(true);setPeopleError('');
    const run=(async()=>{
      try {const next=await dispatchApi.people(user.id);if(current===peopleGeneration.current)setPeople(next);}
      catch(e){if(current===peopleGeneration.current){setPeople({technicians:[],inspectors:[],contractors:[]});setPeopleError(e instanceof Error?e.message:'人员加载失败，请刷新重试');}}
      finally {if(current===peopleGeneration.current)setPeopleLoading(false);}
    })();peopleFlights.current.set(key,run);
    try {await run;} finally {if(peopleFlights.current.get(key)===run)peopleFlights.current.delete(key);}
  },[selectedId,user.id,readOnly]);
  // Personnel are needed by detail editors, not by the list or its polling.
  useEffect(()=>{
    setPeople({technicians:[],inspectors:[],contractors:[]});setPeopleError('');
    if(selectedId&&!readOnly)void refreshPeople();else setPeopleLoading(false);
    return()=>{peopleGeneration.current++;peopleFlights.current.clear();};
  },[refreshPeople,selectedId,readOnly]);
  const from=filters.from,to=filters.to;
  const refresh=useCallback(async()=> {
    const key=JSON.stringify([user.id,from,to,view,mode]);
    const pendingRefresh=refreshFlights.current.get(key);if(pendingRefresh)return pendingRefresh;
    const run=(async()=>{
    const current=++generation.current; setLoading(true);
    const results=await Promise.allSettled([mode==='list'&&inspectionLead?dispatchApi.summaries({from,to}):Promise.resolve([]),mode==='list'&&view==='我的维修'&&(hasAnyRole(user, ['technician','outsourcing'])||user.outsourcingRoleMember)?dispatchApi.myCounts():Promise.resolve(undefined)]);
    if(current!==generation.current) return;
    if(results[0].status==='fulfilled') setSummaries(results[0].value); else setSummaries([]);
    setTaskCounts(results[1].status==='fulfilled'?results[1].value:undefined);
    const failed=results.find(r=>r.status==='rejected');
    if(failed?.status==='rejected') setError(failed.reason instanceof Error?failed.reason.message:'数据加载失败');
    else {setError('');setUpdatedAt(new Date().toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai'}));}
    setLoading(false);
    })();refreshFlights.current.set(key,run);
    try {await run;} finally {if(refreshFlights.current.get(key)===run)refreshFlights.current.delete(key);}
  },[from,to,inspectionLead,view,user,mode]);
  const refreshAll=async()=>{await Promise.all([refresh(),refreshPeople(),latestList.current.refresh()]);};
  const refreshDetail=useCallback(async()=> {
    if(!selectedId || selection.current!==selectedId) return;
    const pendingDetail=detailFlights.current.get(selectedId);if(pendingDetail)return pendingDetail;
    const run=(async()=>{
    const current=++detailGeneration.current;setDetailLoading(true);
    try {const [next]=await Promise.all([dispatchApi.detail(selectedId),peopleFlights.current.get(JSON.stringify([user.id,selectedId]))]);if(current===detailGeneration.current && selection.current===selectedId) setDetail(next);}
    catch(e) {if(current===detailGeneration.current && selection.current===selectedId){setDetail(undefined);setError(e instanceof Error?e.message:'任务加载失败');}}
    finally {if(current===detailGeneration.current && selection.current===selectedId)setDetailLoading(false);}
    })();detailFlights.current.set(selectedId,run);
    try {await run;} finally {if(detailFlights.current.get(selectedId)===run)detailFlights.current.delete(selectedId);}
  },[selectedId,user.id]);
  useEffect(()=>{void refresh();return()=>{generation.current++;refreshFlights.current.clear();};},[refresh]);
  useEffect(()=>{if(selectedId) setDetail(undefined);void refreshDetail();return()=>{detailGeneration.current++;detailFlights.current.clear();};},[refreshDetail]);
  useEffect(()=> {
    const update=()=>{if(document.visibilityState==='visible' && !actionBusy.current){void refresh();void latestList.current.refresh();void refreshDetail();}};
    const timer=window.setInterval(update,30000);
    document.addEventListener('visibilitychange',update);window.addEventListener('focus',update);
    return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update);window.removeEventListener('focus',update);};
  },[refresh,refreshDetail]);
  function select(id?:string,partsOwnerId?:string) {
    if(selection.current===id)return;
    detailFlights.current.clear();
    selection.current=id;detailGeneration.current++;setDetail(undefined);
    pending.current=undefined;setDetailLoading(Boolean(id));setSelectedId(id);setError('');
    const url=new URL(location.href);url.searchParams.delete('dispatchSection');if(id) url.searchParams.set('dispatchOrder',id);else url.searchParams.delete('dispatchOrder');
    if(id&&partsOwnerId!==undefined)url.searchParams.set('partsOwnerId',partsOwnerId);else url.searchParams.delete('partsOwnerId');
    history.replaceState(null,'',url);
  }
  async function act(input:ActionInput):Promise<boolean> {
    if(readOnly || !detail || detail.task.orderId!==selection.current || actionBusy.current) return false;
    actionBusy.current=true;setBusy(true);setError('');
    generation.current++;detailGeneration.current++;refreshFlights.current.clear();detailFlights.current.clear();
    const id=detail.task.orderId;
    try {
      const key=JSON.stringify({id,input});
      const body=pending.current?.key===key?pending.current.body:{...input,expectedVersion:detail.task.version,requestId:createRequestId()};
      pending.current={key,body};
      await dispatchApi.action(id,body);pending.current=undefined;feedback.success(dispatchActionSuccess(input.action));if(input.action==='reopen-repair'&&selection.current===id)setFilters({});await Promise.all([refresh(),latestList.current.refresh(true),refreshDetail()]);return true;}
    catch(e) {
      feedback.error(e);
      if(selection.current===id)setError(e instanceof Error?e.message:'操作失败');
      // Gateway/server failures may arrive after commit. Retain the original
      // body and version unless the server definitively rejected the command.
      if(e instanceof Error && 'status' in e && [400,401,403,404,409,422].includes(Number(e.status))) pending.current=undefined;
      await refreshDetail();return false;
    } finally {actionBusy.current=false;setBusy(false);}
  }
  return {list,manager,inspectionLead,readOnly,taskCounts,filters,setFilters,tasks,people,summaries,selectedId,detail,error:error||peopleError||list.error,setError:(message:string)=>{setError(message);if(message)feedback.warning(message);},loading:loading||peopleLoading||list.loading,detailLoading,busy,updatedAt,refresh:refreshAll,refreshDetail,select,act};
}
export type DispatchController=ReturnType<typeof useDispatchController>;

function dispatchActionSuccess(action: ActionInput['action']) {
  const labels: Partial<Record<ActionInput['action'], string>> = {
    'request-photo-waiver':'无维修照片申请已提交','approve-photo-waiver':'无维修照片审批已通过','reject-photo-waiver':'无维修照片申请已驳回',
    'record-parts': '配件申请已提交', 'edit-parts': '配件需求已保存', 'issue-parts': '出库已确认',
    'confirm-parts': '领料已确认', assign: '派工成功', reassign: '改派成功', accept: '接单成功',
    decline: '拒单已记录', 'start-order': '已登记开工', start: '已登记开工', pause: '已暂停维修', resume: '已恢复维修',
    finish: '完工已提报', submit: '已提交检验', 'submit-order': '已提交检验', inspect: '检验结果已保存',
    'complete-outsourced': '外包完工已登记', 'edit-repair-items': '维修项目已保存',
    'record-hours': '工时已保存', 'update-due': '预计完工时间已更新', 'update-technicians': '维修人员已更新',
    'reopen-repair': '已发起追加维修', cancel: '派工已取消', 'send-review': '已发起回审', 'submit-review': '已提交回审'
  };
  return labels[action] || '操作成功';
}

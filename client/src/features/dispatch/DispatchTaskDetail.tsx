import { useActionFeedback } from '../../shared/ui/useActionFeedback';
import {allowsInspectionParticipation} from '../../../../shared/inspectionEligibility.mjs';
import {PhotoWaiverRecord} from './RepairPhotoWaiverPanel';
import { NotificationRecords } from '../notifications/NotificationRecords';
import { useDispatchProjectFocus } from './useDispatchProjectFocus';
import { ActionHistory } from "../../shared/ui/ActionHistory";
import { LoadingState } from "../../shared/ui/LoadingState";
import {hasPendingInspection,hasUnpreparedParts,hasDeclinedWork,declinedWorkOffers,personalWorkOffer} from '../../../../shared/repairProgress.mjs';
import {TaskTechniciansEditor} from './TaskTechniciansEditor';
import { PendingRepairsPanel } from '../pending-repairs/PendingRepairsPanel';
import { TaskDueDateEditor } from './TaskDueDateEditor';
import { hasInspectionRole, hasRole, hasAnyRole } from "../../../../shared/roles.mjs";
import {RepairWritebackStatus} from './RepairWritebackStatus';
import {DispatchProjectsEditor} from './DispatchProjectsEditor';
import {DispatchItemProgressActions} from './DispatchItemProgressActions';
import {RepairProjectChanges} from './RepairProjectChanges';
import {InspectionItems,PassedInspectionItems} from './InspectionItems';
import {useInspectionDraft} from './useInspectionDraft';
import type {InspectionReview} from './inspectionReview';
import { TaskOverview } from './TaskOverview';
import './task-detail.css';
import { RepairPhotoPanel } from './RepairPhotoPanel';
import { canSupplementRepairPhotos } from '../../../../shared/repairPhotoUploadPolicy.mjs';
import { DispatchSheetSummary } from './DispatchSheetSummary';
import { PartsRequirementDialog } from './PartsRequirementDialog';
import { PartsRequirementSummary } from './PartsRequirementSummary';
import { TaskPartsSummary } from './TaskPartsSummary';
import { RepairRoundHistory } from './RepairRoundHistory';
import { executionLabels,executionTextFields,executionTimeFields } from './DispatchExecutionFields';
import { useRef, useState } from 'react';
import { scrollToTaskSection } from './taskSectionNavigation';
import { Alert,Button,Card,Collapse,Descriptions,Space,Tag } from 'antd';
import type { DispatchActionName,UserProfile } from '../../../../shared/types';
import { AuthenticatedImage } from '../../shared/ui/AuthenticatedImage';
import {useElementHeight} from '../../shared/ui/useElementHeight';
import { requestBlob } from '../../shared/api/httpClient';
import type { DispatchController } from './useDispatchController';
import { dispatchEventLabel, actionLabels,displayTime,notificationLabels,taskStatusLabel } from './dispatchLabels';
import { DispatchActionDialog } from './DispatchActionDialog';
export function DispatchTaskDetail({controller,user,readyForFocus=true}:{controller:DispatchController;user:UserProfile;readyForFocus?:boolean}) {
  const feedback=useActionFeedback();
  const [projectActionsTarget,setProjectActionsTarget]=useState<HTMLDivElement|null>(null);
  const [actionBar,setActionBar]=useState<HTMLDivElement|null>(null);
  const actionBarHeight=useElementHeight(actionBar);
  const [photoBlocked,setPhotoBlocked]=useState(false);
  const [partsDialog,setPartsDialog]=useState(false);
  const [dialog,setDialog]=useState<DispatchActionName>();
  const pendingRef=useRef<HTMLDivElement>(null);
  const recordsRef=useRef<HTMLDivElement>(null);
  const detail=controller.detail;
  const projectsRef=useDispatchProjectFocus(detail?.task.orderId,readyForFocus);
  const inspectionDraft=useInspectionDraft(detail?.task);
  const [inspectionReview,setInspectionReview]=useState<InspectionReview>();
  if(!detail) return <>{controller.error?<Alert type="error" title={controller.error}/>:null}{controller.detailLoading?<LoadingState label="正在加载维修任务…" />:null}</>;
  const {task,events,notifications,files}=detail;
  const unsigned=['草稿','待客户签字'].includes(task.orderStatus);
  const workers=task.technicianIds??(task.technicianId?[task.technicianId]:[]);
  const outsourced=task.executionMode==='outsourced';
  const executionSummary=task.projectExecutions
    ? [...new Set(task.items.map(item=>executionLabels[item.executionMode||'internal']))].join('、')
    : executionLabels[task.executionMode||'internal'];
  const outsourcedItems=task.projectExecutions?.outsourced?task.items.filter(item=>item.executionMode==='outsourced'):[];
  const externalOpen=outsourcedItems.some(item=>item.status!=='已完工');
  const externalApplicant=externalOpen&&task.assignedBy===user.id&&controller.manager;
  const owner=!controller.readOnly&&(outsourced?controller.manager:workers.includes(user.id)&&hasRole(user,'technician'));
  const partsApplicant=!controller.readOnly&&(outsourced?task.assignedBy===user.id&&hasAnyRole(user,['manager','advisor']):owner);
  const canManagePhotos=(owner||partsApplicant||externalOpen&&controller.manager)&&!unsigned&&!task.needsReview
    &&(['待开工','维修中','暂停','回审'].includes(task.stage)||outsourced&&task.stage==='待检验');
  const canSupplementPhotos=canSupplementRepairPhotos(task,user);
  const inspect=hasPendingInspection(task) && (hasRole(user,'manager')||task.inspectorId===user.id) && hasInspectionRole(user) && allowsInspectionParticipation(task,user);
  const canRetryInspection=controller.inspectionLead;
  const waitingForParts=hasUnpreparedParts(task);
  const mayRecordExternalParts=externalApplicant&&['待接单','待开工','维修中','暂停','回审'].includes(task.stage);
  const actions:DispatchActionName[]=[];
  if(controller.manager&&!unsigned) {
    if(task.needsReview) {if(hasRole(user, 'manager')) actions.push('reconcile');}
    else {
      if(['待接单','待开工'].includes(task.stage)&&!task.firstStartedAt&&!task.startHistoryUnknown&&!task.items.some(i=>i.startAt||['维修中','待检验','已完工'].includes(i.status))) actions.push('cancel');
      if(hasDeclinedWork(task)) actions.push('reoffer');
      if((task.executionMode==='outsourced'||task.projectExecutions)&&!['待派工','维修完成'].includes(task.stage)) actions.push('update');
      if(externalOpen&&!waitingForParts&&['待接单','待开工','维修中','回审'].includes(task.stage)
        &&outsourcedItems.every(item=>['维修中','已完工'].includes(item.status)))actions.push('complete-outsourced');
    }
    if(!['待派工','维修完成'].includes(task.stage)) actions.push('remind');
  }
  if(!controller.readOnly&&task.stage==='维修完成'&&!unsigned&&!task.needsReview&&hasAnyRole(user, ['manager','advisor'])) actions.push('reopen-repair');
  if(owner&&!unsigned&&!task.needsReview&&!personalWorkOffer(task,user.id)) {
    if(task.stage==='待接单'&&!task.feedback&&(!outsourced||partsApplicant)) actions.push('accept','decline');
    if(['待开工','维修中'].includes(task.stage)) actions.push('pause');
    if(task.stage==='暂停') actions.push('resume');
    if(outsourced&&!waitingForParts&&task.items.length&&['待开工','维修中','待检验','回审'].includes(task.stage)) {
      actions.push(task.items.some(item=>['待开工','待派工','待领料'].includes(item.status))?'start-order':'complete-outsourced');
    }
    if(!outsourced&&!task.projectExecutions?.outsourced&&!waitingForParts&&task.stage==='维修中'&&task.items.length&&task.items.every(i=>['待检验','已完工'].includes(i.status))) actions.push('submit');
  }
  const independent=allowsInspectionParticipation(task,user);
  if(!outsourced&&['待检验','维修完成'].includes(task.stage)&&(task.orderStatus!=='完成'||Boolean(task.repairRound))&&independent&&hasInspectionRole(user)&&!task.needsReview) actions.push('send-review');
  if(hasPendingInspection(task)&&!task.inspectorId&&independent&&hasInspectionRole(user)&&!task.needsReview) actions.push('claim-inspection');
  if(hasPendingInspection(task)&&task.inspectorId&&hasInspectionRole(user)) actions.push('reassign-inspection');
  if(inspect&&task.inspectorId&&!unsigned&&!task.needsReview) actions.push('inspect');
  if(canRetryInspection&&hasPendingInspection(task)&&!task.inspectorId&&detail.inspectionNotification?.error) actions.push('retry-inspection-notifications');
  async function openFile(id:string,name:string) {
    try {const blob=await requestBlob(`/api/files/${encodeURIComponent(id)}/content`);const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
    catch(e){controller.setError(e instanceof Error?e.message:'附件加载失败');}
  }
  return <div className={`dispatch-detail task-detail-layout${actions.length?" has-task-actions":""}`} style={actions.length?{paddingBottom:Math.max(90,actionBarHeight+16)}:undefined}>
    <TaskOverview compact task={task} techniciansEditor={!controller.readOnly&&<TaskTechniciansEditor controller={controller} user={user} blocked={photoBlocked}/>} dueEditor={!controller.readOnly&&<TaskDueDateEditor key={`${task.orderId}-${user.id}`} controller={controller} user={user} blocked={photoBlocked} />}><Space wrap><Tag className="dispatch-execution-tag">{executionSummary}</Tag><Tag color="blue">{taskStatusLabel(task)}</Tag>{task.urgent?<Tag color="red">加急</Tag>:null}{task.overdue?<Tag color="red">超期</Tag>:null}{task.rework&&!task.repairRound?<Tag color="orange">返工第 {task.reworkCount} 次</Tag>:null}</Space></TaskOverview>
    <nav className="task-section-nav" aria-label="维修任务区域导航">
      <Button onClick={()=>scrollToTaskSection(projectsRef.current)}>维修项目 · {task.items.length}</Button>
      <Button onClick={()=>scrollToTaskSection(pendingRef.current)}>待确认事项</Button>
      <Button onClick={()=>scrollToTaskSection(recordsRef.current)}>配件与记录</Button>
    </nav>
    <div ref={pendingRef} tabIndex={-1} className="task-section-anchor task-pending-anchor" role="region" aria-label="待定与待确认事项">
    <PendingRepairsPanel onOpenRepair={item=>scrollToTaskSection(projectsRef.current, item.itemId)} stage={task.stage} refreshVersion={task.version} orderId={task.orderId} user={controller.readOnly?undefined:user} onChanged={()=>{void controller.refreshDetail();void controller.refresh();}}/>
    </div>
    {unsigned?<Alert type="info" showIcon title="确认客户签字后才能派工" description="请在委托开单中完成工单与客户签字，确认客户签字后即可从派工台安排维修。"/>:null}
    {outsourced?<Alert type="info" title="外包维修由内部人员登记完工，无需提检" description={partsApplicant?'配件由您申请，备齐后由仓库通知您领取。':'配件由本单派工人申请。'}/>:null}
    {task.needsReview?<Alert type="warning" title="历史任务待核对" description="历史记录未能完整确认人员或进度；管理员核对后才能继续，不补造历史时间。"/>:null}
    {task.feedback?<Alert type="warning" title="无法接单 · 待服务顾问处理" description={task.feedback}/>:null}
    {declinedWorkOffers(task).map(([id,offer])=><Alert key={id} type="warning" title={`${offer.name}无法接单 · 待服务顾问处理`} description={offer.reason}/>)}
    {task.stage==='暂停'?<Alert type="warning" title={`暂停：${task.pauseReason}`} description={`${task.pauseNote||''} · 自 ${displayTime(task.pausedAt)}，已暂停 ${Math.max(0,Math.floor((Date.now()-Date.parse(task.pausedAt||''))/60000))} 分钟`}/>:null}
    {hasPendingInspection(task)?<Alert type="info" title={task.inspectorName?`已由 ${task.inspectorName} 接手检验`:'等待检验人领取'}/>:null}
    {controller.error?<Alert type="error" showIcon title={controller.error}/>:null}
    <div ref={projectsRef} tabIndex={-1} role="region" aria-label="派工单维修项目" className="dispatch-projects-anchor">
    {hasPendingInspection(task)?<section className="task-projects">
      <h3>待检项目 · {inspectionDraft.pending.length} 项</h3>
      <InspectionItems items={task.items} choices={inspectionDraft.choices} onChange={inspectionDraft.change} readOnly={controller.readOnly} disabled={!inspect||!task.inspectorId||unsigned||task.needsReview||controller.busy}/>
      {!controller.readOnly&&<p className="inspection-progress">{inspect&&task.inspectorId?`已选择 ${inspectionDraft.pending.filter(item=>inspectionDraft.choices[item.id]).length} / ${inspectionDraft.pending.length} 项，请逐项确认通过、退回或待定。`:'领取检验任务后，可逐项选择通过、退回或待定。'}</p>}
    </section>:null}
    {!hasPendingInspection(task)||task.items.some(item=>!['待检验','已完工'].includes(item.status))?<section className="task-projects">
    <h3>维修项目 · {task.items.filter(i=>['待检验','已完工'].includes(i.status)).length}/{task.items.length} {outsourced?'已完成':'已提报或通过'}</h3>
    {controller.manager&&!unsigned&&!task.needsReview&&(['待派工','待接单','待开工','维修中','暂停'].includes(task.stage)||task.stage==='回审'&&task.executionMode!=='outsourced'||task.stage==='维修完成'&&task.orderStatus==='待结算'&&task.executionMode!=='outsourced')?<DispatchProjectsEditor key={task.orderId} task={task} controller={controller} actionsTarget={projectActionsTarget}/>:task.items.map(item=><Card key={item.id} data-repair-item-id={item.id} tabIndex={-1} size="small" title={item.name} extra={<Tag>{item.status}</Tag>}>
      <p>{outsourced||item.executionMode==='outsourced'?'承包方':'负责人'}：{item.executionMode==='outsourced'?task.projectExecutions?.outsourced?.contractor:outsourced?task.contractor:item.responsibleName||'待指定'}</p>
      {item.executionMode?<Tag>{executionLabels[item.executionMode]}</Tag>:null}
      <div className="dispatch-item-times"><span>开工：{displayTime(item.startAt)}</span><span>完工提报：{displayTime(item.finishAt)}</span>{!outsourced&&item.executionMode!=='outsourced'?<span>检验：{item.inspectorName||'未检验'} · {displayTime(item.inspectedAt)}</span>:null}<span>领料确认：{displayTime(item.pickedAt)}</span></div>
      <DispatchItemProgressActions task={task} item={item} controller={controller} enabled={(task.projectExecutions?.outsourced?controller.manager&&item.executionMode==='outsourced':owner)&&!unsigned}/>
    </Card>)}
    </section>:null}
    {hasPendingInspection(task)?<PassedInspectionItems items={task.items}/>:null}
    </div>
    <div ref={recordsRef} tabIndex={-1} className="task-section-anchor" role="region" aria-label="配件与处理记录">
    <RepairWritebackStatus controller={controller} admin={!controller.readOnly&&hasRole(user, 'manager')}/>
    <TaskPartsSummary task={task}/>
    {(outsourced||externalOpen)&&waitingForParts?<Alert type="info" showIcon title="配件尚未全部备齐，请等待仓库确认后再开工或登记完工。"/>:null}
    {owner||partsApplicant||controller.manager||canSupplementPhotos?<RepairPhotoPanel user={user} controller={controller}
      editable={canManagePhotos||canSupplementPhotos} canDelete={canManagePhotos||(!controller.readOnly&&canSupplementPhotos)}
      supplementary={!canManagePhotos&&canSupplementPhotos} onBlocked={setPhotoBlocked}/>:null}
    {(mayRecordExternalParts||partsApplicant&&['待开工','维修中','暂停','回审'].includes(task.stage))&&!unsigned&&!task.needsReview?<Button onClick={()=>setPartsDialog(true)} disabled={controller.busy}>{(task.partsRequirement?.issuedAt||task.partsRequirement?.preparedAt)?(externalApplicant?"追加外包配件申请":"追加配件申请"):(externalApplicant?"外包配件需求":"补充／修改配件需求")}</Button>:null}
    {files.length?<><h3>维修附件</h3><Space wrap>{files.map(file=>file.mimeType.startsWith('image/')?<AuthenticatedImage key={file.id} fileId={file.id} alt={file.originalName} width={140} height={100}/>:<Button key={file.id} onClick={()=>void openFile(file.id,file.originalName)}>{file.originalName}</Button>)}</Space></>:null}
    {hasPendingInspection(task)&&!task.inspectorId&&canRetryInspection&&detail.inspectionNotification&&detail.inspectionNotification.status!=='ready'&&detail.inspectionNotification.status!=='obsolete'?<Alert type={detail.inspectionNotification.error?'warning':'info'} title={detail.inspectionNotification.error||'正在安排检验通知'} description="工单已进入待检验队列，可重试检验通知。"/>:null}
    {controller.manager?detail.schedulerNotifications?.filter(job=>job.error).map(job=><Alert key={job.eventId} type="warning" showIcon title={`${job.kind}通知未完成`} description={job.error} action={<Button loading={controller.busy} disabled={controller.busy} onClick={()=>void controller.act({action:'retry-scheduler-notifications',notificationJobId:job.eventId})}>重试</Button>}/>):null}
    <Collapse size="small" items={[{key:"info",label:"任务信息与关键时间",children:<Descriptions column={1} size="small" items={[
      {key:'number',label:'委托单',children:task.orderId},
      {key:'dispatch',label:'派工号',children:task.dispatchNo||'待业务平台回填'},
      {key:'execution',label:'执行方式',children:executionSummary},
      ...(['field','outsourced'] as const).flatMap(mode=>{
        const group=task.projectExecutions?.[mode];
        if(!group)return [];
        return [...Object.entries(executionTextFields),...Object.entries(executionTimeFields)].flatMap(([key,label])=>{
          const value=group[key as keyof (typeof executionTextFields & typeof executionTimeFields)];
          return value?[{key:`${mode}-${key}`,label:`${executionLabels[mode]} · ${label}`,children:key in executionTimeFields?displayTime(value):value}]:[];
        });
      }),
      ...Object.entries(executionTextFields).filter(([key])=>task[key as keyof typeof executionTextFields]).map(([key,label])=>({key,label,children:task[key as keyof typeof executionTextFields]})),
      ...Object.entries(executionTimeFields).filter(([key])=>task[key as keyof typeof executionTimeFields]).map(([key,label])=>({key,label,children:displayTime(task[key as keyof typeof executionTimeFields])})),
      ...(task.executionMode==='outsourced'?[{key:'outsourcingMode',label:'外包施工方式',children:task.outsourcingMode==='offsite'?'车辆外送整包维修':'承包方到店施工'},{key:'fee',label:'约定费用',children:task.agreedFee==null?'未填写':`¥${task.agreedFee.toFixed(2)}`}]:[]),
      {key:'technician',label:task.executionMode==='outsourced'?'承包方':'维修员工',children:task.technicianName||'未指派'},
      {key:'inspector',label:'检验人',children:outsourced?'外包无需提检':task.inspectorName||'未指定'},
      {key:'hours',label:'实际工时',children:task.workHours===undefined?'未记录':`${task.workHours} 小时`},
      {key:'hoursActor',label:'工时记录',children:task.workHoursRecordedName?`${task.workHoursRecordedName} · ${displayTime(task.workHoursRecordedAt)}`:'未记录'},
      {key:'due',label:'预计完工',children:displayTime(task.dueAt)},
      {key:'assigned',label:'指派时间',children:displayTime(task.assignedAt)},
      {key:'accept',label:'接单时间',children:displayTime(task.acceptedAt)},
      {key:'start',label:'首次开工',children:displayTime(task.firstStartedAt)},
      {key:'submit',label:'提报时间',children:displayTime(task.submittedAt)},
      {key:'complete',label:'维修完成',children:displayTime(task.completedAt)},
      {key:'fault',label:'故障描述',children:task.faultDescription||'—'},
      {key:'note',label:'派工备注',children:task.note||'—'},
      {key:'submission',label:'提报说明',children:task.submissionNote||'—'}
    ]}/>}]}/>
    <Collapse items={[{key:"sheet",label:"完整派工单与接车照片",children:<DispatchSheetSummary task={task} files={files}/>}]} />
    <RepairRoundHistory detail={detail}/>
    <Collapse items={[{key:"history",label:"通知与操作记录",children:<>
    {controller.manager?<NotificationRecords key={task.orderId} source="dispatch" resourceId={task.orderId} retryBusy={controller.busy} onRetry={id=>controller.act({action:'retry-notification',notificationId:id})}/>:<ActionHistory title="通知记录" emptyText="暂无通知记录" items={notifications.map(n=>({key:n.id,title:n.kind,actor:n.recipientName,time:displayTime(n.createdAt),detail:<><Tag color={n.status==='failed'?'red':n.status==='sent'?'green':'default'}>{notificationLabels[n.status]}</Tag><p>尝试 {n.attempts} 次</p>{n.error?<p role="status">{n.error}</p>:null}</>}))}><p>平台受理尚未确认送达。结果未知时不会自动重发。</p></ActionHistory>}
    <ActionHistory title="操作与交接记录" items={events.map(event=>({key:event.id,title:event.action==='due-reminder'?'即将到期提醒':dispatchEventLabel(event),actor:event.actorName,time:displayTime(event.at),detail:<><p>{event.detail.stage}{event.detail.repairRound?` · ${event.detail.roundKind==='additional'?'追加维修第':'返工第'} ${event.detail.repairRound} 轮`:""}</p>
      {event.detail.previousTechnicianName&&event.detail.previousTechnicianName!==event.detail.technicianName?<p>{event.detail.previousTechnicianName} → {event.detail.technicianName||'待派工'}</p>:null}
      {['accept','record-parts','edit-parts','confirm-parts','issue-parts'].includes(event.action)&&event.detail.partsRequirement?<PartsRequirementSummary value={event.detail.partsRequirement}/>:null}
      {['record-hours','inspect'].includes(event.action)&&event.detail.workHours!==undefined?<p>实际工时：{event.detail.previousWorkHours!==undefined?`${event.detail.previousWorkHours} → `:''}{event.detail.workHours} 小时</p>:null}
      {event.detail.itemId?<p>项目：{task.items.find(i=>i.id===event.detail.itemId)?.name||event.detail.itemId}</p>:null}
      {event.action==='reopen-repair'?<p>本次项目：{event.detail.items?.map(i=>i.name).join('、')}</p>:null}
      <RepairProjectChanges event={event}/>
      {event.detail.deferredItemIds?.length?<p>待定项目：{event.detail.deferredItemIds.map(id=>event.detail.previousItems?.find(i=>i.id===id)?.name||id).join('、')} · {event.detail.deferredReason}</p>:null}
      {event.detail.rejectedItemIds?.length?<p>退回项目：{event.detail.rejectedItemIds.map(id=>task.items.find(i=>i.id===id)?.name||id).join('、')}</p>:null}
      {event.detail.dueAt?<p>预计完工：{event.action==='update-due'?`${displayTime(event.detail.previousDueAt)} → `:''}{displayTime(event.detail.dueAt)}{event.detail.urgent?' · 加急':''}</p>:null}
      {event.detail.pauseReason?<p>{event.detail.pauseReason}</p>:null}
      {event.detail.photoWaiver?<PhotoWaiverRecord entry={event.detail.photoWaiver}/>:null}
      {event.detail.reason&&!event.detail.photoWaiver?<p>{event.detail.reason}</p>:null}{event.detail.note?<p>{event.detail.note}</p>:null}</>}))}/>
    </>}]} />
    </div>
    {actions.length?<div ref={setActionBar} className="task-detail-actions"><div ref={setProjectActionsTarget} className="project-actions-slot"/><Space wrap>{actions.map(action=><Button key={action} className={action==='inspect'?'task-inspection-submit':undefined} danger={action==='reopen-repair'} type={['assign','accept','submit','inspect','claim-inspection'].includes(action)?'primary':'default'} loading={controller.busy} disabled={controller.busy||photoBlocked||action==='inspect'&&!inspectionDraft.complete} onClick={()=>{
      if(action==='inspect'){if(!inspectionDraft.complete){feedback.warning('请先为每个待检项目选择通过、退回或待定');return;}setInspectionReview({version:task.version,choices:{...inspectionDraft.choices}});setDialog(action);}
      else if(action==='accept')setPartsDialog(true);else if(['resume','reoffer','remind','claim-inspection','retry-inspection-notifications'].includes(action)) void controller.act({action});else setDialog(action);
    }}>{action==='inspect'?(inspectionDraft.complete?`提交检验结果（通过 ${inspectionDraft.pending.length-inspectionDraft.rejectedItemIds.length-inspectionDraft.deferredItemIds.length} · 退回 ${inspectionDraft.rejectedItemIds.length} · 待定 ${inspectionDraft.deferredItemIds.length}）`:`还剩 ${inspectionDraft.pending.filter(item=>!inspectionDraft.choices[item.id]).length} 项未确认`):actionLabels[action]}</Button>)}</Space></div>:null}
    {partsDialog?<PartsRequirementDialog controller={controller} repairItems={task.items} accepting={task.stage==='待接单'&&!externalApplicant} onClose={()=>setPartsDialog(false)}/>:null}
    {dialog?<DispatchActionDialog key={`${task.orderId}-${dialog}`} action={dialog} task={task} controller={controller} inspectionReview={inspectionReview} onClose={()=>setDialog(undefined)}/>:null}
  </div>;
}

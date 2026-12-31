import { useActionFeedback } from '../../shared/ui/useActionFeedback';
import {canChangeProjectContractor} from '../../../../shared/repairProgress.mjs';
import {allowsInspectionParticipation} from '../../../../shared/inspectionEligibility.mjs';
import {InspectionItems} from './InspectionItems';
import {RepairItemsEditor} from './RepairItemsEditor';
import {useInlineDispatch} from './useInlineDispatch';
import {ProjectExecutionFields} from './ProjectExecutionFields';
import {useDispatchProjectDraft} from './useDispatchProjectDraft';
import {ProjectReassignmentFields} from './ProjectReassignmentFields';
import {useProjectReassignment} from './useProjectReassignment';
import {summarizeInspection,type InspectionReview} from './inspectionReview';
import { FormDialog, FormSection } from '../../shared/ui/BusinessForm';
import './dispatch.css';
import { DispatchExecutionFields } from './DispatchExecutionFields';
import { useRef, useState } from 'react';
import { Alert,Button,Checkbox,Form,Input,InputNumber,Radio,Select } from 'antd';
import type { DispatchActionName,DispatchTask,DispatchExecution,ProjectExecutions } from '../../../../shared/types';
import type { ActionInput,DispatchController } from './useDispatchController';
import { actionLabels,localDateTime,personDisplayName } from './dispatchLabels';
export function DispatchActionDialog({action,task,controller,onClose,inspectionReview}:{action:DispatchActionName;task:DispatchTask;controller:DispatchController;onClose:()=>void;inspectionReview?:InspectionReview}) {
  const feedback=useActionFeedback();
  const reopening=action==='reopen-repair';
  const openedVersion=useRef(task.version);
  const [projectMode,setProjectMode]=useState(false);
  const partialReassignment=action==='reassign'&&projectMode;
  const projectDraft=useDispatchProjectDraft(task);
  const projectAssignment=useInlineDispatch(task,projectDraft.rows,()=>projectDraft.change(projectDraft.rows));
  const reassignment=useProjectReassignment(task);
  const [reworkItemIds,setReworkItemIds]=useState<number[]>([]);
  const [additionalItems,setAdditionalItems]=useState<string[]>([]);
  const [technicianIds,setTechnicianIds]=useState<string[]>(task.technicianIds??(task.technicianId?[task.technicianId]:[]));
  const currentTechnicians=task.technicianIds??(task.technicianId?[task.technicianId]:[]);
  const reviewWorkers=new Map<string,string>();
  if(action==='send-review')for(const item of task.items){
    const id=item.responsibleId||(currentTechnicians.length===1?currentTechnicians[0]:undefined);
    if(id&&item.executionMode!=='outsourced')reviewWorkers.set(id,controller.people.technicians.find(person=>person.id===id)?.name||item.responsibleName||id);
  }
  const [reviewTechnicianIds,setReviewTechnicianIds]=useState<string[]>(()=>reviewWorkers.size===1?[...reviewWorkers.keys()]:[]);
  const [execution,setExecution]=useState<DispatchExecution>({executionMode:task.executionMode||'internal',serviceUnit:task.serviceUnit,serviceAddress:task.serviceAddress,serviceContact:task.serviceContact,departureAt:reopening?undefined:task.departureAt,expectedReturnAt:reopening?undefined:task.expectedReturnAt,returnedAt:reopening?undefined:task.returnedAt,contractor:task.contractor,contractorId:task.contractorId,outsourcingMode:task.outsourcingMode,agreedFee:reopening?undefined:task.agreedFee,handedOverAt:reopening?undefined:task.handedOverAt,receivedAt:reopening?undefined:task.receivedAt});
  const [projectExecutions,setProjectExecutions]=useState<ProjectExecutions>(task.projectExecutions||{});
  const [workHours,setWorkHours]=useState<number|null>(action==='inspect'?null:task.workHours??null);
  const [inspectorId,setInspectorId]=useState<string>();
  const [dueAt,setDueAt]=useState(reopening?'':localDateTime(task.dueAt));
  const [urgent,setUrgent]=useState(Boolean(task.urgent));
  const [note,setNote]=useState(['assign','reassign','update','reconcile'].includes(action)?task.note||'':'');
  const [reason,setReason]=useState('');
  const [pauseReason,setPauseReason]=useState('待配件');
  const inspection=summarizeInspection(task.items,inspectionReview?.choices||{});
  const rejectedItemIds=inspection.rejectedItemIds;
  const [deferredReason,setDeferredReason]=useState('');
  const inspectionStale=action==='inspect'&&inspectionReview?.version!==task.version;
  const assign=['reassign','reconcile','reopen-repair'].includes(action)&&!partialReassignment, historical=action==='reconcile'&&task.stage==='维修完成', scheduling=(assign&&!historical)||action==='update'||action==='assign';
  const assignmentRows=projectDraft.rows;
  async function submit() {
    if(['update','send-review'].includes(action)&&openedVersion.current!==task.version){feedback.warning('工单已更新，请关闭窗口后重新操作');return;}
    if(action==='send-review'&&!reviewTechnicianIds.length){feedback.warning('请选择需要回审的维修工');return;}
    if(action==='assign') {
      if(projectDraft.stale||!projectAssignment.valid){feedback.warning('请核对项目名称、负责人、派工安排和预计完工时间');return;}
      if(await controller.act(projectAssignment.request()))onClose();
      return;
    }
    if(partialReassignment&&(!reassignment.valid||reassignment.stale)){feedback.warning('请选择改派项目并指定新维修工；任务更新后请重新打开窗口');return;}
    if(action==='inspect'&&(inspectionStale||!inspection.complete)){feedback.warning('检验任务已更新或结果未选全，请返回详情重新确认');return;}
    if(action==='inspect'&&inspection.deferredItemIds.length&&!deferredReason.trim()){feedback.warning('请填写待定原因');return;}
    if(action==='inspect'&&rejectedItemIds.length&&!note.trim()){feedback.warning('请在备注中填写退回原因');return;}
    if(reopening && !reworkItemIds.length&&!additionalItems.some(n=>n.trim())) {feedback.warning('请至少选择一个原项目或添加一个补充项目');return;}
    if(reopening && additionalItems.some(n=>!n.trim())) {feedback.warning('请填写补充项目名称，或移除空白项目');return;}
    if(assign && execution.executionMode!=='outsourced' && !technicianIds.length) {feedback.warning('请选择维修工');return;}
    if(scheduling && !dueAt) {feedback.warning('请填写预计完工时间');return;}
    if(['submit','reassign-inspection'].includes(action) && !inspectorId) {feedback.warning('请选择检验人');return;}
    if((['reopen-repair','decline','cancel','reassign','reconcile','reassign-inspection'].includes(action)) && !reason.trim()) {feedback.warning('请填写原因或交接说明');return;}
    if((action==='record-hours') && (!workHours || workHours<=0)) {feedback.warning('请填写大于 0 的实际工时');return;}
    if(action==='record-hours' && task.workHours!==undefined && !reason.trim()) {feedback.warning('修改工时请填写原因');return;}
    const input:ActionInput={action,note};
    if(action==='send-review') input.reviewTechnicianIds=reviewTechnicianIds;
    if(partialReassignment){input.reassignItemIds=reassignment.selected;input.repairItems=reassignment.rows;}
    if(reopening) {input.reworkItemIds=reworkItemIds;input.additionalItems=additionalItems.map(n=>n.trim());}
    if(action==='record-hours') input.workHours=workHours!;
    if(assign) input.technicianIds=execution.executionMode==='outsourced'?[]:technicianIds;
    if(action==='update'&&task.projectExecutions) input.projectExecutions=projectExecutions;
    else if(assign||action==='update') Object.assign(input,execution);
    if(reopening||task.repairRound) delete input.agreedFee;
    if(scheduling) {input.dueAt=new Date(`${dueAt}:00+08:00`).toISOString();input.urgent=urgent;}
    if(['submit','reassign-inspection'].includes(action)) input.inspectorId=inspectorId;
    if(reason) input.reason=reason;
    if(action==='pause') input.pauseReason=pauseReason;
    if(action==='inspect'){input.deferredItemIds=inspection.deferredItemIds;input.deferredReason=deferredReason.trim();input.rejectedItemIds=rejectedItemIds;if(rejectedItemIds.length)input.reason=note.trim();}
    if(await controller.act(input)) onClose();
  }
  return <FormDialog rootClassName="dispatch-action-modal" open title={actionLabels[action]} onCancel={()=>{if(!controller.busy) onClose();}} onOk={()=>void submit()} confirmLoading={controller.busy} okButtonProps={{danger:reopening,type:reopening?'default':'primary',disabled:action==='inspect'&&(inspectionStale||!inspection.complete)}} okText={action==='inspect'?'确认提交检验结果':'确认'} cancelText="取消" mask={{closable:false}} closable={!controller.busy} cancelButtonProps={{disabled:controller.busy}}>
    <Form layout="vertical" className="dispatch-form" requiredMark>
      {action==='reassign'?<Form.Item label="改派范围"><Radio.Group aria-label="改派范围" value={projectMode?'items':'order'} onChange={e=>setProjectMode(e.target.value==='items')} options={[{value:'items',label:'选项目改派',disabled:task.executionMode==='outsourced'},{value:'order',label:'整单改派 / 调整执行方式'}]}/></Form.Item>:null}
      {partialReassignment?<ProjectReassignmentFields task={task} people={controller.people.technicians} draft={reassignment} disabled={controller.busy}/>:null}
      {action==='inspect'?<div className="inspection-review-section"><h3>检验结果复核</h3><InspectionItems items={task.items} choices={inspectionReview?.choices||{}} readOnly/>{inspectionStale?<Alert type="warning" title="工单已更新，请返回详情重新确认检验结果"/>:null}</div>:null}
      {reopening?<FormSection title="本次返工内容"><Alert type="info" showIcon title="沿用原委托单，无需重新签字" description="本次只安排维修，不变更原费用与结算。请选原项目或补充项目，并填写原因。"/>
        <Form.Item label="原维修项目"><Checkbox.Group className="reopen-project-options" value={reworkItemIds} onChange={values=>setReworkItemIds(values as number[])} options={(task.repairCatalog||task.items).map(i=>({value:i.id,label:i.name}))}/></Form.Item>
        {additionalItems.map((name,index)=><div className="reopen-extra-item" key={index}><Input aria-label={`补充项目 ${index+1}`} value={name} maxLength={100} placeholder="填写补充维修项目名称" onChange={e=>setAdditionalItems(items=>items.map((v,i)=>i===index?e.target.value:v))}/><Button aria-label={`移除补充项目 ${index+1}`} onClick={()=>setAdditionalItems(items=>items.filter((_,i)=>i!==index))}>移除</Button></div>)}
        <Button disabled={additionalItems.length>=50} onClick={()=>setAdditionalItems(items=>[...items,''])}>添加补充项目</Button>
      </FormSection>:null}
      {action==='complete-outsourced'?<Alert type="info" showIcon title="确认本单外包维修项目均已完成" description={task.projectExecutions?.outsourced?"登记后只完成外包项目，其他项目继续按各自流程处理。":"登记后本轮维修完成，无需提检。"}/>:null}
      {action==='send-review'?<Form.Item label="回审维修工" required>
        <Select mode="multiple" aria-label="回审维修工" value={reviewTechnicianIds} onChange={setReviewTechnicianIds} placeholder="选择需要回审的维修工"
          disabled={controller.busy} options={[...reviewWorkers].map(([value,label])=>({value,label}))}/>
      </Form.Item>:null}
      {action==='record-hours'?<><Alert type="info" title="检验通过时填写本轮维修的实际工时，并一并保存。"/><Form.Item label="实际工时（小时）" required><InputNumber aria-label="实际工时" min={0.01} max={10000} precision={2} value={workHours} onChange={setWorkHours}/></Form.Item></>:null}
      {controller.error?<Alert type="error" showIcon title={controller.error}/>:null}
      {action==='update'&&task.projectExecutions?<ProjectExecutionFields rows={task.items} value={projectExecutions} onChange={setProjectExecutions} disabled={controller.busy} hideFee={Boolean(task.repairRound)} editableArrangement={canChangeProjectContractor(task)}/>:null}
      {(assign&&!historical)||action==='update'&&!task.projectExecutions?<FormSection title="执行方式"><DispatchExecutionFields value={execution} onChange={setExecution} allowModeChange={assign} hideFee={reopening||Boolean(task.repairRound)}/></FormSection>:null}
      {assign && <FormSection title="人员安排与说明">
      {assign&&execution.executionMode!=='outsourced'?<Form.Item label="维修员工（可多选，平级协作）" required><Select mode="multiple" aria-label="维修工" value={technicianIds} onChange={ids=>{setTechnicianIds(ids);projectDraft.changeTeam(ids);}} placeholder="选择同店维修员工" options={controller.people.technicians.map(p=>({value:p.id,label:`${personDisplayName(p,controller.people.technicians)} · 当前 ${controller.summaries.find(s=>s.id===p.id)?.current||0} 单`}))}/></Form.Item>:null}
      {assign&&execution.executionMode!=='outsourced'&&!controller.people.technicians.length?<Alert type="info" title="暂无可派维修工，请配置钉钉角色并让员工登录一次。"/>:null}
      {action==='reassign'?<Alert type="info" showIcon title="改派交接范围" description={<>
        <p>未完成项目交给{execution.executionMode==='outsourced'?execution.contractor||'承包方':technicianIds.map(id=>controller.people.technicians.find(p=>p.id===id)?.name||id).join('、')||'新维修团队'}：{task.items.filter(i=>!['待检验','已完工'].includes(i.status)).map(i=>i.name).join('、')||'无'}。{execution.executionMode!=='outsourced'&&technicianIds.length>1?'接单后须逐项确认负责人。':''}</p>
        <p>待检验项目保留原维修责任：{task.items.filter(i=>i.status==='待检验').map(i=>`${i.name}（${i.responsibleName||'原负责人'}）`).join('、')||'无'}。</p>
        <p>已通过项目保留负责人和检验结果。</p>
      </>}/>:null}
      {assign?<Alert type="info" title={execution.executionMode==='outsourced'?'直接填写承包方姓名，由内部人员维护进度并登记完工，无需提检；配件由本单派工人申请。':'所选员工共同维护工单进度，任一人确认即代表工单接单；每次操作均记录实际操作人。'}/>:null}
      </FormSection>}
      {action==='assign'?<FormSection title="维修项目与负责人"><RepairItemsEditor items={task.items} rows={projectDraft.rows} onChange={projectDraft.change} editing disabled={controller.busy} selectExecution technicians={controller.people.technicians}/><ProjectExecutionFields rows={projectDraft.rows} value={projectAssignment.executions} onChange={projectAssignment.changeExecutions} disabled={controller.busy} hideFee={Boolean(task.repairRound)}/>{projectDraft.stale?<Alert type="warning" title="工单已更新，请关闭窗口重新派工"/>:null}</FormSection>:null}
      <FormSection className={action==='inspect'?'inspection-notes':undefined} title={scheduling ? "时间与备注" : action==='inspect'?'备注':"操作说明"}>
      {scheduling?<><Form.Item label="预计完工时间" required><Input aria-label="预计完工时间" type="datetime-local" value={action==='assign'?projectAssignment.dueAt:dueAt} onChange={e=>action==='assign'?projectAssignment.changeDueAt(e.target.value):setDueAt(e.target.value)}/></Form.Item><Checkbox checked={action==='assign'?projectAssignment.urgent:urgent} onChange={e=>action==='assign'?projectAssignment.changeUrgent(e.target.checked):setUrgent(e.target.checked)}>加急任务</Checkbox></>:null}
      {['submit','reassign-inspection'].includes(action)?<Form.Item label="指定检验人" required><Select aria-label="指定检验人" placeholder="选择服务顾问或管理员" value={inspectorId} onChange={setInspectorId} options={controller.people.inspectors.filter(p=>allowsInspectionParticipation(task,p)).map(p=>({value:p.id,label:personDisplayName(p,controller.people.inspectors)}))}/></Form.Item>:null}
      {action==='pause'?<Form.Item label="暂停原因"><Select aria-label="暂停原因" value={pauseReason} onChange={setPauseReason} options={['待配件','待客户确认','技术问题','其他'].map(value=>({value,label:value}))}/></Form.Item>:null}

      {(['reopen-repair','decline','cancel','reassign','reconcile','reassign-inspection'].includes(action)||(action==='record-hours'&&task.workHours!==undefined))?<Form.Item label={reopening?"返工原因":"原因 / 交接说明"} required={reopening}><Input.TextArea aria-label="原因或交接说明" value={reason} maxLength={2000} onChange={e=>setReason(e.target.value)} rows={3}/></Form.Item>:null}
      {action==='inspect'&&inspection.deferredItemIds.length>0?<Form.Item label="待定原因" required><Input.TextArea aria-label="待定原因" value={deferredReason} maxLength={2000} onChange={e=>setDeferredReason(e.target.value)} rows={3}/><Alert type="info" title="待定项目暂不施工，不计为通过；其余项目完成后可结束本轮维修。"/></Form.Item>:null}
      <Form.Item label={action==='submit'?'完工提报说明':action==='inspect'?(rejectedItemIds.length?'退回原因 / 备注':'备注（选填）'):'备注'} required={action==='inspect'&&rejectedItemIds.length>0}><Input.TextArea aria-label="备注" value={action==='assign'?projectAssignment.note:note} maxLength={2000} onChange={e=>action==='assign'?projectAssignment.changeNote(e.target.value):setNote(e.target.value)} rows={3}/></Form.Item>
      {action==='reconcile'?<Alert type="warning" title={historical?"仅核对历史人员，不重新接单、不补发通知、不补造完成时间。":"确认归属后重新发起接单，保留已有项目进度，不补录历史时间。"}/>:null}
      </FormSection>
    </Form>
  </FormDialog>;
}

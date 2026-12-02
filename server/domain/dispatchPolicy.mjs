import {allowsInspectionParticipation} from '../../shared/inspectionEligibility.mjs';
import {isPreGoLiveRepairOrder} from './dispatchGoLive.mjs';
import {photoWaiverActions,validatePhotoWaiverRequest,applyPhotoWaiver} from './repairPhotoWaiver.mjs';
import { applyPlannedResponsibilities } from './dispatchPlanItems.mjs';
import {validateInspectionDeferred} from './inspectionDeferred.mjs';
import {addReviewProjects} from './reviewAssignment.mjs';
import {prepareSettlementAssignment} from './settlementAssignment.mjs';
import {hasPendingInspection,allWorkersHaveItems,canStartRepairWithParts,declinedWorkOffers,canChangeProjectContractor} from '../../shared/repairProgress.mjs';
import {canEditDispatchTechnicians,requiredDispatchTechnicians} from '../../shared/dispatchTechniciansPolicy.mjs';
import { canEditDispatchDue } from '../../shared/dispatchDuePolicy.mjs';
import { hasInspectionRole, hasRole, hasAnyRole, inspectionRoles } from "../../shared/roles.mjs";
import {validatePartsIssue,issueParts,prepareParts} from './partsIssue.mjs';
import {applyIndividualAction} from './individualRepair.mjs';
import {resolveRepairResponsibilities,transferUnfinishedResponsibilities} from './repairResponsibilities.mjs';
import {validateProjectReassignment,reassignProjects,assertPersonalPartsHandover} from './projectReassignment.mjs';
import {validateRepairItemEdits,editRepairItems} from './repairItemEditing.mjs';
import { validatePartsRequirement,preserveHandledParts,beginPendingItems,assertPartsIssued,assertPartsReadyToStart } from './partsRequirement.mjs';
import { reopenRepairTask,validateReopenItems } from './repairRounds.mjs';
import { sendReview } from './repairReview.mjs';
import { HttpError } from '../http/HttpError.mjs';
export const DISPATCH_ROLES = [...inspectionRoles,'frontdesk','technician','warehouse','outsourcing'];
export const technicianIds = task => task.technicianIds ?? (task.technicianId ? [task.technicianId] : []);
export const canInspect = (task, actor) => actor?.active && hasInspectionRole(actor) && actor.shopId===task.shopId && allowsInspectionParticipation(task,actor);
function reconcileInspectionClaim(task, action, people) {
  if(['reassign','edit-repair-items','finish','submit-order'].includes(action)&&task.inspectorId&&hasPendingInspection(task)
    &&!canInspect(task,people.find(person=>person.id===task.inspectorId))) {
    delete task.inspectorId;delete task.inspectorName;delete task.inspectionClaimedAt;
  }
  return task;
}
const scheduling = ['manager','advisor'];
const fail = (message, status = 409) => { throw new HttpError(status, message); };
export function assertDispatchAccess(task, actor) {
  if (!actor?.active || !hasAnyRole(actor, DISPATCH_ROLES) || task.shopId !== actor.shopId) fail('无权访问该门店任务',403);
  if (hasAnyRole(actor, scheduling)) return;
  if (['草稿','待客户签字','待处理纸质委托书'].includes(task.orderStatus)) fail('客户尚未签字，无权访问该维修任务',403);
  if (hasRole(actor, 'frontdesk')) return;
  if (hasRole(actor, 'warehouse') && (task.partsRequirement || task.partsRequests?.length || task.hasPartsHistory)) return;
  if (task.executionMode!=='outsourced' && hasRole(actor, 'technician') && technicianIds(task).includes(actor.id)) return;
  fail('任务已改派或不属于当前员工',403);
}
export function validateDispatchRequest(input) {
  validatePhotoWaiverRequest(input||{});
  validatePartsIssue(input||{});
  validateReopenItems(input||{});
  validateRepairItemEdits(input||{});
  validateProjectReassignment(input||{});
  if(input?.itemAssignments!==undefined && input.action!=='assign') fail('项目预派工仅用于首次派工',400);
  validateInspectionDeferred(input||{});
  if(input?.projectExecutions!==undefined) {
    const groups=input.projectExecutions;
    if(!['assign','update'].includes(input.action)||!groups||typeof groups!=='object'||Array.isArray(groups)||!Object.keys(groups).length)
      fail('项目执行安排无效',400);
    for(const [mode,group] of Object.entries(groups)) {
      if(!['field','outsourced'].includes(mode)||!group||typeof group!=='object'||Array.isArray(group))
        fail('项目执行安排无效',400);
      validateExecution({...group,executionMode:mode});
    }
    if(input.action==='assign') {
      const modes=new Set(input.repairItems?.map(row=>row.executionMode));
      if(modes.has(undefined)||modes.size<2||Object.keys(groups).length!==[...modes].filter(mode=>mode!=='internal').length
        ||[...modes].some(mode=>mode!=='internal'&&!groups[mode]))fail('请填写各维修项目对应的执行安排',400);
    }
  }
  const actions = [...photoWaiverActions,'complete-outsourced','update-technicians','update-due','send-review','submit-review','edit-repair-items','edit-parts','issue-parts','confirm-parts','record-parts','reopen-repair','start-order','submit-order','claim-inspection','reassign-inspection','retry-inspection-notifications','retry-scheduler-notifications','record-hours','assign','reassign','reoffer','cancel','accept','decline','start','finish','pick','pause','resume','submit','inspect','update','remind','retry-notification','reconcile'];
  if (!input || !actions.includes(input.action) || !Number.isInteger(input.expectedVersion) || input.expectedVersion < 0 || typeof input.requestId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(input.requestId)) fail('操作参数无效：需要版本号及唯一请求编号',400);
  for (const key of ['note','reason','pauseReason','technicianId','inspectorId','notificationId','notificationJobId']) {
    if (input[key] !== undefined && (typeof input[key] !== 'string' || input[key].length > 2000)) fail('文本参数无效',400);
  }
  if (input.technicianIds !== undefined && (!Array.isArray(input.technicianIds) || input.technicianIds.length>100 || input.technicianIds.some(id=>typeof id!=='string' || !id || id.length>200) || new Set(input.technicianIds).size!==input.technicianIds.length)) fail('维修员工名单无效',400);
  if(input.workHours!==undefined && (typeof input.workHours!=='number' || !Number.isFinite(input.workHours) || input.workHours<=0 || input.workHours>10000 || Math.abs(input.workHours*100-Math.round(input.workHours*100))>0.000001)) fail('工时须大于 0 且不超过 10000 小时，最多两位小数',400);
  if(input.workHours!==undefined && !['inspect','record-hours'].includes(input.action)) fail('请在检验完成时填写工时',400);
  if(input.partsRequirement!==undefined) {if(!['accept','record-parts','edit-parts'].includes(input.action)) fail('配件需求请通过登记入口修改',400);validatePartsRequirement(input.partsRequirement);}
  if(input.partsOwnerId!==undefined&&(typeof input.partsOwnerId!=='string'||!input.partsOwnerId||input.partsOwnerId.length>200||!['accept','record-parts','edit-parts','confirm-parts','issue-parts'].includes(input.action)))fail('领料申请人无效',400);
  validateExecution(input);
  if (input.urgent !== undefined && typeof input.urgent !== 'boolean') fail('加急参数无效',400);
  if (input.itemId !== undefined && !Number.isSafeInteger(input.itemId)) fail('维修项目编号无效',400);
  if (input.rejectedItemIds !== undefined && (!Array.isArray(input.rejectedItemIds) || input.rejectedItemIds.some(id=>!Number.isSafeInteger(id)) || new Set(input.rejectedItemIds).size !== input.rejectedItemIds.length)) fail('退回项目无效',400);
  if(input.reviewTechnicianIds!==undefined&&(input.action!=='send-review'||!Array.isArray(input.reviewTechnicianIds)||!input.reviewTechnicianIds.length||input.reviewTechnicianIds.length>100||input.reviewTechnicianIds.some(id=>typeof id!=='string'||!id||id.length>200)||new Set(input.reviewTechnicianIds).size!==input.reviewTechnicianIds.length))fail('回审维修工无效',400);
  if (input.dueAt !== undefined && (typeof input.dueAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(input.dueAt) || !Number.isFinite(Date.parse(input.dueAt)))) fail('预计完工时间必须包含时区',400);
  if (input.action === 'update-due') {
    if (!input.dueAt) fail('请填写预计完工时间',400);
    if (Object.keys(input).some(key => !['action','expectedVersion','requestId','dueAt'].includes(key))) fail('此操作仅可修改预计完工时间',400);
    const calendar = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.exec(input.dueAt);
    if (!calendar || new Date(`${calendar[1]}T00:00:00Z`).toISOString().slice(0,10)!==calendar[1] || +calendar[2]>23 || +calendar[3]>59 || +(calendar[4] || 0)>59) fail('预计完工时间无效',400);
  }
  if(input.action==='update-technicians') {
    if(!input.technicianIds?.length) fail('请至少保留一名维修员工',400);
    if(Object.keys(input).some(key=>!['action','expectedVersion','requestId','technicianIds'].includes(key))) fail('此操作仅可修改维修员工名单',400);
  }
  return input;
}
export function applyDispatchAction(task, input, actor, people, now = new Date().toISOString(), recipientScope, {personalEditing=false,sharedPartsRequirement,allowLatePartsIssue=false}={}) {
  validateDispatchRequest(input);
  assertDispatchAccess(task,actor);
  if (['草稿','待客户签字','待处理纸质委托书'].includes(task.orderStatus) || ['草稿','待客户签字','待处理纸质委托书'].includes(task.stage)) fail('客户签字后才能执行派工操作');
  if (task.version !== input.expectedVersion) fail('任务已更新，请刷新后重试');
  if(task.needsReview&&!['reconcile','remind','retry-notification','retry-scheduler-notifications'].includes(input.action))fail('历史任务需要管理员先核对归属和进度');
  if(photoWaiverActions.includes(input.action))return applyPhotoWaiver(task,input,actor,people,now);
  if(input.action==='update-technicians') {
    if(!canEditDispatchTechnicians(task,actor)) fail('仅本店服务顾问或管理员可修改待结算工单的维修员工',403);
    const required=requiredDispatchTechnicians(task);
    const missing=required.filter(id=>!input.technicianIds.includes(id));
    if(missing.length) fail('不能移除已分配维修项目或已有完工提检记录的员工');
    const retained=new Set([...technicianIds(task),...required]);
    for(const id of input.technicianIds) {
      if(!retained.has(id)&&!people.some(person=>person.id===id&&person.active&&person.shopId===task.shopId&&hasRole(person,'technician'))) fail('新增员工须为本店有效维修工',400);
    }
    const names=input.technicianIds.map(id=>people.find(person=>person.id===id)?.name
      || task.items.find(item=>item.responsibleId===id)?.responsibleName || id);
    return {...structuredClone(task),technicianIds:[...input.technicianIds],technicianId:input.technicianIds[0],technicianName:names.join('、'),version:task.version+1};
  }
  if(task.executionMode==='outsourced'&&['submit','submit-order','submit-review','send-review','claim-inspection','reassign-inspection','inspect','retry-inspection-notifications'].includes(input.action)) fail('外包无需提检，请由内部人员登记外包完工');
  if(input.action==='send-review') return sendReview(task,actor,canInspect,people,input.reviewTechnicianIds,input.requestId);
  if(task.executionMode!=='outsourced'&&task.stage==='回审'&&input.action==='edit-repair-items'&&hasAnyRole(actor,scheduling)
    &&input.repairItems?.some(row=>row.id===undefined)&&task.items.every(item=>input.repairItems.some(row=>row.id===item.id)))
    return addReviewProjects(task,input,actor,people,now,canInspect);
  if(task.executionMode!=='outsourced'&&(input.action==='submit-review' || task.stage==='回审'&&['edit-repair-items','start-order'].includes(input.action))) {
    if(task.stage!=='回审') fail('仅回审任务可提交回审');
    if(!technicianIds(task).includes(actor.id)||!hasRole(actor,'technician')) fail('仅当前维修工可编辑或提交回审',403);
    if(task.reviewTechnicianIds&&!task.reviewTechnicianIds.includes(actor.id)) fail('本人项目不在本次回审范围内',403);
    // Review edits stay scoped to the worker even when they also hold scheduling roles.
    const next=applyDispatchAction({...task,stage:'维修中'},{...input,action:input.action==='submit-review'?'submit-order':input.action},actor,people,now,recipientScope,{personalEditing:true,sharedPartsRequirement});
    if(input.action!=='submit-review'||next.stage!=='待检验') next.stage='回审';
    else delete next.reviewTechnicianIds;
    return next;
  }
  if(input.preparationGroups){
    // Each transition works on a clone. Persist only after every group succeeds.
    let prepared=task;
    for(const group of input.preparationGroups)prepared=applyDispatchAction(prepared,{...input,preparationGroups:undefined,partsOwnerId:group.partsOwnerId,partsPreparation:group.items,expectedVersion:prepared.version},actor,people,now,recipientScope,{personalEditing,sharedPartsRequirement});
    return {...prepared,version:task.version+1};
  }
  if(task.executionMode==='outsourced'&&['accept','record-parts'].includes(input.action)&&input.partsOwnerId!==undefined)fail('外包配件须由派工人按整单申请',400);
  if(task.projectExecutions?.outsourced) {
    const external=task.items.filter(item=>item.executionMode==='outsourced');
    const externalItem=external.some(item=>item.id===input.itemId);
    const externalOpen=external.some(item=>item.status!=='已完工');
    const externalParts=!input.partsOwnerId&&(input.action==='record-parts'
      ? actor.id===task.assignedBy&&hasAnyRole(actor,scheduling)
      : ['edit-parts','confirm-parts','issue-parts'].includes(input.action)&&Boolean(task.partsRequirement));
    if(input.action==='start'&&externalItem||input.action==='complete-outsourced'||externalParts) {
      if(!externalOpen&&['complete-outsourced','record-parts'].includes(input.action))fail('没有待处理的外包项目');
      const externalStage=['待接单','待开工','维修中'].includes(task.stage)
        ? external.some(item=>item.startAt)?'维修中':'待开工' : task.stage;
      const scoped={...task,...task.projectExecutions.outsourced,executionMode:'outsourced',projectExecutions:undefined,items:external,
        technicianIds:[],technicianId:undefined,partsRequests:undefined,acceptedAt:task.assignedAt,stage:externalStage};
      const updated=applyDispatchAction(scoped,input,actor,people,now,undefined,{allowLatePartsIssue:true});
      const next={...structuredClone(task),version:updated.version,partsRequirement:updated.partsRequirement,firstStartedAt:updated.firstStartedAt,participantIds:updated.participantIds,
        items:task.items.map(item=>updated.items.find(externalItem=>externalItem.id===item.id)||item)};
      if(input.action==='complete-outsourced'&&next.items.every(item=>item.status==='已完工')&&allWorkersHaveItems(next)) {
        Object.assign(next,{stage:'维修完成',completedAt:now,completedBy:actor.id,rework:false});
      } else if(!['暂停','回审','维修完成'].includes(task.stage)) {
        if(next.items.every(item=>['已完工','待检验'].includes(item.status)))next.stage='待检验';
        else if(next.items.some(item=>['维修中','已完工','待检验'].includes(item.status)))next.stage='维修中';
        else if(input.action==='record-parts')next.stage='待开工';
      }
      return next;
    }
    if(input.action==='finish'&&externalItem)fail('请使用登记外包完工入口');
    if(input.action==='submit')fail('请通过提交本人完工入口操作');
  }
  const individual=applyIndividualAction(task,input,actor,people,now,(...args)=>applyDispatchAction(...args,{personalEditing,sharedPartsRequirement:task.projectExecutions?.outsourced?undefined:task.partsRequirement,allowLatePartsIssue:Boolean(task.projectExecutions?.outsourced)}),{personalEditing});
  if(individual)return reconcileInspectionClaim(individual,input.action,people);
  let next = structuredClone(task);
  if(input.action==='reopen-repair') next=reopenRepairTask(task,input,actor,now);
  const action = input.action;
  if(task.projectExecutions?.outsourced&&['accept','decline','start','start-order','finish','pick','pause','resume','submit-order'].includes(action))
    fail('请从本人维修项目或外包项目入口操作',403);
  if(hasRole(actor, 'warehouse') && !hasAnyRole(actor, ['manager','advisor','technician']) && !(task.executionMode==='outsourced'&&actor.outsourcingRoleMember&&technicianIds(task).includes(actor.id)) && !['edit-parts','confirm-parts','issue-parts'].includes(action)) fail('仓管仅可整理需求、备料或确认出库',403);
  if((task.repairRound||action==='reopen-repair') && input.agreedFee!=null) fail('返工仅处理维修，不新增约定费用',400);
  const requireSchedule = () => { if(!hasAnyRole(actor, scheduling)) fail('仅服务顾问或管理员可调度任务',403); };
  const requireOwner = () => { if(!(task.executionMode==='outsourced' ? hasAnyRole(actor, scheduling) : technicianIds(task).includes(actor.id) && hasRole(actor,'technician'))) fail('仅当前维修工或外包内部经办人可执行此操作',403); };
  const requirePartsApplicant = () => { if(task.executionMode==='outsourced') {if(actor.id!==task.assignedBy) fail('外包配件仅限本单派工人申请',403);} else requireOwner(); };
  const stage = (...stages) => { if (!stages.includes(task.stage)) fail(`当前${task.stage}不能执行该操作`); };
  const reason = () => { if (!input.reason?.trim()) fail('请填写原因或交接说明',400); };
  const person = (id, roles) => { const found = people.find(u=>u.id===id && u.active && u.shopId===task.shopId && hasAnyRole(u, roles)); if(!found) fail('人员不存在、已停用或不属于本店',400); return found; };
  const item = () => { const found = next.items.find(i=>i.id===input.itemId); if(!found) fail('维修项目不存在',404); return found; };
  if (task.stage==='待检验' && task.items.some(i=>!['待检验','已完工'].includes(i.status))) fail('任务与项目进度不一致，请联系管理员');
  if (task.needsReview && !['reconcile','remind','retry-notification','retry-scheduler-notifications'].includes(action)) fail('历史任务需要管理员先核对归属和进度');
  if(action==='reassign'&&input.reassignItemIds!==undefined) {
    requireSchedule();stage('待接单','待开工','维修中','暂停');reason();
    reassignProjects(next,input,people);
    // An accepted team task keeps its progress; new members join that repair team.
    if(input.note!==undefined)next.note=input.note;
  } else if (['assign','reassign','reconcile','reopen-repair'].includes(action)) {
    if(action==='reopen-repair') {if(!hasAnyRole(actor, scheduling)) fail('仅服务顾问或管理员可发起返工',403);}
    else requireSchedule();
    if(action==='reconcile') { if(!hasRole(actor, 'manager') || !task.needsReview) fail('仅管理员可核对历史任务',403); reason(); }
    else if(action==='assign') stage('待派工'); else if(action==='reopen-repair') stage('维修完成'); else { stage('待接单','待开工','维修中','暂停'); reason(); }
    const projectExecutions=input.projectExecutions&&Object.fromEntries(Object.entries(input.projectExecutions).map(([mode,group])=>[
      mode,executionDetails({...group,contractor:group.contractor?.trim(),executionMode:mode})
    ]));
    if(action==='reassign'&&task.projectExecutions&&!input.reassignItemIds)fail('混合派工请按项目调整负责人');
    if(task.repairRound&&projectExecutions?.outsourced?.agreedFee!=null)fail('返工仅处理维修，不新增约定费用',400);
    const mode=projectExecutions?'internal':input.executionMode ?? task.executionMode ?? 'internal';
    const ids=mode==='outsourced'?[]:(input.technicianIds ?? (input.technicianId?[input.technicianId]:[]));
    if(mode!=='outsourced' && !ids.length) fail('请选择维修员工',400);
    if(mode==='outsourced') {
      if(!input.contractor?.trim()) fail('请填写承包方姓名',400);
      input={...input,contractor:input.contractor.trim(),contractorId:undefined};
    }
    const workers=ids.map(id=>person(id,['technician']));
    const worker={id:workers[0]?.id,name:workers.map(p=>p.name).join('、') || input.contractor || task.contractor};
    const execution=executionDetails({...next,...input,executionMode:mode});
    if(action==='reassign' && mode===(task.executionMode||'internal') && [...ids].sort().join() === [...technicianIds(task)].sort().join() && (mode!=='outsourced' || execution.contractor===task.contractor && execution.outsourcingMode===task.outsourcingMode)) fail('改派请选择其他维修员工或承包方');
    if(action==='reassign') {
      next.participantIds=[...new Set([...(task.participantIds||[]),...task.items.flatMap(i=>[i.startedBy,i.finishedBy,...(['待检验','已完工'].includes(i.status)?[i.responsibleId]:[])]).filter(Boolean)])];
    }
    Object.assign(next,execution,{technicianIds:ids});
    if(action==='assign') {
      // A pending assignment can still carry a cancelled mixed assignment's materials.
      if(task.projectExecutions?.outsourced)delete next.partsRequirement;
      next.projectExecutions=projectExecutions;
    }
    delete next.workerOffers;
    if(action==='reassign') {
      transferUnfinishedResponsibilities(next);
      // A new offer resets pauses from the previous team's acceptance.
      delete next.workerPauses;
    }
    if(action==='reconcile' && task.stage==='维修完成') {
      Object.assign(next,{technicianId:worker.id,technicianName:worker.name,needsReview:false,version:task.version+1});
      resolveRepairResponsibilities(next,people);
      return next;
    }
    if (!input.dueAt) fail('请填写预计完工时间',400);
    Object.assign(next,{ technicianId:worker.id, technicianName:worker.name, assignedBy:actor.id, assignedAt:now, acceptedAt:mode==='outsourced'?now:undefined, inspectorId:undefined, inspectorName:undefined, stage:mode==='outsourced'?'待开工':'待接单', feedback:undefined, pausedAt:undefined,pauseReason:undefined,pauseNote:undefined, needsReview:false, dueAt:new Date(input.dueAt).toISOString(), urgent:input.urgent ?? task.urgent ?? false, note:input.note ?? task.note ?? '' });
    if(input.itemAssignments!==undefined) {
      if(mode!=='internal' || input.repairItems!==undefined) fail('直接派工仅支持店内维修且不可同时修改项目',400);
      next.items=applyPlannedResponsibilities(next.items,input.itemAssignments);
      resolveRepairResponsibilities(next,people,{required:true});
    }
    next.items.forEach(i=> { if(['待派工','待领料'].includes(i.status)) i.status='待开工'; });
    if(input.repairItems!==undefined) {
      editRepairItems(next,input.repairItems,actor,now,{startNewItems:false,allowRemoval:true});
      if(projectExecutions) {
        next.items.forEach((item,index)=>{
          item.executionMode=input.repairItems[index].executionMode;
          if(item.executionMode==='outsourced') {
            delete item.responsibleId;delete item.responsibleName;
          }
        });
        if(projectExecutions.outsourced)next.workerOffers=Object.fromEntries(workers.map(worker=>[worker.id,{status:'pending',name:worker.name,at:now}]));
      } else if(task.projectExecutions) {
        for(const item of next.items)delete item.executionMode;
      }
      resolveRepairResponsibilities(next,people,{required:true});
      if(projectExecutions&&!allWorkersHaveItems(next))fail('每位维修员工至少需要一个店内或外修项目',400);
    }
  } else if(action==='cancel') {
    requireSchedule(); stage('待接单','待开工'); reason();
    const externalParts=task.projectExecutions?.outsourced&&task.partsRequirement;
    if(externalParts&&!externalParts.issuedAt&&(externalParts.preparedAt||externalParts.items.some(item=>item.preparedAt||item.issuedAt)))
      fail('外包配件已开始备料或出库，请先处理该申请再撤销派工');
    if(task.firstStartedAt || task.startHistoryUnknown || task.items.some(i=>i.startAt || ['维修中','待检验','已完工'].includes(i.status))) fail('已开工任务只能改派，不能撤销');
    Object.assign(next,{stage:'待派工',technicianIds:[],technicianId:undefined,technicianName:undefined,acceptedAt:undefined,assignedBy:undefined,assignedAt:undefined,feedback:undefined,workerOffers:undefined});
    if(task.projectExecutions?.outsourced)delete next.partsRequirement;
    next.items.forEach(i=>i.status='待派工');
  } else if(action==='reoffer') {
    requireSchedule();
    const declined=declinedWorkOffers(task);
    if(declined.length&&!task.feedback) {
      stage('待接单','待开工','维修中','回审','暂停');
      for(const [id,offer] of declined) {
        person(id,['technician']);
        next.workerOffers[id]={status:'pending',name:offer.name,at:now};
      }
    } else {
      stage('待接单');
      if(task.executionMode==='outsourced') Object.assign(next,{stage:'待开工',acceptedAt:now});
      else technicianIds(task).forEach(id=>person(id,['technician']));
      next.feedback=undefined;next.workerOffers=undefined;next.assignedBy=actor.id;next.assignedAt=now;
    }
  } else if(action==='accept' || action==='decline') {
    if(task.executionMode==='outsourced') requirePartsApplicant();
    requireOwner(); stage('待接单');
    if(task.feedback) fail('已反馈无法接单，请等待服务顾问处理');
    if(action==='decline') { reason(); next.feedback=input.reason.trim(); }
    else {
      // Reassignment changes the handler, not the material handover.
      const parts=task.partsRequirement||validatePartsRequirement(input.partsRequirement);
      if(!task.partsRequirement)next.partsRequirement={...parts,applicantId:actor.id,applicantName:actor.name,recordedBy:actor.id,recordedName:actor.name,recordedAt:now,revision:task.version+1,batch:1};
      next.acceptedAt=now;
      next.stage='待开工';
      beginPendingItems(next,actor,now,sharedPartsRequirement);
    }
  } else if(action==='record-parts'||action==='edit-parts') {
    if(action==='edit-parts') {
      if(!hasRole(actor, 'warehouse'))fail('仅仓管可整理配件需求',403);
      if(!task.acceptedAt)fail('请等待维修工接单后再整理需求');
      if(task.partsRequirement?.issuedAt||task.partsRequirement?.preparedAt)fail('已完成配件不可修改，请由维修工追加申请');
      if(input.partsRequirement?.mode==='photo')fail('请将配件整理为明细，或选择无需配件',400);
    } else requirePartsApplicant();
    stage('待开工','维修中','暂停','回审');
    if(action==='edit-parts'&&task.partsRequirement?.items?.some(i=>i.issuedAt||i.preparedAt)&&!task.partsRequirement.issuedAt&&!task.partsRequirement.preparedAt)fail('本批已部分处理，不能修改申请，请先完成剩余备料');
    next.partsRequirement={...validatePartsRequirement(input.partsRequirement),applicantId:action==='edit-parts'?(task.partsRequirement?.applicantId||task.partsRequirement?.ownerId||task.partsRequirement?.recordedBy):actor.id,applicantName:action==='edit-parts'?(task.partsRequirement?.applicantName||task.partsRequirement?.ownerName||task.partsRequirement?.recordedName):actor.name,recordedBy:actor.id,recordedName:actor.name,recordedAt:now,revision:task.version+1};
    if(action==='edit-parts') {
      if(input.partsRequirement.referencePhotoIds===undefined&&next.partsRequirement.mode!=='none'&&task.partsRequirement?.referencePhotoIds?.length)next.partsRequirement.referencePhotoIds=[...task.partsRequirement.referencePhotoIds];
      const sourcePhotoIds=task.partsRequirement?.mode==='photo'?task.partsRequirement.photoIds:task.partsRequirement?.sourcePhotoIds;
      if(sourcePhotoIds?.length)next.partsRequirement.sourcePhotoIds=[...sourcePhotoIds];
    }
    if(action==='record-parts'&&!task.partsRequirement?.preparedAt&&!task.partsRequirement?.issuedAt&&task.partsRequirement?.items?.some(item=>item.preparedAt||item.issuedAt)) {
      preserveHandledParts(task.partsRequirement,next.partsRequirement);
      const latestHandled=next.partsRequirement.items.filter(item=>item.preparedAt||item.issuedAt).reduce((a,b)=>(a.preparedAt||a.issuedAt)>(b.preparedAt||b.issuedAt)?a:b);
      next.partsRequirement=prepareParts(next,{partsPreparation:[]},{id:latestHandled.preparedBy||latestHandled.issuedBy,name:latestHandled.preparedName||latestHandled.issuedName},people,latestHandled.preparedAt||latestHandled.issuedAt,recipientScope);
      // Removing the remaining pending lines must not leave the repair waiting forever.
      if(next.partsRequirement.items.every(item=>item.issuedAt)) {
        const latest=next.partsRequirement.items.reduce((a,b)=>a.issuedAt>b.issuedAt?a:b);
        Object.assign(next.partsRequirement,{issuedAt:latest.issuedAt,issuedBy:latest.issuedBy,issuedName:latest.issuedName});
      }
    }
    const partsActor=action==='edit-parts'?{id:task.executionMode==='outsourced'?task.assignedBy:task.technicianId||technicianIds(task)[0]}:actor;
    // After issue, this is a new batch. Previous issued quantities remain in audit events.
    next.partsRequirement.batch=(task.partsRequirement?.batch||1)+(task.partsRequirement?.issuedAt||task.partsRequirement?.preparedAt?1:0);
    if(task.stage==='待开工') beginPendingItems(next,partsActor,now,sharedPartsRequirement);
    if(task.stage==='暂停' && task.resumeStage==='待开工') {
      beginPendingItems(next,partsActor,now,sharedPartsRequirement);if(next.stage==='维修中')next.resumeStage='维修中';next.stage='暂停';
    }
  } else if(action==='confirm-parts' || action==='issue-parts') {
    if(!hasRole(actor, 'warehouse')) fail('仅仓管可备料或确认出库',403);
    const lateIssue=allowLatePartsIssue&&action==='issue-parts'&&task.partsRequirement?.preparedAt;
    stage('待开工','维修中','暂停','回审',...(lateIssue?['待检验','维修完成']:[]));
    if(!task.acceptedAt) fail('请等待维修工接单并确认配件需求');
    if(!task.partsRequirement || task.partsRequirement.mode==='none') fail('没有待处理的配件申请');
    if(task.partsRequirement.issuedAt) fail('该批配件已出库，请勿重复操作');
    if(action==='confirm-parts') {
      if(task.partsRequirement.preparedAt) fail('该批配件已备料完成，请勿重复操作');
      if(input.partsPreparation)next.partsRequirement=prepareParts(task,input,actor,people,now,recipientScope);
      else Object.assign(next.partsRequirement,{preparedBy:actor.id,preparedName:actor.name,preparedAt:now});
      if(['待开工','维修中'].includes(task.stage)||task.stage==='暂停'&&['待开工','维修中'].includes(task.resumeStage)) {
        beginPendingItems(next,{id:task.executionMode==='outsourced'?task.assignedBy:task.technicianId||technicianIds(task)[0]},now,sharedPartsRequirement);
        if(task.stage==='暂停'){if(next.stage==='维修中')next.resumeStage='维修中';next.stage='暂停';}
      }
    } else {
      next.partsRequirement=issueParts(task,input,actor,people,now,recipientScope);
      if(['待开工','维修中'].includes(task.stage)||task.stage==='暂停'&&['待开工','维修中'].includes(task.resumeStage)) {
        const repairActor={id:task.executionMode==='outsourced'?task.assignedBy:task.technicianId || technicianIds(task)[0]};
        beginPendingItems(next,repairActor,now,sharedPartsRequirement);
        if(task.stage==='暂停') {if(next.stage==='维修中')next.resumeStage='维修中';next.stage='暂停';}
      }
      if(next.partsRequirement.issuedAt)next.items.forEach(i=>{if(i.status!=='已完工'&&next.partsRequirement.recipientIds.includes(i.responsibleId||task.technicianId)) i.pickedAt ||= now;});
    }
  } else if(action==='complete-outsourced') {
    requireSchedule();
    if(task.executionMode!=='outsourced') fail('仅外包任务可直接登记完工',400);
    stage('待开工','维修中','待检验','回审');
    assertPartsIssued(task);
    if(!next.items.length) fail('没有维修项目');
    if(next.items.some(i=>typeof i.name!=='string'||!i.name.trim()||i.name.length>100)) fail('请填写维修项目名称，每项最多 100 字',400);
    if(next.items.some(i=>!['维修中','待检验','已完工'].includes(i.status))) fail('全部维修项目开工后才能登记外包完工');
    for(const current of next.items) {
      if(current.status==='已完工') continue;
      current.status='已完工';current.finishAt ||= now;current.finishedBy ||= actor.id;
    }
    Object.assign(next,{stage:'维修完成',completedAt:now,completedBy:actor.id,rework:false,submissionNote:input.note||'',inspectorId:undefined,inspectorName:undefined,inspectionClaimedAt:undefined});
  } else if(action==='start-order') {
    requireOwner(); stage(...(task.executionMode==='outsourced'?['待开工','维修中','回审']:['待开工','维修中']));assertPartsReadyToStart(task,actor.id,sharedPartsRequirement);
    const pending=next.items.filter(i=>['待开工','待派工','待领料'].includes(i.status));
    if(!pending.length) fail('没有需要开工的维修项目');
    pending.forEach(i=>{i.status='维修中';i.startAt=now;i.startedBy=actor.id;i.finishAt=undefined;});
    next.firstStartedAt ||= now; next.stage='维修中';
    next.participantIds=[...new Set([...(task.participantIds||[]),actor.id])];
  } else if(action==='edit-repair-items') {
    const scheduler=!personalEditing&&hasAnyRole(actor, scheduling);
    if(scheduler) {stage('待派工','待接单','待开工','维修中','暂停','维修完成');prepareSettlementAssignment(next,input);}
    else {requireOwner();stage('待开工','维修中','暂停');}
    if(scheduler&&task.stage==='待派工')transferUnfinishedResponsibilities(next);
    editRepairItems(next,input.repairItems,actor,now,{startNewItems:!scheduler&&canStartRepairWithParts(task,actor.id,sharedPartsRequirement),allowRemoval:scheduler});
    if(scheduler&&next.projectExecutions?.outsourced&&!next.items.some(item=>item.executionMode==='outsourced')) {
      if(next.partsRequirement&&next.partsRequirement.mode!=='none'&&!next.partsRequirement.issuedAt)
        fail('外包仍有未出库的配件申请，请先处理该申请再删除最后一个外包项目');
      delete next.projectExecutions.outsourced;
      if(!Object.keys(next.projectExecutions).length)delete next.projectExecutions;
      delete next.partsRequirement;
    }
    if(scheduler&&task.stage==='待派工'&&next.items.some(i=>i.responsibleId)) fail('请在指派维修工时分配项目负责人',400);
    if(scheduler&&task.stage!=='待派工'&&task.executionMode!=='outsourced') {
      for(const item of task.items) {
        const edited=next.items.find(i=>i.id===item.id);
        if(item.startAt&&edited?.responsibleId!==item.responsibleId)
          next.participantIds=[...new Set([...(next.participantIds||[]),item.responsibleId,item.startedBy,item.finishedBy].filter(Boolean))];
      }
      const fallback=task.stage==='维修完成'?next.items.map(item=>item.responsibleId).filter(Boolean):technicianIds(task).filter(id=>!task.items.some(i=>i.responsibleId===id)||next.items.some(i=>i.responsibleId===id));
      next.technicianIds=[...new Set([...fallback,...next.items.filter(i=>!['待检验','已完工'].includes(i.status)).map(i=>i.responsibleId).filter(Boolean)])];
      next.technicianId=next.technicianIds[0];
      next.technicianName=next.technicianIds.map(id=>people.find(p=>p.id===id)?.name||next.items.find(i=>i.responsibleId===id)?.responsibleName||id).join('、');
    }
    if(scheduler&&next.projectExecutions?.field&&!next.items.some(item=>item.executionMode==='field')) {
      delete next.projectExecutions.field;
      if(!Object.keys(next.projectExecutions).length)delete next.projectExecutions;
    }
    resolveRepairResponsibilities(next,people,{required:scheduler&&task.stage!=='待派工',rejectInvalid:true});
    // Cancelling the last unfinished addition leaves only previously inspected
    // work. There is no new inspection to submit, so do not strand the order.
    if(scheduler&&task.executionMode!=='outsourced'&&task.items.some(item=>!next.items.some(row=>row.id===item.id))
      &&next.items.length&&next.items.every(item=>item.status==='已完工')&&allWorkersHaveItems(next)) {
      Object.assign(next,{stage:'维修完成',completedAt:now,completedBy:next.technicianId,rework:false});
    }
    if(scheduler&&task.stage!=='待派工'&&next.projectExecutions?.outsourced
      &&next.items.every(item=>item.executionMode==='outsourced')) {
      const unissued=next.partsRequests?.find(parts=>parts.mode!=='none'&&!parts.issuedAt);
      if(unissued)fail(`${unissued.ownerName||'维修工'}仍有未出库的配件申请，请先处理该申请再删除最后一个员工项目`);
      Object.assign(next,executionDetails({...next.projectExecutions.outsourced,executionMode:'outsourced'}),{
        technicianIds:[],technicianId:undefined,technicianName:next.projectExecutions.outsourced.contractor,
        acceptedAt:next.assignedAt
      });
      delete next.projectExecutions;
      for(const key of ['workerOffers','workerPauses','partsRequests','feedback','pausedAt','pauseReason','pauseNote','resumeStage'])delete next[key];
      for(const item of next.items)delete item.executionMode;
      if(next.stage!=='维修完成')next.stage=next.items.some(item=>item.startAt||item.status==='维修中')?'维修中':'待开工';
    }
  } else if(action==='submit-order') {
    requireOwner(); stage('维修中');
    assertPartsIssued(task);
    if(input.repairItems!==undefined)editRepairItems(next,input.repairItems,actor,now);
    resolveRepairResponsibilities(next,people,{required:true});
    if(!next.items.length) fail('没有维修项目');
    const unstarted=next.items.filter(i=>['待开工','待派工','待领料'].includes(i.status));
    if(unstarted.length) fail(task.rework?`退回项目尚未开工：${unstarted.map(i=>i.name).join('、')}，请先点击开始返工`:'全部维修项目开工后才能提交完工');
    if(next.items.some(i=>!['维修中','待检验','已完工'].includes(i.status))) fail('维修项目状态异常');
    if(next.items.some(i=>i.status==='维修中'&&(typeof i.name!=='string'||!i.name.trim()))) fail('请填写维修项目名称',400);
    if(next.items.some(i=>i.status==='维修中'&&i.name.length>100)) fail('维修项目名称不能超过 100 个字符',400);
    next.items.filter(i=>i.status==='维修中').forEach(i=>{i.status='待检验';i.finishAt=now;i.finishedBy=actor.id;});
    next.participantIds=[...new Set([...(task.participantIds||[]),actor.id])];
    Object.assign(next,{stage:'待检验',submittedAt:now,submissionNote:input.note||''});
  } else if(action==='claim-inspection' || action==='reassign-inspection') {
    if(!hasPendingInspection(task))fail('当前没有待检验项目');
    let inspector=actor;
    if(action==='reassign-inspection') {if(!hasInspectionRole(actor)) fail('无权重新分配检验',403);reason();inspector=person(input.inspectorId,inspectionRoles);}
    else if(task.inspectorId) fail('任务已被领取，请刷新');
    if(!canInspect(task,inspector)) fail('不能自检，或没有当前任务检验权限',403);
    Object.assign(next,{inspectorId:inspector.id,inspectorName:inspector.name,inspectionClaimedAt:now});
  } else if(action==='retry-scheduler-notifications') {
    requireSchedule();
  } else if(action==='retry-inspection-notifications') {
    if(!hasAnyRole(actor, scheduling)||hasRole(actor,'frontdesk')) fail('无权重试检验通知',403);
    if(!hasPendingInspection(task))fail('当前没有待检验项目');
  } else if(['start','finish','pick'].includes(action)) {
    requireOwner(); stage('待开工','维修中');
    if(action==='start')assertPartsReadyToStart(task,actor.id,sharedPartsRequirement);else assertPartsIssued(task);
    const current=item();
    if(action==='start') { if(!['待开工','待派工','待领料'].includes(current.status)) fail('该项目不能开工'); current.status='维修中'; current.startAt ||= now; current.startedBy=actor.id; next.participantIds=[...new Set([...(task.participantIds||[]),actor.id])]; next.firstStartedAt ||= now; next.stage='维修中'; }
    if(action==='finish') { resolveRepairResponsibilities(next,people,{required:true});if(current.status!=='维修中') fail('请先开工'); if(typeof current.name!=='string'||!current.name.trim()) fail('请填写维修项目名称',400); if(current.name.length>100) fail('维修项目名称不能超过 100 个字符',400); current.status=task.executionMode==='outsourced'?'已完工':'待检验'; current.finishAt=now; current.finishedBy=actor.id; next.participantIds=[...new Set([...(task.participantIds||[]),actor.id])]; }
    if(action==='pick') { if(current.pickedAt) fail('已确认领料'); current.pickedAt=now; }
  } else if(action==='pause') {
    requireOwner(); stage('待开工','维修中');
    if(!['待配件','待客户确认','技术问题','其他'].includes(input.pauseReason)) fail('请选择暂停原因',400);
    if(input.pauseReason==='其他' && !input.note?.trim()) fail('请说明暂停原因',400);
    next.resumeStage=task.stage; next.stage='暂停'; next.pauseReason=input.pauseReason; next.pauseNote=input.note || ''; next.pausedAt=now;
  } else if(action==='resume') {
    requireOwner(); stage('暂停'); next.stage=task.resumeStage || '维修中'; next.pausedAt=undefined; next.pauseReason=undefined; next.pauseNote=undefined;
  } else if(action==='submit') {
    requireOwner(); if((task.technicianIds||[]).length>1)fail('请分别提交本人项目完工'); stage('维修中');assertPartsIssued(task);resolveRepairResponsibilities(next,people,{required:true});
    if(!next.items.length || next.items.some(i=>!['待检验','已完工'].includes(i.status))) fail('全部维修项目完成后才能提报');
    if(hasPendingInspection(task)&&task.inspectorId&&input.inspectorId!==task.inspectorId) fail('检验任务已被领取，请由检验人交接后再提交');
    const inspector=person(input.inspectorId,inspectionRoles);
    if(!canInspect(next,inspector)) fail('不能选择维修工本人检验',403);
    next.inspectorId=inspector.id; next.inspectorName=inspector.name; next.stage='待检验'; next.submittedAt=now; next.submissionNote=input.note || '';
  } else if(action==='inspect') {
    if(!hasPendingInspection(task))fail('当前没有待检验项目');
    if(!canInspect(next,actor) || (!hasRole(actor, 'manager')&&task.inspectorId!==actor.id)) fail('不能自检，或没有当前任务检验权限',403);
    const rejected=input.rejectedItemIds || [],deferred=input.deferredItemIds||[];
    validateInspectionDeferred(input);
    if(deferred.some(id=>!task.items.some(item=>item.id===id&&item.status==='待检验')))fail('待定项目不在本次待检验项目中',400);
    // Only submitted items belong to this inspection; unfinished work may still await assignment.
    resolveRepairResponsibilities({...next,items:next.items.filter(i=>i.status==='待检验'&&!rejected.includes(i.id)&&!deferred.includes(i.id))},people,{required:true});
    if(rejected.length) reason();
    if(rejected.length && input.workHours!==undefined) fail('退回维修时无需填写工时，请在全部检验通过时填写',400);
    if(rejected.some(id=>!next.items.some(i=>i.id===id && i.status==='待检验'))) fail('退回项目不在本次待检验项目中',400);
    for(const current of next.items) {
      if(current.status!=='待检验'||deferred.includes(current.id)) continue;
      if(rejected.includes(current.id)) {
        next.participantIds=[...new Set([...(next.participantIds||[]),current.responsibleId,current.startedBy,current.finishedBy].filter(Boolean))];
        current.status='待开工'; current.finishAt=undefined; current.rejectionReason=input.reason.trim();
        current.rejectionRequestId=input.requestId;current.rejectionActorId=actor.id;
        delete current.reviewRequestId;delete current.reviewActorId;
        const handover={executionMode:next.executionMode,technicianIds:technicianIds(next),items:[current]};
        const ownerStillValid=next.executionMode!=='outsourced'&&people.some(p=>p.id===current.responsibleId&&p.active&&hasRole(p, 'technician')&&p.shopId===next.shopId&&technicianIds(next).includes(p.id));
        if(!ownerStillValid)transferUnfinishedResponsibilities(handover);
      }
      else { delete current.rejectionReason;delete current.rejectionRequestId;delete current.rejectionActorId;delete current.reviewRequestId;delete current.reviewActorId; current.status='已完工'; current.inspectedBy=actor.id; current.inspectorName=actor.name; current.inspectedAt=now; }
    }
    next.participantIds=[...new Set([...(next.participantIds||[]),...task.items.filter(item=>deferred.includes(item.id)).flatMap(item=>[item.responsibleId,item.startedBy,item.finishedBy]).filter(Boolean)])];
    next.deferredItems=[...(next.deferredItems||[]).filter(item=>!deferred.includes(item.id)),...task.items.filter(item=>deferred.includes(item.id))];
    next.repairItemIdFloor=Math.min(next.repairItemIdFloor||0,...task.items.map(item=>item.id));
    const workersCovered=allWorkersHaveItems(next);
    next.items=next.items.filter(item=>!deferred.includes(item.id));
    if(rejected.length&&next.repairPhotoWaivers) {
      const affected=task.items.filter(item=>rejected.includes(item.id));
      next.repairPhotoWaivers=next.repairPhotoWaivers.filter(entry=>!affected.some(item=>!item.responsibleId||item.responsibleId===entry.applicantId));
    }
    if(rejected.length) {
      if(next.stage==='回审'&&next.reviewTechnicianIds){
        const owners=next.items.filter(item=>rejected.includes(item.id)).map(item=>item.responsibleId).filter(Boolean);
        next.reviewTechnicianIds=[...new Set([...next.reviewTechnicianIds,...owners])];
      }
      next.reworkReason=input.reason; next.rejectedItemIds=rejected; next.stage=['暂停','回审'].includes(task.stage)?task.stage:'维修中'; next.rework=true; next.reworkCount=(task.reworkCount||0)+1;
    }
    else {
      const completed=next.items.every(i=>i.status==='已完工')&&workersCovered;
      if(input.workHours!==undefined&&!completed) fail('全部项目检验通过后才能填写整单工时',400);
      if(input.workHours!==undefined) Object.assign(next,{workHours:input.workHours,workHoursRecordedBy:actor.id,workHoursRecordedName:actor.name,workHoursRecordedAt:now});
      next.stage=completed?'维修完成':['回审','暂停'].includes(task.stage)?task.stage:'维修中';
      if(completed)delete next.reviewTechnicianIds;
      if(completed) Object.assign(next,{completedAt:now,completedBy:task.technicianId,rework:false});
      next.inspectorId=actor.id; next.inspectorName=actor.name;
    }
  } else if(action==='record-hours') {
    if(!canInspect(task,actor) || task.inspectorId!==actor.id) fail('仅本单检验人可补录工时',403);
    stage('维修完成');
    if(task.workHours!==undefined) fail('工时已记录，请勿重复录入');
    if(input.workHours===undefined) fail('请填写实际工时',400);
    if(task.workHours!==undefined) reason();
    Object.assign(next,{workHours:input.workHours,workHoursRecordedBy:actor.id,workHoursRecordedName:actor.name,workHoursRecordedAt:now});
  } else if(action==='update-due') {
    if (!hasAnyRole(actor, ['manager','advisor'])) fail('仅服务顾问或管理员可修改预计完工时间',403);
    if (!canEditDispatchDue(task,actor)) fail('当前任务不能修改预计完工时间');
    next.dueAt=new Date(input.dueAt).toISOString();
  } else if(action==='update') {
    requireSchedule(); if(task.stage==='维修完成') fail('已完成任务不能调整');
    if(input.dueAt) next.dueAt=new Date(input.dueAt).toISOString();
    if(input.urgent!==undefined) next.urgent=input.urgent;
    if(input.note!==undefined) next.note=input.note;
    if(input.executionMode!==undefined && input.executionMode!==(task.executionMode||'internal')) fail('变更执行方式请使用改派',400);
    if(input.contractorId!==undefined && input.contractorId!==task.contractorId) fail('变更承包方请使用改派',400);
    if(input.contractor!==undefined && input.contractor!==task.contractor) fail('变更承包方请使用改派',400);
    if(input.outsourcingMode!==undefined && input.outsourcingMode!==task.outsourcingMode) fail('变更外包施工方式请使用改派',400);
    if(input.projectExecutions) {
      if(!task.projectExecutions||task.stage==='待派工')fail('当前没有已派工的项目执行安排');
      for(const [mode,changes] of Object.entries(input.projectExecutions)) {
        const previous=task.projectExecutions[mode];
        if(!previous)fail('请通过派工设置项目执行方式',400);
        const arrangement={...previous,...changes,executionMode:mode};
        if(mode==='outsourced') {
          const contractor=changes.contractor?.trim()??previous.contractor;
          const arrangementChanged=contractor!==previous.contractor||
            (changes.outsourcingMode??previous.outsourcingMode)!==previous.outsourcingMode;
          if(arrangementChanged&&!canChangeProjectContractor(task))fail('外包已开工或已交车，不能更换承包方或施工方式');
          arrangement.contractor=contractor;
        }
        if(task.repairRound&&changes.agreedFee!=null)fail('返工仅处理维修，不新增约定费用',400);
        next.projectExecutions[mode]=executionDetails(arrangement);
      }
    } else if(task.stage!=='待派工') Object.assign(next,executionDetails({...task,...input}));
  } else if(['remind','retry-notification'].includes(action)) {
    requireSchedule(); if(action==='remind' && ['待派工','维修完成'].includes(task.stage)) fail('当前任务没有待处理人');
  }
  if(['assign','reassign','reconcile','reopen-repair','accept','edit-repair-items','inspect'].includes(action)&&input.reassignItemIds===undefined)resolveRepairResponsibilities(next,people);
  if(['edit-repair-items','submit-order'].includes(action)&&task.stage!=='待派工'&&task.executionMode!=='outsourced') {
    const handover=task.items.some(item=>item.responsibleId&&next.items.some(edited=>edited.id===item.id&&edited.responsibleId!==item.responsibleId));
    if(handover)reason();
  }
  if(['reassign','edit-repair-items'].includes(action))assertPersonalPartsHandover(task,next);
  if(['reassign','edit-repair-items'].includes(action)) {
    const retained=new Set(technicianIds(next));
    for(const key of ['workerPauses','workerOffers'])if(next[key])next[key]=Object.fromEntries(Object.entries(next[key]).filter(([id])=>retained.has(id)));
  }
  // Role loss releases the pending batch; repair participation alone does not.
  reconcileInspectionClaim(next,action,people);
  if(['finish','submit-order'].includes(action)&&!hasPendingInspection(task)&&hasPendingInspection(next)) {
    // A new batch needs a new claim; adding work to an active batch preserves its inspector.
    delete next.inspectorId;delete next.inspectorName;delete next.inspectionClaimedAt;
  }
  next.version += 1;
  return next;
}
export function isDispatchOverdue(task, now = new Date()) {
  return task.stage!=='维修完成' && Boolean(task.dueAt && Date.parse(task.dueAt)<now.getTime());
}
export function dispatchMetric(task, metric, from, to, now = new Date()) {
  switch(metric) {
    case 'current': return task.stage!=='维修完成';
    case 'pendingAccept': return task.stage==='待接单';
    case 'unstarted': return Boolean((technicianIds(task).length || task.executionMode==='outsourced') && task.stage!=='维修完成' && !task.firstStartedAt && !task.startHistoryUnknown && !task.items.some(i=>i.startAt || ['维修中','待检验','已完工'].includes(i.status)));
    case 'working': return task.stage==='维修中';
    case 'paused': return task.stage==='暂停';
    case 'inspection': return hasPendingInspection(task);
    case 'completed': return Boolean(task.stage==='维修完成' && task.completedAt && task.completedAt>=from && task.completedAt<to);
    case 'overdue': return isDispatchOverdue(task,now) && !isPreGoLiveRepairOrder(task);
    case 'rework': return task.stage!=='维修完成' && Boolean(task.rework);
    default: return false;
  }
}
export function completionRange(from, to, now = new Date()) {
  const local=new Date(now.getTime()+8*3600000);
  const first=`${local.getUTCFullYear()}-${String(local.getUTCMonth()+1).padStart(2,'0')}-01`;
  const last=new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth()+1,0)).toISOString().slice(0,10);
  const parse = value => { if(!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0,10)!==value) fail('日期无效',400); return Date.parse(`${value}T00:00:00+08:00`); };
  // Only an entirely empty range defaults to this month; a single bound stays open.
  const defaultMonth=!from&&!to;
  const start=from?parse(from):defaultMonth?parse(first):Date.parse('0001-01-01T00:00:00.000Z');
  const end=to?parse(to)+86400000:defaultMonth?parse(last)+86400000:Date.parse('9999-12-31T23:59:59.999Z');
  if(start>=end) fail('结束日期不能早于开始日期',400);
  return {from:new Date(start).toISOString(),to:new Date(end).toISOString()};
}

const executionKeys=['executionMode','serviceUnit','serviceAddress','serviceContact','departureAt','expectedReturnAt','returnedAt','contractor','contractorId','outsourcingMode','agreedFee','handedOverAt','receivedAt'];
function validateExecution(input) {
  if(input.executionMode!==undefined && !['internal','field','outsourced'].includes(input.executionMode)) fail('执行方式无效',400);
  if(input.outsourcingMode!==undefined && !['onsite','offsite'].includes(input.outsourcingMode)) fail('外包施工方式无效',400);
  for(const key of ['serviceUnit','serviceAddress','serviceContact','contractor','contractorId']) if(input[key]!==undefined && (typeof input[key]!=='string' || input[key].length>2000)) fail('外派或外包信息无效',400);
  for(const key of ['departureAt','expectedReturnAt','returnedAt','handedOverAt','receivedAt']) if(input[key]!==undefined && (typeof input[key]!=='string' || input[key] && (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(input[key]) || !Number.isFinite(Date.parse(input[key]))))) fail('交接时间必须包含时区',400);
  if(input.agreedFee!=null && (typeof input.agreedFee!=='number' || !Number.isFinite(input.agreedFee) || input.agreedFee<0 || input.agreedFee>999999999 || Math.abs(input.agreedFee*100-Math.round(input.agreedFee*100))>0.00001)) fail('约定费用须为非负金额，最多两位小数',400);
}
function executionDetails(input) {
  const mode=input.executionMode||'internal';
  if(mode==='field' && (!input.serviceUnit?.trim() || !input.serviceAddress?.trim())) fail('外修请填写服务单位和施工地址',400);
  if(mode==='outsourced' && (!input.contractor?.trim() || !input.outsourcingMode)) fail('外包请填写承包方并选择施工方式',400);
  for(const [start,end] of [['departureAt','expectedReturnAt'],['departureAt','returnedAt'],['handedOverAt','receivedAt']]) {
    if(input[end] && !input[start]) fail('请先填写出发或交车时间',400);
    if(input[start] && input[end] && Date.parse(input[end])<Date.parse(input[start])) fail('返回或收车时间不能早于出发或交车时间',400);
  }
  const keys=mode==='field'?['serviceUnit','serviceAddress','serviceContact','departureAt','expectedReturnAt','returnedAt']:mode==='outsourced'?['contractor','outsourcingMode','agreedFee','serviceAddress','serviceContact',...(input.outsourcingMode==='offsite'?['handedOverAt','receivedAt']:[])]:[];
  return Object.fromEntries(executionKeys.map(key=>[key,key==='executionMode'?mode:keys.includes(key)?input[key]:undefined]));
}

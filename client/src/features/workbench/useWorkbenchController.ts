import { selectableDepartment } from "../../../../shared/orderDepartment.mjs";
import {dispatchApi} from '../dispatch/dispatchApi';
import {defaultArchiveFilters} from './archiveFilters';
import { useActionFeedback } from "../../shared/ui/useActionFeedback";
import {useVehicleLicenseHistory} from '../vehicle-license-history/useVehicleLicenseHistory';
import {isUnsignedOrderEditable} from '../../../../shared/workOrderEditPolicy.mjs';
import { useArchiveFilters } from "./useArchiveFilters";
import { hasRole, hasAnyRole, hasInspectionRole, repairTenderRoles } from "../../../../shared/roles.mjs";
import { isOrderAdvisor } from "../../../../shared/orderOwnership.mjs";
import { usePaperOrderPhotos } from "../work-orders/hooks/usePaperOrderPhotos";
import {isCurrentVehicleLicenseException} from '../work-orders/domain/vehicleLicenseException';
import {createRequestId} from '../../shared/api/requestId';
import { usePreRepairPhotos } from "../pre-repair-photos/usePreRepairPhotos";
import { missingPhotoErrors } from "../pre-repair-photos/photoSlots";
import { workOrderDisplayStatus } from "../work-orders/domain/workOrderDomain";
import { filterEmptyRepairItems } from "../work-orders/domain/repairItems";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DashboardSummary,
  DevelopmentPersonaKey,
  LegacyDepartment,
  RoleKey,
  UserProfile,
  WorkOrder
} from "../../../../shared/types";
import { roles, sumLabor, validateWorkOrderDraft } from "../work-orders/domain/workOrderDomain";
import { canCreateOrder } from "../work-orders/domain/permissions";
import { getDingTalkAuthCode } from "../../integrations/dingtalk/auth";
import { clearAuthToken, confirmAuthSession, subscribeAuthSession } from "../../shared/api/httpClient";
import { workOrderApi } from "../work-orders/api/workOrderApi";
import { useWorkOrderDraft } from "../work-orders/hooks/useWorkOrderDraft";
import { createWorkOrderWorkflowActions } from "../work-orders/hooks/createWorkOrderWorkflowActions";
import { useVehicleLicenseOcr } from "../vehicle-license-ocr/useVehicleLicenseOcr";
import { useVehicleIdentityRecognition } from "../vehicle-identity/useVehicleIdentityRecognition";
import { navItems, primaryNavByRole } from "./workbenchConfig";
import { dispatchEnabled, isDispatchNavigation } from "../dispatch/dispatchAvailability";

export function useWorkbenchController() {
  const feedback = useActionFeedback();
  const [linkedOrderDetail,setLinkedOrderDetail]=useState<WorkOrder>();
  const exceptionRequest=useRef<{key:string;requestId:string}|undefined>(undefined);
  const [activeNav, setActiveNav] = useState("工作台");
  const [role, setRole] = useState<RoleKey>("advisor");
  const [selectedRecord, setSelectedRecord] = useState<WorkOrder>();
  const [authLoading, setAuthLoading] = useState(true);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { draft, setDraft, resetDraft, dirty, applyDefaults, updateDraft, updateVehicle, updateCustomer, updateRepairItem, toggleArrayField } = useWorkOrderDraft();
  const preRepairPhotos = usePreRepairPhotos(setDraft, draft.inspection.preRepairPhotos, draft.customer);
  const paperPhotos = usePaperOrderPhotos(setDraft);
  const [submittedErrors, setSubmittedErrors] = useState<string[]>([]);
  const [validateLive, setValidateLive] = useState(false);
  function setFormErrors(errors: Parameters<typeof setSubmittedErrors>[0]) {
    setValidateLive(false);
    setSubmittedErrors(errors);
  }
  function showValidationErrors() {
    setSubmittedErrors([]);
    setValidateLive(true);
  }
  const [apiError, setApiError] = useState("");

  const [syncLabel, setSyncLabel] = useState("钉钉组织已同步");
  const [dashboard, setDashboard] = useState<DashboardSummary>();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [currentUser, setCurrentUser] = useState<UserProfile>();
  const [departments, setDepartments] = useState<LegacyDepartment[]>([]);
  const [departmentError, setDepartmentError] = useState("");
  const [actionLoading, setActionLoading] = useState<"save" | "signature" | "delete" | "">("");
  const [devLoginLoading, setDevLoginLoading] = useState(false);
  const sessionGeneration = useRef(0);
  const restoreAttempt = useRef(0);
  const loginPending = useRef(false);
  const authenticatedUser = useRef<UserProfile | undefined>(undefined);
  if (currentUser) authenticatedUser.current = currentUser;

  const archive = useArchiveFilters(currentUser, activeNav === '工单全览', ['工作台','工单全览'].includes(activeNav)&&hasAnyRole(currentUser,['manager','advisor','frontdesk']));
  const orders = archive.items, setOrders = archive.setItems, ordersLoading = archive.loading;
  const selectedOrder = (selectedRecord?.id===selectedId?selectedRecord:undefined);
  const actor = currentUser?.name || roles[role].name;
  const {
    identifierRecognition,
    vehicleHistory,
    vehicleHistoryLoading,
    vehicleHistoryError,
    resetVehicleIdentityRecognition,
    scanVehicleIdentifier,
    lookupDraftVehicle,
    lookupEnteredVehicle,
    retryVehicleLookup,
    confirmPlateChoice,
    refreshCorrectedVehicle,
    invalidateVehicleCorrection,
    lookupVehicleLicense,
    lookupVehicleLicenseForDevelopment,
    selectVehicleReference
  } = useVehicleIdentityRecognition({ draft, setDraft });
  const { ocrState, vehicleLicenseOcr, vehicleLicenseFileId, isUploading: isVehicleLicenseUploading, resetOcr, scanVehicleLicense, confirmVehicleLicenseOcr } =
    useVehicleLicenseOcr({ actor, draft, setDraft, matchedVehicle: vehicleHistory?.vehicle, onRecognized: lookupVehicleLicense });
  const visibleNavItems = useMemo(() => {
    const user = currentUser || { role };
    const items = navItems.filter(item => hasAnyRole(user, item.roles) && (item.label !== "检验任务" || hasInspectionRole(user) || hasRole(user,'frontdesk')) && (dispatchEnabled || !isDispatchNavigation(item.label)));
    const primaryIndex = items.findIndex(item => item.label === primaryNavByRole[user.role]);
    if (primaryIndex > 0) items.unshift(...items.splice(primaryIndex, 1));
    return items;
  }, [role, currentUser]);
  const canEditForm = canCreateOrder(currentUser) && (
    !selectedOrder || (
      isUnsignedOrderEditable(selectedOrder) && selectedOrder.shop.id === currentUser?.shopId
      && (role === "manager" || isOrderAdvisor(selectedOrder.advisorUserId, selectedOrder.advisor, currentUser))
    )
  );
  const licenseHistory=useVehicleLicenseHistory({plate:draft.vehicle.plate,vin:draft.vehicle.vin,fileId:vehicleLicenseFileId||draft.inspection.vehicleLicenseFileId,orderId:selectedId||undefined,userId:currentUser?.id,
    enabled:Boolean(currentUser)&&canEditForm&&!draft.vehicle.isMilitary&&ocrState.vehicleLicense.status!=='识别中'&&(!selectedOrder||!vehicleLicenseFileId||vehicleLicenseFileId!==selectedOrder.inspection.vehicleLicenseFileId||draft.vehicle.vin!==selectedOrder.vehicle.vin),
    onReuse:(fileId,vin)=>{
      resetOcr([],fileId);
      setDraft(current=>({...current,vehicle:{...current.vehicle,vin},inspection:{...current.inspection,vehicleLicenseFileId:fileId}}));
      if (vin !== draft.vehicle.vin) void lookupDraftVehicle({plate:draft.vehicle.plate,vin});
    }});
  const totalLabor = useMemo(() => sumLabor(draft.repairItems), [draft.repairItems]);
  const technicianOptions = useMemo(() => users.filter((user) => user.active && hasRole(user, 'technician')).map((user) => user.name), [users]);
  const inspectorOptions = useMemo(() => users.filter((user) => user.active && hasRole(user, 'advisor')).map((user) => user.name), [users]);

  const searchTerm = archive.filters.search;
  const setSearchTerm = (search: string) => archive.setFilters({ ...defaultArchiveFilters(), sort:archive.filters.sort, search:search.trim() });
  const searchedOrders = archive.filteredOrders;

  const [todoCounts,setTodoCounts]=useState<Record<string,number>>({});
  const [todoError,setTodoError]=useState('');
  const [todoEntry,setTodoEntry]=useState<{stage:string;nav:string;key:number}>();
  const homeScroll=useRef(0);
  useEffect(()=>{setTodoEntry(undefined);setTodoCounts({});setTodoError('');},[currentUser?.id]);
  useEffect(()=>{
    if(activeNav!=='工作台'||!currentUser||!hasAnyRole(currentUser,['manager','advisor'])||!dispatchEnabled)return;
    let active=true;setTodoCounts({});setTodoError('');
    void dispatchApi.counts()
      .then(counts=>{if(active)setTodoCounts(counts);})
      .catch(()=>{if(active)setTodoError('待办数量加载失败，请刷新页面重试');});
    return()=>{active=false;};
  },[currentUser?.id,activeNav,dashboard]);
  const counters=['待客户签字','待派工','维修中','待检验'].map(label=>({label,value:label==='待客户签字'?dashboard?.statusCounts['待客户签字'] ?? 0:!hasAnyRole(currentUser,['manager','advisor'])?dashboard?.statusCounts[label]??0:dispatchEnabled?todoCounts[label]:orders.filter(item=>workOrderDisplayStatus(item)===label).length}));
  function openTodo(stage:string) {
    homeScroll.current=window.scrollY;
    const nav=dispatchEnabled&&stage==='待检验'&&(hasInspectionRole(currentUser)||hasRole(currentUser,'frontdesk'))?'检验任务'
      :dispatchEnabled&&stage!=='待检验'&&stage!=='待客户签字'&&hasAnyRole(currentUser,['manager','advisor'])?'派工台':'工单全览';
    const url=new URL(location.href);for(const key of ['dispatchOrder','dispatchSection','partsOwnerId','workOrder','paperOrder'])url.searchParams.delete(key);history.replaceState(null,'',url);
    setLinkedOrderDetail(undefined);
    if(nav==='工单全览')archive.setFilters({...defaultArchiveFilters(),statuses:[stage]});
    setTodoEntry({stage,nav,key:Date.now()});setActiveNav(nav);window.scrollTo(0,0);
  }
  function returnFromTodo() {
    setTodoEntry(undefined);setActiveNav('工作台');
    requestAnimationFrame(()=>requestAnimationFrame(()=>window.scrollTo(0,homeScroll.current)));
  }


  useEffect(() => subscribeAuthSession((reason) => {
    resetAuthenticatedState(reason === "storage");
    if (reason === "storage") {
      setAuthLoading(true);
      void restoreStoredSession().finally(() => setAuthLoading(false));
    } else if (reason === "expired") {
      setSyncLabel("登录已失效");
      setApiError("登录已失效，请重新进入钉钉应用");
    }
  }), []);

  useEffect(() => {
    void bootstrapAuth().finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    const generation = ++sessionGeneration.current;
    preRepairPhotos.reset();
    paperPhotos.reset();
    if (!currentUser) {
      setOrders([]);
      setDashboard(undefined);
      setUsers([]);
      setDepartments([]);
      setDepartmentError("");
      return;
    }

    return () => {
      if (sessionGeneration.current === generation) sessionGeneration.current += 1;
    };
  }, [currentUser?.id, currentUser?.legacyEmployeeCode]);

  useEffect(()=>{
    if(!currentUser)return;
    const generation=sessionGeneration.current;
    if(['工作台','工单全览'].includes(activeNav)&&hasAnyRole(currentUser,['manager','advisor','frontdesk']))void loadDashboard(currentUser.role,generation);
    if(activeNav==='权限设置')void loadUsers(generation);
    if(activeNav==='委托开单')void loadDepartments(generation);
  },[currentUser?.id,currentUser?.legacyEmployeeCode,activeNav]);

  useEffect(() => {
    if (activeNav!=='消息' && !visibleNavItems.some((item) => item.label === activeNav)) {
      setActiveNav(visibleNavItems[0]?.label || "工作台");
    }
  }, [activeNav, visibleNavItems]);

  async function loadOrders(_nextRole = role, keepId = selectedId, generation = sessionGeneration.current) {
    setApiError("");
    await archive.refresh();
    if (keepId && generation === sessionGeneration.current) {
      try {
        const order = await workOrderApi.get(keepId);
        if(generation === sessionGeneration.current) selectOrder(order);
      } catch(error) { if(generation === sessionGeneration.current) setApiError(actionError(error,'工单详情加载失败')); }
    }
  }

  async function loadDashboard(nextRole = role, generation = sessionGeneration.current) {
    try {
      const next = await workOrderApi.dashboard(nextRole);
      if (generation === sessionGeneration.current) setDashboard(next);
    } catch {
      if (generation === sessionGeneration.current) setDashboard(undefined);
    }
  }

  async function loadUsers(generation = sessionGeneration.current) {
    try {
      const next = await workOrderApi.users();
      if (generation === sessionGeneration.current) setUsers(next);
    } catch {
      if (generation === sessionGeneration.current) setUsers([]);
    }
  }

  async function loadDepartments(generation = sessionGeneration.current) {
    try {
      setDepartmentError("");
      const next = (await workOrderApi.departments()).filter(selectableDepartment);
      if (generation !== sessionGeneration.current) return;
      setDepartments(next);
      const defaultDepartment = next.find((item) => item.isDefault) || next[0];
      if (defaultDepartment) {
        applyDefaults((current) =>
          current.department?.code
            ? current
            : {
                ...current,
                department: {
                  code: defaultDepartment.code,
                  name: defaultDepartment.name
                }
              }
        );
      }
    } catch (error) {
      if (generation !== sessionGeneration.current) return;
      setDepartments([]);
      setDepartmentError(actionError(error, "部门加载失败"));
    }
  }

  async function bootstrapAuth() {
    if (/DingTalk/i.test(navigator.userAgent)) {
      try {
        const authCode = await getDingTalkAuthCode();
        const result = await workOrderApi.loginWithDingTalk(authCode);
        if (applyAuthenticatedUser(result.user)) setSyncLabel(`钉钉组织已同步：${result.user.name}`);
        return;
      } catch (error) {
        setApiError(error instanceof Error ? error.message : "钉钉免登失败");
        return;
      }
    }

    await restoreStoredSession();
  }

  async function restoreStoredSession() {
    const attempt = ++restoreAttempt.current;
    const previousUser = authenticatedUser.current;
    try {
      const user = await workOrderApi.me();
      if (attempt !== restoreAttempt.current) return;
      if (applyAuthenticatedUser(user, sameEditingIdentity(previousUser, user))) setSyncLabel(`已登录：${user.name}`);
      return;
    } catch (error) {
      // No local session yet. In plain browser development we keep the role switcher.
      if (attempt === restoreAttempt.current) {
        resetAuthenticatedState();
        if ((error as { status?: number })?.status !== 401) setApiError(actionError(error, "恢复登录失败，请重新登录"));
      }
    }

    // 普通浏览器没有钉钉 JSAPI，保留未登录的本地开发体验。
  }

  useEffect(()=>{
    setLinkedOrderDetail(undefined);
    const id=new URLSearchParams(location.search).get('workOrder') || new URLSearchParams(location.search).get('paperOrder');
    if(!currentUser || !id || !hasAnyRole(currentUser, ['manager','advisor','frontdesk']))return;
    let active=true;
    void workOrderApi.get(id).then(order=>{if(active){setLinkedOrderDetail(order);setActiveNav('工作台');}}).catch(e=>{if(active)setApiError(e instanceof Error?e.message:'无法查看通知中的委托单');});
    return()=>{active=false;};
  },[currentUser?.id]);
  function clearLinkedOrder() {
    setLinkedOrderDetail(undefined);
    const url=new URL(location.href);url.searchParams.delete('workOrder');url.searchParams.delete('paperOrder');history.replaceState(null,'',url);
  }

  function applyAuthenticatedUser(user: UserProfile, preserveEditor = false) {
    if (!confirmAuthSession()) return false;
    if (!preserveEditor) resetAuthenticatedState();
    authenticatedUser.current = user;
    setCurrentUser(user);
    const nextRole = user.role;
    setRole(nextRole);
    const params=new URLSearchParams(location.search);
    const paperLink=params.has('paperOrder'),orderLink=params.has('workOrder'),dispatchLink=params.has('dispatchOrder');
    const procurementLink=params.has('procurementTender')||params.has('procurementReport');
    const partsLink=dispatchLink&&params.has('partsOwnerId')&&hasRole(user,'warehouse');
    let frontdeskDispatchNav;
    if(dispatchLink&&hasRole(user,'frontdesk')){
      if(params.get('dispatchSection')==='inspection')frontdeskDispatchNav='检验任务';
      else if(hasAnyRole(user,['advisor','manager']))frontdeskDispatchNav='派工台';
      else if(hasRole(user,'warehouse'))frontdeskDispatchNav='配件申请';
      else if(hasAnyRole(user,['technician','outsourcing']))frontdeskDispatchNav='我的维修';
      else frontdeskDispatchNav='检验任务';
    }
    const landing=params.has('vehicleTrip')?'出车申请':partsLink?'配件申请':frontdeskDispatchNav??(
      nextRole==='employee'||(hasRole(user,'technician')&&!user.legacyEmployeeCode)?'出车申请':procurementLink&&hasAnyRole(user,['manager','warehouse'])?'配件竞价':(paperLink||orderLink)&&hasAnyRole(user,['advisor','manager','frontdesk'])?'工作台':nextRole==='warehouse'?'配件申请':nextRole==='technician'?'我的维修':nextRole==='frontdesk'?primaryNavByRole.frontdesk:dispatchLink&&['advisor','manager'].includes(nextRole)?'派工台':(user.homeRoute==='order-create'||nextRole==='advisor')&&canCreateOrder(user)?'委托开单':'工作台');
    if (!preserveEditor) {
      const tenderLink = params.get('repairTenders') === 'true';
      if (tenderLink) {
        const url = new URL(location.href);
        url.searchParams.delete('repairTenders');
        history.replaceState(null, '', url);
      }
      const defaultNav = !dispatchEnabled && isDispatchNavigation(landing) ? "工作台" : landing;
      setActiveNav(tenderLink && hasAnyRole(user, repairTenderRoles) ? '汽修招标' : defaultNav);
    }
    applyDefaults((current) => ({ ...current, advisor: user.name }));
    return true;
  }

  async function loginForDevelopment(persona: DevelopmentPersonaKey) {
    if (loginPending.current) return;
    loginPending.current = true;
    clearAuthToken();
    resetAuthenticatedState();
    setDevLoginLoading(true);
    try {
      const result = await workOrderApi.loginForDevelopment(persona);
      if (applyAuthenticatedUser(result.user)) setSyncLabel(`测试身份：${result.user.name}`);
    } catch (error) {
      setSyncLabel("测试身份未登录");
      setApiError(error instanceof Error ? error.message : "测试身份登录失败");
    } finally {
      loginPending.current = false;
      setDevLoginLoading(false);
    }
  }

  function resetAuthenticatedState(preserveEditor = false) {
    sessionGeneration.current += 1;
    restoreAttempt.current += 1;
    setCurrentUser(undefined);
    setOrders([]);
    setLinkedOrderDetail(undefined);
    setDashboard(undefined);
    setUsers([]);
    setDepartments([]);
    setDepartmentError("");
    setApiError("");
    setFormErrors([]);
    setActionLoading("");
    if (!preserveEditor) {
      authenticatedUser.current = undefined;
      setSelectedId(null);
      setSelectedRecord(undefined);
      exceptionRequest.current = undefined;
      resetDraft();
    }
    preRepairPhotos.reset();
    paperPhotos.reset();
    if (!preserveEditor) {
      resetOcr();
      resetVehicleIdentityRecognition();
    }
  }

  function selectOrder(order: WorkOrder) {
    setSelectedRecord(order);
    setSelectedId(order.id);
    resetDraft(order);
    setFormErrors([]);
    preRepairPhotos.reset();
    paperPhotos.reset();
    resetOcr(order.ocrRecords.filter(record => !order.inspection.replacedPhotoIds?.includes(record.fileId)), order.inspection.vehicleLicenseFileId || order.files?.find(file => file.kind === "vehicle_license" && !order.inspection.replacedPhotoIds?.includes(file.id))?.id);
    resetVehicleIdentityRecognition();
    if (isUnsignedOrderEditable(order) && canCreateOrder(currentUser) && order.shop.id === currentUser?.shopId
      && (role === "manager" || isOrderAdvisor(order.advisorUserId, order.advisor, currentUser)) && order.paperOrder?.mode !== "pending") {
      void lookupDraftVehicle(order.vehicle, order.customer.legacyCode, order.vehicle.modelLegacyCode);
    }
  }

  function startNewOrder() {
    setSelectedId(null);
    resetDraft(undefined, currentUser?.name || "");
    const department = departments.find(item => item.isDefault) || departments[0];
    if (department) applyDefaults(current => ({ ...current, department: { code: department.code, name: department.name } }));
    setFormErrors([]);
    preRepairPhotos.reset();
    paperPhotos.reset();
    resetOcr();
    resetVehicleIdentityRecognition();
  }

  function showFormErrors(errors: string[]) {
    setFormErrors(errors);
    if (errors.length) feedback.warning(errors[0]);
  }

  const vehicleLookupIssue = vehicleHistoryLoading ? "正在查询润丰车辆档案，请稍候"
    : vehicleHistoryError ? "润丰车辆查询失败，请重新查询后再保存"
    : vehicleHistory?.status === "conflict" ? vehicleHistory.message : "";

  async function saveDraft() {
    if (vehicleLookupIssue) { showFormErrors([vehicleLookupIssue]); return; }
    if (licenseHistory.busy || preRepairPhotos.isUploading() || paperPhotos.isUploading() || isVehicleLicenseUploading()) { showFormErrors(["照片正在上传，请等待上传完成"]); return; }
    if (!canCreateOrder(currentUser)) {
      showFormErrors(["当前角色不能创建或编辑委托单"]);
      return;
    }

    setActionLoading("save");
    showFormErrors([]);
    try {
      const cleanedDraft = { ...draft, inspection: {...draft.inspection, vehicleLicenseFileId:draft.inspection.vehicleLicenseFileId || vehicleLicenseFileId},
        repairItems: filterEmptyRepairItems(draft.repairItems) };
      if (selectedOrder) {
        const updated = await workOrderApi.update({ ...selectedOrder, ...cleanedDraft }, actor, "保存委托单");
        selectOrder(updated);
        feedback.success("委托单已保存");
        await loadOrders(role, updated.id);
        return true;
      }

      const created = await workOrderApi.create(cleanedDraft, actor);
      selectOrder(created);
      feedback.success("草稿已保存");
      await loadOrders(role, created.id);
      return true;
    } catch (error) {
      feedback.error(error);
      setFormErrors([actionError(error, "保存草稿失败")]);
    } finally {
      setActionLoading("");
    }
  }

  async function reportMissingVehicleLicense(reason:string) {
    if(!draft.vehicle.plate.trim()||!/^[A-Z0-9]{17}$/i.test(draft.vehicle.vin.trim()))return '请先填写车牌和17位 VIN，再办理行驶证缺失备案';
    if(!canEditForm)return '当前委托单不可编辑，无法办理行驶证缺失备案';
    if (vehicleLookupIssue) return vehicleLookupIssue;
    if(licenseHistory.busy || preRepairPhotos.isUploading() || paperPhotos.isUploading() || isVehicleLicenseUploading())return '照片正在上传或复用，请等待完成后再办理备案';
    setActionLoading('save');showFormErrors([]);
    try {
      const cleaned={...draft,repairItems:filterEmptyRepairItems(draft.repairItems)};
      const order=selectedOrder?await workOrderApi.update({...selectedOrder,...cleaned},actor,'保存行驶证缺失备案前草稿'):await workOrderApi.create(cleaned,actor);
      setOrders(current=>[order,...current.filter(o=>o.id!==order.id)]);setSelectedRecord(order);setSelectedId(order.id);
      const normalize=(value:string)=>value.replace(/\s/g,'').toUpperCase();
      const input={reason,vehiclePlate:normalize(order.vehicle.plate),vehicleVin:normalize(order.vehicle.vin)};
      const key=JSON.stringify({orderId:order.id,...input});
      if(exceptionRequest.current?.key!==key)exceptionRequest.current={key,requestId:createRequestId()};
      await workOrderApi.reportLicenseException(order.id,{...input,requestId:exceptionRequest.current.requestId});
      exceptionRequest.current=undefined;feedback.success("行驶证缺失备案已保存");
      await loadOrders(role,order.id);return true;
    } catch(error){feedback.error(error);return actionError(error,'行驶证缺失备案失败');}
    finally{setActionLoading('');}
  }

  async function deleteDraft(order: WorkOrder) {
    if (order.status !== "草稿") return "只能删除草稿";
    if (role !== "manager" && !isOrderAdvisor(order.advisorUserId, order.advisor, currentUser)) return "只能删除自己创建的草稿";
    setActionLoading("delete");
    try {
      await workOrderApi.deleteDraft(order.id);
      feedback.success("草稿已删除");
      setSelectedId(null);
      preRepairPhotos.reset();
      paperPhotos.reset();
      resetVehicleIdentityRecognition();
      resetDraft(undefined, currentUser?.name || "");
      await loadOrders(role, null);
      await loadDashboard(role);
      return undefined;
    } catch (error) {
      feedback.error(error, "删除草稿失败");
      return actionError(error, "删除草稿失败");
    } finally {
      setActionLoading("");
    }
  }

  async function sendSignature() {
    if (selectedOrder?.status === "待客户签字" && !canEditForm) {
      setActionLoading("signature");showFormErrors([]);
      try {
        const order = await workOrderApi.createSignatureToken(selectedOrder.id, actor);
        await loadOrders(role, order.id);
        return { token: order.signatureToken!, order };
      } catch (error) { feedback.error(error); setFormErrors([actionError(error, "恢复客户签字失败")]);return undefined; }
      finally { setActionLoading(""); }
    }
    if (vehicleLookupIssue) { showFormErrors([vehicleLookupIssue]); return; }
    if (licenseHistory.busy || preRepairPhotos.isUploading() || paperPhotos.isUploading() || isVehicleLicenseUploading()) { showFormErrors(["照片正在上传，请等待上传完成"]); return; }
    const errors = validateBeforeSignature();
    if (errors.length) {
      showValidationErrors();
      return;
    }

    setActionLoading("signature");
    showFormErrors([]);
    try {
      const cleanedDraft = { ...draft, inspection: {...draft.inspection, vehicleLicenseFileId:draft.inspection.vehicleLicenseFileId || vehicleLicenseFileId},
        repairItems: filterEmptyRepairItems(draft.repairItems) };
      const order = selectedOrder ?? (await workOrderApi.create(cleanedDraft, actor));
      if (selectedOrder) await workOrderApi.update({ ...selectedOrder, ...cleanedDraft }, actor, "保存签字前委托单");
      else {setSelectedRecord(order);setSelectedId(order.id);}
      const withToken = await workOrderApi.createSignatureToken(order.id, actor);
      selectOrder(withToken);
      feedback.success("签字流程已发起");
      await loadOrders(role, withToken.id);
      return { token: withToken.signatureToken!, order: withToken };
    } catch (error) {
      feedback.error(error);
      setFormErrors([actionError(error, "发起签字失败")]);
      return undefined;
    } finally {
      setActionLoading("");
    }
  }

  async function submitPaperOrder() {
    if (paperPhotos.isUploading() || preRepairPhotos.isUploading() || isVehicleLicenseUploading()) {showFormErrors(["照片正在上传，请等待上传完成"]);return;}
    if (!draft.paperOrder?.photoIds.length) {showFormErrors(["请上传纸质委托书照片"]);return;}
    const completing=draft.paperOrder.mode==="dingtalk";
    if (completing && vehicleLookupIssue) { showFormErrors([vehicleLookupIssue]); return; }
    if(completing) {
      const errors=validateBeforeSignature();
      if(errors.length) {showValidationErrors();return;}
    }
    setActionLoading("save");showFormErrors([]);
    try {
      const cleaned={...draft,repairItems:filterEmptyRepairItems(draft.repairItems)};
      const saved=selectedOrder ? await workOrderApi.update({...selectedOrder,...cleaned},actor,"保存纸质委托单") : await workOrderApi.create(cleaned,actor);
      setSelectedRecord(saved);setSelectedId(saved.id);
      const updated=completing ? await workOrderApi.submitPaperOrder(saved.id) : saved;
      selectOrder(updated);
      feedback.success(completing ? "纸质委托单已提交" : "纸质委托书已创建");
      await loadOrders(role,updated.id);
      await loadDashboard();
    } catch(error) {feedback.error(error);setFormErrors([actionError(error,"纸质委托书提交失败")]);}
    finally {setActionLoading("");}
  }

  function validateBeforeSignature() {
    const hasLicense=Boolean(vehicleLicenseFileId||draft.inspection.vehicleLicenseFileId||selectedOrder?.files?.some(file=>file.kind==='vehicle_license'&&!draft.inspection.replacedPhotoIds?.includes(file.id)));
    const errors = [...validateWorkOrderDraft(draft), ...(draft.paperOrder ? [] : missingPhotoErrors(draft.inspection.preRepairPhotos))];
    if(!draft.vehicle.isMilitary&&!hasLicense&&!isCurrentVehicleLicenseException(draft.vehicleLicenseException,draft.vehicle))errors.push('请上传行驶证，或在下方办理无证备案');
    if (!draft.vehicle.modelLegacyCode.trim() && (draft.vehicle.model.trim() || vehicleHistory?.found)) {
      const missing = errors.indexOf("车型必填");
      if (missing >= 0) errors.splice(missing, 1);
      errors.push((vehicleHistory?.models?.length ?? 0) > 1 ? "请选择这辆车在润丰已有的车型" : vehicleHistory?.found ? (vehicleHistory.missingArchiveModel ? "请先补录车型" : "请点击“更正润丰车型”补全车型") : "车型尚未确认，请从搜索结果中选择，或新增车型并确认编码");
    }
    if (!draft.customer.legacyCode.trim() && (draft.customer.name.trim() || vehicleHistory?.found)) {
      const missing = errors.indexOf("车主名称/所属单位必填");
      if (missing >= 0) errors.splice(missing, 1);
      errors.push((vehicleHistory?.organizations?.length ?? 0) > 1 ? "请选择这辆车在润丰已有的所属单位" : vehicleHistory?.found ? "请先在润丰补全该车的所属单位编码，再重新查询" : "所属单位尚未确认，请从搜索结果中选择，或新增所属单位并确认编码");
    }
    const order = ["行驶证", "车牌号码", "VIN", "进厂里程", "车型", "所属单位", "联系人", "联系电话", "车辆地址", "进厂日期", "部门", "维修前", "维修项目", "直接派工"];
    const rank = (message: string) => {
      const index = order.findIndex(key => message.includes(key));
      return index < 0 ? order.length : index;
    };
    return [...new Set(errors)].sort((a,b) => rank(a) - rank(b));
  }

  const workflowActions = createWorkOrderWorkflowActions({
    selectedOrder,
    draft,
    role,
    actor,
    totalLabor,
    setFormErrors,
    setActionLoading,
    loadOrders,
    loadDashboard
  });

  function openDispatch(orderId: string, section?: 'repairs') {
    if (!dispatchEnabled) return;
    const url=new URL(location.href);url.searchParams.delete('workOrder');url.searchParams.delete('paperOrder');url.searchParams.delete('partsOwnerId');url.searchParams.set('dispatchOrder',orderId);
    if(section) url.searchParams.set('dispatchSection',section); else url.searchParams.delete('dispatchSection');
    history.replaceState(null,'',url);setActiveNav(hasAnyRole(currentUser,['manager','advisor'])?'派工台':'检验任务');
  }

  return {
    licenseHistory,
    acceptRefreshedOrder: (updated: WorkOrder) => {
      setSelectedRecord(previous=>previous?.id===updated.id?updated:previous);
      setOrders(previous => previous.map(order => order.id === updated.id
        ? { ...updated, dispatchStage: updated.dispatchStage ?? order.dispatchStage } : order));
      setLinkedOrderDetail(previous=>previous?.id===updated.id?updated:previous);
      if (selectedId === updated.id) resetDraft(updated);
    },
    refreshArchiveSummary: () => { void loadDashboard(); void archive.refresh(); },
    linkedOrderDetail,clearLinkedOrder,reportMissingVehicleLicense,
    refreshWorkbench: async () => { await Promise.all([loadOrders(), loadDashboard()]); },
    openDispatch,
    activeNav,
    setActiveNav:(nav:string)=>{setTodoEntry(undefined);setActiveNav(nav);},
    role,
    setRole,
    orders,
    ordersLoading: authLoading || devLoginLoading || ordersLoading,
    selectedId,
    draft,
    setDraft,
    ocrState,
    formErrors: validateLive && draft.paperOrder?.mode !== 'pending' ? validateBeforeSignature() : submittedErrors,
    validateLive,
    hasUnsavedChanges: canEditForm && dirty,
    preRepairPhotos,
    paperPhotos,
    submitPaperOrder,
    apiError: apiError || archive.error,
    searchTerm,
    setSearchTerm,
    syncLabel,
    vehicleLicenseOcr,
    vehicleLicenseFileId,
    identifierRecognition,
    vehicleHistory,
    vehicleHistoryLoading,
    vehicleHistoryError,
    dashboard,
    users,
    currentUser,
    setCurrentUser,
    departments,
    departmentError,
    actionLoading,
    devLoginLoading,
    selectedOrder,
    actor,
    visibleNavItems,
    canEditForm,
    totalLabor,
    technicianOptions,
    inspectorOptions,
    searchedOrders,
    archive,
    photoApprovalCount:todoCounts.photoApprovalCount, counters, todoEntry, todoError, openTodo, returnFromTodo,
    loginForDevelopment,
    selectOrder,
    startNewOrder,
    saveDraft,
    deleteDraft,
    sendSignature,
    ...workflowActions,
    scanVehicleLicense,
    confirmVehicleLicenseOcr,
    scanVehicleIdentifier,
    lookupDraftVehicle,
    lookupEnteredVehicle,
    retryVehicleLookup,
    confirmPlateChoice,
    refreshCorrectedVehicle,
    invalidateVehicleCorrection,
    resetVehicleIdentityRecognition,
    lookupVehicleLicenseForDevelopment,
    selectVehicleReference,
    updateDraft,
    updateVehicle,
    updateCustomer,
    updateRepairItem,
    toggleArrayField
  };
}

export type WorkbenchController = ReturnType<typeof useWorkbenchController>;

function sameEditingIdentity(previous: UserProfile | undefined, next: UserProfile) {
  if (!previous) return false;
  const identity = (user: UserProfile) => JSON.stringify({
    id: user.id, name: user.name, shopId: user.shopId, active: user.active, role: user.role,
    roles: [...(user.roles || [user.role])].sort(), legacyEmployeeCode: user.legacyEmployeeCode,
    inspectorRoleMember: user.inspectorRoleMember, outsourcingRoleMember: user.outsourcingRoleMember
  });
  return identity(previous) === identity(next);
}

function actionError(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

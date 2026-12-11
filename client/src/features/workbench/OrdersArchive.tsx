import { canChangeDepartment } from "../../../../shared/orderDepartment.mjs";
import { DepartmentEdit } from "../work-orders/components/DepartmentEdit";
import { canCreateOrder } from "../work-orders/domain/permissions";
import {RefreshButton} from '../../shared/ui/RefreshButton';
import { isOrderAdvisor } from "../../../../shared/orderOwnership.mjs";
import { hasRole } from "../../../../shared/roles.mjs";
const ArchiveOrderTable=lazy(()=>import("./ArchiveOrderTable").then(m=>({default:m.ArchiveOrderTable})));
import { lazy } from "../../shared/ui/recoverableLazy";
import { workOrderApi } from "../work-orders/api/workOrderApi";
import type { WorkOrderListItem } from "../../../../shared/types";
import { useDetailScrollLock } from '../../shared/ui/useDetailScrollLock';
import { ListPagination } from '../../shared/ui/ListPagination';
import { OrderLegacySyncStatus } from "./OrderLegacySyncStatus";
const OrderDetail=lazy(()=>import("./OrderDetail").then(m=>({default:m.OrderDetail})));

import { isUnsignedOrderEditable } from "../../../../shared/workOrderEditPolicy.mjs";
import { PendingRepairFollowups } from '../pending-repairs/PendingRepairFollowups';
import { ArchiveFilterBar } from "./ArchiveFilterBar";
import { archiveTimeLabel } from "./archiveFilters";
const SignatureReview=lazy(()=>import("../signature/SignatureReview").then(m=>({default:m.SignatureReview})));
const PaperOrderResolution=lazy(()=>import("../work-orders/components/PaperOrderResolution").then(m=>({default:m.PaperOrderResolution})));
const WorkOrderSignatureDialog=lazy(()=>import("../signature/WorkOrderSignatureDialog").then(m=>({default:m.WorkOrderSignatureDialog})));
const CustomerVehicleEditor=lazy(()=>import("../customer-vehicle-update/CustomerVehicleEditor").then(m=>({default:m.CustomerVehicleEditor})));
const CustomerVehicleUpdateNotice=lazy(()=>import("../customer-vehicle-update/CustomerVehicleEditor").then(m=>({default:m.CustomerVehicleUpdateNotice})));
import { useArchiveSignature } from "../signature/useArchiveSignature";
import { useArchiveLegacyRefresh } from "./useArchiveLegacyRefresh";
const WorkOrderPrintButton=lazy(()=>import("../work-order-print/WorkOrderPrintButton").then(m=>({default:m.WorkOrderPrintButton})));
import {VehicleLicenseExceptionNotice} from '../work-orders/components/VehicleLicenseException';
import {isCurrentVehicleLicenseException} from '../work-orders/domain/vehicleLicenseException';
import { workOrderDisplayStatus } from "../work-orders/domain/workOrderDomain";
const QuickDispatchDialog=lazy(()=>import("../dispatch/QuickDispatchDialog").then(m=>({default:m.QuickDispatchDialog})));
import { dispatchEnabled } from "../dispatch/dispatchAvailability";
import { Suspense, useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Empty, Grid, Input, Modal, Popconfirm, Spin, Tag } from "antd";
import { ChevronRight, PencilLine, Trash2, RefreshCw } from "lucide-react";
import { WorkOrder } from "../../../../shared/types";
import { StatusChip } from "../../shared/ui/Status";
import { WorkbenchController } from "./useWorkbenchController";

const OrderOverviewDetail = lazy(() => import("../order-overview/OrderOverviewDetail").then(module => ({default: module.OrderOverviewDetail})));

export function OrdersArchive({ controller, overview = false }: { controller: WorkbenchController; overview?: boolean }) {
  const {
    searchTerm, setSearchTerm, searchedOrders, selectedId, selectOrder, setActiveNav,
    role, currentUser, deleteDraft, actionLoading, ordersLoading
  } = controller;
  const filterAnchor = useRef<HTMLDivElement>(null);
  const scrolledEntry = useRef<number | undefined>(undefined);
  const entryKey = overview && controller.todoEntry?.nav === '工单全览' ? controller.todoEntry.key : undefined;
  useEffect(() => {
    if (entryKey === undefined || ordersLoading || scrolledEntry.current === entryKey) return;
    const frame = requestAnimationFrame(() => {
      filterAnchor.current?.scrollIntoView({ block: 'start' });
      scrolledEntry.current = entryKey;
    });
    return () => cancelAnimationFrame(frame);
  }, [entryKey, ordersLoading]);
  const signature = useArchiveSignature(currentUser, controller.acceptRefreshedOrder, controller.refreshArchiveSummary);
  const [searchDraft,setSearchDraft]=useState(searchTerm);
  useEffect(()=>setSearchDraft(searchTerm),[searchTerm]);
  const [detailOrderId, setLocalDetailOrderId] = useState<string | undefined>(()=>new URLSearchParams(location.search).get("paperOrder") || undefined);
  const setDetailOrderId=(id?:string)=>{setLocalDetailOrderId(id);if(!id)controller.clearLinkedOrder();};
  const detailRequest=useRef(0);
  const [detailLoading,setDetailLoading]=useState(false);
  const [detailError,setDetailError]=useState('');
  const detailOrder = detailLoading||detailError ? undefined : (controller.selectedOrder?.id === detailOrderId ? controller.selectedOrder : undefined) || ((!detailOrderId || controller.linkedOrderDetail?.id === detailOrderId) ? controller.linkedOrderDetail : undefined);
  useDetailScrollLock(Boolean(detailOrderId||detailOrder));
  const legacyRefresh = useArchiveLegacyRefresh(currentUser, controller.acceptRefreshedOrder, controller.refreshArchiveSummary);
  const listedOrders = searchedOrders.filter(order => !overview || order.shop.id === currentUser?.shopId);
  const refreshReport = legacyRefresh.report ? <Alert style={{ marginBottom: 12 }} showIcon
    type={legacyRefresh.report.failures.length ? "warning" : "success"}
    title={`润丰更新完成：成功 ${legacyRefresh.report.succeeded} 单，失败 ${legacyRefresh.report.failures.length} 单`}
    description={legacyRefresh.report.failures.length ? <ul style={{ paddingLeft: 18, marginBottom: 0 }}>{legacyRefresh.report.failures.map(failure =>
      <li key={failure.id}>{failure.id}：{failure.message}</li>)}</ul> : "委托单已更新，可查看详情或打印。"} /> : null;
  const [dispatchOrder, setDispatchOrder] = useState<WorkOrder>();
  const canAssign = (order: WorkOrder) => dispatchEnabled && ["advisor","manager"].includes(role) && order.shop.id===currentUser?.shopId && workOrderDisplayStatus(order) === "待派工" && (!order.technician || order.technician === "待派工");
  const canOpenDispatch = Boolean(detailOrder && dispatchEnabled && (["advisor","manager"].includes(role)||hasRole(currentUser,'frontdesk'))
    && detailOrder.shop.id === currentUser?.shopId && !["草稿","待客户签字","待处理纸质委托书"].includes(detailOrder.status));
  const openRepairProjects = canOpenDispatch && detailOrder ? () => {
    const orderId = detailOrder.id;
    setDetailOrderId(undefined);
    controller.openDispatch(orderId, 'repairs');
  } : undefined;
  const [deleteError, setDeleteError] = useState("");
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  useEffect(()=>{detailRequest.current++;setDetailLoading(false);setDetailError('');return()=>{detailRequest.current++;};},[currentUser?.id]);
  async function openDetail(order: WorkOrderListItem) {
    const generation=++detailRequest.current;
    setDetailLoading(true);setDetailError('');
    setDetailOrderId(order.id);
    try {
      const full=await workOrderApi.get(order.id);
      if(generation!==detailRequest.current)return;
      selectOrder(full);
    } catch(error) {if(generation===detailRequest.current)setDetailError(error instanceof Error?error.message:'详情加载失败');}
    finally {if(generation===detailRequest.current)setDetailLoading(false);}

    setDeleteError("");
    legacyRefresh.clearReport();
    signature.clearError();
  }

  function resumeDraft(order: WorkOrder) {
    selectOrder(order);
    setDetailOrderId(undefined);
    setActiveNav("委托开单");
  }

  const canManageDraft = Boolean(
    detailOrder?.status === "草稿" && detailOrder.shop.id === currentUser?.shopId
    && (role === "manager" || isOrderAdvisor(detailOrder.advisorUserId, detailOrder.advisor, currentUser))
  );

  const canEditUnsigned = Boolean(canCreateOrder(currentUser) && detailOrder && isUnsignedOrderEditable(detailOrder)
    && detailOrder.shop.id === currentUser?.shopId
    && (role === "manager" || isOrderAdvisor(detailOrder.advisorUserId, detailOrder.advisor, currentUser)));

  async function handleDeleteDraft(order: WorkOrder) {
    setDeleteError("");
    const error = await deleteDraft(order);
    if (error) {
      setDeleteError(error);
      return;
    }
    setDetailOrderId(undefined);
  }

  return (
    <Card className="panel lower-panel workbench-archive">
      <div className="panel-header archive-header">
        {overview && <h2>工单全览</h2>}
        <div className="workbench-archive-actions">
        {["advisor","manager"].includes(role)&&<PendingRepairFollowups user={controller.currentUser||undefined}/>}
        {["advisor", "manager"].includes(role) && <Popconfirm title="更新全部润丰委托单？" description={<div className="archive-refresh-description">更新全部已同步且有权限的委托单，不受搜索和分页影响。保留签名、照片和维修进度；更新期间请保持页面打开。</div>} okText="开始更新" cancelText="取消" onConfirm={() => void legacyRefresh.refreshAll()} disabled={Boolean(legacyRefresh.progress)}>
          <Button aria-label="全部从润丰更新" loading={Boolean(legacyRefresh.progress)} disabled={Boolean(legacyRefresh.progress)}>
            {legacyRefresh.progress ? `正在更新 ${legacyRefresh.progress.done}/${legacyRefresh.progress.total}` : "润丰更新"}
          </Button>
        </Popconfirm>}
        </div>
      </div>
      <div className="archive-search-row">
        <Input.Search className="archive-search" aria-label="搜索归档委托单" value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} onSearch={setSearchTerm} placeholder="搜索车牌 / VIN / 工单号 / 派工号" allowClear />
        <RefreshButton aria-label="刷新列表" loading={ordersLoading} onClick={() => void controller.refreshWorkbench()} label="刷新"/>
      </div>
      {refreshReport}
      <div ref={filterAnchor} className="archive-filter-anchor"><ArchiveFilterBar key={currentUser?.id} archive={controller.archive} isMobile={isMobile} /></div>

      {isMobile ? (
        <Spin spinning={ordersLoading} description="正在加载委托单…">
        <div className="archive-mobile-list" aria-busy={ordersLoading} style={ordersLoading ? { minHeight: 180 } : undefined}>
          {listedOrders.length ? listedOrders.map((order) => (
            <button className={order.id === selectedId ? "archive-order-card selected" : "archive-order-card"} type="button" key={order.id} onClick={() => openDetail(order)}>
              <div className="archive-order-card-main">
                <div className="archive-order-card-title">
                  <strong>{order.vehicle.plate || "未登记车牌"}</strong>
                  <span className="archive-order-statuses">
                    <StatusChip status={workOrderDisplayStatus(order)} />{order.legacyApproved && <Tag color="green">已审</Tag>}
                    <OrderLegacySyncStatus order={order} />
                    {order.isBaiyuanOrder && <Tag color="blue">百援</Tag>}{order.paperOrder && <Tag color="orange">纸质委托书</Tag>}
                  </span>
                </div>
                <span className="archive-order-owner">{order.customer.name || "未登记车主"}</span>
                <span className="archive-order-id"><span>派工单号</span><strong className={order.dispatchNo ? undefined : "unassigned"}>{order.dispatchNo || "暂无派工号"}</strong></span>
                <div className="archive-order-meta">
                  <span><b>服务顾问</b>{order.advisor || "-"}</span>
                  <span><b>创建时间</b>{archiveTimeLabel(order, "created")}</span>
                </div>
              </div>
              <ChevronRight size={18} />
            </button>
          )) : !ordersLoading && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无符合条件的委托单"><Button onClick={controller.archive.reset}>清空筛选</Button></Empty>}
        </div>
        </Spin>
      ) : (
        <ArchiveOrderTable listedOrders={listedOrders} ordersLoading={ordersLoading} selectedId={selectedId} openDetail={openDetail} onReset={controller.archive.reset}/>
      )}

      <ListPagination mobile={isMobile} page={controller.archive.page} total={controller.archive.total} loaded={listedOrders.length} loading={ordersLoading} onPage={controller.archive.setPage} onMore={controller.archive.loadMore}/>

      <Modal
        rootClassName="archive-detail-modal"
        transitionName={isMobile ? "" : undefined}
        open={Boolean(detailOrderId||detailOrder)}
        title="委托单详情"
        width={isMobile ? "calc(100vw - 16px)" : 1080}
        style={isMobile ? { top: 8, paddingBottom: 8 } : undefined}
        onCancel={() => {detailRequest.current++;setDetailLoading(false);setDetailOrderId(undefined);}}
        footer={overview ? <Button onClick={() => setDetailOrderId(undefined)}>关闭</Button> : (
          <div className="archive-detail-actions">
            {detailOrder && !detailOrder.paperOrder && ["草稿","待客户签字"].includes(detailOrder.status) && signature.canSign(detailOrder) && <Button type="primary" loading={signature.starting}
              onClick={() => void signature.start(detailOrder)}>{detailOrder.status === "草稿" ? "发起签字" : "继续签字"}</Button>}
            {detailOrder && legacyRefresh.canRefresh(detailOrder) && <Button icon={<RefreshCw size={16}/>} loading={Boolean(legacyRefresh.progress)}
              disabled={Boolean(legacyRefresh.progress)} onClick={() => void legacyRefresh.refresh([detailOrder])}>从润丰更新</Button>}
            {detailOrder && <WorkOrderPrintButton order={detailOrder} />}

            {canManageDraft && detailOrder ? (
              <Popconfirm
                title="确认删除这张草稿？"
                description="草稿及其照片、OCR 和操作记录将从系统中删除，无法恢复。"
                okText="确认删除"
                cancelText="取消"
                okButtonProps={{ danger: true }}
                onConfirm={() => handleDeleteDraft(detailOrder)}
              >
                <Button danger icon={<Trash2 size={16} />} loading={actionLoading === "delete"}>删除草稿</Button>
              </Popconfirm>
            ) : null}
            {canEditUnsigned && detailOrder ? (
              <Button type="primary" icon={<PencilLine size={16} />} onClick={() => resumeDraft(detailOrder)}>{detailOrder.status === "草稿" ? "继续编辑草稿" : "编辑委托单"}</Button>
            ) : null}
            {detailOrder && canAssign(detailOrder) && <Button type="primary" onClick={() => { setDispatchOrder(detailOrder); setDetailOrderId(undefined); }}>派工</Button>}
            {canOpenDispatch && detailOrder && <Button onClick={() => {
              const orderId = detailOrder.id;
              setDetailOrderId(undefined);
              controller.openDispatch(orderId);
            }}>查看派工单</Button>}
            <Button onClick={() => setDetailOrderId(undefined)}>关闭</Button>
          </div>
        )}
        styles={{ body: { overflowY: "auto" } }}
      >
        {detailLoading && <Spin/>}
        {detailError && <Alert type="error" title={detailError} action={<Button onClick={()=>{const row=listedOrders.find(order=>order.id===detailOrderId);if(row)void openDetail(row);}}>重试</Button>}/>}
        {overview && detailOrder ? <Suspense fallback={<Spin/>}><OrderOverviewDetail key={detailOrder.id} id={detailOrder.id} user={currentUser} onOpenRepairs={openRepairProjects}/></Suspense> : <>
        {detailOrder && <PaperOrderResolution key={`paper-${detailOrder.id}`} order={detailOrder} user={currentUser} onUpdated={controller.acceptRefreshedOrder} onEdit={resumeDraft}/>}
        {detailOrder && <div className="archive-detail-edit-actions">
          {canChangeDepartment(detailOrder, currentUser) && <DepartmentEdit key={detailOrder.id + currentUser?.id + detailOrder.updatedAtIso}
            order={detailOrder} disabled={Boolean(legacyRefresh.progress)} onUpdated={controller.acceptRefreshedOrder} />}
          <CustomerVehicleEditor key={`${detailOrder.id}-${currentUser?.id}`} order={detailOrder} user={currentUser}
          disabled={Boolean(legacyRefresh.progress)} onUpdated={order => { controller.acceptRefreshedOrder(order); controller.refreshArchiveSummary(); }} /></div>}
        {detailOrder && <CustomerVehicleUpdateNotice order={detailOrder} />}
        {refreshReport}
        {signature.error && <Alert type="error" showIcon title="发起签字失败" description={signature.error} style={{ marginBottom: 12 }} />}
        {deleteError ? <Alert type="error" showIcon title="删除草稿失败" description={deleteError} style={{ marginBottom: 12 }} /> : null}
        {detailOrder?.vehicleLicenseException?<div style={{marginBottom:16}}><VehicleLicenseExceptionNotice exception={detailOrder.vehicleLicenseException} current={isCurrentVehicleLicenseException(detailOrder.vehicleLicenseException,detailOrder.vehicle)} user={currentUser}/></div>:null}
        {detailOrder && <SignatureReview order={detailOrder} user={currentUser} onUpdated={controller.acceptRefreshedOrder} />}
        {detailOrder ? <OrderDetail key={detailOrder.id} order={detailOrder} isMobile={isMobile} user={currentUser} onUpdated={controller.acceptRefreshedOrder} onOpenRepairs={openRepairProjects}/> : null}
        </>}
      </Modal>
      {signature.session && <WorkOrderSignatureDialog key={signature.session.token} session={signature.session}
        completeSignature={signature.completeSignature} onOrderUpdated={controller.acceptRefreshedOrder} onClose={signature.close} />}
      {dispatchEnabled && dispatchOrder && currentUser && <QuickDispatchDialog key={dispatchOrder.id} orderId={dispatchOrder.id} user={currentUser} onClose={() => { setDispatchOrder(undefined); void controller.refreshWorkbench(); }} />}
    </Card>
  );
}

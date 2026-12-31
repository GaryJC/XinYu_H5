import { useDraftGuard } from "../work-orders/components/DraftGuard";
import {usePersonalWorkbench} from '../personal-workbench/usePersonalWorkbench';
import {PersonalMessageBell,PersonalNotificationPage} from '../personal-workbench/PersonalWorkbench';
import { lazy } from "../../shared/ui/recoverableLazy";
import { TodoOverview } from "./TodoOverview";
import { LoadingState } from "../../shared/ui/LoadingState";
import { userRoles } from "../../../../shared/roles.mjs";
import { hasRole, hasAnyRole, orderCreatorRoles, repairTenderRoles, vehicleManagerRoles } from "../../../../shared/roles.mjs";
import { EmployeeBindingGate } from "../employee-binding/EmployeeBindingGate";
import { Suspense, useEffect, useState } from "react";
import { ArrowLeft, ArrowUp, ClipboardCheck, Menu, ChevronRight, RefreshCcw, UserRound } from "lucide-react";
import { Alert, Button, Drawer, FloatButton, Grid, Layout, Select, Space } from "antd";
import { DevelopmentPersonaKey } from "../../../../shared/types";
import "./workbench.css";
import { roles } from "../work-orders/domain/workOrderDomain";
const OrdersArchive = lazy(() => import("./OrdersArchive").then(m => ({default:m.OrdersArchive})));
import { dispatchEnabled, isDispatchNavigation } from "../dispatch/dispatchAvailability";
import { useWorkbenchController } from "./useWorkbenchController";

const TechnicianCompletedProjects = lazy(() => import('../dispatch/TechnicianCompletedProjects').then(m => ({ default: m.TechnicianCompletedProjects })));

const ManagementDashboard = lazy(() => import('../operations-dashboard/ManagementDashboard').then(m=>({default:m.ManagementDashboard})));
const VehicleTripsPage = lazy(() => import('../vehicle-trips/VehicleTripsPage').then(m => ({ default: m.VehicleTripsPage })));
const CompanyVehiclesPage = lazy(() => import('../company-vehicles/CompanyVehiclesPage').then(m => ({ default: m.CompanyVehiclesPage })));

const RepairTendersPage = lazy(() => import('../repair-tenders/RepairTendersPage').then(m => ({ default: m.RepairTendersPage })));

const PurchaseDocumentsPage = lazy(() => import("../purchase-documents/PurchaseDocumentsPage").then(m => ({ default: m.PurchaseDocumentsPage })));

const ProcurementPage = lazy(() => import("../procurement/ProcurementPage").then(module => ({ default: module.ProcurementPage })));

const DispatchPage = lazy(() => import("../dispatch/DispatchPage").then(module => ({ default: module.DispatchPage })));

const WorkOrderEditor = lazy(() =>
  import("../work-orders/components/WorkOrderEditor").then((module) => ({ default: module.WorkOrderEditor }))
);
const ModulePanel = lazy(() =>
  import("./ModulePanel").then((module) => ({ default: module.ModulePanel }))
);

export function WorkbenchPage() {
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const isDevelopmentAuth = import.meta.env.DEV && !/DingTalk/i.test(navigator.userAgent);
  const [tripScope,setTripScope]=useState('all');
  const [menuOpen, setMenuOpen] = useState(false);
  const [devPersona, setDevPersona] = useState<DevelopmentPersonaKey>();
  const controller = useWorkbenchController();
  const {
    activeNav, role, orders, syncLabel,
    currentUser, visibleNavItems, counters, apiError, dashboard, users,
    devLoginLoading, loginForDevelopment
  } = controller;

  const { dialog, request: setActiveNav } = useDraftGuard(controller);
  const personal = usePersonalWorkbench(currentUser?.id, activeNav === '消息');
  useEffect(() => {
    if (!currentUser?.id) return;
    const url = new URL(location.href);
    if (!url.searchParams.has('personalTasks')) return;
    url.searchParams.delete('personalTasks');
    history.replaceState(null, '', url);
    setActiveNav('消息');
  }, [currentUser?.id, setActiveNav]);

  const bindingRequired = currentUser && hasRole(currentUser, 'technician') && !currentUser.legacyEmployeeCode && !['消息', '出车申请', '车辆管理', '委托开单', '进货单生成', '汽修招标'].includes(activeNav);

  const navigation = (
    <div className="navigation-shell workbench-navigation">
      <div className="brand">
        <div className="brand-mark"><ClipboardCheck size={20} /></div>
        <div><strong>修理委托</strong></div>
      </div>
      <nav className="nav-list" aria-label="主导航">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <Button
              type={activeNav === item.label ? "primary" : "text"}
              className="nav-item"
              aria-current={activeNav === item.label ? "page" : undefined}
              key={item.label}
              onClick={() => {
                setActiveNav(item.label);
                setMenuOpen(false);
              }}
            >
              <Icon size={18} /><span>{item.label}</span>
            </Button>
          );
        })}
      </nav>
    </div>
  );

  return (
    <Layout className={`app-shell workbench-shell${isMobile ? " has-mobile-bottom-nav" : ""}`}>
      {!isMobile ? <Layout.Sider className="sidebar" width={224}>{navigation}</Layout.Sider> : null}
      <Drawer className="mobile-drawer" placement="left" size={280} open={menuOpen} onClose={() => setMenuOpen(false)} styles={{ body: { padding: 16 } }}>
        {navigation}
      </Drawer>

      <Layout.Content className={activeNav === '数据看板' ? 'main dashboard-workspace' : 'main'}>
        <header className="topbar">
          <div className="topbar-title">
            <div>
              <h1>{activeNav === '消息' ? '我的事项' : activeNav}</h1>
              <p>{currentUser?.name ? `${currentUser.name} · ` : ''}{currentUser ? userRoles(currentUser).map(item => roles[item].name).join(' / ') : '请先登录'}</p>
            </div>
          </div>
          <div className="topbar-actions">
            {currentUser&&<PersonalMessageBell controller={personal} onOpen={()=>setActiveNav('消息')}/>}
            {!isMobile ? <div className="sync-state"><RefreshCcw size={15} /><span>{syncLabel}</span></div> : null}
            {isDevelopmentAuth ? (
              <Select
                className="dev-persona-switcher"
                aria-label="切换本地测试身份"
                placeholder={['数据看板', '汽修招标'].includes(activeNav) ? '切换身份' : '选择测试身份'}
                loading={devLoginLoading}
                disabled={devLoginLoading}
                value={devPersona}
                onChange={(value: DevelopmentPersonaKey) => {
                  setDevPersona(value);
                  void loginForDevelopment(value).finally(() => setDevPersona(undefined));
                }}
                options={[
                  { value: "advisor", label: "张三｜服务顾问" },
                  { value: "manager", label: "Gary｜公司管理员" },
                  { value: "frontdesk", label: "前台业务员｜测试" },
                  ...(dispatchEnabled ? [
                    { value: "warehouse", label: "仓管｜测试" },
                    { value: "technician", label: "李富强｜维修工（测试）" },
                    { value: "technician-peer", label: "维修工乙｜多人测试" },
                  ] : []),
                  { value: "employee", label: "普通员工｜出车申请" },
                  { value: "unassigned", label: "未分配岗位员工｜出车申请" },
                  { value: "disabled", label: "已停用员工" }
                ]}
              />
            ) : null}
            {import.meta.env.DEV && !['数据看板', '汽修招标'].includes(activeNav) ? <Space className="role-switcher">
              <UserRound size={16} />
              <span>{currentUser ? userRoles(currentUser).map(role=>roles[role].name).join(" · ") : "未登录"}</span>
            </Space> : null}
          </div>
        </header>

        {activeNav==='消息'&&currentUser&&<PersonalNotificationPage key={currentUser.id} controller={personal}/>}

        {bindingRequired && <EmployeeBindingGate key={currentUser.id} user={currentUser} onBound={controller.setCurrentUser} onDefer={() => setActiveNav('出车申请')} />}
        {activeNav === '出车申请' && currentUser && <Suspense fallback={<LoadingState label="正在加载出车申请…" />}><VehicleTripsPage key={currentUser.id} user={currentUser} initialScope={tripScope} /></Suspense>}
        {activeNav === '汽修招标' && currentUser && hasAnyRole(currentUser, repairTenderRoles) && <Suspense fallback={<LoadingState label="正在加载汽修招标…" />}><RepairTendersPage key={currentUser.id} /></Suspense>}
        {activeNav === '车辆管理' && currentUser && hasAnyRole(currentUser, vehicleManagerRoles) && <Suspense fallback={<LoadingState label="正在加载车辆管理…" />}><CompanyVehiclesPage key={currentUser.id} /></Suspense>}

        {activeNav === "进货单生成" && currentUser && hasAnyRole(currentUser, ["advisor", "manager","frontdesk"]) && <Suspense fallback={<LoadingState label="正在加载进货单生成…" />}><PurchaseDocumentsPage key={currentUser.id}/></Suspense>}

        {apiError ? <Alert className="error-box" type="warning" showIcon title="无法完成登录或加载数据" description={apiError} /> : null}

        {!dispatchEnabled && ["technician", "advisor", "warehouse"].includes(role) ? <Alert type="info" showIcon title="维修与检验功能暂未开放" /> : null}

        {controller.todoEntry?.nav===activeNav?<Button icon={<ArrowLeft size={16} aria-hidden="true" />} onClick={controller.returnFromTodo}>返回工作台</Button>:null}
        {!bindingRequired && currentUser && activeNav === "工作台" && hasAnyRole(currentUser,["manager","advisor","frontdesk"]) ? (
          <>
            {controller.todoError?<Alert type="warning" title={controller.todoError}/>:null}
            <TodoOverview key={currentUser?.id} counters={counters} canApprovePhotos={dispatchEnabled&&!!currentUser&&hasAnyRole(currentUser,['manager','advisor'])} photoApprovalCount={controller.photoApprovalCount} canApprove={!!currentUser&&hasRole(currentUser,'manager')} onTodo={controller.openTodo} onApprovals={()=>{setTripScope('pending');setActiveNav('出车申请');}}/>
            {isMobile && <section className="workbench-shortcuts" aria-label="快捷入口">
              <div className="workbench-section-heading"><h2>快捷入口</h2></div>
              <div className="workbench-shortcut-grid">{visibleNavItems.filter(item => !['工作台', '车辆管理', '数据看板', '权限设置', '配件竞价', '工单全览', '进货单生成'].includes(item.label)).map(item => {
                const Icon = item.icon;
                return <button type="button" key={item.label} onClick={() => setActiveNav(item.label)}><span className="shortcut-icon"><Icon size={21} aria-hidden="true" /></span><span className="shortcut-label">{item.label}</span><ChevronRight className="shortcut-arrow" size={16} aria-hidden="true" /></button>;
              })}</div>
            </section>}
            {hasAnyRole(currentUser,['manager','advisor','frontdesk'])&&<Suspense fallback={<LoadingState label="正在加载工单…" />}><OrdersArchive controller={controller} /></Suspense>}
          </>
        ) : null}

        {!bindingRequired && activeNav === "工单全览" && currentUser && hasAnyRole(currentUser, ["advisor", "manager","frontdesk"]) ? <Suspense fallback={<LoadingState label="正在加载工单…" />}><OrdersArchive key={currentUser.id} controller={controller} overview/></Suspense> : null}

        {!bindingRequired && currentUser && hasAnyRole(currentUser, orderCreatorRoles) && activeNav === "委托开单" ? (
          <Suspense fallback={<LoadingState label="正在加载委托开单…" />}>
            <WorkOrderEditor controller={controller} onNew={() => setActiveNav("新建委托")} />
          </Suspense>
        ) : null}

        {!bindingRequired && dispatchEnabled && currentUser && activeNav !== "完工核对" && isDispatchNavigation(activeNav) ? (
          <Suspense fallback={<LoadingState label="正在加载派工模块…" />}>
            <DispatchPage key={`${currentUser.id}-${activeNav}-${controller.todoEntry?.key||0}`} user={currentUser} view={activeNav} initialStage={controller.todoEntry?.nav===activeNav?controller.todoEntry.stage:undefined}/>
          </Suspense>
        ) : null}

        {!bindingRequired && dispatchEnabled && activeNav === "完工核对" && currentUser && hasAnyRole(currentUser, ["technician", "outsourcing"]) && <Suspense fallback={<LoadingState label="正在加载完工项目…" />}><TechnicianCompletedProjects key={currentUser.id} user={currentUser}/></Suspense>}

        {!bindingRequired && activeNav === "配件竞价" && currentUser && hasAnyRole(currentUser, ["manager","warehouse"]) ? (
          <Suspense fallback={<LoadingState label="正在加载配件竞价…" />}><ProcurementPage key={currentUser.id} user={currentUser}/></Suspense>
        ) : null}

        {!bindingRequired && activeNav === "数据看板" && currentUser && hasRole(currentUser,'manager') && <Suspense fallback={<LoadingState label="正在加载运营看板…"/>}><ManagementDashboard key={`${currentUser.shopId}:${currentUser.id}`} user={currentUser}/></Suspense>}

        {!bindingRequired && currentUser && (activeNav === "权限设置") ? (
          <Suspense fallback={<LoadingState label="正在加载功能模块…" />}>
            <ModulePanel activeNav={activeNav} orders={[]} dashboard={dashboard} users={users} />
          </Suspense>
        ) : null}
      </Layout.Content>
      <FloatButton.BackTop className="workbench-back-top" style={{ bottom: isMobile ? `calc(var(--mobile-bottom-nav-height, 0px) + ${!bindingRequired && activeNav === "委托开单" ? 116 : 20}px)` : 48, right: isMobile ? 16 : 24, zIndex: 101 }} aria-label="回到顶部" tooltip={isMobile ? undefined : "回到顶部"} icon={<ArrowUp size={20} />} visibilityHeight={300} duration={isMobile ? 1 : 300}
        target={getWindowScrollTarget}
        onPointerDown={() => {
          // Dismiss the keyboard before BackTop starts scrolling, so focus does not pull the viewport back.
          const focused = document.activeElement;
          if (focused instanceof HTMLElement && (focused.matches('input, textarea') || focused.isContentEditable)) focused.blur();
        }} />
      {isMobile && <nav className="mobile-bottom-nav" aria-label="底部主导航">
        {visibleNavItems.slice(0, 3).map(item => {
          const Icon = item.icon;
          return <button type="button" key={item.label} aria-current={activeNav === item.label ? 'page' : undefined} onClick={() => { setActiveNav(item.label); setMenuOpen(false); }}><Icon size={20} /><span>{item.label}</span></button>;
        })}
        <button type="button" aria-label="打开菜单" aria-expanded={menuOpen} aria-current={!visibleNavItems.slice(0, 3).some(item => item.label === activeNav) ? 'page' : undefined} onClick={() => setMenuOpen(true)}><Menu size={20} /><span>更多</span></button>
      </nav>}

      {dialog}
    </Layout>
  );
}

function getWindowScrollTarget() { return window; }

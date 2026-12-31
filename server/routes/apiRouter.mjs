import { handleNotificationShortLink } from "./notificationShortLinkRouter.mjs";
import { updateOrderDepartment } from "../services/orderDepartmentService.mjs";
import { handleRepairTenders } from './repairTenderRouter.mjs';
import { handlePurchaseDocuments } from './purchaseDocumentRouter.mjs';
import { handleNotifications } from './notificationRouter.mjs';
import { isOrderEntryRequest } from "../domain/orderEntryAccess.mjs";
import { vehicleCorrectionService } from '../services/vehicleCorrectionService.mjs';
import { applicationRoles, orderCreatorRoles, hasAnyRole } from "../../shared/roles.mjs";
import { businessAnalytics, businessAnalyticsOrders } from '../services/businessAnalyticsService.mjs';
import { onsiteDashboard } from '../services/onsiteDashboardService.mjs';
import { operationsDashboard } from "../services/operationsDashboardService.mjs";
import { handleVehicleTrips, isSessionOnlyVehicleTripRequest } from "./vehicleTripRouter.mjs";
import { handleOrderOverview, handleOrderPhotoDownload } from './orderOverviewRouter.mjs';
import {handleVehicleLicenseHistory} from './vehicleLicenseHistoryRouter.mjs';
import { handlePendingRepairs } from './pendingRepairsRouter.mjs';
import { handlePrintPdfDownload, handlePrintPdfUpload } from "./printPdfRouter.mjs";
import { handleCustomerSignature } from "./customerSignatureRouter.mjs";
import { resolvePaperOrder, submitPaperDingTalkOrder } from "../services/paperOrderService.mjs";
import { saveWorkOrderPhoto, deleteWorkOrderPhotos } from "../services/workOrderPhotoService.mjs";
import { updateCustomerVehicle } from "../services/customerVehicleUpdateService.mjs";
import { refreshWorkOrderFromLegacy } from "../services/workOrderRefreshService.mjs";
import { handleSupplierPortal,handleProcurement } from "./procurementRouter.mjs";
import {reportVehicleLicenseException} from '../services/vehicleLicenseExceptionService.mjs';
import { employeeBindingService } from "../services/employeeBindingService.mjs";
import { assertEmployeeBound } from "../domain/employeeBinding.mjs";
import { DISPATCH_ROLES } from "../domain/dispatchPolicy.mjs";
import { handleDispatchRequest } from "./dispatchRouter.mjs";
import { executeDispatchAction } from "../services/dispatchService.mjs";
import { authenticateRequest, loginForDevelopment, loginWithDingTalk } from "../auth.mjs";
import {
  getWorkOrderDetail,
  createSignatureTokenForOrder,
  confirmCustomerSignature,
  createSettlementForOrder,
  createWorkOrder,
  dashboardSummary,
  deleteDraftWorkOrder,
  findWorkOrderByToken,
  healthCheck,
  listWorkOrders,
  signWorkOrderByToken,
  syncWorkOrderToPlatform,
  transitionWorkOrder,
  updateWorkOrder
} from "../db.mjs";
import { readJson, requestContext, sendJson } from "../http/response.mjs";
import { recognizeLicensePlate, recognizeVin } from "../ocr.mjs";
import { recognizeVehicleLicenseInput } from "../services/vehicleLicenseOcr.mjs";
import { measureStage } from "../http/requestTiming.mjs";
import {
  checkCompanyVehicleReferenceCode,
  createCompanyVehicleReference,
  lookupVehicleInCompanySystem,
  searchCompanyVehicleReferences
} from "../integrations/company/vehicleLookup.mjs";
import {
  getDingTalkIdentitySnapshot,
  listUsers,
  listAccessUsers
} from "../repositories/userRepository.mjs";
import { HttpError } from "../http/HttpError.mjs";
import { readStoredFile, readStoredThumbnail, saveUploadedFile } from "../storage.mjs";
import { requireAnyRole, requireAuthenticatedUser, requireTransitionRole } from "../domain/accessPolicy.mjs";
import { listLegacyDepartments } from "../repositories/legacyDepartmentRepository.mjs";
import { assertFileAccess, assertFileReadAccess, attachFileToOrder } from "../repositories/fileRepository.mjs";
import { assertOcrRecordAccess, assertWorkOrderAccess } from "../repositories/accessRepository.mjs";
import { confirmOcrRecord, createOcrRecord } from "../repositories/ocrRecordRepository.mjs";

export async function handleApiRequest(req, res, url) {
  if (await handleNotificationShortLink(req, res, url)) return true;
  if (await handleAppVersion(req, res, url)) return true;
  if (handleOrderPhotoDownload(req,res,url)) return true;
  if (handlePrintPdfDownload(req, res, url)) return true;
  if (await handleCustomerSignature(req, res, url)) return true;
  if (await handleSupplierPortal(req,res,url)) return true;
  if (req.method === "GET" && url.pathname === "/api/health") {
    if (process.env.DEPLOYMENT_RELEASE) res.setHeader("X-Deployment-Release", process.env.DEPLOYMENT_RELEASE);
    sendJson(res, 200, await healthCheck());
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/auth/dingtalk-login") {
    const { authCode } = await readJson(req);
    sendJson(res, 200, await loginWithDingTalk(authCode, requestContext(req)));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/auth/dev-login") {
    const { persona } = await readJson(req);
    sendJson(res, 200, await loginForDevelopment(persona, requestContext(req)));
    return true;
  }

  if (!url.pathname.startsWith("/api/")) return false;
  const sessionOnly = (req.method==='GET'&&url.pathname==='/api/inbox')
    || (req.method==='POST'&&url.pathname==='/api/inbox/read')
    || isSessionOnlyVehicleTripRequest(req.method,url);
  const currentUser = requireAuthenticatedUser(await authenticateRequest(req,{verifyRoles:!sessionOnly}));

  if (await handleNotifications(req, res, url, currentUser)) return true;


  if (req.method === "GET" && url.pathname === "/api/auth/me") {
    sendJson(res, 200, currentUser);
    return true;
  }

  if (await handleRepairTenders(req, res, url, currentUser)) return true;
  if (await handlePurchaseDocuments(req, res, url, currentUser)) return true;
  if (await handleVehicleTrips(req, res, url, currentUser)) return true;
  const overviewRead = (req.method==="GET" && /^\/api\/work-orders\/[^/]+\/overview$/.test(url.pathname))
    || (req.method==="POST" && /^\/api\/work-orders\/[^/]+\/photo-document$/.test(url.pathname));
  const orderEntry = isOrderEntryRequest(req.method, url.pathname);
  const inspectionRead = req.method==='GET' && (/^\/api\/dispatch\/tasks(?:\/[^/]+)?$/.test(url.pathname)
    || /^\/api\/work-orders\/[^/]+\/pending-repairs$/.test(url.pathname));
  const repairPhotoMutation = ['POST','DELETE'].includes(req.method) && /^\/api\/dispatch\/tasks\/[^/]+\/photos$/.test(url.pathname);
  const departmentMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/department$/);
  if (departmentMatch && req.method === "PATCH") {
    requireAnyRole(currentUser, orderCreatorRoles);
    sendJson(res, 200, await updateOrderDepartment(decodeURIComponent(departmentMatch[1]), await readJson(req), currentUser));
    return true;
  }

  const correction = req.method === 'POST' && url.pathname.match(/^\/api\/company-system\/vehicles\/corrections\/(preview|confirm)$/);
  if (correction) {
    requireAnyRole(currentUser, orderCreatorRoles);
    sendJson(res, 200, await vehicleCorrectionService[correction[1]](currentUser, await readJson(req)));
    return true;
  }

  if (orderEntry) requireAnyRole(currentUser, applicationRoles);
  else if(overviewRead) requireAnyRole(currentUser, ["advisor","manager","frontdesk"]);
  else if(inspectionRead || repairPhotoMutation) requireAnyRole(currentUser, DISPATCH_ROLES);
  else requireAnyRole(currentUser, ["advisor", "manager", "technician", "warehouse", "outsourcing"]);
  if(await handleVehicleLicenseHistory(req,res,url,currentUser))return true;

  if (req.method === "GET" && url.pathname === "/api/auth/employee-binding") {
    sendJson(res, 200, await employeeBindingService.status(currentUser));
    return true;
  }
  if (req.method === "POST" && url.pathname === "/api/auth/employee-binding") {
    const { employeeCode } = await readJson(req);
    sendJson(res, 200, await employeeBindingService.confirm(currentUser, employeeCode));
    return true;
  }
  if (await handleProcurement(req,res,url,currentUser)) return true;
  if (!orderEntry) assertEmployeeBound(currentUser);
  if (await handleOrderOverview(req,res,url,currentUser)) return true;
  if (await handlePrintPdfUpload(req, res, url, currentUser)) return true;
  if (await handlePendingRepairs(req,res,url,currentUser)) return true;
  if (await handleDispatchRequest(req, res, url, currentUser)) return true;

  if (req.method === "GET" && url.pathname === "/api/work-orders") {
    sendJson(res, 200, await listWorkOrders(currentUser.role, currentUser, Object.fromEntries(url.searchParams)));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/users") {
    sendJson(res, 200, await listUsers(currentUser.shopId));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/company-system/departments") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    sendJson(res, 200, await listLegacyDepartments());
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/admin/access-users") {
    requireManager(currentUser);
    sendJson(res,200,await listAccessUsers(currentUser.shopId));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/admin/dingtalk-mappings") {
    requireManager(currentUser);
    throw new HttpError(410, "已取消对接规则，请直接在钉钉分配页面与权限中列出的角色");
  }

  if (req.method === "GET" && url.pathname === "/api/admin/dingtalk-identity") {
    requireManager(currentUser);
    sendJson(res, 200, await getDingTalkIdentitySnapshot(currentUser.dingtalkUserId));
    return true;
  }

  if (req.method === "PUT" && url.pathname === "/api/admin/dingtalk-role-mappings") {
    requireManager(currentUser);
    throw new HttpError(410, "无需配置角色 ID 或部门映射，请直接在钉钉分配角色");
  }

  if (req.method === "PUT" && url.pathname === "/api/admin/dingtalk-department-mappings") {
    requireManager(currentUser);
    throw new HttpError(410, "无需配置角色 ID 或部门映射，请直接在钉钉分配角色");
  }

  if (req.method === "GET" && url.pathname === "/api/dashboard/analytics") {
    requireManager(currentUser);
    const period = url.searchParams.has("month")
      ? {month:url.searchParams.get("month")}
      : Number(url.searchParams.get("days")||30);
    sendJson(res,200,await businessAnalytics(currentUser,period));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/dashboard/analytics/orders") {
    requireManager(currentUser);
    sendJson(res,200,await businessAnalyticsOrders(currentUser,Object.fromEntries(url.searchParams)));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/dashboard/onsite") {
    requireManager(currentUser);
    sendJson(res,200,await onsiteDashboard(currentUser,Object.fromEntries(url.searchParams)));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/dashboard/operations") {
    requireManager(currentUser);
    sendJson(res,200,await operationsDashboard(currentUser));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/dashboard") {
    sendJson(res, 200, await dashboardSummary(currentUser.role, currentUser));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/ocr/vehicle-license") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    const input = await readJson(req);
    sendJson(res, 200, await recognizeVehicleLicenseInput(input, currentUser));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/ocr/license-plate") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    const { imageBase64 } = await readJson(req);
    sendJson(res, 200, await recognizeLicensePlate(imageBase64));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/ocr/vin") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    const { imageBase64 } = await readJson(req);
    sendJson(res, 200, await recognizeVin(imageBase64));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/company-system/vehicles/lookup") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    const input = await readJson(req);
    sendJson(res, 200, await measureStage("vehicle_lookup", () => lookupVehicleInCompanySystem(input, hasAnyRole(currentUser, orderCreatorRoles))));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/company-system/vehicle-references/search") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    sendJson(res, 200, await searchCompanyVehicleReferences(await readJson(req)));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/company-system/vehicle-references/code-check") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    sendJson(res, 200, await checkCompanyVehicleReferenceCode(await readJson(req)));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/company-system/vehicle-references") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    sendJson(res, 201, await createCompanyVehicleReference(await readJson(req)));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/files") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    const { orderId, kind, fileName, mimeType, imageBase64 } = await readJson(req);
    if (String(kind).startsWith("trip_")) throw new HttpError(400, "出车附件请通过出车申请上传");
    if (["repair_completed_photo", "repair_parts_photo", "repair_progress_photo", "vehicle_nameplate_photo"].includes(kind)) throw new HttpError(400, "维修照片请通过维修任务上传");
    if (orderId) await assertWorkOrderAccess(orderId, currentUser);
    sendJson(res, 201, await saveUploadedFile({ orderId, kind, fileName, mimeType, imageBase64, uploadedBy: currentUser.id }));
    return true;
  }

  const fileContentMatch = url.pathname.match(/^\/api\/files\/([^/]+)\/content$/);
  if (fileContentMatch && req.method === "GET") {
    const started = performance.now();
    await assertFileReadAccess(fileContentMatch[1], currentUser);
    const accessMs = performance.now() - started;
    const thumbnail = url.searchParams.get("size") === "thumbnail";
    const { record, body, mimeType } = thumbnail
      ? await readStoredThumbnail(fileContentMatch[1])
      : await readStoredFile(fileContentMatch[1]);
    res.statusCode = 200;
    res.setHeader("Content-Type", mimeType || record.mimeType || "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader("Content-Length", body.byteLength);
    res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(record.originalName || record.id)}"`);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.setHeader("Vary", "Authorization");
    res.setHeader("Server-Timing", `file_access;dur=${accessMs.toFixed(1)}, file_storage;dur=${(performance.now() - started - accessMs).toFixed(1)}`);
    res.end(body);
    return true;
  }

  const fileAttachMatch = url.pathname.match(/^\/api\/files\/([^/]+)\/attach$/);
  if (fileAttachMatch && req.method === "POST") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    const { orderId } = await readJson(req);
    await assertFileAccess(fileAttachMatch[1], currentUser);
    await assertWorkOrderAccess(orderId, currentUser);
    sendJson(res, 200, await attachFileToOrder(fileAttachMatch[1], orderId));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/work-orders") {
    requireAnyRole(currentUser, orderCreatorRoles);
    const { draft, actor } = await readJson(req);
    sendJson(res, 201, await createWorkOrder({ ...draft, shop: { ...draft?.shop, id: currentUser.shopId }, advisor: currentUser.name }, currentUser.name || actor, currentUser));
    return true;
  }

  const licenseExceptionMatch=url.pathname.match(/^\/api\/work-orders\/([^/]+)\/license-exception$/);
  if(licenseExceptionMatch && req.method==='POST') {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    sendJson(res,200,await reportVehicleLicenseException(currentUser,decodeURIComponent(licenseExceptionMatch[1]),await readJson(req)));return true;
  }
  const workOrderMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)$/);
  if(workOrderMatch && req.method==='GET') {
    requireAnyRole(currentUser, applicationRoles);
    sendJson(res,200,await getWorkOrderDetail(decodeURIComponent(workOrderMatch[1]),currentUser));return true;
  }
  if (workOrderMatch && req.method === "PUT") {
    requireAnyRole(currentUser, orderCreatorRoles);
    const { order, actor, action } = await readJson(req);
    if (!order || order.id !== workOrderMatch[1]) {
      sendJson(res, 400, { error: "委托单参数不一致" });
      return true;
    }
    sendJson(res, 200, await updateWorkOrder(order, currentUser.name || actor, action, currentUser));
    return true;
  }

  if (workOrderMatch && req.method === "DELETE") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    sendJson(res, 200, await deleteDraftWorkOrder(workOrderMatch[1], undefined, currentUser));
    return true;
  }

  const paperMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/paper-order\/(resolve|submit)$/);
  if (paperMatch && req.method === "POST") {
    requireAnyRole(currentUser, orderCreatorRoles);
    const id = decodeURIComponent(paperMatch[1]);
    sendJson(res, 200, paperMatch[2] === "resolve"
      ? await resolvePaperOrder(id, await readJson(req), currentUser)
      : await submitPaperDingTalkOrder(id, currentUser));
    return true;
  }

  const customerVehicleMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/customer-vehicle$/);
  if (customerVehicleMatch && req.method === "PATCH") {
    requireAnyRole(currentUser, ["advisor", "manager"]);
    sendJson(res, 200, await updateCustomerVehicle(decodeURIComponent(customerVehicleMatch[1]), await readJson(req), currentUser));
    return true;
  }

  const photoMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/photos$/);
  if (photoMatch && req.method === "POST") {
    requireAnyRole(currentUser, ["advisor", "manager"]);
    sendJson(res, 200, await saveWorkOrderPhoto(decodeURIComponent(photoMatch[1]), await readJson(req), currentUser));
    return true;
  }

  if (photoMatch && req.method === "DELETE") {
    requireAnyRole(currentUser, ["advisor", "manager"]);
    sendJson(res, 200, await deleteWorkOrderPhotos(decodeURIComponent(photoMatch[1]), await readJson(req), currentUser));
    return true;
  }

  const refreshMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/refresh-from-runfeng$/);
  if (refreshMatch && req.method === "POST") {
    requireAnyRole(currentUser, ["advisor", "manager"]);
    sendJson(res, 200, await refreshWorkOrderFromLegacy(decodeURIComponent(refreshMatch[1]), currentUser));
    return true;
  }

  const transitionMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/transition$/);
  if (transitionMatch && req.method === "POST") {
    const { status, actor, action, patch = {} } = await readJson(req);
    if (["维修中", "待结算"].includes(status)) {
      throw new HttpError(409, "请在派工模块完成接单、开工和检验，不能直接跳转维修状态");
    }
    requireTransitionRole(currentUser, status);
    await assertWorkOrderAccess(transitionMatch[1], currentUser);
    sendJson(res, 200, await transitionWorkOrder(transitionMatch[1], status, currentUser.name || actor, action, patch));
    return true;
  }

  const confirmSignatureMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/confirm-customer-signature$/);
  if (confirmSignatureMatch && req.method === "POST") {
    requireAnyRole(currentUser, ["advisor", "manager"]);
    sendJson(res, 200, await confirmCustomerSignature(confirmSignatureMatch[1], currentUser));
    return true;
  }

  const tokenMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/signature-token$/);
  if (tokenMatch && req.method === "POST") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    const { actor, renew, signatureMode } = await readJson(req);
    sendJson(res, 200, await createSignatureTokenForOrder(tokenMatch[1], currentUser.name || actor, { renew: renew === true, signatureMode, user: currentUser }));
    return true;
  }

  const ocrMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/ocr-records$/);
  if (ocrMatch && req.method === "POST") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    if (ocrMatch[1] !== "draft") await assertWorkOrderAccess(ocrMatch[1], currentUser);
    const body = await readJson(req);
    if (!body.fileId || typeof body.fileId !== "string") throw new HttpError(400, "OCR 记录缺少有效文件");
    await assertFileAccess(body.fileId, currentUser);
    sendJson(res, 201, await measureStage("ocr_record", () => createOcrRecord({ ...body, orderId: ocrMatch[1] === "draft" ? null : ocrMatch[1] })));
    return true;
  }

  const ocrConfirmMatch = url.pathname.match(/^\/api\/ocr-records\/([^/]+)\/confirm$/);
  if (ocrConfirmMatch && req.method === "POST") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    await assertOcrRecordAccess(ocrConfirmMatch[1], currentUser);
    const { value, actor } = await readJson(req);
    sendJson(res, 200, await confirmOcrRecord(ocrConfirmMatch[1], value, currentUser.name || actor));
    return true;
  }

  const platformMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/platform-sync$/);
  if (platformMatch && req.method === "POST") {
    requireAnyRole(currentUser, ["advisor", "manager"]);
    await assertWorkOrderAccess(platformMatch[1], currentUser);
    const { actor } = await readJson(req);
    sendJson(res, 200, await syncWorkOrderToPlatform(platformMatch[1], currentUser.name || actor));
    return true;
  }

  const itemActionMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/repair-items\/([^/]+)\/action$/);
  if (itemActionMatch && req.method === "POST") {
    const body = await readJson(req);
    if (!["pick", "start", "finish", "inspect"].includes(body.action)) throw new HttpError(409, "请在派工模块整单派工");
    if (body.action === "inspect") throw new HttpError(409, "请在派工模块完成整单检验");
    sendJson(res, 200, await executeDispatchAction(currentUser, itemActionMatch[1], {
      action: body.action, itemId: Number(itemActionMatch[2]), expectedVersion: body.expectedVersion, requestId: body.requestId
    }));
    return true;
  }

  const settlementMatch = url.pathname.match(/^\/api\/work-orders\/([^/]+)\/settlement-statements$/);
  if (settlementMatch && req.method === "POST") {
    requireAnyRole(currentUser, ["advisor", "manager"]);
    await assertWorkOrderAccess(settlementMatch[1], currentUser);
    const { actor } = await readJson(req);
    sendJson(res, 200, await createSettlementForOrder(settlementMatch[1], currentUser.name || actor));
    return true;
  }

  const signatureMatch = url.pathname.match(/^\/api\/signatures\/([^/]+)$/);
  if (signatureMatch && req.method === "GET") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    const order = await findWorkOrderByToken(signatureMatch[1]);
    if (order) await assertWorkOrderAccess(order.id, currentUser);
    sendJson(res, order ? 200 : 404, order || { error: "签字会话不存在或已失效" });
    return true;
  }

  const signMatch = url.pathname.match(/^\/api\/signatures\/([^/]+)\/sign$/);
  if (signMatch && req.method === "POST") {
    requireAnyRole(currentUser, orderEntry ? applicationRoles : ["advisor", "manager"]);
    const order = await findWorkOrderByToken(signMatch[1]);
    if (!order) throw new HttpError(404, "签字会话不存在或已失效");
    await assertWorkOrderAccess(order.id, currentUser);
    const { signature, signatureFileId } = await readJson(req);
    sendJson(res, 200, await signWorkOrderByToken(signMatch[1], signature, signatureFileId, undefined, currentUser));
    return true;
  }

  sendJson(res, 404, { error: "Not found" });
  return true;
}

function requireManager(user) {
  requireAnyRole(user, ["manager"], "仅公司管理员可以配置钉钉组织映射");
}
import { handleAppVersion } from './appVersionRouter.mjs';

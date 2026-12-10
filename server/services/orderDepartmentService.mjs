import { transaction } from "../database/pool.mjs";
import { findWorkOrderById } from "../db.mjs";
import { HttpError } from "../http/HttpError.mjs";
import { canChangeDepartment, selectableDepartment } from "../../shared/orderDepartment.mjs";
import { listLegacyDepartments } from "../repositories/legacyDepartmentRepository.mjs";
import { lockDepartmentOrder, saveDepartment, changeQueuedDepartment, writeLegacyDepartment } from "../repositories/orderDepartmentRepository.mjs";

export async function updateOrderDepartment(id, input, actor, dependencies = {}) {
  const { runTransaction = transaction, listDepartments = listLegacyDepartments,
    writeLegacy = writeLegacyDepartment, readOrder = findWorkOrderById } = dependencies;
  if (!input || typeof input.code !== "string" || !input.code.trim() || typeof input.expectedCode !== "string"
    || typeof input.expectedUpdatedAt !== "string" || !Number.isFinite(Date.parse(input.expectedUpdatedAt))
    || Object.keys(input).some(key => !["code", "expectedCode", "expectedUpdatedAt"].includes(key)))
    throw new HttpError(400, "请选择部门并提交原单版本");

  return runTransaction(async client => {
    const row = await lockDepartmentOrder(client, id);
    const order = {
      status: row.status, shop: { id: row.shop_id }, advisorUserId: row.advisor_user_id, advisor: row.advisor,
      legacyApproved: row.legacy_approved, customerSignatureReview: row.customer_signature_review,
      updatedAtIso: row.updated_at.toISOString()
    };
    if (!canChangeDepartment(order, actor)) throw new HttpError(403, "无权修改该委托单的部门或单据已锁定");
    if (row.department_code === input.code) return readOrder(client, id);
    if (row.department_code !== input.expectedCode || order.updatedAtIso !== input.expectedUpdatedAt)
      throw new HttpError(409, "委托单已更新，请刷新后重新选择部门");
    const matches = (await listDepartments()).filter(item => item.code === input.code && selectableDepartment(item));
    if (matches.length !== 1) throw new HttpError(400, "所选部门不可用，请重新选择");
    const { code, name } = matches[0];
    const department = { code, name };
    const linked = Boolean(row.dispatch_no || row.legacy_reid || row.legacy_document_no);
    if (row.legacy_sync_status === "pending" && !linked) {
      await changeQueuedDepartment(client, row, department);
    } else if (row.legacy_sync_status !== "synced" &&
      !(row.status === "待客户签字" && !linked && row.legacy_sync_status === "not_applicable" && Number(row.legacy_sync_revision) === 0)) {
      throw new HttpError(409, "请等待润丰同步完成后刷新再修改部门");
    }
    await saveDepartment(client, row, department, actor);
    const updated = await readOrder(client, id);
    if (row.legacy_sync_status === "synced") {
      try {
        await writeLegacy(row, department);
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(502, "润丰部门更新未确认，请用相同部门重试");
      }
    }
    return updated;
  });
}

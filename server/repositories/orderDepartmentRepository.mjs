import { HttpError } from "../http/HttpError.mjs";
import { executeSqlServerTransaction } from "../database/sqlServerPool.mjs";
import { writebackAllowed } from "../domain/repairWriteback.mjs";
import { LEGACY_REPAIR_HEADERS, assertLegacyRepairHeaders } from "./legacyRepairWritebackRepository.mjs";

export async function lockDepartmentOrder(client, id) {
  const { rows } = await client.query("select * from work_orders where id=$1 for update", [id]);
  if (!rows.length) throw new HttpError(404, "委托单不存在");
  return rows[0];
}

export async function changeQueuedDepartment(client, row, department) {
  // A claimed event may have already created a document even when its ACK is missing.
  const result = await client.query(`
    update legacy_sync_outbox set payload=jsonb_set(payload,'{order,department}',$2::jsonb)
    where order_id=$1 and revision=$3 and event_type='created' and status='pending'
      and attempt_count=0 and payload#>>'{order,department,code}'=$4
      and event_id in (select event_id from legacy_sync_outbox
        where order_id=$1 and revision=$3 for update skip locked)`,
    [row.id, department, row.legacy_sync_revision, row.department_code]);
  if (result.rowCount !== 1) throw new HttpError(409, "润丰已开始处理，请在同步完成后刷新重试");
}

export async function saveDepartment(client, row, department, actor) {
  await client.query(`update work_orders set department_code=$2,department_name=$3,
    updated_at=clock_timestamp() where id=$1`, [row.id, department.code, department.name]);
  await client.query("insert into audit_logs(order_id,actor,action) values($1,$2,$3)",
    [row.id, actor.name, `修改部门：${row.department_code} ${row.department_name} → ${department.code} ${department.name}`]);
}

export async function writeLegacyDepartment(row, department) {
  if (!writebackAllowed(row.dispatch_no) || process.env.RUNFENG_REPAIR_WRITEBACK_MODE === "mock")
    throw new HttpError(409, "该派工号尚未启用润丰写回，请联系管理员");
  return updateLegacyDepartmentHeaders(row, department, executeSqlServerTransaction);
}

export async function updateLegacyDepartmentHeaders(row, department, runTransaction) {
  const documentNo = Number(row.legacy_document_no);
  if (!/^[A-Z][0-9]{1,19}$/.test(row.dispatch_no) || !Number.isSafeInteger(documentNo) || documentNo < 1
    || !row.vehicle_plate || !row.department_code || department.code.length > 50)
    throw new HttpError(409, "润丰关联信息不完整，请先核对派工单");
  return runTransaction(async execute => {
    const bind = (request, sql) => request.input("dispatch_no", sql.VarChar(20), row.dispatch_no);
    const { recordset: headers } = await execute(LEGACY_REPAIR_HEADERS, bind);
    // Repeating a save after a lost commit acknowledgement must also repair the H5 copy.
    const applied = headers.every(header => header.department === department.code);
    const validate = (rows, departmentCode) => {
      try {
        assertLegacyRepairHeaders(rows, { plate: row.vehicle_plate, documentNo, departmentCode });
      } catch {
        throw new HttpError(409, "润丰内外单信息不一致，或单据已审核、结算、删除，请核对后再改部门");
      }
    };
    validate(headers, applied ? department.code : row.department_code);
    if (applied) return;
    await execute(`update dbo.qxwxb set bm=@target
      where RTRIM(pgd)=@dispatch_no and dh=@dh and RTRIM(bm)=@original`, (request, sql) => {
      bind(request, sql);
      request.input("dh", sql.Int, documentNo);
      request.input("original", sql.VarChar(50), row.department_code);
      request.input("target", sql.VarChar(50), department.code);
    });
    const result = await execute(LEGACY_REPAIR_HEADERS, bind);
    if (result.recordset.length !== headers.length) throw new HttpError(409, "润丰单据发生变化，请重新核对");
    validate(result.recordset, department.code);
  });
}

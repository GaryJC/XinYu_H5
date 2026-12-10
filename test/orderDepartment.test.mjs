import test from "node:test";
import assert from "node:assert/strict";
import { updateLegacyDepartmentHeaders } from "../server/repositories/orderDepartmentRepository.mjs";
import { canChangeDepartment, selectableDepartment } from "../shared/orderDepartment.mjs";

const row = { vehicle_plate: "鲁B12345", dispatch_no: "A67890", department_code: "A", legacy_document_no: 129 };
const target = { code: "B", name: "保险部" };
const header = { wd: "", plate: row.vehicle_plate, department: "A", dh: 129 };
const external = { ...header, wd: "1" };

test("department correction restricts store, owner, approval and selectable departments", () => {
  const order = { status: "维修中", shop: { id: "hq" }, advisorUserId: "owner", updatedAtIso: "2026-12-10" };
  const user = { role: "advisor", active: true, id: "owner", shopId: "hq" };
  assert.ok(canChangeDepartment(order, user));
  assert.ok(canChangeDepartment(order, { ...user, role: "manager", id: "admin" }));
  for (const change of [{ shopId: "other" }, { role: "technician" }, { id: "other" }, { active: false }])
    assert.equal(canChangeDepartment(order, { ...user, ...change }), false);
  assert.equal(canChangeDepartment({ ...order, legacyApproved: true }, user), false);
  assert.equal(canChangeDepartment({ ...order, status: "完成" }, user), false);
  assert.equal(selectableDepartment({ code: "M", name: "机电二部" }), false);
});

test("both Runfeng headers retain the dispatch number, retries recognize a committed change", async () => {
  let records = [header, external];
  let writes = 0;
  const transact = work => work(async (query, bind) => {
    const args = {};
    bind({input(key, type, value) {args[key] = value;}}, {VarChar: n => n});
    assert.equal(args.dispatch_no, row.dispatch_no);
    if (query.startsWith("update")) {
      assert.match(query, /set bm=@target\s+where/);
      assert.equal(args.original, "A");
      assert.equal(args.target, "B");
      assert.equal(args.dh, 129);
      records = records.map(item => ({ ...item, department: args.target }));
      writes++;
    }
    return { recordset: records };
  });
  await updateLegacyDepartmentHeaders(row, target, transact);
  await updateLegacyDepartmentHeaders(row, target, transact);
  assert.equal(writes, 1);
  for (const invalid of [[], [external], [header, header], [header, { ...external, department: "B" }],
    [{ ...header, dh: 130 }], [{ ...header, plate: "鲁B00000" }], [{ ...header, approved: "1" }],
    [{ ...header, settled: "20261210" }], [{ ...header, deleted: "1" }]]) {
    records = invalid;
    await assert.rejects(updateLegacyDepartmentHeaders(row, target, transact), { status: 409 });
  }
  assert.equal(writes, 1);
});

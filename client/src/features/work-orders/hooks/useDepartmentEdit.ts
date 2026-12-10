import { useEffect, useRef, useState } from "react";
import type { LegacyDepartment, WorkOrder } from "../../../../../shared/types";
import { selectableDepartment } from "../../../../../shared/orderDepartment.mjs";
import { useActionFeedback } from "../../../shared/ui/useActionFeedback";
import { workOrderApi } from "../api/workOrderApi";

export function useDepartmentEdit(order: WorkOrder, onUpdated: (order: WorkOrder) => void) {
  const [code, setCode] = useState<string>();
  const [options, setOptions] = useState<LegacyDepartment[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const busy = useRef(false);
  const feedback = useActionFeedback();
  useEffect(() => () => { generation.current++; }, []);

  async function open() {
    const request = ++generation.current;
    setCode(order.department.code);
    setError("");
    setOptions([]);
    setLoading(true);
    try {
      const items = (await workOrderApi.departments()).filter(selectableDepartment);
      if (request !== generation.current) return;
      setOptions(items);
      if (!items.length) setError("暂无可选部门，请核对润丰部门资料");
    } catch (reason) {
      if (request === generation.current) setError(reason instanceof Error ? reason.message : "部门加载失败");
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }

  function close() {
    if (busy.current) return;
    generation.current++;
    setCode(undefined);
  }

  async function save() {
    if (busy.current || !code || code === order.department.code || !order.updatedAtIso) return;
    const request = generation.current;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const updated = await workOrderApi.updateDepartment(order.id, {
        code, expectedCode: order.department.code, expectedUpdatedAt: order.updatedAtIso
      });
      if (request !== generation.current) return;
      setCode(undefined);
      onUpdated(updated);
      feedback.success("部门已修改为" + updated.department.name);
    } catch (reason) {
      if (request === generation.current) setError(reason instanceof Error ? reason.message : "修改部门失败");
    } finally {
      busy.current = false;
      if (request === generation.current) setSaving(false);
    }
  }

  return { open, close, save, code, setCode, options, loading, saving, error };
}

import type { ReactNode } from "react";
import { Alert, Button, Select, Space } from "antd";
import type { WorkOrder } from "../../../../../shared/types";
import { FormDialog } from "../../../shared/ui/BusinessForm";
import { useDepartmentEdit } from "../hooks/useDepartmentEdit";

export function DepartmentEdit({ order, onUpdated, compact = false, icon, disabled }: {
  order: WorkOrder;
  onUpdated: (order: WorkOrder) => void;
  compact?: boolean;
  icon?: ReactNode;
  disabled?: boolean;
}) {
  const edit = useDepartmentEdit(order, onUpdated);
  return <>
    <Button icon={icon} type={compact ? "link" : "default"} size={compact ? "small" : "middle"}
      disabled={disabled} aria-label="修改部门" onClick={edit.open}>{compact ? "修改" : "修改部门"}</Button>
    <FormDialog open={edit.code !== undefined} title="修改部门" okText="保存" cancelText="取消"
      onCancel={edit.close} onOk={edit.save} confirmLoading={edit.saving}
      okButtonProps={{ disabled: disabled || edit.loading || !edit.code || edit.code === order.department.code }}
      cancelButtonProps={{ disabled: edit.saving }} closable={!edit.saving} destroyOnHidden>
      <Space orientation="vertical" size={12} style={{ width: "100%", overflowWrap: "anywhere" }}>
        <div>{[order.dispatchNo, order.vehicle.plate, order.department.name].filter(Boolean).join(" · ")}</div>
        <Select aria-label="新部门" style={{ width: "100%" }} placeholder="请选择部门"
          loading={edit.loading} disabled={edit.saving || edit.loading} value={edit.code || undefined}
          options={edit.options.map(item => ({ value: item.code, label: item.code + " " + item.name }))}
          virtual={false} optionRender={item => <span style={{ whiteSpace: "normal", overflowWrap: "anywhere" }}>{item.label}</span>}
          onChange={edit.setCode} />
        {edit.error && <Alert type="error" role="alert" showIcon title={edit.error} />}
      </Space>
    </FormDialog>
  </>;
}

import { Alert, Button, Card, Checkbox, Modal } from 'antd';
import { useState } from 'react';
import type { CompanyVehicleImportRow } from '../../../../shared/types';

const categories = ['新增', '更新', '换牌', '异常'] as const;
type Category = typeof categories[number];

export function InsuranceImportPreview({rows,busy,error,onCancel,onConfirm}:{
  rows:CompanyVehicleImportRow[]; busy:boolean; error:string; onCancel:()=>void; onConfirm:(plates:string[])=>void;
}) {
  const groups = categories.map(action => ({action, items:rows.filter(row=>row.action===action)}));
  const invalid = rows.some(row=>row.action==='异常');
  const [confirmed,setConfirmed]=useState<string[]>([]);
  const pending=rows.some(row=>row.previousModel&&!confirmed.includes(row.plate));
  const [selected,select] = useState<Category>(invalid ? '异常' : pending ? '换牌' : groups.find(group=>group.items.length)!.action);
  const visible = groups.find(group=>group.action===selected)!.items;
  return <Modal open centered className="insurance-preview-modal" title="确认导入车辆及保险"
    okText="确认更新" cancelText="取消" confirmLoading={busy} okButtonProps={{disabled:invalid||pending}}
    onCancel={()=>!busy&&onCancel()} onOk={()=>onConfirm(confirmed)}>
    <div className="insurance-categories" role="group" aria-label="导入分类">
      {groups.map(({action,items})=><Button key={action} aria-pressed={selected===action}
        disabled={!items.length} onClick={()=>select(action)} danger={action==='异常'&&!!items.length}>
        {action} {items.length}
      </Button>)}
    </div>
    {error ? <Alert type="error" title={error}/> : invalid ?
      <Alert type="warning" title="请修正异常行后重新导入，本次尚未写入任何车辆。"/> :
      pending ? <Alert type="warning" title="请在换牌分类逐项确认车型变化。"/> :
      <p>空白保险明细保留原值，已有车辆启停状态不变。</p>}
    <div className="insurance-import-preview" key={selected}>
      {visible.map(row=><Card size="small" key={JSON.stringify([row.sheet,row.line])}>
        <strong>{row.action==='换牌' && <>{row.insuranceDetails.originalPlate} → </>}{row.plate||'缺少车牌'}{row.model && ' · '+row.model}</strong>
        <div className="insurance-source">{row.sheet} · 第 {row.line} 行</div>
        {row.error ? <p className="insurance-row-error">{row.error}</p> : <>
          {row.previousModel && <Checkbox checked={confirmed.includes(row.plate)}
            onChange={e=>setConfirmed(list=>e.target.checked?[...list,row.plate]:list.filter(p=>p!==row.plate))}>
            确认同一辆车，车型由{row.previousModel}改为{row.model}
          </Checkbox>}
          <p>{row.renewal?'下一期 · ':''}{row.insuranceStart} 至 {row.insuranceEnd}</p>
          <p>{[row.insuranceDetails.insurer,row.insuranceDetails.department,row.insuranceDetails.payer].filter(Boolean).join(' · ')}</p>
        </>}
      </Card>)}
    </div>
  </Modal>;
}

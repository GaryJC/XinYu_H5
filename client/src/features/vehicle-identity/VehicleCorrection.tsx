import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Modal } from 'antd';
import type { CorrectedVehicle, VehicleArchive, VehicleCorrectionPreview } from '../../../../shared/types';
import { workOrderApi } from '../work-orders/api/workOrderApi';
import { VehicleReferenceAutocomplete } from './VehicleReferenceAutocomplete';
import './vehicleCorrection.css';

type Props = {
  archives: VehicleArchive[];
  fileId?: string;
  scannedVin?: string;
  missingModel?: boolean;
  onSaved: (vehicle: CorrectedVehicle) => void;
  onUnverified: (reason: string) => void;
  disabled?: boolean;
};

export function ArchiveSummary({record}: {record: VehicleArchive}) {
  return <span className="archive-identity">
    <strong>{record.plate}</strong>
    <span>{record.model || '车型未填'} · {record.vin ? 'VIN 尾号 '+record.vin.slice(-6) : 'VIN 未填'}</span>
    <span>{record.organization?.name || '单位未填'} · 档案 {record.id}</span>
  </span>;
}

export function VehicleCorrection(props: Props) {
  const {disabled,scannedVin,missingModel}=props;
  const [open,setOpen]=useState(!!scannedVin);
  return <>
    <Button className="vehicle-correction-open" disabled={disabled} onClick={()=>setOpen(true)}
      type={missingModel ? 'primary' : 'default'} block={missingModel}>
      {scannedVin ? '核对车架号' : missingModel ? '补录车型' : '更正润丰车型'}
    </Button>
    {open && <CorrectionDialog {...props} close={()=>setOpen(false)}/>}
  </>;
}

function CorrectionDialog({archives,fileId,scannedVin,missingModel,onSaved,onUnverified,disabled,close}: Props & {close:()=>void}) {
  const [record,setRecord]=useState<VehicleArchive | undefined>(archives.length===1 ? archives[0] : undefined);
  const [model,setModel]=useState({name:'',code:''});
  const originalVin = record?.vin?.toUpperCase().replace(/[\s-]/g, '') || '';
  const invalidVin = scannedVin && !/^[A-HJ-NPR-Z0-9]{17}$/.test(scannedVin);
  const [preview,setPreview]=useState<VehicleCorrectionPreview>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  async function submit() {
    if(!record || busy || disabled) return;
    setBusy(true);
    setError('');
    try {
      if(preview) {
        const saved=await workOrderApi.confirmVehicleCorrection(preview.previewId);
        if(mounted.current) { close(); onSaved(saved); }
      } else {
        const next = await workOrderApi.previewVehicleCorrection({
          archiveId:record.id,plate:record.plate,originalVin:record.vin,
          ...(scannedVin ? {licenseFileId:fileId} : {modelCode:model.code})
        });
        if (scannedVin && next.after.vin !== scannedVin) {
          throw new Error('两次识别的车架号不一致，请重新扫描清晰的行驶证。');
        }
        setPreview(next);
      }
    } catch(e) {
      const reason=e instanceof Error?e.message:'更正失败，请重新查询';
      if(preview && mounted.current) { close(); onUnverified(reason); }
      else setError(reason);
    } finally { setBusy(false); }
  }
  const ready=!!record && (scannedVin ? !invalidVin && !!fileId : !!model.code);
  return <Modal open title={preview?'核对润丰档案变更':scannedVin?'车架号不一致，请核对':missingModel && !record?.model?'补录车型':'更正润丰车型'} centered
    closable={!busy} keyboard={!busy} mask={{closable:false}} onCancel={close}
    footer={<div className="correction-actions">
      <Button disabled={busy} onClick={()=>preview?setPreview(undefined):close()}>{preview?'返回修改':scannedVin?'暂不更正':'取消'}</Button>
      {record && <Button type="primary" loading={busy} disabled={disabled || !ready} onClick={submit}>
        {preview?'确认写入润丰':scannedVin?'更正润丰车架号':'核对变更'}
      </Button>}
    </div>}>
    <div className="vehicle-correction">
      {error && <Alert type="error" showIcon title={error}/>}
      {!record ? <>
        <b>选择要更正的档案</b>
        {archives.map(item=><button type="button" className="archive-choice" key={item.id}
          onClick={()=>setRecord(item)}><ArchiveSummary record={item}/></button>)}
      </> : preview ? <>
        <div><b>{preview.before.plate} · 档案 {preview.before.id}</b><div>{record.organization?.name}</div></div>
        {(['model','vin'] as const).map(field=>preview.before[field]===preview.after[field]?null:
          <div key={field} className="archive-comparison">
            <b>{field==='vin'?'车架号 VIN（已核对行驶证）':'车型'}</b>
            <span>原值　{preview.before[field]||'未填写'}</span>
            <strong>改为　{preview.after[field]}</strong>
          </div>)}
        <Alert type="warning" showIcon title="确认后立即更新润丰车辆档案，不修改历史委托单。"/>
      </> : <>
        <div className="archive-comparison">
          <strong>{record.plate} · 档案 {record.id}</strong>
          {!scannedVin && <span>原车型　{record.model || '未填写'}</span>}
          {record.organization?.name && <span>{record.organization.name}</span>}
          {scannedVin && <div className="vin-comparison">
            <span>润丰档案</span>
            <code>{originalVin || '未填写'}</code>
            <span>行驶证识别</span>
            <code>{Array.from(scannedVin, (char, i) =>
              originalVin[i] === char ? char : <mark key={i}>{char}</mark>)}</code>
          </div>}
          {archives.length>1 && <Button disabled={busy} onClick={()=>{
            setRecord(undefined);setModel({name:'',code:''});setError('');
          }}>重新选择档案</Button>}
        </div>
        {scannedVin ? <Alert type="warning" showIcon title={invalidVin
          ? '未识别到有效的 17 位车架号，请重新扫描行驶证。'
          : '请核对行驶证原件。若识别有误，请重新扫描。'}/> : <div><b>新车型</b>
          <VehicleReferenceAutocomplete kind="model" ariaLabel="更正车型" disabled={busy}
            placeholder="输入至少两个字符搜索车型" value={model.name} code={model.code}
            onChange={name=>setModel({name,code:''})}
            onSelect={item=>setModel({name:item.value,code:item.code||''})} />
          {model.name && !model.code && <div>请从润丰车型库选择</div>}
        </div>}
      </>}
    </div>
  </Modal>;
}

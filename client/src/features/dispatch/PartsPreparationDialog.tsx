import {useState} from 'react';
import {Alert,Button,Checkbox,Modal,Select,Tag} from 'antd';
import {warehouseRequests} from './individualRepair';
import {canProcessParts,partsStatus} from './partsProgress';
import type {DispatchController} from './useDispatchController';
import {PhotoPartsPreparation} from './PhotoPartsPreparation';

export function PartsPreparationDialog({controller:c,ownerId,onClose}:{controller:DispatchController;ownerId?:string;onClose:()=>void}) {
 const task=c.detail!.task;
 const [version]=useState(task.version);
 const groups=warehouseRequests([task]).sort((a,b)=>Number(b.partsRequirement?.ownerId===ownerId)-Number(a.partsRequirement?.ownerId===ownerId));
 const recipientsFor=(task:typeof groups[number])=>task.executionMode==='outsourced'?[task.assignedBy].filter((id):id is string=>Boolean(id)):task.technicianIds??(task.technicianId?[task.technicianId]:[]);
 const people=[...c.people.technicians,...(c.people.dispatchers||[])].filter((p,index,all)=>p.active&&all.findIndex(o=>o.id===p.id)===index);
 const key=(owner:string|undefined,index:number)=>JSON.stringify([owner||'',index]);
 const [recipients,setRecipients]=useState<Record<string,string>>(()=>Object.fromEntries(groups.flatMap(group=>{
  const parts=group.partsRequirement!,applicant=parts.ownerId||parts.applicantId||parts.recordedBy;
  const ids=recipientsFor(group);
  const defaultId=ids.includes(applicant||'')?applicant:ids.length===1?ids[0]:'';
  return parts.items.map((_,index)=>[key(parts.ownerId,index),defaultId||'']);
 })));
 const [selected,setSelected]=useState<string[]>([]);
 const stale=version!==task.version;
 const pendingFor=(group:typeof task)=>canProcessParts(group)&&group.partsRequirement?.mode==='list'?group.partsRequirement.items.flatMap((item,index)=>item.preparedAt||item.issuedAt?[]:[key(group.partsRequirement!.ownerId,index)]):[];
 const pending=groups.flatMap(pendingFor);
 const toggle=(keys:string[],checked:boolean)=>setSelected(rows=>checked?[...new Set([...rows,...keys])]:rows.filter(row=>!keys.includes(row)));
 const valid=selected.length>0&&selected.every(row=>pending.includes(row)&&people.some(p=>p.id===recipients[row]));
 const disabled=c.busy||stale;
 return <Modal open width={640} className="parts-preparation-dialog" title="确认备料" closable={!c.busy} mask={{closable:false}} onCancel={onClose} footer={<div className="parts-preparation-footer">

  <div><Button disabled={c.busy} onClick={onClose}>取消</Button>{pending.length?<Button type="primary" loading={c.busy} disabled={disabled||!valid} onClick={async()=>{
   if(!valid||disabled)return;
   const preparationGroups=groups.map(group=>({partsOwnerId:group.partsRequirement!.ownerId,items:group.partsRequirement!.items.flatMap((_,index)=>selected.includes(key(group.partsRequirement!.ownerId,index))?[{index,recipientId:recipients[key(group.partsRequirement!.ownerId,index)]}]:[])})).filter(group=>group.items.length);
   if(await c.act({action:'confirm-parts',preparationGroups}))onClose();
  }}>备料完成并通知（{selected.length} 项）</Button>:null}</div>
 </div>}>
  <div className="parts-preparation-meta"><strong>{task.plate}</strong></div>
  {stale?<Alert type="warning" showIcon title="申请已更新，请关闭后重新核对备料"/>:null}
  {pending.length?<div className="parts-preparation-select-all"><Checkbox disabled={disabled} checked={pending.every(row=>selected.includes(row))} indeterminate={selected.length>0&&selected.length<pending.length} onChange={e=>toggle(pending,e.target.checked)}>全选待备料配件（{pending.length} 项）</Checkbox><span role="status">已选 {selected.length} 项</span></div>:null}
  <div className="parts-preparation-list">{groups.map(group=>{
   const parts=group.partsRequirement!,pendingKeys=pendingFor(group),selectedCount=pendingKeys.filter(row=>selected.includes(row)).length;
   const applicant=parts.ownerName||parts.applicantName||parts.recordedName||'历史共同申请';
   return <section className="parts-preparation-group" key={parts.ownerId||'legacy'} aria-label={`${applicant}的配件申请`}>
    <div className="parts-preparation-group-heading"><strong>{applicant}<small>{parts.mode==='photo'?`${parts.photoIds.length} 张照片 · 整份确认备料`:!pendingKeys.length?partsStatus(parts):`已选 ${selectedCount} / ${pendingKeys.length} 项`}</small></strong>{pendingKeys.length && groups.length>1?<Checkbox aria-label={`全选${applicant}的待备料配件`} disabled={disabled} checked={selectedCount===pendingKeys.length} indeterminate={selectedCount>0&&selectedCount<pendingKeys.length} onChange={e=>toggle(pendingKeys,e.target.checked)}>本组全选</Checkbox>:null}</div>
    {parts.mode==='photo'?<PhotoPartsPreparation parts={parts} disabled={disabled||!canProcessParts(group)} onConfirm={async()=>{
     if(disabled||!canProcessParts(group))return;
     if(await c.act({action:'confirm-parts',partsOwnerId:parts.ownerId}))onClose();
    }}/>:parts.mode==='none'?<p>无需配件</p>:parts.items.map((item,index)=>{
     const row=key(parts.ownerId,index),prepared=Boolean(item.preparedAt||item.issuedAt||parts.preparedAt||parts.issuedAt);
     return <div className="parts-preparation-item preparation-line" data-selected={selected.includes(row)} key={row}>
      <Checkbox disabled={disabled||!pendingKeys.includes(row)} checked={selected.includes(row)} onChange={e=>toggle([row],e.target.checked)}><span>{item.name}</span><strong>{item.quantity} {item.unit}</strong></Checkbox>
      {prepared?<p><Tag color="green">{item.issuedAt||parts.issuedAt?'已出库':'已备齐'}</Tag>{item.recipientName||parts.recipientName||applicant}</p>:<label className="parts-preparation-recipient"><span>领料人</span><Select aria-label={`${applicant}申请的${item.name}领料人`} status={selected.includes(row)&&!people.some(p=>p.id===recipients[row])?'error':undefined} placeholder="请选择领料人" value={recipients[row]||undefined} disabled={disabled||!pendingKeys.includes(row)} options={people.filter(p=>recipientsFor(group).includes(p.id)).map(p=>({value:p.id,label:p.name}))} onChange={id=>setRecipients(rows=>({...rows,[row]:id}))}/></label>}
     </div>;
    })}
   </section>;
  })}</div>
  {c.error?<Alert type="error" showIcon title={c.error}/>:null}
 </Modal>;
}

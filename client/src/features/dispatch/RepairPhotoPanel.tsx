import {canSupplementRepairPhotos} from '../../../../shared/repairPhotoUploadPolicy.mjs';
import type {UserProfile} from '../../../../shared/types';
import {hasApprovedPhotoWaiver} from '../../../../shared/repairPhotoWaiver.mjs';
import {RepairPhotoWaiverPanel} from './RepairPhotoWaiverPanel';
import { PhotoRemoveButton } from '../../shared/ui/PhotoRemoveButton';
import { useEffect, useState } from 'react';
import { Button, Alert, Checkbox, Modal } from 'antd';
import { Trash2 } from 'lucide-react';
import { ImageSourcePicker } from '../../shared/ui/ImageSourcePicker';
import { AuthenticatedImage, AuthenticatedImagePreviewGroup } from '../../shared/ui/AuthenticatedImage';
import { usePhotoSelection } from '../../shared/ui/PhotoBatchActions';
import { useRepairPhotos, type RepairPhotoController } from './useRepairPhotos';
import { RepairPhotoCaption } from './RepairPhotoCaption';
import type { DispatchController } from './useDispatchController';

export function RepairPhotoPanel({controller,user,editable,onBlocked,ownerId,canDelete=editable,supplementary=false,className=''}:{
  controller:DispatchController|RepairPhotoController;user:UserProfile;ownerId?:string;editable:boolean;
  canDelete?:boolean;supplementary?:boolean;className?:string;onBlocked?:(blocked:boolean)=>void
}) {
  const {uploads,select,selectMany,retry,remove,deletePhotos,deleting,error}=useRepairPhotos(controller,onBlocked,supplementary?'supplement':'progress');
  const [managing,setManaging]=useState(false);
  const [confirmIds,setConfirmIds]=useState<string[]>();
  const task=controller.detail!.task;
  const photos=controller.detail!.files.filter(f=>['repair_progress_photo','repair_completed_photo'].includes(f.kind));
  const currentPhotos=photos.filter(f=>(!ownerId||f.uploadedBy===ownerId)&&(f.repairRound||0)===(task.repairRound||0));
  const canSupplement=canSupplementRepairPhotos(task,user);
  const eligibleIds=canDelete?photos.filter(photo=>{
    const current=(photo.repairRound||0)===(task.repairRound||0);
    if(photo.repairPhotoSupplementStage) return photo.uploadedBy===user.id&&(canSupplement||current);
    return !supplementary&&current&&(!ownerId||photo.uploadedBy===ownerId);
  }).map(photo=>photo.id):[];
  const selection=usePhotoSelection(eligibleIds);
  const busy=controller.busy||deleting||uploads.length>0;
  useEffect(()=>{setManaging(false);setConfirmIds(undefined);selection.clear();},[task.orderId,task.repairRound,ownerId,canDelete]);
  useEffect(()=>{if(!eligibleIds.length){setManaging(false);selection.clear();}},[eligibleIds.length]);
  async function confirmDelete() {
    if(busy||!confirmIds||!canDelete||confirmIds.some(id=>!eligibleIds.includes(id)))return;
    if(await deletePhotos(confirmIds)){selection.clear();setConfirmIds(undefined);}
  }
  return <section className={`repair-photos ${className}`.trim()} aria-label="维修照片">
    <div className="repair-photo-heading"><h3>维修照片{!supplementary&&!hasApprovedPhotoWaiver(task,user.id)&&<span>（必填或审批）</span>}</h3>
      {eligibleIds.length>0&&<Button icon={managing?undefined:<Trash2 size={16}/>} disabled={busy} onClick={()=>{setManaging(!managing);selection.clear();}}>{managing?'完成':'多选删除'}</Button>}
    </div>
    {editable&&!supplementary?<p className="dispatch-muted">提交完工前，须上传至少一张本轮维修照片，或取得无维修照片审批。照片上传后自动保存。</p>:null}
    {editable&&!managing?<ImageSourcePicker label="维修记录" primaryActionLabel="拍照记录" galleryActionLabel="相册" loading={uploads.some(p=>p.state==='uploading')} disabled={controller.busy || deleting} multiple onSelectMany={selectMany} onSelect={select}/>:null}
    {'act' in controller&&!controller.readOnly&&<RepairPhotoWaiverPanel key={`${task.orderId}-${user.id}`} controller={controller} user={user} blocked={busy}/>}
    {error&&!confirmIds?<Alert type="error" showIcon title={error}/>:null}
    {managing&&canDelete&&<div className="repair-photo-batch">
      <Checkbox disabled={busy} checked={Boolean(eligibleIds.length&&selection.selectedIds.length===eligibleIds.length)} indeterminate={Boolean(selection.selectedIds.length&&selection.selectedIds.length<eligibleIds.length)} onChange={event=>selection.selectAll(event.target.checked)}>{supplementary?'全选本人补传':'全选可删照片'}</Checkbox>
      <span>已选 {selection.selectedIds.length} 张</span>
      <PhotoRemoveButton disabled={busy||!selection.selectedIds.length} onClick={()=>setConfirmIds([...selection.selectedIds])}>删除所选</PhotoRemoveButton>
    </div>}
    <AuthenticatedImagePreviewGroup fileIds={photos.map(photo => photo.id)}><div className="repair-photo-grid">{photos.map(photo=><div key={photo.id} className={selection.selectedIds.includes(photo.id)?'repair-photo-card is-selected':'repair-photo-card'}>
      <div className="repair-photo-thumbnail"><AuthenticatedImage fileId={photo.id} alt="维修照片" width="100%" height={100}/>
        {managing&&eligibleIds.includes(photo.id)&&<Checkbox className="repair-photo-check" aria-label={`选择维修照片 ${photo.originalName||photo.id}`} disabled={busy} checked={selection.selectedIds.includes(photo.id)} onChange={event=>selection.toggle(photo.id,event.target.checked)}/>}
      </div>
      <RepairPhotoCaption photo={photo}/>
      {editable&&!managing&&eligibleIds.includes(photo.id)?<PhotoRemoveButton disabled={busy} onClick={()=>setConfirmIds([photo.id])}>删除照片</PhotoRemoveButton>:null}
    </div>)}</div></AuthenticatedImagePreviewGroup>
    {uploads.map(row=><div key={row.id} className="repair-photo-upload" role="status">{row.state==='uploading'?<span>照片上传中…</span>:<><Alert type="error" showIcon title="照片上传失败" description={row.error}/><Button onClick={()=>void retry(row)} disabled={!editable}>重试</Button><PhotoRemoveButton onClick={()=>remove(row.id)}>移除失败照片</PhotoRemoveButton></>}</div>)}
    {editable&&!(supplementary?photos.length:currentPhotos.some(photo=>!photo.repairPhotoSupplementStage))?<p role="status">{supplementary?'暂无维修照片':'本轮尚未上传提检照片'}</p>:null}
    {!editable&&!photos.length&&!uploads.length?<p className="dispatch-muted">暂无维修照片</p>:null}
    <Modal title={`删除选中的 ${confirmIds?.length||0} 张维修照片？`} open={Boolean(confirmIds)} okText="删除照片" cancelText="取消" okButtonProps={{danger:true,disabled:controller.busy||uploads.length>0||!canDelete||!confirmIds?.length||confirmIds.some(id=>!eligibleIds.includes(id))}} confirmLoading={deleting}
      onOk={()=>void confirmDelete()} onCancel={()=>{if(!deleting)setConfirmIds(undefined);}} cancelButtonProps={{disabled:deleting}} closable={!deleting} mask={{closable:!deleting}} zIndex={1500}>
      <p>{supplementary?'所选补传照片删除后无法恢复。':'所选照片删除后无法恢复。提交完工时须保留至少一张本轮照片，或取得本人的无维修照片审批。'}</p>
      {error&&<Alert type="error" showIcon title={error}/>}
    </Modal>
  </section>;
}

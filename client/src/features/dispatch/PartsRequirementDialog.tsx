import { PhotoRemoveButton } from '../../shared/ui/PhotoRemoveButton';
import {VehicleNameplatePhotos,useVehicleNameplateUpload} from './VehicleNameplatePhotos';
import {OrderPhotoGallery} from '../work-order-photos/OrderPhotoGallery';
import {usePartsPhotoAttachments} from './usePartsPhotoAttachments';
import {RepairContext} from './RepairContext';
import {PartsRequirementSummary} from './PartsRequirementSummary';
import { useEffect,useState } from 'react';
import { Alert,Button,Collapse,Input,InputNumber,Radio,Table } from 'antd';
import { DeleteOutlined, PlusOutlined, CheckOutlined } from '@ant-design/icons';
import './parts-requirement.css';
import type { DispatchItem, PartsRequirement } from '../../../../shared/types';
import type { DispatchController } from './useDispatchController';
import { useActionFeedback } from '../../shared/ui/useActionFeedback';
import { FormDialog } from '../../shared/ui/BusinessForm';
import { ImageSourcePicker } from '../../shared/ui/ImageSourcePicker';
import { AuthenticatedImage } from '../../shared/ui/AuthenticatedImage';
import { prepareOcrImage } from '../../shared/images/prepareOcrImage';
import { createRequestId } from '../../shared/api/requestId';
import { dispatchApi } from './dispatchApi';
const commonPartsGroups: {label:string;parts:[string,string][]}[]=[
  {label:'保养与耗材',parts:[['机油','升'],['柴机油','桶'],['机油滤芯','个'],['空气滤芯','个'],['空调滤芯','个'],['雨刮片','副'],['胶带','卷'],['扎带','根']]},
  {label:'冷却与空调',parts:[['防冻液','升'],['水箱','个'],['小水泵','个'],['电子扇（大）','个'],['电子扇（小）','个'],['冷凝器','个'],['空调高压管','根'],['冷媒','罐']]},
  {label:'制动与动力',parts:[['刹车片','副'],['轮胎','条'],['皮带','条'],['火花塞','支'],['蓄电池','个']]},
  {label:'安全与内饰',parts:[['主驾驶气囊','个'],['副驾驶气囊','个'],['气囊电脑','个'],['仪表台','个']]},
];
type Upload={id:string;file:File;state:'uploading'|'failed';error?:string;body?:Awaited<ReturnType<typeof prepareOcrImage>>};
export function PartsRequirementDialog({controller:c,repairItems,accepting,onClose,onUploading}:{controller:DispatchController;repairItems:DispatchItem[];accepting:boolean;onClose:()=>void;onUploading?:(value:boolean)=>void}) {
  const feedback=useActionFeedback();
  const [projectsExpanded,setProjectsExpanded]=useState(false);
  const previewCount=3;
  const task=c.detail!.task,round=task.repairRound||0;
  const [initialScope]=useState(()=>JSON.stringify({parts:task.partsRequirement,round:task.repairRound||0,technicians:task.technicianIds??[task.technicianId]}));
  const stale=initialScope!==JSON.stringify({parts:task.partsRequirement,round:task.repairRound||0,technicians:task.technicianIds??[task.technicianId]})||!['待接单','待开工','维修中','暂停','回审'].includes(task.stage);
  const acceptingNow=accepting&&task.stage==='待接单';
  const inherited=Boolean(accepting&&task.partsRequirement);
  const adding=Boolean(!accepting&&(task.partsRequirement?.issuedAt||task.partsRequirement?.preparedAt));
  const saved=adding?undefined:task.partsRequirement;
  const partiallyHandled=Boolean(saved?.items.some(item=>item.preparedAt||item.issuedAt));
  const [mode,setMode]=useState<PartsRequirement['mode']>(saved?.mode??'list');
  const [rows,setRows]=useState(()=>(saved?.items||[]).map((part,index)=>({part,id:String(index),manual:false})));
  const items=rows.map(row=>row.part);
  function edit(index:number,patch:Partial<PartsRequirement['items'][number]>) {
    setRows(current=>current.map((row,i)=>i===index?{...row,part:{...row.part,...patch}}:row));
  }
  const [photoIds,setPhotoIds]=useState<string[]>(saved?.photoIds||[]);
  const [referencePhotoIds,setReferencePhotoIds]=useState<string[]>(saved?.referencePhotoIds||[]);
  const attachments=usePartsPhotoAttachments(c,referencePhotoIds,setReferencePhotoIds);
  const [uploads,setUploads]=useState<Upload[]>([]);
  const nameplate=useVehicleNameplateUpload(c);
  const [nameplateOpen,setNameplateOpen]=useState(false);
  const hasNameplate=c.detail!.files.some(file=>file.kind==='vehicle_nameplate_photo');
  const needsNameplate=!inherited&&mode!=='none';
  const uploading=nameplate.uploading||uploads.some(u=>u.state==='uploading')||attachments.uploading;
  useEffect(()=>{onUploading?.(uploading);return()=>onUploading?.(false);},[uploading,onUploading]);
  const busy=c.busy||uploading||nameplate.checking;
  async function upload(row:Upload) {
    setUploads(rows=>rows.map(r=>r.id===row.id?{...r,state:'uploading',error:undefined}:r));
    try {row.body ||= await prepareOcrImage(row.file);const photo=await dispatchApi.uploadPhoto(task.orderId,{...row.body,requestId:row.id,repairRound:round,purpose:'parts'});setPhotoIds(ids=>ids.includes(photo.id)?ids:[...ids,photo.id]);await c.refreshDetail();setUploads(rows=>rows.filter(r=>r.id!==row.id));}
    catch(e){setUploads(rows=>rows.map(r=>r.id===row.id?{...r,state:'failed',error:e instanceof Error?e.message:'照片上传失败'}:r));}
  }
  async function select(file:File) {const row:Upload={id:createRequestId(),file,state:'uploading'};setUploads(rows=>[...rows,row]);await upload(row);}
  async function confirm() {
    if(busy)return;
    if(stale){feedback.warning('工单或配件需求已更新，请关闭后重新打开核对');return;}
    if(uploads.length||attachments.uploads.length){feedback.warning('请等待照片上传完成，失败照片可重试或移除');return;}
    if(!inherited&&mode==='list'&&(!items.length||items.some(i=>!i.name.trim()||!i.quantity||!i.unit.trim()))){feedback.warning('请填写配件名称、数量和单位');return;}
    if(!inherited&&mode==='photo'&&!photoIds.length){feedback.warning('请拍摄手写配件清单，或从相册选择');return;}
    if(needsNameplate) {
      try {if(!await nameplate.check()){setNameplateOpen(true);return;}}
      catch {feedback.error('铭牌照片检查失败，请重试');return;}
    }
    const requirement:PartsRequirement=inherited?task.partsRequirement!:{mode:mode,items:mode==='list'?items:[],photoIds:mode==='photo'?photoIds:[],referencePhotoIds:mode==='none'?[]:referencePhotoIds};
    if(await c.act({action:acceptingNow?'accept':'record-parts',partsRequirement:requirement}))onClose();
  }
  function remove(index:number) {
    if(busy||items[index]?.preparedAt||items[index]?.issuedAt)return;
    const remaining=rows.filter((_,i)=>i!==index);
    setRows(remaining);
  }
  function add(name='',unit='个') {
    if(busy||rows.length>=100||name&&items.some(item=>item.name===name))return;
    const row={id:createRequestId(),manual:!name,part:{name,quantity:1,unit}};
    setRows(current=>[...current,row]);
  }
  const manualAdd=<Button aria-label="手动添加" type="dashed" className="parts-manual-add"
    icon={<PlusOutlined/>} disabled={busy||items.length>=100} onClick={()=>add()}>手动添加</Button>;
  return <><FormDialog rootClassName="parts-requirement-modal" open title={accepting?'确认接单 · 登记所需配件':adding?'追加配件申请':saved?'修改本人配件需求':'向仓库申请领料'} okText={inherited?'确认接单并保留原领料记录':accepting?(mode==='none'?'接单并开始维修':'接单并提交配件需求'):adding?'提交补料':saved?'保存修改':task.repairRound?'提交返工领料':'发送仓库'} onOk={()=>void confirm()} confirmLoading={c.busy||nameplate.checking} okButtonProps={{disabled:busy||stale}} cancelButtonProps={{disabled:busy}} closable={!busy} mask={{closable:false}} onCancel={()=>{if(!busy)onClose();}}>
    <div className="parts-dialog-intro"><strong>{task.plate}</strong><span>{task.dispatchNo || task.orderId}</span>
      {repairItems.length>0?<section className="parts-dialog-projects" aria-labelledby="parts-dialog-projects-title">
        <div className="parts-section-heading">
          <h3 id="parts-dialog-projects-title">维修项目 <span>{repairItems.length} 项</span></h3>
          {repairItems.length>previewCount&&<Button type="link" aria-expanded={projectsExpanded} onClick={()=>setProjectsExpanded(value=>!value)}>
            {projectsExpanded?'收起':`展开其余 ${repairItems.length-previewCount} 项`}
          </Button>}
        </div>
        <ol>{(projectsExpanded?repairItems:repairItems.slice(0,previewCount)).map(item=><li key={item.id}>{item.name}</li>)}</ol>
      </section>:null}
      {accepting?<p>需要配件时进入待开工，仓管确认备料完成后自动开工；无需配件直接开工。</p>
        :adding?<p>填写本次追加的配件，已完成备料清单保留在历史记录中。</p>
        :!saved?<p>填写本人的配件需求，提交后通知仓库备料。</p>:null}
    </div>
    <RepairContext task={adding?{...task,partsRequirement:{...task.partsRequirement!,batch:(task.partsRequirement?.batch||1)+1}}:task}/>

    {stale?<Alert type="warning" showIcon title="工单或配件需求已更新，请关闭后重新打开核对"/>:null}
    {inherited?<><Alert type="info" title="本次接单保留原配件及交接记录，需要新增配件时请另行申请。"/><PartsRequirementSummary value={task.partsRequirement}/></>:null}
    {!inherited?<>
    <Radio.Group className="parts-dialog-modes" optionType="button" buttonStyle="solid" aria-label="配件登记方式" value={mode} disabled={busy||partiallyHandled} onChange={e=>setMode(e.target.value)} options={[{value:'list',label:'填写配件'},{value:'photo',label:'清单照片'},{value:'none',label:'无需配件'}]}/>
    {mode==='none'?<div className="parts-none-state"><CheckOutlined/><div><strong>本次维修无需配件</strong><p>后续需要时，可在维修任务中补充申请。</p></div></div>:null}
    {mode==='list'?<div className="parts-list-workflow">
      <section className="parts-selected" aria-label="已选配件">
        <div className="parts-section-heading"><h3>配件清单 <span>{items.length} 项</span></h3></div>
        {items.length?<Table size="small" pagination={false} tableLayout="fixed" rowKey="rowId"
          dataSource={rows.map(({part,id,manual},key)=>({...part,key,rowId:id,manual}))}
          columns={[
          {title:'配件名称',dataIndex:'name',render:(_,item)=><Input aria-label={`配件 ${item.key+1} 名称`} value={item.name} autoFocus={item.manual&&!item.name} disabled={busy||Boolean(item.preparedAt||item.issuedAt)} maxLength={200} placeholder="配件名称" onChange={e=>edit(item.key,{name:e.target.value})}/>},
          {title:'数量',width:82,render:(_,item)=><InputNumber aria-label={`配件 ${item.key+1} 数量`} min={0.01} max={99999} precision={2} controls={false} value={item.quantity} disabled={busy||Boolean(item.preparedAt||item.issuedAt)} onChange={v=>edit(item.key,{quantity:v??0})}/>},
          {title:'单位',width:60,render:(_,item)=><Input aria-label={`配件 ${item.key+1} 单位`} value={item.unit} maxLength={20} disabled={busy||Boolean(item.preparedAt||item.issuedAt)} onChange={e=>edit(item.key,{unit:e.target.value})}/>},
          {title:'',width:44,render:(_,item)=><Button type="text" danger icon={<DeleteOutlined/>} aria-label={`移除配件 ${item.key+1}`} disabled={busy||Boolean(item.preparedAt||item.issuedAt)} onClick={()=>remove(item.key)}/>}
        ]}/>:null}
        {manualAdd}
      </section>
      <section aria-label="常用配件"><div className="parts-section-heading"><h3>常用配件</h3><span>点击添加，再点移除</span></div>
        <Collapse className="parts-catalog" defaultActiveKey={['保养与耗材','冷却与空调','制动与动力']} items={commonPartsGroups.map(group=>({
          key:group.label,label:group.label,extra:<span className="parts-catalog-count">{group.parts.length} 项</span>,
          children:<div className="parts-catalog-options">{group.parts.map(([name,unit])=>{
            const index=items.findIndex(item=>item.name===name);
            const selected=index>=0;
            const locked=selected&&Boolean(items[index].preparedAt||items[index].issuedAt);
            return <Button key={name} aria-pressed={selected} icon={selected?<CheckOutlined/>:<PlusOutlined/>}
              className={selected?'is-selected':''} disabled={busy||locked||(!selected&&items.length>=100)}
              onClick={()=>selected?remove(index):add(name,unit)}>{name}</Button>;
          })}</div>
        }))}/>
      </section>
      <div className="parts-reference-upload"><OrderPhotoGallery title="配件照片（选填）" manageLabel="多选删除" removeHint="将从本次配件需求中移除所选照片，提交后生效；取消配件需求编辑则不保存此次删除。" files={referencePhotoIds.map((id,index)=>({id,originalName:c.detail!.files.find(file=>file.id===id)?.originalName||`配件照片 ${index+1}`}))} editable busy={busy||stale} multiple onUpload={attachments.upload} onRemove={attachments.remove}/><p className="parts-photo-hint">最多 10 张，支持相册多选；照片随本次申请发送仓库，删除后提交生效。</p></div>
    </div>:null}
    {mode==='photo'?<div className="parts-photo-section"><div className="parts-section-heading"><h3>手写配件清单</h3><span>{photoIds.length} / 10 张</span></div><p className="parts-photo-hint">请拍清配件名称、数量和单位。上传的照片将随本次申请提交给仓库，无需勾选。</p><ImageSourcePicker label="手写配件清单" primaryActionLabel="拍摄手写配件清单" galleryActionLabel="相册选择" disabled={busy||photoIds.length+uploads.length>=10} loading={uploads.some(u=>u.state==='uploading')} onSelect={select}/>
      {photoIds.length?<><div className="repair-photo-grid">{photoIds.map((id,index)=><div key={id}><AuthenticatedImage fileId={id} alt={`本次申请清单照片 ${index+1}`} width="100%" height={100}/><PhotoRemoveButton disabled={busy||stale} aria-label={`从本次申请移除清单照片 ${index+1}`} onClick={()=>setPhotoIds(ids=>ids.filter(photoId=>photoId!==id))}>移除</PhotoRemoveButton></div>)}</div><p className="parts-photo-hint parts-photo-selection-note">移除仅影响本次申请，提交后生效；历史申请的照片保留。</p></>:<p className="parts-photo-empty">本次申请尚未添加清单照片，请拍照或从相册选择。</p>}
    </div>:null}
    </>:null}
    {needsNameplate&&!nameplateOpen?<VehicleNameplatePhotos currentId={task.vehicleNameplateFileId} files={c.detail!.files} onUpload={nameplate.upload} disabled={busy||stale} uploading={nameplate.uploading} error={nameplate.error} historyLoading={nameplate.historyLoading} historyError={nameplate.historyError} onReloadHistory={nameplate.reloadHistory}/>:null}
    {uploads.map(row=><div key={row.id} role="status">{row.state==='uploading'?'手写清单上传中…':<><Alert type="error" title="清单照片上传失败" description={row.error}/><Button disabled={busy} onClick={()=>void upload(row)}>重试</Button><PhotoRemoveButton disabled={busy} onClick={()=>setUploads(rows=>rows.filter(r=>r.id!==row.id))}>移除失败照片</PhotoRemoveButton></>}</div>)}
    {attachments.error?<Alert type="error" showIcon title={attachments.error}/>:null}
    {attachments.uploads.map(row=><div key={row.id} className="repair-photo-upload" role="status">{row.state==='uploading'?<span>{row.file.name} · 配件照片上传中…</span>:<><Alert type="error" showIcon title={`${row.file.name} 上传失败`} description={row.error}/><Button disabled={busy||stale} onClick={()=>void attachments.retry(row)}>重试</Button><PhotoRemoveButton disabled={busy} onClick={()=>attachments.removeFailed(row.id)}>移除失败照片</PhotoRemoveButton></>}</div>)}
    {c.error?<Alert type="error" showIcon title={c.error}/>:null}
  </FormDialog>
  {nameplateOpen?<FormDialog open title={hasNameplate?"确认车辆铭牌照片":"请上传车辆铭牌照片"} okText="提交配件需求" cancelText="返回编辑" confirmLoading={c.busy||nameplate.checking} okButtonProps={{disabled:busy||stale||!hasNameplate}} cancelButtonProps={{disabled:busy}} closable={!busy} mask={{closable:false}} onCancel={()=>{if(!busy)setNameplateOpen(false);}} onOk={()=>void confirm()}>
    <p>{hasNameplate?'铭牌照片已上传，请核对后继续提交配件需求。':'本工单尚未上传车辆铭牌，请上传后继续提交。其他维修工可共用这张照片。'}</p>
    <VehicleNameplatePhotos currentId={task.vehicleNameplateFileId} files={c.detail!.files} onUpload={nameplate.upload} disabled={busy||stale} uploading={nameplate.uploading} error={nameplate.error} historyLoading={nameplate.historyLoading} historyError={nameplate.historyError} onReloadHistory={nameplate.reloadHistory}/>
    {stale?<Alert type="warning" title="工单已更新，请返回并重新打开配件申请"/>:null}
    {c.error?<Alert type="error" showIcon title={c.error}/>:null}
  </FormDialog>:null}</>;
}

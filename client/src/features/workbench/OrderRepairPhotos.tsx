import { useEffect, useState } from 'react';
import { Alert, Button, Spin } from 'antd';
import type { DispatchDetail, UserProfile, WorkOrder } from '../../../../shared/types';
import { canSupplementRepairPhotos } from '../../../../shared/repairPhotoUploadPolicy.mjs';
import { dispatchApi } from '../dispatch/dispatchApi';
import { RepairPhotoPanel } from '../dispatch/RepairPhotoPanel';
import '../dispatch/dispatch.css';

export function OrderRepairPhotos({order,user,dispatch,refreshOverview}:{
  order:WorkOrder;user:UserProfile;dispatch?:DispatchDetail;refreshOverview?:()=>Promise<void>
}) {
  const [detail,setDetail]=useState<DispatchDetail>();
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const {id}=order;
  useEffect(()=>{
    if(dispatch)return;
    let active=true;
    setError('');
    void dispatchApi.detail(id).then(value=>{if(active)setDetail(value);})
      .catch(reason=>{if(active)setError(reason instanceof Error?reason.message:'维修照片加载失败');});
    return ()=>{active=false;};
  },[id,dispatch,attempt]);
  const data=dispatch??detail;
  if(!data)return <section className="workbench-detail-group" aria-label="维修照片"><h3>维修照片</h3>
    {error?<Alert type="error" title={error} action={<Button onClick={()=>setAttempt(value=>value+1)}>重试</Button>}/>:<Spin/>}
  </section>;
  if(!canSupplementRepairPhotos(data.task,user))return null;
  async function refreshDetail() {
    if(refreshOverview)await refreshOverview();
    else setDetail(await dispatchApi.detail(id));
  }
  return <RepairPhotoPanel controller={{detail:data,busy:false,refreshDetail}} user={user}
    className="workbench-detail-group" editable canDelete={false} supplementary/>;
}

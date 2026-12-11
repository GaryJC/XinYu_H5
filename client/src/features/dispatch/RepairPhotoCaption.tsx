import type { DispatchDetail } from '../../../../shared/types';
import { displayTime } from './dispatchLabels';

export function RepairPhotoCaption({photo}:{photo:DispatchDetail['files'][number]}) {
  const stage=photo.repairPhotoSupplementStage;
  const label=stage==='维修完成'?'完工后补传':stage==='unknown'?'补传':stage?`${stage}时补传`:'';

  return <small>
    {label&&<>{label} · </>}
    上传人 {photo.uploadedName||'未记录'}<br/>
    上传时间 <time dateTime={photo.createdAt}>{displayTime(photo.createdAt)}</time>
  </small>;
}

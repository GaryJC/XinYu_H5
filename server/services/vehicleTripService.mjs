import {fleetPlateKey} from '../domain/fleetIdentity.mjs';
import {insuranceToday} from '../../shared/vehicleInsurance.mjs';
import {assertVehicleInsured,insuranceInput} from '../domain/vehicleInsurance.mjs';
import {parseInsuranceWorkbook,planInsuranceImport} from '../domain/vehicleInsuranceImport.mjs';
import {enqueueTripNotification} from '../repositories/vehicleTripNotificationRepository.mjs';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { hasRole } from '../../shared/roles.mjs';
import { HttpError } from '../http/HttpError.mjs';
import { saveUploadedFile } from '../storage.mjs';
import { VehicleTripRepository } from '../repositories/vehicleTripRepository.mjs';
import { assertTripAccess, assertTripAction, assertTripUpload, requireTripUser, requireTripManager, requireVehicleManager, tripText, vehicleInput, tripFileKinds } from '../domain/vehicleTrips.mjs';

export async function prepareTripImage(input, stage) {
  if (typeof input.imageBase64 !== 'string' || input.imageBase64.length > 14 * 1024 * 1024) throw new HttpError(400, '请选择不超过 10 MB 的图片');
  const raw = Buffer.from(input.imageBase64.replace(/^data:[^,]*,/, ''), 'base64');
  if (!raw.length || raw.length > 10 * 1024 * 1024) throw new HttpError(400, '图片为空或过大');
  try {
    const image = sharp(raw, { limitInputPixels: 40_000_000 }).rotate();
    const meta = await image.metadata();
    if (!['jpeg', 'png', 'webp', 'heif'].includes(meta.format) || (meta.pages || 1) > 1 || meta.width < 2 || meta.height < 2) throw new Error('Unsupported image');
    const jpg = await image.resize({ width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
    return { imageBase64: jpg.toString('base64'), mimeType: 'image/jpeg', fileName: `${stage}.jpg` };
  } catch { throw new HttpError(400, '照片无法读取，请重新拍摄或选择 JPEG、PNG 图片'); }
}

async function assertVehicleAvailable(repo, vehicleId, user, exceptTripId) {
  const occupied = await repo.occupyingTrip(vehicleId, exceptTripId);
  if (!occupied) return;
  const details = occupied.shop_id === user.shopId && hasRole(user, 'manager')
    ? { occupyingTripId: occupied.id } : undefined;
  throw new HttpError(409, '车辆正在使用中或等待收车审核，请在归还后再出车', details);
}

export function createVehicleTripService(repository = new VehicleTripRepository(), saveFile = saveUploadedFile) {
  async function operation(user, input, action, tripId, run) {
    requireTripUser(user);
    const requestId = tripText(input.requestId, '请求编号', 100);
    const fingerprint = createHash('sha256').update(JSON.stringify({ action, tripId, input })).digest('hex');
    return repository.transaction(async repo => {
      const prior = await repo.lockOperation(user.id, requestId);
      if (prior) {
        if (prior.fingerprint !== fingerprint) throw new HttpError(409, '请求编号已用于其他内容，请刷新重试');
        assertTripAccess(await repo.getTrip(prior.trip_id), user);
        return prior.result;
      }
      const result = await run(repo);
      await repo.recordOperation(user, requestId, fingerprint, tripId || result.id, action, result);
      await enqueueTripNotification(repo.database,user,requestId,action,result);
      return result;
    });
  }
  async function monthlyReport(user, query = {}, missedOnly) {
    requireTripManager(user);
    if (typeof query.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(query.month) || query.month.startsWith('0000')) throw new HttpError(400, '月份无效');
    const applicantId = query.applicantId === undefined ? undefined : tripText(query.applicantId, '用车人', 100);
    return repository.monthlyReport(user, query.month, applicantId, query, missedOnly);
  }
  return {
    async vehicles(user, all = false) { requireTripUser(user); return repository.listVehicles(user, all); },
    async saveVehicle(user, input, id) {
      requireVehicleManager(user);
      if(id && Object.keys(input||{}).length===1 && typeof input.active==='boolean'){
        const saved=await repository.setVehicleActive(id,user.shopId,input.active);
        if(!saved)throw new HttpError(404,'车辆不存在');
        return saved;
      }
      let normalized = vehicleInput(input);
      try {
        return await repository.transaction(async repo => {
          if (id) {
            const existing = await repo.getVehicle(id, true);
            if (!existing || existing.shopId !== user.shopId) throw new HttpError(404, '车辆不存在');
            if(!input.version||input.version!==existing.version)throw new HttpError(409,'车辆资料已变化，请关闭并刷新后重新编辑');
            normalized=vehicleInput({...existing,...input});
            if(existing.nextPolicy){
              const datesChanged=normalized.insuranceStart!==existing.insuranceStart || normalized.insuranceEnd!==existing.insuranceEnd;
              if(datesChanged && (!normalized.insuranceEnd||normalized.insuranceEnd>=existing.nextPolicy.insuranceStart))
                throw new HttpError(409,'当前保险必须在下一期生效前结束');
              normalized.nextPolicy=existing.nextPolicy;
            } else if(existing.insuranceStart<=insuranceToday() && existing.insuranceEnd>=insuranceToday() &&
              normalized.insuranceStart>insuranceToday() && normalized.insuranceEnd>existing.insuranceEnd){
              normalized.nextPolicy=insuranceInput(normalized);
              Object.assign(normalized,insuranceInput(existing));
            }
          }
          return repo.saveVehicle(id || `cv_${randomUUID()}`, user.shopId, normalized, Boolean(id));
        });
      } catch (error) {
        if (error.code === '23505') throw new HttpError(409, '该车牌号已存在，请勿重复录入');
        throw error;
      }
    },
    async importVehicles(user, input) {
      requireVehicleManager(user);
      const rows=await parseInsuranceWorkbook(input.fileBase64,{collectErrors:true});
      const plates=[...new Set(rows.flatMap(row=>[row.plate,fleetPlateKey(row.insuranceDetails.originalPlate)]).filter(Boolean))];
      async function preview(repo,lock) {
        const candidates=await repo.insuranceCandidates(plates,lock);
        const plan=planInsuranceImport(rows,candidates,user.shopId);
        const revision=createHash('sha256').update(JSON.stringify([input.fileBase64,user.shopId,candidates.filter(c=>c.shopId===user.shopId),plan])).digest('hex');
        return {rows:plan,revision,candidates};
      }
      if(input.preview!==false){
        const {rows,revision}=await preview(repository,false);
        return {rows,revision};
      }
      try {
        return await repository.transaction(async repo=>{
          await repo.database.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['insurance-import:'+user.shopId]);
          const plan=await preview(repo,true);
          const bad=plan.rows.find(row=>row.error);
          if(bad)throw new HttpError(400,`${bad.sheet} 第 ${bad.line} 行：${bad.error}`);
          if(input.revision!==plan.revision)
            throw new HttpError(409,'车辆信息已变化，请重新选择文件预览');
          const confirmed=new Set(Array.isArray(input.confirmedModels)?input.confirmedModels:[]);
          if(plan.rows.some(row=>row.previousModel&&!confirmed.has(row.plate)))
            throw new HttpError(409,'请逐项核对换牌车辆的车型变化');
          const existing=new Map(plan.candidates.map(car=>[car.id,car]));
          for(const row of plan.rows){
            if(row.renewal){
              row.nextPolicy=insuranceInput(row);
              Object.assign(row,insuranceInput(existing.get(row.vehicleId)));
            }
            await repo.saveVehicle(row.vehicleId||`cv_${randomUUID()}`,user.shopId,row,Boolean(row.vehicleId));
          }
          return {count:plan.rows.length};
        });
      } catch(error) {
        if(error.code==='23505')throw new HttpError(409,'车牌已占用，请重新选择文件预览');
        throw error;
      }
    },
    async list(user, query) { requireTripUser(user); return repository.listTrips(user, query); },
    missedReturns(user, query) { return monthlyReport(user, query, true); },
    usage(user, query) { return monthlyReport(user, query, false); },
    async detail(user, id) {
      const trip = await repository.getTrip(id);
      assertTripAccess(trip, user);
      return { ...trip, attachments: await repository.attachments(id, user), history: await repository.history(id) };
    },
    async create(user, input) {
      requireTripUser(user);
      const photos = input.departurePhotos;
      if (!Array.isArray(photos) || !photos.length || photos.length > 9 || photos.some(photo => typeof photo !== 'string' || !photo)) throw new HttpError(400, '请先拍摄公里数照片（最多 9 张）');
      // Leave room for JSON/text within the existing 16 MB HTTP body limit.
      if (photos.reduce((size, photo) => size + photo.length, 0) > 12 * 1024 * 1024) throw new HttpError(400, '照片总大小过大，请减少照片后重试');
      const normalized = { requestId: input.requestId, vehicleId: tripText(input.vehicleId, '车辆', 100), reason: tripText(input.reason, '用车事由'), note: tripText(input.note, '备注', 500, true), departurePhotos: photos };
      return operation(user, normalized, 'create', null, async repo => {
        const car = await repo.getVehicle(normalized.vehicleId, true);
        if (!car || car.shopId !== user.shopId || !car.active) throw new HttpError(409, '车辆不存在或已停用，请重新选择');
        assertVehicleInsured(car);
        await assertVehicleAvailable(repo, car.id, user);
        const trip = await repo.createTrip(`trip_${randomUUID()}`, user, car, normalized);
        const ids = [];
        for (const imageBase64 of photos) {
          const image = await prepareTripImage({ imageBase64 }, 'departure');
          const file = await saveFile({ ...image, kind: tripFileKinds.departure, uploadedBy: user.id, database: repo.database });
          await repo.addAttachment(trip.id, 'departure', user, file);
          ids.push(file.id);
        }
        // Submitted evidence is visible to approvers before departure.
        if (await repo.confirmAttachments(trip.id, 'departure', user.id, ids) !== ids.length) throw new HttpError(400, '公里数照片保存失败，请重试');
        return trip;
      });
    },
    async act(user, id, action, input) {
      return operation(user, input, action, id, async repo => {
        const trip = await repo.getTrip(id, true);
        assertTripAction(trip, user, action);
        if (['depart', 'approve'].includes(action)) {
          const car = await repo.getVehicle(trip.vehicleId, true);
          if (!car?.active) throw new HttpError(409, '车辆已停用，不能出车');
          if((input.confirmedPlate??trip.vehicle.plate)!==car.plate)
            throw new HttpError(409,'车辆已换牌，请刷新并核对当前车牌');
          assertVehicleInsured(car);
          // The vehicle lock serializes departures across different applications.
          await assertVehicleAvailable(repo, trip.vehicleId, user, id);
        }
        if (['approve-return', 'reject-return'].includes(action) && input.returnRound !== trip.returnRound) throw new HttpError(409, '还车资料已更新，请刷新后重新审核');
        if (action === 'proxy-return' && input.returnRound !== undefined && input.returnRound !== trip.returnRound) throw new HttpError(409, '还车资料已更新，请刷新后重试');
        if (['depart', 'approve', 'return', 'proxy-return'].includes(action)) {
          const proxyReturn = action === 'proxy-return';
          const stage = action === 'return' || proxyReturn ? 'return' : 'departure';
          const submitted = stage === 'departure' ? (await repo.attachments(id, user)).filter(photo => photo.stage === 'departure' && photo.confirmed) : [];
          const { fileIds = [] } = input;
          const ids = submitted.length ? submitted.map(photo => photo.fileId) : fileIds;
          if (!Array.isArray(ids) || (!ids.length && !proxyReturn) || ids.length > 9 || ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) {
            throw new HttpError(400, `请先上传${stage === 'departure' && trip.departureEvidence === 'license' ? '行驶证' : '公里数'}照片（最多 9 张）`);
          }
          const uploaderId = proxyReturn ? user.id : trip.applicantId;
          if (ids.length && await repo.confirmAttachments(id, stage, uploaderId, ids, trip.returnRound) !== ids.length) {
            throw new HttpError(400, '附件不属于本次申请、本次还车或对应上传人');
          }
        }
        const reason = ['reject', 'reject-return'].includes(action) ? tripText(input.reason, '退回原因') : '';
        return repo.changeTrip(id, action, user, reason);
      });
    },
    async upload(user, id, input) {
      return operation(user, input, `upload:${input.stage}`, id, async repo => {
        const trip = await repo.getTrip(id, true);
        assertTripUpload(trip, user, input.stage);
        if (input.stage === 'return' && input.returnRound !== undefined && input.returnRound !== trip.returnRound) throw new HttpError(409, '还车资料已更新，请刷新后重新拍照');
        if (input.stage === 'departure' && (await repo.attachments(id, user)).some(photo => photo.stage === 'departure' && photo.confirmed)) throw new HttpError(409, '申请时已提交照片，无需重复上传');
        const image = await prepareTripImage(input, input.stage);
        const file = await saveFile({ ...image, kind: tripFileKinds[input.stage], uploadedBy: user.id, database: repo.database });
        await repo.addAttachment(id, input.stage, user, file, trip.returnRound);
        const confirmed = input.stage === 'departure' && trip.status === '待审批';
        if (confirmed) await repo.confirmAttachments(id, input.stage, user.id, [file.id]);
        return { fileId: file.id, stage: input.stage, confirmed, returnRound: trip.returnRound };
      });
    },
    async authorizeFile(user, fileId) {
      requireTripUser(user);
      const row = await repository.attachmentAccess(fileId);
      if (!row || row.shop_id !== user.shopId || (row.applicant_id !== user.id && !hasRole(user, 'manager')) || (!row.confirmed && row.uploaded_by !== user.id)) throw new HttpError(404, '附件不存在或无权访问');
    }
  };
}
export const vehicleTripService = createVehicleTripService();

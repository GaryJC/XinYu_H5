import { hasAnyRole, orderCreatorRoles } from '../../shared/roles.mjs';
import { legacyTextError } from '../../shared/legacyInputValidation.mjs';
import { HttpError } from '../http/HttpError.mjs';
import { hasSqlServerConfig } from '../config/sqlServerConfig.mjs';
import { findFileRecord, assertFileAccess } from '../repositories/fileRepository.mjs';
import { recognizeVehicleLicenseInput } from './vehicleLicenseOcr.mjs';
import * as legacy from '../repositories/legacyVehicleCorrectionRepository.mjs';
import * as audit from '../repositories/vehicleCorrectionRepository.mjs';
import { plateSearchKey } from '../integrations/company/vehicleLookup.mjs';

function authorize(user) {
  if (!user?.active || !user.id || !user.shopId || !hasAnyRole(user,orderCreatorRoles))
    throw new HttpError(403,'无权更正车辆档案');
}

const normalizeVin=value=>String(value||'').toUpperCase().replace(/[\s-]/g,'');

export function vehicleCorrections({archive=legacy,log=audit,configured=hasSqlServerConfig,
  file=findFileRecord,access=assertFileAccess,ocr=recognizeVehicleLicenseInput}={}) {
  function check(user) {
    authorize(user);
    if(!configured()) throw new HttpError(503,'润丰车辆数据库未配置');
  }
  return {
    async preview(user,input) {
      check(user);
      const id=Number(input?.archiveId);
      if(!Number.isInteger(id)||id<=0||id>2147483647||typeof input.plate!=='string'||!input.plate.trim())
        throw new HttpError(400,'请选择润丰车辆档案');
      const before=await archive.readArchive(id);
      if(before.plate!==input.plate || before.vin!==input.originalVin)
        throw new HttpError(409,'档案车牌或 VIN 已变化，请重新查询');
      const after={...before};
      const {modelCode,licenseFileId}=input;
      let evidence;
      if(modelCode!==undefined) {
        if(typeof modelCode!=='string'||!modelCode.trim()||legacyTextError(modelCode,10,'车型编码'))
          throw new HttpError(400,'请从润丰车型库选择车型');
        after.model=await archive.readModel(modelCode);
        after.modelCode=modelCode;
        const error=legacyTextError(after.model,100,'车型编码及名称合计');
        if(error) throw new HttpError(400,error);
      }
      if(licenseFileId!==undefined) {
        if(typeof licenseFileId!=='string'||!licenseFileId.trim()) throw new HttpError(400,'请先上传行驶证');
        await access(licenseFileId,user);
        const source=await file(licenseFileId);
        if(source.kind!=='vehicle_license') throw new HttpError(400,'请使用行驶证照片');
        const {storageProvider,bucket,objectKey}=source;
        evidence={storageProvider,bucket,objectKey};
        const result=await ocr({fileId:licenseFileId},user);
        if(!plateSearchKey(result.plate)||plateSearchKey(result.plate)!==plateSearchKey(before.plate))
          throw new HttpError(409,'行驶证识别车牌与所选档案不符，请核对行驶证');
        after.vin=normalizeVin(result.vin);
        if(!/^[A-HJ-NPR-Z0-9]{17}$/.test(after.vin)) throw new HttpError(400,'未识别到有效的 17 位 VIN，请重新上传清晰的行驶证');
        if(after.vin!==normalizeVin(before.vin)) await archive.checkVin(id,after.vin);
        else after.vin=before.vin;
      }
      if(legacy.sameArchive(before,after)) throw new HttpError(400,'所选内容与原档案一致，无需更正');
      const previewId=await log.saveCorrectionPreview(user,before,after,licenseFileId,evidence);
      return {previewId,before,after};
    },
    async confirm(user,input) {
      check(user);
      if(input?.confirmed!==true || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.previewId))
        throw new HttpError(400,'请先核对修改内容并确认');
      const job=await log.claimCorrection(user,input.previewId);
      if(!job) throw new HttpError(409,'确认已过期或已提交，请重新查询档案');
      try {
        if(job.file_id) await access(job.file_id,user);
        await archive.writeArchive(job);
      } catch(error) {
        await log.finishCorrection(input.previewId,error instanceof HttpError?'rejected':'unknown');
        if(error instanceof HttpError) throw error;
        throw new HttpError(503,'润丰写入结果未确认，请重新查询档案，勿重复提交');
      }
      try {
        const saved=await archive.readArchive(job.before.id);
        if(!legacy.sameArchive(saved,job.after)) throw new Error('archive mismatch');
        await log.finishCorrection(input.previewId,'confirmed');
        return {vinChanged:saved.vin!==job.before.vin,plate:saved.plate,vin:saved.vin,modelCode:job.after.modelCode};
      } catch {
        await log.finishCorrection(input.previewId,'unknown').catch(()=>{});
        throw new HttpError(503,'润丰已提交，复核未完成，请重新查询档案');
      }
    }
  };
}
export const vehicleCorrectionService=vehicleCorrections();

import {HttpError} from '../http/HttpError.mjs';

export const fleetPlateKey=value=>value.normalize('NFKC').replace(/[\s\u200b-\u200d\u2060\ufeff]/gu,'').toUpperCase();
export const severalPlates=value=>/[,，、;；/|]/.test(value) ||
  (fleetPlateKey(value).match(/[\u4e00-\u9fff][A-Z][A-Z0-9]{5,6}/g)||[]).length>1;

export function singlePlate(value) {
  const key=fleetPlateKey(value);
  if(!key||key.length>30||severalPlates(key))throw new HttpError(400,'请填写一个有效车牌号');
  return key;
}

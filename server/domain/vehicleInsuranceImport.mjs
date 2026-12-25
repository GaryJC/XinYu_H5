import {unzipSync} from 'fflate';
import {HttpError} from '../http/HttpError.mjs';
import {insuranceInput,insuranceFields} from './vehicleInsurance.mjs';
import {insuranceToday} from '../../shared/vehicleInsurance.mjs';
import {fleetPlateKey as normalize,severalPlates} from './fleetIdentity.mjs';
import {vehicleInput} from './vehicleTrips.mjs';

const detailLabels={originalPlate:'原车号',registrationNote:'登记及年审时间',condition:'车辆状况',department:'车辆使用部门',owner:'产权归属',payer:'投保付款单位',insurer:'承保公司'};
const detailColumns=Object.values(detailLabels);
const columns=['新车牌号','车型','保险终保时间',...detailColumns];

const range=/^(\d{4})[.\/-](\d{1,2})[.\/-](\d{1,2})\s*(?:至|到|[-—–~～])\s*(\d{4})[.\/-](\d{1,2})[.\/-](\d{1,2})$/;
const date=(y,m,d)=>[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-');

export async function parseInsuranceWorkbook(base64,{collectErrors=false}={}) {
 if(typeof base64!=='string'||base64.length>4*1024*1024||!base64)throw new HttpError(400,'请上传不超过 3 MB 的 Excel');
 const XLSX=await import('xlsx');let workbook;
 try{const buffer=Buffer.from(base64,'base64');let size=0,entries=0;unzipSync(buffer,{filter:f=>{size+=f.originalSize;if(size>16*1024*1024||++entries>500)throw new Error('workbook too large');return false;}});workbook=XLSX.read(buffer,{type:'buffer',sheetRows:502,cellStyles:true,cellFormula:true});}catch{throw new HttpError(400,'Excel 无法读取');}
 const result=[],seen=new Map();
 for(const name of workbook.SheetNames){
   const sheet=workbook.Sheets[name];
   if(sheet['!fullref']&&XLSX.utils.decode_range(sheet['!fullref']).e.r>=502)throw new HttpError(400,'表格超过 500 行，请分批导入');
   const rows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:false});
   const head=rows.findIndex(row=>columns.every(c=>row.some(v=>String(v).trim()===c)));
   const first=XLSX.utils.decode_range(sheet['!ref']||'A1').s;
   if(head<0){
     const partial=rows.findIndex(cells=>cells.filter(v=>columns.includes(String(v).trim())).length>=2 ||
       cells.some(v=>['新车牌号','保险终保时间'].includes(String(v).trim())));
     if(partial<0)continue;
     const missing=columns.filter(c=>!rows[partial].some(v=>String(v).trim()===c));
     result.push({sheet:name,line:first.r+partial+1,plate:'',model:'',insuranceDetails:{originalPlate:''},error:'工作表缺列：'+missing.join('、')});
     continue;
   }
   const hidden=workbook.Workbook?.Sheets?.find(info=>info.name===name)?.Hidden;
   const merges=(sheet['!merges']||[]).filter(m=>m.e.r>first.r+head);
   const labels=rows[head].map(v=>String(v).trim());
   for(const key of [...columns,'品牌'])if(labels.indexOf(key)!==labels.lastIndexOf(key))throw new HttpError(400,`${name} 列名重复：${key}`);
   for(let i=head+1;i<rows.length;i++){
     const cells=rows[i];
     const r=first.r+i;
     const marks=[];
     const mergedRefs=[];
     for(const key of [...columns,'品牌']){
       const index=labels.indexOf(key);
       if(index<0)continue;
       const c=first.c+index,ref=XLSX.utils.encode_cell({r,c}),cell=sheet[ref];
       if(cell?.f||cell?.F)marks.push(ref+' 含公式，请计算后粘贴为值');
       else if(cell?.t==='e')marks.push(ref+' 为错误值');
       else if(cell?.v!=null&&String(cell.v).trim()&&!String(cells[index]??'').trim())marks.push(ref+' 有内容但显示为空');
       if(merges.some(m=>m.s.r<=r&&m.e.r>=r&&m.s.c<=c&&m.e.c>=c))mergedRefs.push(ref);
     }
     // A merge alone can be empty footer formatting. Check raw cell errors first.
     if(!marks.length&&cells.every(v=>!String(v).trim()))continue;
     for(const ref of mergedRefs)marks.push(ref+' 位于合并的明细单元格');
     if(hidden||sheet['!rows']?.[r]?.hidden)marks.unshift(hidden?'隐藏工作表，请移除或取消隐藏':'隐藏行，请移除或取消隐藏');
     if(result.length>=500)throw new HttpError(400,'单次最多导入 500 辆车');
     const get=key=>String(cells[labels.indexOf(key)]??'').trim();
     const plate=normalize(get('新车牌号'));
     const insuranceDetails=Object.fromEntries(insuranceFields.map(key=>[key,get(detailLabels[key])]));
     const row={sheet:name,line:r+1,plate,model:get('车型'),brand:get('品牌'),insuranceDetails};
     result.push(row);
     if(marks.length){row.error=marks.join('，');continue;}
     if(!plate){row.error='新车牌号为空';continue;}
     if(seen.has(plate)){seen.get(plate).error=row.error='新车牌号重复';continue;}
     seen.set(plate,row);
     const match=get('保险终保时间').match(range);
     if(!match){row.error='保险时间须为起止日期，如 2026.9.3-2027.9.2';continue;}
     try{
       Object.assign(row,insuranceInput({insuranceStart:date(...match.slice(1,4)),insuranceEnd:date(...match.slice(4)),insuranceDetails}));
     }catch(error){if(!(error instanceof HttpError))throw error;row.error=error.message;}
   }
 }
 if(!result.length)throw new HttpError(400,'未找到公司车辆保险承保明细，请使用原表列名');
 const bad=result.find(row=>row.error);
 if(bad&&!collectErrors)throw new HttpError(400,`${bad.sheet} 第 ${bad.line} 行：${bad.error}`);
 return result;
}

function indexBy(items,keyFor) {
 const index=new Map();
 for(const item of items){
   const key=keyFor(item);
   if(!key)continue;
   if(!index.has(key))index.set(key,[]);
   index.get(key).push(item);
 }
 return index;
}

export function planInsuranceImport(rows,vehicles,shopId,today=insuranceToday()) {
 const byPlate=indexBy(vehicles,car=>normalize(car.plate));
 const history=indexBy(vehicles.flatMap(car=>(car.plateHistory||[]).map(key=>({key,id:car.id}))),item=>item.key);
 const origins=indexBy(rows,row=>normalize(row.insuranceDetails.originalPlate));
 const incoming=new Set(rows.map(row=>row.plate));
 const targets=new Map();
 return rows.map(row=>{
   const plan={...row,action:'异常'};
   const fail=error=>({...plan,error});
   if(row.error)return plan;
   const original=row.insuranceDetails.originalPlate;
   const oldPlate=normalize(original);
   const multiple=severalPlates(original);
   const matches=byPlate.get(row.plate)||[];
   const previous=multiple?[]:byPlate.get(oldPlate)||[];
   if(matches.length>1||previous.length>1)return fail('车牌规范化后对应多辆车，请核对');
   const [current]=matches,[old]=previous;
   const car=current||old;
   if(car&&car.shopId!==shopId)return fail('车牌已占用，请核对');
   if(current&&old&&old.id!==current.id)return fail('原车号与新车牌号对应不同车辆');
   if(!current&&multiple)return fail('原车号有多个号码，请核实后只填写一个');
   if(!multiple&&origins.get(oldPlate)?.length>1)return fail('多行使用同一原车号，请核对');
   if(oldPlate&&oldPlate!==row.plate&&incoming.has(oldPlate))return fail('原车号也是表内其他行的新车牌号，请核对');
   if([row.plate,oldPlate].some(key=>history.get(key)?.some(item=>item.id!==car?.id || !current)))
     return fail('命中历史车牌，请核实车辆后在车辆管理中更正');
   if(car&&targets.has(car.id)){
     const first=targets.get(car.id);
     first.error='多行对应同一辆车';first.action='异常';
     return fail(first.error);
   }
   if(car)targets.set(car.id,plan);
   const latest=car?.nextPolicy||car;
   if(latest?.insuranceEnd && row.insuranceEnd<latest.insuranceEnd)
     return fail('到期日早于已登记的 '+latest.insuranceEnd+'，请核对保单');
   const renewal=car?.insuranceStart<=today && car.insuranceEnd>=today && row.insuranceStart>today;
   if(renewal && row.insuranceEnd<=car.insuranceEnd)return fail('未来保单不能替换当前有效期');
   if(car?.nextPolicy && (row.insuranceStart!==latest.insuranceStart || row.insuranceEnd!==latest.insuranceEnd))
     return fail('已有下一期保单，请先核对两期保险');
   const details={...latest?.insuranceDetails};
   for(const key of insuranceFields)if(row.insuranceDetails[key])details[key]=row.insuranceDetails[key];
   try {
     const brand=car?.brand && car.brand!=='未填写' ? car.brand : row.brand||'未填写';
     const input=vehicleInput({...row,insuranceDetails:details,brand,active:car?.active??true});
     Object.assign(plan,input,{vehicleId:car?.id,action:current?'更新':old?'换牌':'新增'});
     if(renewal||car?.nextPolicy)plan.renewal=true;
     if(old&&!current&&car.model.trim()!==input.model)plan.previousModel=car.model;
   }catch(error){if(!(error instanceof HttpError))throw error;plan.error=error.message;}
   return plan;
 });
}

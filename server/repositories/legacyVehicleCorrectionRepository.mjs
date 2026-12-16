import { executeSqlServerQuery, executeSqlServerTransaction } from '../database/sqlServerPool.mjs';
import { HttpError } from '../http/HttpError.mjs';

export async function readArchive(id, execute=executeSqlServerQuery, lock=false) {
  const {recordset} = await execute(`select top 2 reid as id, rtrim(ch) as plate,
    rtrim(sbdm) as vin, rtrim(cx) as model, rtrim(ssdw) as organization
    from dbo.qxclxxb ${lock?'with (updlock,holdlock)':''} where reid=@id`,
    (request,sql)=>request.input('id',sql.Int,id));
  if(recordset.length!==1) throw new HttpError(409,'未找到唯一的润丰车辆档案，请重新查询');
  const row=recordset[0];
  return {id:Number(row.id),plate:row.plate||'',vin:row.vin||'',model:row.model||'',organization:row.organization||''};
}

export async function readModel(code,execute=executeSqlServerQuery) {
  const {recordset}=await execute(`select top 2 rtrim(bh) as code,
    coalesce(nullif(rtrim(qc),''),rtrim(mc)) as name from dbo.cxb where bh=@code`,
    (request,sql)=>request.input('code',sql.VarChar(10),code));
  if(recordset.length!==1 || recordset[0].code!==code || !recordset[0].name?.trim())
    throw new HttpError(409,'请重新选择润丰车型库中唯一有效的车型');
  return code+' '+recordset[0].name;
}

export async function checkVin(id,vin,execute=executeSqlServerQuery) {
  const {recordset}=await execute(`select top 1 reid from dbo.qxclxxb
    where reid<>@id and replace(replace(upper(rtrim(sbdm)),' ',''),'-','')=@vin`,
    (request,sql)=>{
      request.input('id',sql.Int,id);
      request.input('vin',sql.VarChar(20),vin);
    });
  if(recordset.length) throw new HttpError(409,'行驶证上的 VIN 已在其他润丰档案中使用，请核对车牌和档案编号');
}

export function sameArchive(a,b) {
  return ['id','plate','vin','model','organization'].every(key=>a[key]===b[key]);
}

export async function writeArchive({before,after},transaction=executeSqlServerTransaction) {
  return transaction(async execute=>{
    const current=await readArchive(before.id,execute,true);
    if(!sameArchive(current,before)) throw new HttpError(409,'润丰档案已变化，请重新查询后再更正');
    const changeModel=before.model!==after.model;
    const changeVin=before.vin!==after.vin;
    if(changeModel && await readModel(after.modelCode,execute)!==after.model)
      throw new HttpError(409,'车型库已变化，请重新选择车型');
    if(changeVin) await checkVin(before.id,after.vin,execute);
    const fields=[changeModel && 'cx=@model',changeVin && 'sbdm=@vin'].filter(Boolean);
    if(!fields.length) throw new HttpError(400,'没有变更');
    const result=await execute(`update dbo.qxclxxb set ${fields.join(',')} where reid=@id
      select @@rowcount as affected`,(request,sql)=>{
      request.input('id',sql.Int,before.id);
      if(changeModel) request.input('model',sql.VarChar(100),after.model);
      if(changeVin) request.input('vin',sql.VarChar(20),after.vin);
    });
    if(result.recordset[0]?.affected!==1 || !sameArchive(await readArchive(before.id,execute),after))
      throw new HttpError(409,'写入后核对不一致，已取消更正');
  });
}

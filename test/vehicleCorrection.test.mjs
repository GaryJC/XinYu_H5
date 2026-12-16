import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {writeArchive,checkVin,readModel} from '../server/repositories/legacyVehicleCorrectionRepository.mjs';
import {HttpError} from '../server/http/HttpError.mjs';
process.env.DATABASE_URL ||= 'postgres://unused:unused@127.0.0.1:1/unused';
const {vehicleCorrections}=await import('../server/services/vehicleCorrectionService.mjs');
const actor={active:true,id:'a',name:'顾问',role:'advisor',shopId:'s'};
const original={id:42,plate:'鲁 B12345',vin:'',model:'',organization:'GR'};
const vin='LFV12345678901234';
const input={archiveId:'42',plate:original.plate,originalVin:'',licenseFileId:'file',modelCode:'DZ'};
function fixture(options={}) {
  let row={...original}, job;
  const states=[],writes=[];
  const archive={
    readArchive:async()=>({...row}),
    readModel:async code=>{assert.equal(code,'DZ');return 'DZ 大众';},
    checkVin:async(id,v)=>{assert.equal(id,42);assert.equal(v,vin);},
    writeArchive:async change=>{writes.push(change);row=change.after;},
    ...options.archive
  };
  const log={
    saveCorrectionPreview:async(user,before,after,file_id)=>{
      job={before,after,file_id,id:randomUUID(),owner:user.id};
      return job.id;
    },
    claimCorrection:async(user,id)=>{
      if(job?.id===id&&job.owner===user.id){const result=job; job=null;return result;}
    },
    finishCorrection:async(id,status)=>states.push(status)
  };
  const service=vehicleCorrections({archive,log,configured:()=>true,access:async()=>{},
    file:async()=>({kind:'vehicle_license'}),ocr:async()=>({plate:'鲁B12345',vin}),...options.dependencies});
  return {service,states,writes};
}
for(const role of ['manager','advisor','frontdesk'])test(role+' can preview and confirm one correction, including a verified VIN',async()=>{
  const {service,states,writes}=fixture(),user={...actor,role};
  const preview=await service.preview(user,{...input,vin:'FORGED'});
  assert.equal(preview.after.vin,vin);
  assert.equal(preview.after.model,'DZ 大众');
  assert.equal(writes.length,0);
  await assert.rejects(service.confirm(user,preview),/确认/);
  const confirmation={previewId:preview.previewId,confirmed:true};
  await assert.rejects(service.confirm({...user,id:'b'},confirmation),/过期/);
  await service.confirm(user,{...confirmation,vin:'FORGED'});
  await assert.rejects(service.confirm(user,confirmation),/过期/);
  assert.equal(writes.length,1);
  assert.equal(writes[0].file_id,'file');
  assert.equal(writes[0].after.vin,vin);
  assert.deepEqual(states,['confirmed']);
});
test('rejects invalid identities, files, plate, VIN and collisions before writes',async()=>{
  for(const user of [{...actor,active:false},{...actor,role:'technician'},{...actor,role:'employee'}])
    await assert.rejects(fixture().service.preview(user,input),e=>e.status===403);
  for(const options of [
    {dependencies:{access:async()=>{throw new HttpError(403,'拒绝');}}},
    {dependencies:{file:async()=>({kind:'other'})}},
    {dependencies:{ocr:async()=>({plate:'鲁B00001',vin})}},
    {dependencies:{ocr:async()=>({plate:original.plate,vin:'INVALID'})}},
    {archive:{checkVin:async()=>{throw new HttpError(409,'重复');}}},
    {archive:{readArchive:async()=>({...original,vin:'changed'})}},
    {archive:{readModel:async()=>'长'.repeat(51)}}
  ]) {
    const {service,writes}=fixture(options);
    await assert.rejects(service.preview(actor,input),HttpError);
    assert.equal(writes.length,0);
  }
  await assert.rejects(checkVin(42,vin,async()=>({recordset:[{reid:2}]})),/其他润丰/);
  await assert.rejects(readModel('DZ',async()=>({recordset:[]})),/车型库/);
});
test('only the selected archive and requested columns are updated, with a locked recheck and readback',async()=>{
  const after={...original,model:'DZ 大众',modelCode:'DZ'};
  const sql={Int:'int',VarChar:n=>n};
  let calls=[];
  const run=(initial,verified,duplicate=false)=>async work=>work(async(query,bind)=>{
    const values={};bind({input:(key,type,value)=>values[key]=value},sql);
    calls.push({query,values});
    if(query.includes('from dbo.cxb'))return {recordset:[{code:'DZ',name:'大众'}]};
    if(query.includes('reid<>'))return {recordset:duplicate?[{}]:[]};
    if(query.startsWith('update'))return {recordset:[{affected:1}]};
    return {recordset:[query.includes('updlock')?initial:verified]};
  });
  await writeArchive({before:original,after},run(original,after));
  assert.deepEqual(calls[2].values,{id:42,model:'DZ 大众'});
  assert.match(calls[2].query,/update dbo.qxclxxb set cx=@model where reid=@id/);
  calls=[];
  await assert.rejects(writeArchive({before:original,after},run({...original,model:'other'},after)),/已变化/);
  await assert.rejects(writeArchive({before:original,after:{...after,vin}},run(original,after,true)),/其他润丰/);
  assert.ok(!calls.some(c=>c.query.startsWith('update')));
  await assert.rejects(writeArchive({before:original,after},run(original,original)),/核对不一致/);
});
test('ambiguous write and failed readback are not reported as success',async()=>{
  for(const writeArchive of [async()=>{throw Error('timeout');},async()=>{}]){
    const {service,states}=fixture({archive:{writeArchive}});
    const preview=await service.preview(actor,{...input,licenseFileId:undefined});
    await assert.rejects(service.confirm(actor,{...preview,confirmed:true}),e=>e.status===503);
    assert.deepEqual(states,['unknown']);
  }
});
const url=process.env.VEHICLE_CORRECTION_TEST_ADMIN_URL;
test('audit migration stores original data and atomically claims once per actor and shop',{skip:!url},async()=>{
  assert.ok(['localhost','127.0.0.1'].includes(new URL(url).hostname));
  const client=new pg.Client({connectionString:url});
  await client.connect();
  const schema='corrections_'+randomUUID().replaceAll('-','');
  try {
    await client.query('begin');
    await client.query('create schema '+schema);
    await client.query('set local search_path to '+schema);
    await client.query(await readFile('supabase/migrations/202612160001_vehicle_archive_corrections.sql','utf8'));
    const {pool}=await import('../server/database/pool.mjs');
    const originalQuery=pool.query;
    pool.query=client.query.bind(client);
    try {
      const log=await import('../server/repositories/vehicleCorrectionRepository.mjs');
      const id=await log.saveCorrectionPreview(actor,original,{...original,vin},'file');
      assert.equal(await log.claimCorrection({...actor,shopId:'other'},id),undefined);
      const job=await log.claimCorrection(actor,id);
      assert.deepEqual(job.before,original);
      assert.equal(job.file_id,'file');
      assert.equal(await log.claimCorrection(actor,id),undefined);
      await log.finishCorrection(id,'confirmed');
      const {rows}=await client.query('select * from vehicle_archive_corrections');
      assert.equal(rows[0].status,'confirmed');
      assert.equal(rows[0].actor_name,actor.name);
      assert.equal(rows[0].after_data.vin,vin);
    } finally {pool.query=originalQuery;}
  } finally {await client.query('rollback');await client.end();}
});

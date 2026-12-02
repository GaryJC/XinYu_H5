import {executeSqlServerQuery,executeSqlServerTransaction} from '../database/sqlServerPool.mjs';
import {validateWritebackSnapshot,writebackHash,writebackDispatchAllowlist} from '../domain/repairWriteback.mjs';
// Verified column sizes: hh varchar(200), wxr varchar(100). These are bytes,
// not the H5 character limit; keep both checks on the database's code page.
const projectNameMaxBytes=200,workerMaxBytes=100;
export const LEGACY_REPAIR_HEADERS = `select reid,dh,RTRIM(wd) as wd,RTRIM(ch) as plate,RTRIM(bm) as department,
 RTRIM(del) as deleted,RTRIM(jsrq) as settled,RTRIM(shbz) as approved,xmfy,xmfy0,fyhj,cbhj
 from dbo.qxwxb with (updlock,holdlock) where RTRIM(pgd)=@dispatch_no`;
export const LEGACY_REPAIR_DOWNSTREAM = `select
 (select count(*) from dbo.qxpgmxb with (holdlock) where RTRIM(pgd)=@dispatch_no) as assignments,
 (select count(*) from dbo.cljgb with (holdlock) where RTRIM(pgd)=@dispatch_no) as completions,
 (select count(*) from dbo.skxcb with (holdlock) where RTRIM(pgd)=@dispatch_no) as payments,
 (select count(*) from dbo.qxthb with (holdlock) where RTRIM(pgd)=@dispatch_no) as returns`;
// Check each row, not sums: positive and negative entries must not cancel out.
const protectedProjectValues=`isnull(dj,0)<>0 or isnull(je,0)<>0 or isnull(cb,0)<>0 or isnull(gs,0)<>0
 or isnull(ywyje,0)<>0 or isnull(uddec1,0)<>0 or isnull(uddec2,0)<>0`;
export const LEGACY_PROTECTED_PROJECTS = `select count(*) as protected_count
 from dbo.qxwxmxb with (updlock,holdlock) where wd=@wd and dh=@dh and lb=N'项目'
 and (${protectedProjectValues})`;
export function assertLegacyRepairHeaders(rows,snapshot,{checkMutable=true}={}) {
 if(!snapshot.departmentCode?.trim())throw new Error('缺少润丰部门编码，请管理员核对');
 if(rows.length<1||rows.length>2||rows.filter(r=>r.wd==='').length!==1||rows.filter(r=>r.wd==='1').length>1||rows.some(r=>!['','1'].includes(r.wd)))throw new Error('派工号内单缺失或内外单重复，禁止替换维修项目');
 if(rows.some(r=>r.plate!==snapshot.plate||r.department!==snapshot.departmentCode||Number(r.dh)!==snapshot.documentNo))throw new Error('润丰派工号对应的车辆、部门或内部单号不一致');
 if(checkMutable&&rows.some(r=>r.deleted==='1'||r.settled||r.approved==='1'))throw new Error('润丰单据已删除、结算或审核，禁止替换项目');
}
export async function replaceLegacyRepairItems(snapshot,{executeTransaction=executeSqlServerTransaction,source=process.env.RUNFENG_REPAIR_WRITEBACK_SOURCE,allowedDispatchNos=writebackDispatchAllowlist(),readRoundHistory=async()=>[]}={}) {
 validateWritebackSnapshot(snapshot);
 if(allowedDispatchNos&&!allowedDispatchNos.includes(snapshot.dispatchNo))throw new Error('当前派工号未在润丰直写测试白名单中');
 if(!source||!/^[a-zA-Z0-9_-]{1,60}$/.test(source))throw new Error('请配置唯一 RUNFENG_REPAIR_WRITEBACK_SOURCE');
 if(!/^[A-Za-z][0-9]+$/.test(snapshot.dispatchNo)||snapshot.dispatchNo.length>20)throw new Error('润丰派工号无效');
 const key=`${source}:${snapshot.eventId}`;
 return executeTransaction(async execute=>{
  const dispatch=(req,sql)=>req.input('dispatch_no',sql.VarChar(20),snapshot.dispatchNo);
  const receipt=(req,sql)=>req.input('event_key',sql.VarChar(150),key);
  // Serialize on the header rows before checking the durable receipt.
  const {recordset:headers}=await execute(LEGACY_REPAIR_HEADERS,dispatch);
  // Keep compatibility with receipts created when both documents were mandatory.
  assertLegacyRepairHeaders(headers||[],snapshot,{checkMutable:false});
  // pgd is the lookup key; the uniquely validated internal header owns the identity.
  // ACKs from older consumers may contain a detail-row reid. Never use it to target writes.
  const canonicalSnapshot={...snapshot,legacyReid:Number(headers.find(row=>row.wd==='').reid)};
  const hash=writebackHash(canonicalSnapshot);
  // Old releases hashed the supplied reid (which could also be the external header).
  const compatibleHashes=new Set([hash,writebackHash(snapshot),...headers.map(row=>writebackHash({...snapshot,legacyReid:Number(row.reid)}))]);
  const previous=await execute('select payload_hash from dbo.h5_repair_writeback_receipts with (updlock,holdlock) where event_key=@event_key',receipt);
  if(previous.recordset?.[0]) {
   if(!compatibleHashes.has(previous.recordset[0].payload_hash.trim()))throw new Error('润丰写回幂等键对应内容不一致');
   return {duplicate:true};
  }
  const pending=[];
  for(const header of headers||[]) {
   const suffix=header.wd==='1'&&snapshot.operation==='write-round'?`external-rounds-${header.reid}`:header.wd===''?'internal':'external';
   const documentKey=`${key}:${suffix}`;
   const existing=await execute('select payload_hash from dbo.h5_repair_writeback_receipts with (updlock,holdlock) where event_key=@event_key',(req,sql)=>req.input('event_key',sql.VarChar(150),documentKey));
   if(existing.recordset?.[0]) {
    if(!compatibleHashes.has(existing.recordset[0].payload_hash.trim()))throw new Error('润丰写回幂等键对应内容不一致');
   } else pending.push({...header,documentKey});
  }
  if(headers?.length&&!pending.length)return {duplicate:true};
  assertLegacyRepairHeaders(headers||[],snapshot);
  const downstream=await execute(LEGACY_REPAIR_DOWNSTREAM,dispatch);
  if(Object.values(downstream.recordset?.[0]||{}).some(n=>Number(n)>0))throw new Error('润丰已有派工明细、竣工、收款或退回记录，请人工核对后处理');
  // Validate both documents before mutating either, including an already receipted
  // internal document when a newly created external document needs synchronization.
  if(snapshot.operation!=='write-round')for(const header of headers) {
   if([header.xmfy,header.xmfy0].some(value=>Number(value??0)!==0))throw new Error('润丰已录入非零项目费用，禁止覆盖维修项目，请在润丰人工处理');
   const protectedRows=await execute(LEGACY_PROTECTED_PROJECTS,(req,sql)=>{req.input('wd',sql.Char(1),header.wd);req.input('dh',sql.Int,Number(header.dh));});
   const count=Number(protectedRows.recordset?.[0]?.protected_count);
   if(protectedRows.recordset?.[0]?.protected_count==null||!Number.isSafeInteger(count)||count<0)throw new Error('无法核实润丰项目金额及工时，禁止覆盖维修项目');
   if(count>0)throw new Error('润丰维修项目已录入非零单价、金额、成本、工时或其他计价数据，禁止覆盖，请在润丰人工处理');
  }
  // Validate every string before any delete, using the legacy database code page.
  for(const item of snapshot.operation==='remove'?[]:snapshot.items) {
   const worker=item.pendingConfirmation?'':`${item.employeeCode.trim()} ${item.employeeName.trim()}`;
   await execute(`if DATALENGTH(CONVERT(varchar(8000),@name))>${projectNameMaxBytes} or CONVERT(nvarchar(200),CONVERT(varchar(8000),@name))<>@name
      or DATALENGTH(CONVERT(varchar(8000),@worker))>${workerMaxBytes} or CONVERT(nvarchar(200),CONVERT(varchar(8000),@worker))<>@worker
      raiserror(N'维修项目或负责人超出润丰字段长度或包含不支持字符',16,1)`,(req,sql)=>{req.input('name',sql.NVarChar(200),item.name);req.input('worker',sql.NVarChar(200),worker);});
  }
  for(const header of pending) {
   const target=(req,sql)=>{req.input('wd',sql.Char(1),header.wd);req.input('dh',sql.Int,Number(header.dh));};
   if(snapshot.operation==='write-round') {
    let rounds=[snapshot];
    if(header.wd==='1') {
     const last=(await readRoundHistory({latestOnly:true})).at(-1);
     if(last) {
      const priorKey=`${source}:${last.event_id}:external-rounds-${header.reid}`;
      const prior=await execute('select payload_hash from dbo.h5_repair_writeback_receipts with (updlock,holdlock) where event_key=@event_key',
       (req,sql)=>req.input('event_key',sql.VarChar(150),priorKey));
      if(!prior.recordset?.length) {
       const history=await readRoundHistory();
       rounds=latestRoundItems([...history,{snapshot}]);
      }
     }
    }
    for(const round of rounds)await writeInternalRound(execute,target,source,round,header);
   } else if(snapshot.operation==='remove') {
    // Without a published position, the original row may not yet carry the
    // deferred prefix. Match both exact names, require uniqueness, and treat
    // an absent row as already removed. This also recovers old queued removals
    // without changing their payload hash or durable receipt identity.
    const originalName=snapshot.removeItem.name.replace(/^(?:【待定】)+/u,'');
    const removal=(req,sql)=>{target(req,sql);req.input('name',sql.NVarChar(200),snapshot.removeItem.name);req.input('original_name',sql.NVarChar(200),originalName);req.input('xh',sql.Int,snapshot.removeItem.legacyPosition);};
    const {recordset:matches}=await execute(`select Xh as position,RTRIM(hh) as name from dbo.qxwxmxb with (updlock,holdlock)
     where wd=@wd and dh=@dh and lb=N'项目' and ((@xh is not null and Xh=@xh) or (@xh is null and RTRIM(hh) in (@name,@original_name)))`,removal);
    const allowedNames=snapshot.removeItem.legacyPosition===null?[snapshot.removeItem.name,originalName]:[snapshot.removeItem.name];
    if(!Array.isArray(matches)||matches.length>1||matches.some(row=>!allowedNames.includes(row.name)||!Number.isSafeInteger(row.position)||row.position<1))throw new Error('润丰撤销项目位置或名称已变化，请人工核对后处理');
    if(matches.length)await execute(`delete from dbo.qxwxmxb where wd=@wd and dh=@dh and lb=N'项目' and RTRIM(hh)=@name and Xh=@xh`,(req,sql)=>{target(req,sql);req.input('name',sql.NVarChar(200),matches[0].name);req.input('xh',sql.Int,matches[0].position);});
   } else {
   const totals=await execute(`select isnull(sum(je),0) as amount,isnull(sum(cb),0) as cost from dbo.qxwxmxb with (updlock,holdlock) where wd=@wd and dh=@dh and lb=N'项目'`,target);
   const amount=Number(totals.recordset?.[0]?.amount||0),cost=Number(totals.recordset?.[0]?.cost||0);
   // Unknown legacy pricing adjustments must not be silently recalculated.
   if(Number(header.xmfy||0)!==amount||![0,amount].includes(Number(header.xmfy0||0)))throw new Error('润丰项目费用合计含人工调整，请核对后再替换');
   await execute(`delete from dbo.qxwxmxb where wd=@wd and dh=@dh and lb=N'项目'`,target);
   for(const [index,item] of snapshot.items.entries())await execute(`insert into dbo.qxwxmxb(wd,dh,lb,hh,wxr,Xh)
    values(@wd,@dh,N'项目',CONVERT(varchar(${projectNameMaxBytes}),@name),CONVERT(varchar(${workerMaxBytes}),@worker),@xh)`,(req,sql)=>{
     target(req,sql);req.input('name',sql.NVarChar(200),item.name);req.input('worker',sql.NVarChar(200),header.wd===''&&!item.pendingConfirmation?`${item.employeeCode.trim()} ${item.employeeName.trim()}`:'');req.input('xh',sql.SmallInt,index+1);
    });
   await execute(`update dbo.qxwxb set xmfy=0,xmfy0=0,fyhj=isnull(fyhj,0)-@amount,cbhj=isnull(cbhj,0)-@cost where reid=@reid`,(req,sql)=>{
    req.input('amount',sql.Decimal(18,4),amount);req.input('cost',sql.Decimal(18,4),cost);req.input('reid',sql.Int,Number(header.reid));
   });
   }
   await execute(`insert into dbo.h5_repair_writeback_receipts(event_key,payload_hash,dispatch_no) values(@event_key,@hash,@dispatch_no)`,(req,sql)=>{
    req.input('event_key',sql.VarChar(150),header.documentKey);dispatch(req,sql);req.input('hash',sql.Char(64),hash);
   });
  }
  return {duplicate:false};
 });
}

// Fold successive inspections before filling a late external document. Never
// replay superseded names or recreate a row that a later inspection withdrew.
function latestRoundItems(history) {
 const rounds=new Map();
 for(const {snapshot,status} of history) {
  const items=rounds.get(snapshot.repairRound)??new Map();
  rounds.set(snapshot.repairRound,items);
  // Staff confirmed this result in Runfeng. Its snapshot may lack bindings
  // or describe rows that were never mapped. Retire older automatic values.
  if(status==='manual') {
   if(!snapshot.partial)items.clear();
   else for(const id of snapshot.removedItemIds??[])items.delete(id);
   continue;
  }
  validateWritebackSnapshot(snapshot);
  if(!snapshot.partial)for(const id of items.keys())items.set(id,null);
  for(const id of snapshot.removedItemIds??[])items.set(id,null);
  for(const item of snapshot.items)items.set(item.id,item);
 }
 return [...rounds].map(([repairRound,items])=>({orderId:history[0].snapshot.orderId,repairRound,
  items:[...items.values()].filter(Boolean),removedItemIds:[...items.keys()].filter(id=>!items.get(id))}));
}

// A Runfeng project name or position cannot identify an H5 item: outsourced
// and internal work can share both the name and the H5 item ID across rounds.
async function writeInternalRound(execute,target,source,snapshot,header) {
 for(const id of snapshot.removedItemIds??[]) {
  const key=writebackHash([source,snapshot.orderId,snapshot.repairRound,id,Number(header.reid)]);
  await execute(`declare @detail int
   select @detail=detail_reid from dbo.h5_repair_round_items with (updlock,holdlock) where item_key=@item_key
   if @detail is not null
   begin
    if exists(select 1 from dbo.qxwxmxb with (updlock,holdlock) where reid=@detail)
    begin
     delete from dbo.qxwxmxb where reid=@detail and wd=@wd and dh=@dh and lb=N'项目' and not (${protectedProjectValues})
     if @@rowcount<>1
     begin raiserror(N'润丰本轮项目已变动或已计价，请人工核对后撤销',16,1) return end
    end
    delete from dbo.h5_repair_round_items where item_key=@item_key and detail_reid=@detail
   end`,(req,sql)=>{target(req,sql);req.input('item_key',sql.Char(64),key);});
 }
 for(const item of snapshot.items) {
  const itemKey=writebackHash([source,snapshot.orderId,snapshot.repairRound,item.id,Number(header.reid)]);
  const worker=header.wd===''?`${item.employeeCode.trim()} ${item.employeeName.trim()}`:'';
  await execute(`declare @detail int, @position int
   select @detail=detail_reid from dbo.h5_repair_round_items with (updlock,holdlock) where item_key=@item_key
   if @detail is null
   begin
    select @position=isnull(max(cast(Xh as int)),0)+1 from dbo.qxwxmxb with (updlock,holdlock)
     where wd=@wd and dh=@dh and lb=N'项目'
    if @position<1 or @position>32767
    begin raiserror(N'润丰项目序号超出范围',16,1) return end
    insert into dbo.qxwxmxb(wd,dh,lb,hh,wxr,Xh) values(@wd,@dh,N'项目',@name,@worker,@position)
    insert into dbo.h5_repair_round_items(item_key,detail_reid) values(@item_key,convert(int,scope_identity()))
   end
   else
   begin
    if not exists(select 1 from dbo.qxwxmxb with (updlock,holdlock) where reid=@detail and wd=@wd and dh=@dh and lb=N'项目')
    begin raiserror(N'润丰本轮项目行已变动，请人工核对',16,1) return end
    if exists(select 1 from dbo.qxwxmxb where reid=@detail and (isnull(hh,'')<>@name or isnull(wxr,'')<>@worker))
    begin
     if exists(select 1 from dbo.qxwxmxb where reid=@detail and (${protectedProjectValues}))
     begin raiserror(N'润丰本轮项目已计价，请人工核对后处理',16,1) return end
     update dbo.qxwxmxb set hh=@name,wxr=@worker where reid=@detail and wd=@wd and dh=@dh and lb=N'项目'
    end
   end`,(req,sql)=>{
   target(req,sql);req.input('item_key',sql.Char(64),itemKey);
   req.input('name',sql.NVarChar(200),item.name);req.input('worker',sql.NVarChar(200),worker);
  });
 }
}

// Read-only preflight uses the target database's real code page before inspection commits.
export async function validateLegacyRepairStrings(snapshot,{execute=executeSqlServerQuery}={}) {
 validateWritebackSnapshot(snapshot);
 // Both the statement and the driver's parameter declaration must fit nvarchar(4000).
 const projectsPerBatch=80;
 for(let start=0;start<snapshot.items.length;start+=projectsPerBatch) {
  const batch=snapshot.items.slice(start,start+projectsPerBatch);
  const rows=batch.map((_,i)=>`select @v${2*i},@v${2*i+1}`).join(' union all ');
  const query=`if exists(select 1 from (${rows}) as projects(projectName,worker)
   where DATALENGTH(CONVERT(varchar(8000),projectName))>${projectNameMaxBytes}
    or CONVERT(nvarchar(200),CONVERT(varchar(8000),projectName))<>projectName
    or DATALENGTH(CONVERT(varchar(8000),worker))>${workerMaxBytes}
    or CONVERT(nvarchar(200),CONVERT(varchar(8000),worker))<>worker)
   raiserror(N'维修项目或负责人超出润丰字段长度或包含不支持字符，请修改后重新检验',16,1)`;
  await execute(query,(request,sql)=>batch.forEach((item,i)=>{
   request.input(`v${2*i}`,sql.NVarChar(200),item.name);
   const worker=item.pendingConfirmation?'':`${item.employeeCode.trim()} ${item.employeeName.trim()}`;
   request.input(`v${2*i+1}`,sql.NVarChar(200),worker);
  }));
 }
}

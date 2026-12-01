import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {writeWorkloadWorkbook} from '../server/services/workloadWorkbook.mjs';

test('export includes all tracked workers and both sets of detail with matching counts',async()=>{
  const workers=Array.from({length:13},(_,index)=>({
    id:String(index),name:`维修工${index}`,counts:{unfinished:1,working:1,waiting:0,paused:0,inspection:0,overdue:1,completed:index===12?1:0}
  }));
  const projects=workers.map(worker=>({ownerId:worker.id,plate:'鲁B测试',orderId:'WO-01',dispatchNo:'00001',name:'=测试项目',status:'维修中',flags:['overdue'],dueAt:'2026-12-01T01:00:00Z'}));
  const buffer=await writeWorkloadWorkbook({
    month:'2026-11',
    dashboard:{workers,projects:[...projects,{...projects[0],ownerId:undefined}],generatedAt:'2026-12-01T04:00:00Z'},
    completed:[{ownerId:'12',orderId:'WO-01',name:'已完工项目',round:2,completedAt:'2026-11-30T15:59:59Z'}]
  });
  const parsed=new ExcelJS.Workbook();
  await parsed.xlsx.load(buffer);
  const summary=parsed.getWorksheet('维修工汇总');
  const current=parsed.getWorksheet('当月进厂项目明细');
  const completed=parsed.getWorksheet('当月完工明细');
  assert.equal(summary.rowCount,14);
  assert.deepEqual(summary.getRow(14).values.slice(1),['维修工12',1,1,0,0,0,1,1,'2026-11','2026-12-01 12:00:00']);
  assert.equal(current.rowCount,14);
  assert.equal(current.getCell('C2').value,'00001');
  assert.equal(current.getCell('E2').value,'=测试项目');
  assert.equal(current.getCell('G2').value,'是');
  assert.equal(completed.rowCount,2);
  assert.equal(completed.getCell('F2').value,2);
  assert.equal(completed.getCell('G2').value,'2026-11-30 23:59:59');
});

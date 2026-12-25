import test from 'node:test';import assert from 'node:assert/strict';
import {insuranceToday,insuranceState,insuranceReminder} from '../shared/vehicleInsurance.mjs';
import {insuranceInput,assertVehicleInsured} from '../server/domain/vehicleInsurance.mjs';
import {parseInsuranceWorkbook} from '../server/domain/vehicleInsuranceImport.mjs';
import XLSX from 'xlsx';
const workbook=rows=>{const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([['公司车辆保险承保明细表'],['序号','原车号','新车牌号','车型','登记及年审时间','保险终保时间','车辆状况','车辆使用部门','产权归属','投保付款单位','承保公司'],...rows]),'Sheet1');return XLSX.write(w,{type:'base64',bookType:'xlsx'});};
const row=[1,'旧车牌','鲁B12345','海鸥','2024--12--24','2025.12.25-2026.12.24','新车','业务','产权','付款','保险公司'];
test('insurance Shanghai end-of-day boundary, missing and future policy',()=>{
 assert.equal(insuranceToday(new Date('2026-12-24T16:00:00Z')),'2026-12-25');
 const car={insuranceStart:'2025-12-25',insuranceEnd:'2026-12-24'};
 assert.equal(insuranceState(car,'2026-12-24'),'保险有效');assert.equal(insuranceState(car,'2026-12-25'),'保险已到期');
 assert.equal(insuranceState(car,'2025-12-24'),'保险未生效');assert.throws(()=>assertVehicleInsured({}),/未录入保险/);
 assert.throws(()=>insuranceInput({insuranceStart:'2026-02-30',insuranceEnd:'2027-01-01'}),/日期无效/);
 assert.throws(()=>insuranceInput({insuranceStart:'2026-01-01'}),/完整/);
 for(const [day,bucket] of [['2026-11-24',null],['2026-12-17',7],['2026-12-18',null],['2026-12-23',1],['2026-12-24',null],['2026-12-25',null]])assert.equal(insuranceReminder(car.insuranceEnd,day),bucket);
});
test('Excel keeps all supplied details, parses dotted date range and rejects duplicate or invalid rows',async()=>{
 const [car]=await parseInsuranceWorkbook(workbook([row]));assert.equal(car.insuranceEnd,'2026-12-24');assert.equal(car.insuranceDetails.registrationNote,'2024--12--24');assert.equal(car.insuranceDetails.owner,'产权');
 await assert.rejects(parseInsuranceWorkbook(workbook([row,row])),/重复/);
 await assert.rejects(parseInsuranceWorkbook(workbook([[...row.slice(0,5),'2026.2.30-2026.3.1',...row.slice(6)]])),/日期无效/);
});

test('insurance preview validates whole dates and reports every bad row with its Excel location',async()=>{
 const source=workbook(['2026.9.3-2027.9.210','2026.9.3-2027.2.29','2027.9.3-2026.9.2','2026.9.3-2027.9.2'].map((period,i)=>{
   const cells=[...row];cells[2]='鲁B1234'+i;cells[5]=period;return cells;
 }));
 const rows=await parseInsuranceWorkbook(source,{collectErrors:true});
 assert.deepEqual(rows.map(item=>item.line),[3,4,5,6]);
 assert.ok(rows.slice(0,3).every(item=>item.error));
 assert.equal(rows[3].insuranceStart,'2026-09-03');assert.equal(rows[3].insuranceEnd,'2027-09-02');
});
test('insurance plan rejects ambiguous plates and accepts a 51-character model without duplicating brand',async()=>{
 const {planInsuranceImport}=await import('../server/domain/vehicleInsuranceImport.mjs');
 const {vehicleDescription}=await import('../shared/vehicleInsurance.mjs');
 const [item]=await parseInsuranceWorkbook(workbook([row]));
 const old={id:'a',shopId:'shop',active:false,plate:'鲁B60778',brand:'大众'};
 const plan=(...items)=>planInsuranceImport(items,[old],'shop');
 const multiple={...item,insuranceDetails:{originalPlate:'鲁B9S90N鲁BAJ6789'}};
 assert.equal(plan(multiple)[0].action,'异常');
 assert.equal(plan({...multiple,plate:old.plate})[0].action,'更新');
 const rename={...item,insuranceDetails:{originalPlate:old.plate}};
 assert.deepEqual(plan(rename,{...rename,plate:'鲁B67890'}).map(r=>r.action),['异常','异常']);
 const model='车'.repeat(51);
 const [created]=plan({...item,model});
 assert.equal(created.action,'新增');assert.equal(vehicleDescription(created),model);
 assert.equal(vehicleDescription({brand:'海鸥',model:'海鸥'}),'海鸥');
 assert.equal(plan({...item,model:'车'.repeat(101)})[0].action,'异常');
});

const headers=['原车号','新车牌号','车型','登记及年审时间','保险终保时间','车辆状况','车辆使用部门','产权归属','投保付款单位','承保公司'];
const makeRow=(from,to)=>[from,to,'捷达','2016-12-29/26年12','2026.9.3-2027.9.2','正常','业务','公司','付款','人保'];
async function parseSheet(records,edit=()=>{}){
 const w=XLSX.utils.book_new(), s=XLSX.utils.aoa_to_sheet([['公司车辆保险承保明细表'],headers,...records]);
 s['!merges']=[XLSX.utils.decode_range('A1:I1')];
 XLSX.utils.book_append_sheet(w,s,'明细');edit(w,s);
 return parseInsuranceWorkbook(XLSX.write(w,{type:'base64',bookType:'xlsx',cellStyles:true}),{collectErrors:true});
}
test('missing columns on a second detail sheet are reported, a notes sheet is ignored',async()=>{
 const rows=await parseSheet([makeRow('','鲁B12345')],w=>{
   XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([['说明']]),'说明');
   XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([headers.slice(0,-1),makeRow('','鲁B23456')]),'缺列');
 });
 assert.equal(rows.length,2);assert.equal(rows[1].sheet,'缺列');assert.match(rows[1].error,/承保公司/);
});
test('hidden rows and backup sheets cannot be imported silently',async()=>{
 const rows=await parseSheet([makeRow('','鲁B12345')],(w,s)=>{
   s['!rows']=[{},{},{hidden:true}];
   XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([headers,makeRow('','鲁B23456')]),'备份');
   XLSX.utils.book_set_sheet_visibility(w,1,1);
 });
 assert.match(rows[0].error,/隐藏行/);assert.match(rows[1].error,/隐藏工作表/);
});
test('cached formulas, error cells, masked values and merged detail identifiers are rejected',async()=>{
 const cars=[makeRow('鲁B12345','鲁B23456'),makeRow('','鲁B34567')];
 for(const [key,cell,message] of [
   ['E3',{t:'s',f:'"2026.9.3-2027.9.2"',v:'2025.9.3-2026.9.2'},/E3 含公式/],
   ['A3',{t:'e',v:42},/A3 为错误值/],['J3',{t:'e',v:42},/J3 为错误值/],
   ['A3',{t:'s',v:'鲁B12345',z:';;;'},/A3 有内容/]
 ]){
   const rows=await parseSheet(cars,(_,s)=>{s[key]=cell;});assert.match(rows[0].error,message);
 }
 const merged=await parseSheet(cars,(_,s)=>s['!merges'].push(XLSX.utils.decode_range('A3:A4')));
 assert.ok(merged.every(r=>r.error.includes('合并')));
});
test('blank merged footer is ignored but merged data, errors and vertical merges are blocked',async()=>{
 const car=makeRow('','鲁B12345');
 const footer=cell=>parseSheet([car],(_,s)=>{
   s['!ref']='A1:J19';
   s['!merges'].push(XLSX.utils.decode_range('H15:I15'));
   if(cell)s.H15=cell;
 });
 assert.deepEqual(await footer(),await parseSheet([car]));
 for(const cell of [{t:'s',v:'公司'},{t:'e',v:42},{t:'s',v:'公司',z:';;;'},{t:'s',v:'',f:'""'}]){
   const rows=await footer(cell);
   assert.equal(rows[1].line,15);
   assert.match(rows[1].error,/H15 位于合并/);
 }
 const rows=await parseSheet([car,[],makeRow('','鲁B23456')],(_,s)=>{
   s['!merges'].push(XLSX.utils.decode_range('A3:A5'));
 });
 assert.deepEqual(rows.map(r=>r.line),[3,5]);
 assert.ok(rows.every(r=>r.error.includes('合并')));
});
test('identifiers normalize before duplicate checking and a cell cannot contain two new plates',async()=>{
 const {planInsuranceImport}=await import('../server/domain/vehicleInsuranceImport.mjs');
 const rows=await parseSheet(['鲁Ｂ１２３４５','鲁B\u200b12345','鲁B23456 鲁B34567'].map(p=>makeRow('',p)));
 assert.equal(rows[0].plate,'鲁B12345');assert.ok(rows.slice(0,2).every(r=>r.error.includes('重复')));
 assert.equal(planInsuranceImport(rows,[],'shop')[2].action,'异常');
});
test('a repeated original across new and updated vehicles blocks both rows',async()=>{
 const {planInsuranceImport}=await import('../server/domain/vehicleInsuranceImport.mjs');
 const rows=await parseSheet([makeRow('鲁B55555','鲁B12345'),makeRow('鲁B55555','鲁B23456')]);
 const plans=planInsuranceImport(rows,[{plate:'鲁B12345',shopId:'shop',id:'a'}],'shop');
 assert.ok(plans.every(r=>r.error.includes('同一原车号')));
});

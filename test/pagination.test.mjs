import test from 'node:test';
import assert from 'node:assert/strict';
import { pagination,pageResult } from '../server/domain/pagination.mjs';
import {completedWarehouseBatches,warehouseRequests,matchesPartsStatus,sortWarehouseRequests,summarizeWarehouseOrder,matchesWarehouseOrderStatus} from '../shared/warehouseRequests.mjs';
test('pagination rejects invalid or unbounded requests',()=>{
  for(const page of ['0','-1','1.5','1e3','abc','1000001'])assert.throws(()=>pagination({page}),e=>e.status===400);
  for(const pageSize of ['0','101','Infinity'])assert.throws(()=>pagination({pageSize}),e=>e.status===400);
  assert.deepEqual(pageResult([],{page:'8'}),{items:[],total:0,page:1,pageSize:20});
  const result=pageResult(Array.from({length:21},(_,i)=>i),{page:'8'});assert.equal(result.page,2);assert.deepEqual(result.items,[20]);
});
test('individual warehouse requests retain their own statuses',()=>{
  const tasks=[{orderId:'a',stage:'维修中',acceptedAt:'yes',partsRequests:[{ownerId:'one',mode:'list',items:[{}],recordedAt:'2026-10-30T00:00:00Z'},{ownerId:'two',mode:'list',items:[{preparedAt:'yes'},{}],recordedAt:'2026-10-30T01:00:00Z'}]},
    {orderId:'b',stage:'维修中',acceptedAt:'yes',partsRequirement:{mode:'photo',preparedAt:'yes',items:[]}}];
  const rows=warehouseRequests(tasks);assert.equal(rows.length,3);
  const pending=rows.filter(t=>matchesPartsStatus(t,'待备料'));
  assert.deepEqual(pending.map(t=>t.partsRequirement.ownerId),['one','two']);
  assert.equal(matchesPartsStatus({...pending[1],needsReview:true},'待备料'),false);
  assert.equal(pageResult(sortWarehouseRequests(pending,'newest'),{page:'1',pageSize:'1'}).total,2);
  assert.equal(rows.filter(t=>matchesPartsStatus(t,'部分备齐')).length,1);
  assert.equal(rows.filter(t=>matchesPartsStatus(t,'备料完成')).length,1);
  assert.equal(sortWarehouseRequests(rows,'newest')[0].partsRequirement.ownerId,'two');
});

test('warehouse list groups active, photo and prepared applications before paging',()=>{
  const task={orderId:'order',acceptedAt:'yes',stage:'维修中',partsRequests:[
    {ownerId:'a',ownerName:'甲',mode:'list',items:[{preparedAt:'yes'},{},{}],recordedAt:'2026-10-30T00:00:00Z'},
    {ownerId:'b',ownerName:'乙',mode:'photo',items:[],recordedAt:'2026-10-30T01:00:00Z'},
    {ownerId:'c',ownerName:'丙',mode:'list',preparedAt:'yes',items:[{}]},
    {ownerId:'d',ownerName:'丁',mode:'none',items:[]}
  ]};
  const summary=summarizeWarehouseOrder(task);
  assert.deepEqual(summary,{applicants:['甲','乙','丙'],recordedAt:'2026-10-30T01:00:00Z',
    state:'部分备齐',pendingItems:2,pendingPhotoRequests:1});
  assert.equal(matchesWarehouseOrderStatus(summary,'待备料'),true);
  assert.equal(matchesWarehouseOrderStatus(summary,'备料完成'),false);
  assert.equal(summarizeWarehouseOrder({...task,needsReview:true}).state,'暂不可备料');
  const orders=[task,{...task,orderId:'older',partsRequests:[task.partsRequests[0]]}].map(task=>({...task,warehouseSummary:summarizeWarehouseOrder(task)}));
  const page=pageResult(sortWarehouseRequests(orders,'newest',task=>task.warehouseSummary.recordedAt),{page:'1',pageSize:'1'});
  assert.equal(page.total,2);
  assert.deepEqual(page.items.map(task=>task.orderId),['order']);
});

test('warehouse order status and applicants exclude workers who need no parts',()=>{
  const task={acceptedAt:'yes',stage:'维修中',partsRequests:[
    {ownerId:'a',ownerName:'甲',mode:'none',items:[]},
    {ownerId:'b',ownerName:'乙',mode:'list',items:[{}]}
  ]};
  assert.deepEqual(summarizeWarehouseOrder(task).applicants,['乙']);
  task.partsRequests[1].preparedAt='yes';
  assert.equal(summarizeWarehouseOrder(task).state,'备料完成');
  task.partsRequests.push({ownerId:'c',ownerName:'丙',mode:'list',items:[{}]});
  const summary=summarizeWarehouseOrder(task);
  assert.equal(summary.state,'部分备齐');
  assert.equal(summary.pendingItems,1);
  assert.deepEqual(summary.applicants,['乙','丙']);
});

test('completed batches keep other applicants when one owner has issued the same batch',()=>{
  const task={repairRound:2,partsRequests:[{ownerId:'a',batch:2},{ownerId:'b',batch:3}]};
  const event=(ownerId,batch,issued=false,repairRound=2)=>({
    action:issued?'issue-parts':'confirm-parts',
    detail:{repairRound,partsRequirement:{ownerId,batch,preparedAt:'yes',issuedAt:issued?'yes':undefined}}
  });
  const issued=event('a',1,true),first=event('b',1),second=event('b',2);
  const events=[event('a',1),first,issued,second,event('a',2),event('b',3),event('b',1,true,1)];
  assert.deepEqual(completedWarehouseBatches(task,events),[second,first,issued]);
  task.partsRequests[0].batch=1;
  assert.deepEqual(completedWarehouseBatches(task,events),[second,first]);
});

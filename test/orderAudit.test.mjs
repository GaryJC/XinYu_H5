import test from 'node:test';
import assert from 'node:assert/strict';
import {rowToWorkOrder} from '../server/domain/workOrderModel.mjs';

test('work order responses keep audit summaries without snapshots, contact details or file IDs',()=>{
  const actions=[
    '润丰同步签名文字改为联系人；不变更真实签名。修改前事件快照：{"payload":{"phone":"secret"}}',
    '补充 updated JSON 润丰关联编号；修改前事件快照：{"payload":',
    '删除委托单照片 1 张（文件 file_123），保留原文件',
    '删除维修照片（文件 file_123、file_456）',
    '补传/更新斜前方45度照片（文件 file_123），保留原照片',
    '修改联系人和电话：{"before":"secret"}',
    '从润丰维修单回拉所属单位和车型 A123 {"org":true}',
    '历史更新：{"payload":',
    '客户确认签字'
  ];
  const logs=actions.map((action,i)=>({action,actor:i<2?'系统迁移：202610260004':'顾问',at:new Date()}));
  const {auditLog}=rowToWorkOrder({},[],[],logs,[],[],[],[]);
  assert.deepEqual(auditLog.map(item=>item.action),[
    '润丰同步时改用联系人姓名，原签名不变','补充润丰关联编号','删除委托单照片 1 张',
    '删除维修照片 2 张','补传/更新斜前方45度照片','修改联系人和电话','已从润丰更新所属单位','历史更新','客户确认签字'
  ]);
  assert.equal(auditLog[0].actor,'系统');
  assert.equal(auditLog[2].actor,'顾问');
  assert.ok(auditLog.every(item=>item.at));
  assert.match(logs[0].action,/secret/);
});

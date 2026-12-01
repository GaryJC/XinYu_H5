import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchMetric} from '../server/domain/dispatchPolicy.mjs';
import {countDispatchTaskStatuses,filterDispatchTasks} from '../server/domain/dispatchTaskFilters.mjs';
import {buildOperationsDashboard} from '../server/domain/operationsDashboard.mjs';
import {onsiteOrders} from '../server/domain/onsiteDashboard.mjs';

test('production lists and counts exclude pre-launch dispatch backlog and overdue orders', () => {
  const previous = process.env.APP_ENV;
  process.env.APP_ENV = 'production';
  try {
    const now = new Date('2026-12-02T00:00:00+08:00');
    const actor = {id:'manager',role:'manager'};
    function order(orderId, stage, arrivalDate, createdAt = '2026-12-01T03:00:00Z') {
      const task = {orderId, stage, arrivalDate, createdAt, orderStatus:'已委托',
        dispatchNo:orderId, plate:'鲁B测试', dueAt:'2026-12-01T12:00:00+08:00',
        items:[{id:1,name:'维修项目',status:stage}]};
      return {...task, overdue:dispatchMetric(task,'overdue',undefined,undefined,now)};
    }
    const oldUnassigned = order('old-unassigned','待派工','2026-11-30');
    const oldWorking = order('old-working','维修中','','2026-11-30T15:59:59Z');
    const newUnassigned = order('new-unassigned','待派工','2026-12-01');
    const newWorking = order('new-working','维修中','','2026-11-30T16:00:00Z');
    const tasks = [oldUnassigned,oldWorking,newUnassigned,newWorking];
    assert.deepEqual(filterDispatchTasks(tasks,actor,{stage:'待派工'}),[newUnassigned]);
    assert.equal(countDispatchTaskStatuses(tasks,actor)['待派工'],1);
    assert.deepEqual(filterDispatchTasks(tasks,actor,{search:'old-unassigned'}),[oldUnassigned]);
    assert.deepEqual(filterDispatchTasks(tasks,actor,{overdue:'true'}),[newUnassigned,newWorking]);
    assert.deepEqual(filterDispatchTasks(tasks,actor,{metric:'overdue'}),[newUnassigned,newWorking]);
    assert.equal(buildOperationsDashboard(tasks,[],now).counts.overdue,2);
    assert.equal(onsiteOrders(tasks,[],now,'overdue').counts.overdue,2);
  } finally {
    if (previous === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = previous;
  }
});

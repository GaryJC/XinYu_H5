import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {dispatchSearchVisibility} from '../server/repositories/dispatchSearchVisibility.mjs';

const databaseUrl=process.env.COMPLETED_PROJECT_TEST_DATABASE_URL;
test('October orders and the frozen November cohort are hidden by default and visible only by whole identifier in the two production lists', {skip:!databaseUrl}, async()=>{
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(databaseUrl).hostname));
  const previous=process.env.APP_ENV;
  const db=new pg.Client({connectionString:databaseUrl});
  await db.connect();
  try {
    await db.query('begin');
    const schema='visibility_'+randomUUID().replaceAll('-','');
    await db.query('create schema '+schema);
    await db.query('set local search_path to '+schema);
    await db.query(`create table work_orders(id text primary key, created_at timestamptz, status text, dispatch_no text, vehicle_plate text);
      create table dispatch_tasks(order_id text primary key, stage text, data jsonb default '{}');
      insert into work_orders values
      ('WT-ABC','2026-11-01 00:00+08','完成','A123','鲁B456'),
      ('dec','2026-12-01 00:00+08','维修中',null,null),
      ('sept','2026-09-30 23:59:59+08','维修中',null,null),
      ('oct-done','2026-10-01 00:00+08','完成','A67644',null),
      ('oct','2026-10-31 23:59+08','维修中','A67691',null),
      ('done','2026-11-30 23:59+08','待结算',null,null),
      ('legacy','2026-11-30 23:59+08','已委托',null,null);
      insert into dispatch_tasks values ('WT-ABC','回审')`);
    await db.query(await readFile(new URL('../supabase/migrations/202612030001_dispatch_search_only_orders.sql',import.meta.url),'utf8'));
    await db.query("update dispatch_tasks set stage='维修完成' where order_id='WT-ABC'");
    await db.query("insert into dispatch_tasks values ('done','回审')");
    await db.query(await readFile(new URL('../supabase/migrations/202612030002_october_dispatch_search_only_orders.sql',import.meta.url),'utf8'));
    const visible=async query=>{
      const params=[];
      const clause=dispatchSearchVisibility(query,value=>{params.push(value);return '$'+params.length;});
      return (await db.query('select id from work_orders wo where '+(clause||'true')+' order by id collate "C"',params)).rows.map(row=>row.id);
    };
    process.env.APP_ENV='production';
    for(const scope of [{view:'dispatch'},{personal:'true'}]) {
      for(const search of ['', 'A12','鲁B','WT','%','_'])
        assert.deepEqual(await visible({...scope,search}),['dec','done','sept']);
      assert.ok((await visible({...scope,search:'A67644'})).includes('oct-done'));
      assert.ok((await visible({...scope,search:'A67691'})).includes('oct'));
      for(const search of ['wt-abc','a123','鲁b456'])
        assert.ok((await visible({...scope,search})).includes('WT-ABC'));
    }
    assert.equal((await visible({})).length,7);
    const changeDue = (id, dueAt) => db.query(
      "update dispatch_tasks set data=jsonb_build_object('dueAt',$2::text) where order_id=$1", [id,dueAt]);
    const insertTask = (id, dueAt) => db.query(
      "insert into dispatch_tasks(order_id,data) values ($1,jsonb_build_object('dueAt',$2::text))", [id,dueAt]);
    await changeDue('WT-ABC','2026-12-31T15:59:59Z');
    await db.query(await readFile(new URL('../supabase/migrations/202612040001_restore_november_dispatch_orders_due_in_december.sql',import.meta.url),'utf8'));
    await insertTask('oct','2026-12-02T10:00:00Z');
    await insertTask('legacy','2026-12-31T16:00:00Z');
    assert.deepEqual(await visible({personal:'true'}), ['WT-ABC','dec','done','sept']);
    await changeDue('legacy','2026-11-30T15:59:59Z');
    assert.ok(!(await visible({personal:'true'})).includes('legacy'));
    await changeDue('legacy','2026-11-30T16:00:00Z');
    for (const scope of [{view:'dispatch'},{personal:'true'}])
      assert.deepEqual(await visible(scope), ['WT-ABC','dec','done','legacy','sept']);
    await changeDue('legacy','2027-01-02T12:00:00Z');
    assert.ok((await visible({personal:'true'})).includes('legacy'));
    await db.query("insert into work_orders(id,created_at,status) values ('first-assignment','2026-11-12 12:00+08','已委托')");
    await db.query("insert into dispatch_search_only_orders values ('first-assignment')");
    await insertTask('first-assignment','2026-12-10T00:00:00+08:00');
    assert.ok((await visible({personal:'true'})).includes('first-assignment'));
    process.env.APP_ENV='development';
    assert.equal((await visible({view:'dispatch'})).length,8);
  } finally {
    if(previous===undefined)delete process.env.APP_ENV;else process.env.APP_ENV=previous;
    await db.query('rollback');
    await db.end();
  }
});

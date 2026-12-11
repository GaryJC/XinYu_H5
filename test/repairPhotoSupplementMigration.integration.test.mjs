import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const adminUrl=process.env.DISPATCH_TEST_ADMIN_URL;
const migration=name=>readFile(new URL(`../supabase/migrations/${name}`,import.meta.url),'utf8');

test('supplement backfill uses the upload-time event and allows concurrent photo reads and inserts', {skip:!adminUrl}, async()=>{
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(new URL(adminUrl).hostname));
  const schema=`repair_photo_backfill_${randomUUID().replaceAll('-','')}`;
  const database=new pg.Client({connectionString:adminUrl});
  const upload=new pg.Client({connectionString:adminUrl,statement_timeout:1000});
  await database.connect();
  try {
    await database.query(`create schema ${schema}; set search_path to ${schema},pg_catalog`);
    await database.query(`
      create table files (id text primary key, order_id text, kind text, repair_round int, upload_request_id text, created_at timestamptz);
      create table dispatch_events (id int primary key, order_id text, at timestamptz, detail jsonb);
      insert into files values
        ('after-completion','order','repair_progress_photo',1,'archive','2026-12-10T02:00Z'),
        ('before-completion','order','repair_progress_photo',1,'proof','2026-12-10T00:30Z'),
        ('after-review','order','repair_progress_photo',1,'reopened','2026-12-10T04:00Z'),
        ('different-round','order','repair_progress_photo',0,'previous','2026-12-10T02:00Z'),
        ('unknown-origin','missing','repair_progress_photo',0,'unknown','2026-12-10T02:00Z');
      insert into dispatch_events values
        (1,'order','2026-12-10T00:00Z','{"stage":"维修中","repairRound":1}'),
        (2,'order','2026-12-10T01:00Z','{"stage":"维修完成","repairRound":1}'),
        (3,'order','2026-12-10T03:00Z','{"stage":"回审","repairRound":1}');
    `);
    const [addColumn,backfill]=await Promise.all([
      migration('202612110002_add_repair_photo_supplement_stage.sql'),
      migration('202612110003_backfill_repair_photo_supplement_stage.sql')
    ]);
    await database.query(addColumn);
    await upload.connect();
    await upload.query(`set search_path to ${schema},pg_catalog`);
    await database.query('begin');
    await database.query(backfill);
    const locks=await database.query("select mode from pg_locks where pid=pg_backend_pid() and relation='files'::regclass");
    assert.equal(locks.rows.some(row=>row.mode==='AccessExclusiveLock'),false);
    assert.equal((await upload.query('select count(*) from files')).rows[0].count,'5');
    await upload.query("insert into files values ('concurrent-upload','order','repair_progress_photo',1,'new','2026-12-11T02:00Z','回审')");
    await database.query('commit');

    const archived=async()=>(await database.query('select id,repair_photo_supplement_stage as stage from files where repair_photo_supplement_stage is not null order by id')).rows;
    assert.deepEqual(await archived(),[{id:'after-completion',stage:'维修完成'},{id:'concurrent-upload',stage:'回审'}]);

    // Simulate a local database that ran the retired inference before explicit upload state existed.
    await database.query(`
      create table schema_migrations(filename text primary key, applied_at timestamptz not null);
      insert into schema_migrations values ('202612110001_repair_photo_supplement_stage.sql','2026-12-11T01:00Z');
      update files set repair_photo_supplement_stage='unknown' where id in ('before-completion','unknown-origin');
    `);
    await database.query(addColumn);
    await database.query(backfill);
    assert.deepEqual(await archived(),[{id:'after-completion',stage:'维修完成'},{id:'concurrent-upload',stage:'回审'}]);
  } finally {
    await upload.end().catch(()=>{});
    await database.query('rollback');
    await database.query(`drop schema ${schema} cascade`);
    await database.end();
  }
});

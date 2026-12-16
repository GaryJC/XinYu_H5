import { tenderClassificationVersion } from '../domain/repairTenderPolicy.mjs';
import { repairTenderRoles } from '../../shared/roles.mjs';
import { pool } from '../database/pool.mjs';
import { finishNotificationTrace } from './notificationUsageRepository.mjs';

export function tenderNotificationRecorder(db, recipient, noticeKey) {
  return {
    async start(trace) {
      const { rowCount } = await db.query({
        text: `with epoch as (insert into notification_tracking_epoch(id) values(true) on conflict do nothing)
          insert into notification_call_traces
            (id,operation,source,notification_id,shop_id,resource_id,event_key,recipient_id,recipient_name,kind)
          select $1,$2,'repair-tender',$3,u.shop_id,$4,$4,u.id,u.name,$5
          from users u where u.dingtalk_user_id=$6`,
        values: [trace.id, trace.operation, trace.notificationId, noticeKey, trace.kind, recipient],
        query_timeout: 500,
      });
      if (!rowCount) throw new Error('repair tender trace recipient missing');
    },
    finish: (id, result) => finishNotificationTrace(db, id, result),
  };
}

export async function withTenderMonitor(callback, {employeeDelivery=false}={}) {
  const lock=employeeDelivery?628403502:628403501;
  const db = await pool.connect();
  try {
    // Dedicated session lock protects the scan and delivery across server instances.
    const { rows } = await db.query('select pg_try_advisory_lock($1) as locked',[lock]);
    if (!rows[0].locked) return;
    try {
      return await callback(db);
    } finally {
      await db.query('select pg_advisory_unlock($1)',[lock]);
    }
  } finally {
    // End this session even if an interrupted connection could not release its lock.
    db.release(true);
  }
}

export async function monitorState(db, recipient, now) {
  await db.query(`insert into repair_tender_monitor(recipient, activated_at)
    values ($1, $2) on conflict do nothing`, [recipient, now]);
  const { rows } = await db.query('select * from repair_tender_monitor where recipient=$1', [recipient]);
  return rows[0];
}

export async function readTenderCache(db, ids) {
  const { rows } = await db.query(`select notice_id, revision, summary from repair_tender_notice_cache
    where notice_id=any($1)`, [ids]);
  return new Map(rows.map(row => [row.notice_id, row]));
}

export async function cacheTender(db, id, revision, summary) {
  await db.query(`insert into repair_tender_notice_cache(notice_id, revision, summary)
    values ($1,$2,$3) on conflict (notice_id) do update
    set revision=excluded.revision, summary=excluded.summary, read_at=now()`, [id, revision, summary]);
}

export async function tenderEmployeeRecipients(db,liveIds=null) {
  const { rows } = await db.query(`
    select distinct dingtalk_user_id from users
    where active and dingtalk_user_id ~ '^[A-Za-z0-9_-]+$'
      and (case when $2::text[] is null then (case when cardinality(roles)>0 then roles else array[role] end) && $1::text[]
        else dingtalk_user_id=any($2) end)
    order by dingtalk_user_id`, [repairTenderRoles,liveIds]);
  return rows.map(row => row.dingtalk_user_id);
}

export async function commitTenderScan(db, stateKey, end, deliveries, classificationVersion, recipients = [stateKey]) {
  await db.query('begin');
  try {
    if (recipients.length && deliveries.length) {
      await db.query(`insert into repair_tender_monitor(recipient, activated_at)
        select recipient, $2 from unnest($1::text[]) as r(recipient) on conflict do nothing`, [recipients, end]);
      await db.query(`insert into repair_tender_notifications(recipient, notice_key, notices)
        select r.recipient, n.key, n.notices
        from unnest($1::text[]) as r(recipient)
        cross join jsonb_to_recordset($2::jsonb) as n(key text, notices jsonb)
        on conflict (recipient, notice_key) do update
        set status='pending', notices=excluded.notices, attempts=0, next_attempt_at=now(), updated_at=now()
        where repair_tender_notifications.status='skipped'`, [recipients, JSON.stringify(deliveries)]);
    }
    await db.query(`update repair_tender_monitor set initialized=true, checked_through=$2, classification_version=$3
      where recipient=$1`, [stateKey, end, classificationVersion]);
    await db.query('commit');
  } catch (error) {
    await db.query('rollback');
    throw error;
  }
}

// This recipient is an unresolved employee audience, never a DingTalk account.
export const tenderEmployeeAudience='audience:employees';

export async function resolveTenderEmployeeAudience(db,recipients){
  await db.query('begin');
  try {
    await db.query(`insert into repair_tender_monitor(recipient,activated_at)
      select recipient,$2 from unnest($1::text[]) as r(recipient) on conflict do nothing`,[recipients,Date.now()]);
    await db.query(`with pending as (
      delete from repair_tender_notifications where recipient=$2 and status='pending'
      returning notice_key,notices
    )
    insert into repair_tender_notifications(recipient,notice_key,notices)
    select r.recipient,p.notice_key,p.notices from pending p cross join unnest($1::text[]) as r(recipient)
    on conflict(recipient,notice_key) do update
      set status='pending',notices=excluded.notices,attempts=0,next_attempt_at=now(),updated_at=now()
      where repair_tender_notifications.status='skipped'`,[recipients,tenderEmployeeAudience]);
    await db.query(`update repair_tender_notifications
      set status=case when status='sending' then 'unknown' else 'skipped' end,updated_at=now()
      where recipient ~ '^[A-Za-z0-9_-]+$' and not (recipient=any($1::text[]))
        and status in ('pending','sending')`,[recipients]);
    await db.query('commit');
  } catch(error) {
    await db.query('rollback');
    throw error;
  }
}

export async function dueTenderNotifications(db, recipients) {
  // A process can exit after transmitting a request but before recording its result.
  await db.query(`update repair_tender_notifications set status='unknown', updated_at=now()
    where recipient=any($1::text[]) and status='sending'`, [recipients]);
  const { rows } = await db.query(`select * from repair_tender_notifications
    where recipient=any($1::text[]) and status='pending' and next_attempt_at<=now()
    order by (notice_key='initial') desc, next_attempt_at, notice_key, recipient limit 40`, [recipients]);
  return rows;
}

export async function updateTenderNotification(db, row, status, taskId = row.task_id, notices = null) {
  await db.query(`update repair_tender_notifications
    set status=$3, task_id=$4, updated_at=now(), next_attempt_at=now()+interval '15 minutes',
        attempts=attempts+case when $3='sending' then 1 else 0 end, notices=coalesce($5::jsonb, notices)
    where recipient=$1 and notice_key=$2`, [row.recipient, row.notice_key, status, taskId, notices === null ? null : JSON.stringify(notices)]);
}

export async function knownTenderProjectUpdates(db, projectKeys, noticeIds) {
  const { rows } = await db.query(`
    select distinct summary->>'projectKey' as project_key from repair_tender_notice_cache
    where summary is not null and summary->>'projectKey'=any($1)`, [projectKeys]);
  const known = await db.query('select notice_id, deadline from repair_tender_project_updates where notice_id=any($1)', [noticeIds]);
  return { projects: new Set(rows.map(row => row.project_key)), updates: new Map(known.rows.map(row => [row.notice_id, row.deadline])) };
}

export async function saveTenderProjectUpdates(db, updates) {
  if (!updates.length) return;
  await db.query(`insert into repair_tender_project_updates
    select id, project_key, published_at, closed, deadline, deadline_kind
    from jsonb_to_recordset($1::jsonb) as u(id text, project_key text, published_at bigint,
      closed boolean, deadline bigint, deadline_kind text)
    on conflict (notice_id) do nothing`, [JSON.stringify(updates)]);
}

export async function openTenderNotices(db, ids, now, projectKeys = []) {
  if (!ids.length && !projectKeys.length) return [];
  const { rows } = await db.query(`
    select summary from repair_tender_participation
    where (notice_id=any($1) or project_key=any($3)) and deadline>$2
      and not closed and not invitation_only and summary->>'classificationVersion'=$4`,
    [ids, now, projectKeys, String(tenderClassificationVersion)]);
  return rows.map(row => row.summary);
}

const historyWindow = 60 * 86400000;

export async function listRepairTenders({ cursor, category, availability = 'open', now = Date.now() }, db = pool) {
  const { rows } = await db.query(`
    select summary from repair_tender_participation
    where ($3::text is null or coalesce(summary->>'category', 'service') = $3)
      and (($1::bigint is null) or (published_at, notice_id) < ($1, $2))
      and case when $4='expired' then deadline>=$6 and deadline<=$5
               else deadline>$5 and not closed and not invitation_only end
    order by published_at desc, notice_id desc
    limit 21`, [cursor?.publishedAt ?? null, cursor?.id ?? null, category, availability, now, now - historyWindow]);
  const notices = rows.slice(0, 20).map(row => row.summary);
  const last = notices.at(-1);
  return { notices, nextCursor: rows.length > notices.length ? last.publishedAt + '.' + last.id : null };
}

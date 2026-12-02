import {listDingTalkRoleMembers,currentRoleUser} from '../integrations/dingtalk/liveRoles.mjs';
import {hasAnyRole,repairTenderRoles} from '../../shared/roles.mjs';
import { sendGroupMarkdown, signedGroupWebhook } from '../integrations/dingtalk/groupMessages.mjs';
import { publicNotices } from '../integrations/qingdaoProcurement/publicNotices.mjs';
import { notificationConfiguration, sendWorkNotification } from '../integrations/dingtalk/notifications.mjs';
import { tenderMarkdown, tenderMessage } from '../services/repairTenders/message.mjs';
import { scanRepairTenders, tenderClassificationVersion } from '../services/repairTenders/scan.mjs';
import { cacheTender, commitTenderScan, dueTenderNotifications, monitorState, readTenderCache,
  knownTenderProjectUpdates, openTenderNotices, saveTenderProjectUpdates, tenderEmployeeRecipients,
  tenderNotificationRecorder, updateTenderNotification, withTenderMonitor } from '../repositories/repairTenderRepository.mjs';

const interval = 30 * 60 * 1000;

async function deliver(db, recipients, group, env, signal) {
  if (!recipients.length) return;
  let batch;
  do {
    signal.throwIfAborted();
    batch = await dueTenderNotifications(db, recipients);
    for (const row of batch) {
      signal.throwIfAborted();
      await deliverNotification(db, row, group, env);
    }
  } while (batch.length);
}

async function deliverNotification(db, row, group, env) {
  const recipient = row.recipient;
  const notification = { id: 'repair-tender:' + row.notice_key, kind: '汽修招标提醒', task_id: row.task_id };
  const open = await openTenderNotices(db, row.notices.map(notice => notice.id), Date.now());
  if (!open.length && row.notice_key !== 'initial') {
    await updateTenderNotification(db, row, 'skipped');
    return;
  }
  const payload = { ...row, notices: open.sort((a, b) => a.deadline - b.deadline) };
  if(recipient!==group?.key){
    const user=await currentRoleUser({active:true,dingtalk_user_id:recipient},{env});
    if(!user.active||!hasAnyRole(user,repairTenderRoles)){
      await updateTenderNotification(db,row,'skipped');
      return;
    }
  }
  await updateTenderNotification(db, row, 'sending', null, payload.notices);
  const result = group?.key === recipient
    ? await sendGroupMarkdown(group, tenderMarkdown(payload))
    : await sendWorkNotification(notification, recipient, {
      env, source: 'repair-tender', recorder: tenderNotificationRecorder(db, recipient, row.notice_key),
      buildMessage: (_, userId) => tenderMessage(payload, userId, env)
    });
  const status = result.status === 'failed' && result.retryable && row.attempts < 4 ? 'pending' : result.status;
  await updateTenderNotification(db, row, status, result.taskId ?? null);
  if (['failed', 'unknown'].includes(status)) {
    console.warn('[repair-tender] notification requires review', {
      key: row.notice_key, channel: group?.key === recipient ? 'group' : 'employee', status
    });
  }
}

export function startRepairTenderMonitor(env = process.env) {
  let notifyEmployees = false;
  if (env.REPAIR_TENDER_NOTIFY_EMPLOYEES === 'true') {
    try {
      notifyEmployees = notificationConfiguration(env) === 'dingtalk';
    } catch {
      console.error('[repair-tender] invalid work notification configuration');
    }
    if (!notifyEmployees) console.warn('[repair-tender] employee delivery remains disabled');
  }
  const openConversationId = env.REPAIR_TENDER_GROUP_CONVERSATION_ID?.trim();
  const robotCode = env.REPAIR_TENDER_GROUP_ROBOT_CODE?.trim();
  const webhook = signedGroupWebhook(env);
  const enterpriseGroup = openConversationId && robotCode && env.DINGTALK_APP_KEY && env.DINGTALK_APP_SECRET
    ? { openConversationId, robotCode, key: 'group:' + openConversationId } : undefined;
  const group = webhook ?? enterpriseGroup;
  if ((openConversationId || robotCode || env.REPAIR_TENDER_GROUP_WEBHOOK_URL) && !group) {
    console.error('[repair-tender] incomplete DingTalk group configuration');
  }
  if (env.REPAIR_TENDER_ENABLED !== 'true' && !notifyEmployees && !group) return async () => {};

  async function recipientsFor(db) {
    const recipients = notifyEmployees ? await tenderEmployeeRecipients(db,(await listDingTalkRoleMembers(repairTenderRoles,{coalesce:true})).ids) : [];
    if (group) recipients.push(group.key);
    return recipients;
  }

  const historyDays = Number(env.REPAIR_TENDER_HISTORY_DAYS ?? 60);
  if (!Number.isInteger(historyDays) || historyDays < 1 || historyDays > 365) {
    console.error('[repair-tender] invalid history range');
    return async () => {};
  }
  const controller = new AbortController();
  let running;
  function tick() {
    if (running) return;
    const started = Date.now();
    running = withTenderMonitor(async db => {
      const recipients = await recipientsFor(db);
      const stateKey = recipients.length ? 'delivery:audience' : 'feed:only';
      const state = await monitorState(db, stateKey, started);
      const source = publicNotices({ signal: controller.signal });
      try {
        const result = await scanRepairTenders({ source, state, now: started, historyDays,
          loadCache: ids => readTenderCache(db, ids),
          saveCache: (id, revision, summary) => cacheTender(db, id, revision, summary),
          loadKnownUpdates: (keys, ids) => knownTenderProjectUpdates(db, keys, ids),
          saveUpdates: updates => saveTenderProjectUpdates(db, updates),
          loadOpen: (ids, now, keys) => openTenderNotices(db, ids, now, keys) });
        controller.signal.throwIfAborted();
        await commitTenderScan(db, stateKey, started, result.deliveries, tenderClassificationVersion, recipients);
        console.info('[repair-tender] scan', { rows: result.rows, requests: source.requests,
          elapsedMs: Date.now() - started, attachmentsToReview: result.attachmentsToReview,
          unknownDeadlines: result.unknownDeadlines });
      } finally {
        if (!controller.signal.aborted) await deliver(db, await recipientsFor(db), group, env, controller.signal);
      }
    }).catch(error => {
      if (!controller.signal.aborted) console.error('[repair-tender] cycle failed', { message: error.message });
    }).finally(() => { running = undefined; });
  }
  const timer = setInterval(tick, interval);
  timer.unref();
  tick();
  return async () => {
    clearInterval(timer);
    controller.abort();
    await running;
  };
}

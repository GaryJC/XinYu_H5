import { createHmac } from 'node:crypto';
import { getDingTalkAccessToken } from './accessToken.mjs';

const endpoint = 'https://api.dingtalk.com/v1.0/robot/groupMessages/send';

export function signedGroupWebhook(env, prefix = 'REPAIR_TENDER_GROUP') {
  const number = env[`${prefix}_NUMBER`]?.trim();
  const secret = env[`${prefix}_WEBHOOK_SECRET`]?.trim();
  const configuredUrl = env[`${prefix}_WEBHOOK_URL`] ?? '';
  const url = URL.canParse(configuredUrl) ? new URL(configuredUrl) : null;
  if (!url || url.origin !== 'https://oapi.dingtalk.com' || url.pathname !== '/robot/send' ||
      url.username || url.password || url.hash ||
      !/^[\w-]+$/.test(url.searchParams.get('access_token') ?? '') ||
      !/^\d+$/.test(number ?? '') || !/^SEC[\w-]+$/.test(secret ?? '')) return undefined;
  return { key: 'group:webhook:' + number, webhook: url, secret };
}

async function sendSignedWebhook(group, markdown, fetcher, now) {
  const url = new URL(group.webhook);
  const timestamp = String(now());
  const sign = createHmac('sha256', group.secret).update(timestamp + '\n' + group.secret).digest('base64');
  url.searchParams.set('timestamp', timestamp);
  url.searchParams.set('sign', sign);
  const response = await fetcher(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ msgtype: 'markdown', markdown }),
    redirect: 'error',
    signal: AbortSignal.timeout(10000)
  });
  if (response.status === 429) return { status: 'failed', retryable: true };
  if (response.status >= 500) return { status: 'unknown' };
  if (!response.ok) return { status: 'failed', retryable: false };
  const result = await response.json();
  if (result.errcode === 0) return { status: 'sent' };
  if (typeof result.errcode !== 'number') return { status: 'unknown' };
  return { status: 'failed', retryable: [88, 130101].includes(result.errcode), code: result.errcode };
}

export async function sendGroupMarkdown(group, markdown, {
  fetcher = fetch, token = getDingTalkAccessToken, now = Date.now
} = {}) {
  if (group.webhook) {
    try {
      return await sendSignedWebhook(group, markdown, fetcher, now);
    } catch {
      return { status: 'unknown' };
    }
  }
  let accessToken;
  try {
    accessToken = await token();
  } catch {
    return { status: 'failed', retryable: true };
  }

  try {
    const response = await fetcher(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-acs-dingtalk-access-token': accessToken },
      body: JSON.stringify({
        robotCode: group.robotCode,
        openConversationId: group.openConversationId,
        msgKey: 'sampleMarkdown',
        msgParam: JSON.stringify(markdown)
      }),
      signal: AbortSignal.timeout(10000)
    });
    if (response.status === 429) return { status: 'failed', retryable: true };
    if (response.status >= 500) return { status: 'unknown' };
    if (!response.ok) return { status: 'failed', retryable: false };
    const result = await response.json();
    if (result.code || result.errcode) return { status: 'failed', retryable: false };
    if (typeof result.processQueryKey !== 'string' || !result.processQueryKey) return { status: 'unknown' };
    return { status: 'sent', taskId: result.processQueryKey };
  } catch {
    return { status: 'unknown' };
  }
}

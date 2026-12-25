import { notificationLink, shortenNotificationLinks } from '../../services/notificationShortLinks.mjs';

export function workUrl(env) {
  const url = new URL(env.DISPATCH_APP_URL);
  const corp = env.DINGTALK_CORP_ID?.trim() || env.VITE_DINGTALK_CORP_ID?.trim() || url.searchParams.get('corpid');
  const source = url.searchParams.get('source');
  url.search = '';
  url.hash = '';
  if (corp) url.searchParams.set('corpid', corp);
  if (source) url.searchParams.set('source', source);
  return url;
}

// Keep destinations explicit until the batch has been sealed. Never interpret
// URLs in employee-supplied descriptions as notification destinations.
export function workText(env, recipient, lines, label, url) {
  return {
    agent_id: Number(env.DINGTALK_AGENT_ID), userid_list: recipient, to_all_user: false,
    sections: [{ text: lines.filter(Boolean).join('\n'), label, url: url.href }]
  };
}

const maxLength = 500;

function sectionText({ text, label }, link) {
  const safeText = text.replace(/https?:\/\//gi, prefix => prefix.replace(':', '：'));
  return [safeText, label, link].filter(Boolean).join('\n');
}

// All codes are 16 ASCII characters. Budget before reserving any codes so
// omitted announcements do not create unused mappings.
export function fitsWorkText(sections, env) {
  const link = notificationLink('0'.repeat(16), env);
  return sections.map(s => sectionText(s, s.url && link)).join('\n\n').length <= maxLength;
}

function clipped(text, limit) {
  if (text.length <= limit) return text;
  const prefix = text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, '');
  return prefix.trimEnd() + '…';
}

function compactLines(text, budget) {
  if (budget < 1) throw new Error('通知链接过长');
  if (text.length <= budget) return text;
  // Share spare space between long descriptions, preserving short status,
  // count and deadline lines even when the first description is very long.
  const lines = text.split('\n');
  if (lines.length * 2 > budget) return clipped(text, budget);
  let low = 1, high = budget;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const size = lines.reduce((n, line) => n + Math.min(mid, line.length), lines.length - 1);
    if (size <= budget) low = mid;
    else high = mid - 1;
  }
  return lines.map(line => clipped(line, low)).join('\n');
}

export async function renderWorkText(draft, env, reserve) {
  const { sections, ...envelope } = draft;
  const links = await shortenNotificationLinks(sections.filter(s => s.url).map(s => s.url), env, reserve);
  let i = 0;
  const content = sections.map(section => {
    const link = section.url && links[i++];
    if (sections.length !== 1) return sectionText(section, link);
    const suffix = [section.label, link].filter(Boolean).map(value => '\n' + value).join('');
    return compactLines(sectionText({text: section.text}), maxLength - suffix.length) + suffix;
  }).join('\n\n');
  if (content.length > maxLength) throw new Error('通知摘要超长');
  return { ...envelope, msg: { msgtype: 'text', text: { content } } };
}

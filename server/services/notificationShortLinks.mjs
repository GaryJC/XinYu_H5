import { reserveShortCodes, findShortLink } from '../repositories/notificationShortLinks.mjs';

export const shortLinkPrefix = '/api/t/';
export function notificationLink(code, env) {
  return new URL(shortLinkPrefix + code, env.DISPATCH_APP_URL).href;
}

export function notificationTarget(value, env) {
  const base = new URL(env.DISPATCH_APP_URL);
  const url = new URL(value);
  if (url.username || url.password || !['http:', 'https:'].includes(url.protocol)) return;
  if (url.origin === base.origin && url.pathname === base.pathname && !url.hash &&
      !url.pathname.startsWith('/t/') && !url.pathname.startsWith('/api/')) return url.href;
  // Only the published Qingdao procurement notice page is external.
  if (url.origin === 'https://www.qdygcg.com' && url.pathname === '/web-portal/' &&
      !url.search && url.hash.startsWith('#/trade-info-detail?id=')) return url.href;
}

export async function shortenNotificationLinks(values, env, reserve = reserveShortCodes) {
  const destinations = values.map(value => {
    const url = notificationTarget(value, env);
    if (!url) throw new Error('无效的通知目标');
    return url;
  });
  const codes = await reserve(destinations);
  return codes.map(code => notificationLink(code, env));
}

export async function resolveNotificationLink(code, env = process.env, database) {
  if (!/^[A-Za-z0-9]{16}$/.test(code) || !env.DISPATCH_APP_URL) return;
  const target = await findShortLink(code, database);
  if (target && URL.canParse(target)) return notificationTarget(target, env);
}

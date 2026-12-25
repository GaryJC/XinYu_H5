import { resolveNotificationLink, shortLinkPrefix } from '../services/notificationShortLinks.mjs';

export async function handleNotificationShortLink(req, res, url, resolve = resolveNotificationLink) {
  const prefix = url.pathname.startsWith(shortLinkPrefix) ? shortLinkPrefix : '/t/';
  if (!url.pathname.startsWith(prefix)) return false;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD');
    res.writeHead(405).end();
    return true;
  }
  const target = await resolve(url.pathname.slice(prefix.length));
  if (target) res.writeHead(302, { Location: target }).end();
  else res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('通知链接无效');
  return true;
}

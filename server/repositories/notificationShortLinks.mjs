import { randomInt } from 'node:crypto';

// Keep punctuation out of the last character so chat clients do not trim it.
const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
function randomCode() {
  return Array.from({length: 16}, () => alphabet[randomInt(alphabet.length)]).join('');
}

export async function reserveShortCodes(destinations, database) {
  if (!destinations.length) return [];
  const db = database ?? (await import('../database/pool.mjs')).shortLinkPool;
  const missing = new Set(destinations);
  const found = new Map();
  // A concurrent insert can win the unique constraint after our snapshot.
  // Read again only for those rows, without updating or locking old links.
  for (let attempt = 0; missing.size && attempt < 3; attempt++) {
    const urls = [...missing].sort();
    const codes = urls.map(randomCode);
    const { rows } = await db.query(`
      with inserted as (
        insert into notification_short_links(destination,code)
        select * from unnest($1::text[], $2::text[])
        on conflict do nothing returning destination,code
      )
      select destination,code from inserted
      union all
      select destination,code from notification_short_links where destination=any($1::text[])
    `, [urls, codes]);
    for (const { destination, code } of rows) {
      found.set(destination, code);
      missing.delete(destination);
    }
  }
  if (missing.size) throw new Error('通知短链接生成失败');
  return destinations.map(url => found.get(url));
}

export async function findShortLink(code, database) {
  const db = database ?? (await import('../database/pool.mjs')).shortLinkPool;
  const { rows } = await db.query('select destination from notification_short_links where code=$1', [code]);
  return rows[0]?.destination;
}

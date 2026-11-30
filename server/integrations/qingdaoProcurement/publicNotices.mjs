const origin = 'https://www.qdygcg.com';
const api = origin + '/api/saas-portal/noauth/trans/trade/';
const pageSize = 100;
const day = 86400000;

async function read(path, options, { fetcher, signal }) {
  const response = await fetcher(api + path, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
  });
  if (!response.ok) throw new Error('采购平台 HTTP ' + response.status);
  const result = await response.json();
  if (result.success !== true || !result.data) throw new Error('采购平台未返回有效数据');
  return result.data;
}

export function noticeUrl(row) {
  const query = new URLSearchParams({
    id: row.id, noticeType: String(row.noticeType),
    publishStatus: String(row.publishStatus ?? 2), systemStatus: String(row.systemStatus ?? false)
  });
  return origin + '/web-portal/#/trade-info-detail?' + query;
}

export function publicNotices({ fetcher = fetch, signal = new AbortController().signal } = {}) {
  const options = { fetcher, signal };
  let requests = 0;
  async function page(from, to, pageNum) {
    requests++;
    const result = await read('pageEs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageNum, pageSize, releaseStartTime: from, releaseEndTime: to,
        businessName: '', purchaseProjectType: '', noticeType: null })
    }, options);
    if (!Array.isArray(result.list) || !Number.isInteger(result.totalCount) ||
        result.list.some(row => typeof row.id !== 'string' || typeof row.releaseTime !== 'number' ||
          row.releaseTime < from || row.releaseTime > to)) {
      throw new Error('采购平台分页格式或日期范围异常');
    }
    return result;
  }
  async function listWindow(from, to, rows) {
    async function splitWindow(reason) {
      if (from >= to) throw new Error(reason);
      const middle = Math.floor((from + to) / 2);
      await listWindow(from, middle, rows);
      await listWindow(middle + 1, to, rows);
    }

    const first = await page(from, to, 1);
    if (first.totalCount >= 10000) return splitWindow('采购平台分页超过可读取上限');
    const size = first.pageSize;
    if (!Number.isInteger(size) || size < 1) throw new Error('采购平台页大小无效');

    const unique = new Map(first.list.map(row => [row.id, row]));
    if (first.list.length !== first.totalCount) {
      for (let number = 2; number <= Math.ceil(first.totalCount / size); number++) {
        const current = await page(from, to, number);
        if (current.totalCount !== first.totalCount) return splitWindow('查询期间公告分页发生变化');
        for (const row of current.list) unique.set(row.id, row);
      }
      if (unique.size !== first.totalCount) return splitWindow('采购平台分页记录数不一致');
    }
    for (const [id, row] of unique) rows.set(id, row);
  }

  return {
    async list(from, to) {
      const rows = new Map();
      for (let start = from; start <= to; start += day) {
        await listWindow(start, Math.min(start + day - 1, to), rows);
      }
      return [...rows.values()];
    },
    async detail(row) {
      requests++;
      const query = new URLSearchParams({ id: row.id, noticeType: String(row.noticeType) });
      return read('getByTradeId?' + query, {}, options);
    },
    get requests() { return requests; }
  };
}

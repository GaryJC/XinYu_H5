import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyTender, isRepairCandidate, participationDeadline } from '../server/domain/repairTenderPolicy.mjs';
import { publicNotices } from '../server/integrations/qingdaoProcurement/publicNotices.mjs';
import { scanRepairTenders, tenderClassificationVersion } from '../server/services/repairTenders/scan.mjs';

const activation = Date.parse('2026-11-30T09:00:00+08:00');
const row = (id, overrides = {}) => ({
  id, noticeType: 1, businessName: '车辆维修服务采购公告', releaseTime: activation - 1000,
  purchaseProjectCode: id, ...overrides
});
const detail = (noticeInfo, extra = {}) => ({ biddingNotice: { noticeInfo, ...extra } });
const qingdao = detail('<p>维修地点：黄岛区</p><p>报名截止时间：2026年12月01日 09:30</p>');

function memoryAvailability(cache) {
  const changes = new Map();
  return {
    loadKnownUpdates: async () => ({
      projects: new Set([...cache.values()].map(item => item.summary?.projectKey).filter(Boolean)),
      updates: new Map([...changes.values()].map(item => [item.id, item.deadline]))
    }),
    saveUpdates: async updates => {
      for (const update of updates) changes.set(update.id, update);
    },
    loadOpen: async (ids, now, projects) => [...cache.values()].map(item => item.summary).filter(Boolean)
      .filter(notice => ids.includes(notice.id) || projects.includes(notice.projectKey))
      .flatMap(notice => {
        const related = [...changes.values()].filter(change =>
          change.project_key === notice.projectKey && change.published_at >= notice.publishedAt);
        if (related.some(change => change.closed) || notice.invitationOnly) return [];
        const latest = related.sort((a, b) => b.published_at - a.published_at).find(change => change.deadline);
        const deadline = latest?.deadline ?? notice.deadline;
        return deadline > now ? [{ ...notice, deadline }] : [];
      })
  };
}

test('repair service distinguishes service location, local leads, supply and external work', () => {
  const notice = classifyTender(row('1'), qingdao);
  assert.equal(notice.place, '黄岛区');
  assert.equal(notice.deadline, Date.parse('2026-12-01T09:30:00+08:00'));
  assert.match(notice.url, /trade-info-detail\?id=1&noticeType=1/);
  assert.equal(classifyTender(row('2'), detail('定点维修', { tendererName: '青岛某公司' })).place, '服务地点待核实');
  assert.equal(classifyTender(row('3', { businessName: '青岛某车队车辆维修' }), detail('服务地点：宿迁市')), null);
  assert.equal(classifyTender(row('4', { businessName: '青岛某公司轮胎采购' }), detail('售后服务提供维修咨询')).category, 'parts');
  assert.equal(classifyTender(row('5', { businessName: '2026年-宿迁公司-车辆维修采购公告' }),
    detail('青岛啤酒股份有限公司采购项目', { tendererName: '青岛啤酒(宿迁)有限公司' })), null);
});

test('transporting goods by vehicle does not make equipment maintenance an automotive contract', () => {
  const title = '高压消毒灭菌服务公开竞价采购公告';
  const transport = '回收运送：使用专用密闭车辆';
  const candidate = row('1580892062258343936', { businessName: title, remarks: transport });
  assert.equal(isRepairCandidate(candidate), true);
  for (const scope of ['医疗器械检查保养。' + transport, transport + '运送需维修的器械及耗材']) {
    assert.equal(classifyTender(candidate, detail(scope, { tendererName: '山东省青岛监狱' })), null);
  }
  for (const scope of ['对公务用车进行定期保养', '维修所属车辆。', '车辆发动机大修']) {
    assert.equal(classifyTender(candidate, detail(scope, { tendererName: '青岛某单位' })).category, 'service');
  }
});

test('initial summary and a new notice arriving during recovery stay separate', async () => {
  const original = row('open');
  const newNotice = row('new', { releaseTime: activation + 1000 });
  const closed = row('closed');
  const invited = row('invite', { releaseTime: activation + 200 });
  const expired = row('expired', { releaseTime: activation + 300 });
  const unknown = row('unknown', { releaseTime: activation + 400 });
  const cancellation = row('cancel', { noticeType: 5, purchaseProjectCode: 'closed', releaseTime: activation });
  const results = row('results', { noticeType: 4, releaseTime: activation });
  const cache = new Map();
  let reads = 0;
  const options = {
    state: { activated_at: activation, initialized: false }, now: activation + 2000, historyDays: 1,
    source: {
      list: async () => [newNotice, cancellation, original, closed, invited, expired, unknown, results],
      detail: async item => {
        reads++;
        if (item.id === expired.id) return detail('维修地点：黄岛区', { registrationEndTime: activation + 1000 });
        if (item.id === unknown.id) return detail('维修地点：黄岛区');
        return item.id === invited.id ? detail(qingdao.biddingNotice.noticeInfo +
          '<p>未获邀供应商不具备本次项目参与资格</p>') : qingdao;
      }
    },
    ...memoryAvailability(cache),
    loadCache: async () => cache,
    saveCache: async (id, revision, summary) => cache.set(id, { revision, summary })
  };
  const result = await scanRepairTenders(options);
  assert.deepEqual(result.deliveries.map(item => [item.key, item.notices.map(notice => notice.id)]),
    [['initial', ['open']], ['new', ['new']]]);
  assert.equal(reads, 6);

  let requestedFrom;
  options.source.list = async from => { requestedFrom = from; return [newNotice]; };
  const repeated = await scanRepairTenders({ ...options, now: activation + 3 * 86400000,
    state: { activated_at: activation, initialized: true, checked_through: activation + 2000,
      classification_version: tenderClassificationVersion } });
  assert.equal(requestedFrom, activation);
  assert.deepEqual(repeated.deliveries, []); // The same notice expired before the recovery run.
  assert.equal(reads, 6);
});

test('list follows all pages and rejects overlapping pages with missing entries', async () => {
  const item = id => ({ id, releaseTime: activation });
  let duplicate = false;
  const source = publicNotices({ fetcher: async (_, init) => {
    const { pageNum } = JSON.parse(init.body);
    return Response.json({ success: true, data: { list: [item(duplicate ? '1' : String(pageNum))],
      totalCount: 2, pageSize: 1 } });
  } });
  assert.deepEqual((await source.list(activation, activation)).map(item => item.id), ['1', '2']);
  duplicate = true;
  await assert.rejects(source.list(activation, activation), /分页记录数不一致/);
});

test('DingTalk accepts the initial summary for one employee and a manual query confirms delivery', async () => {
  const { tenderMessage } = await import('../server/services/repairTenders/message.mjs');
  const { sendWorkNotification, queryWorkNotification } = await import('../server/integrations/dingtalk/notifications.mjs');
  const recipient = 'test-employee';
  const part = classifyTender(row('124', { businessName: '青岛公交汽车轮胎采购' }), detail('供应轮胎'));
  const rowForSend = { notice_key: 'initial', notices: [classifyTender(row('123'), qingdao), part] };
  const env = { APP_ENV: 'test', DISPATCH_NOTIFICATION_MODE: 'dingtalk', DINGTALK_AGENT_ID: '1',
    DINGTALK_APP_KEY: 'mock-key', DINGTALK_APP_SECRET: 'mock-secret', DISPATCH_APP_URL: 'https://example.com' };
  let targets;
  const options = { env, token: async () => 'mock-token', source: 'repair-tender',
    reserve: async urls => { targets = urls; return urls.map((_, i) => String(i).padStart(16, 'a')); } };
  const notification = { id: 'repair-tender:initial' };
  const sent = await sendWorkNotification(notification, recipient, {
    ...options,
    buildMessage: (_, id) => tenderMessage(rowForSend, id, env),
    fetcher: async (_, request) => {
      const body = JSON.parse(request.body);
      assert.equal(body.userid_list, recipient);
      assert.equal(body.to_all_user, false);
      assert.match(body.msg.text.content, /首次报名汇总/);
      assert.match(body.msg.text.content, /配件采购 · 交货地点待核实/);
      assert.equal(body.msg.msgtype,'text');
      assert.equal(body.msg.text.content.match(/https:\/\/example.com\/api\/t\//g).length,2);
      assert.match(targets[0], /trade-info-detail\?id=123/);
      return Response.json({ errcode: 0, task_id: 'sandbox-task-1' });
    }
  });
  assert.deepEqual(sent, { status: 'accepted', taskId: 'sandbox-task-1' });
  const delivery = await queryWorkNotification({ ...notification, task_id: sent.taskId }, recipient, {
    ...options,
    fetcher: async () => Response.json({ errcode: 0, send_result: { unread_user_id_list: [recipient] } })
  });
  assert.equal(delivery.status, 'sent');
});

test('tender queue ignores previously accepted notifications', { skip: !process.env.INBOX_TEST_ADMIN_URL }, async () => {
  const { Client } = (await import('pg')).default;
  const url = new URL(process.env.INBOX_TEST_ADMIN_URL);
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
  const db = new Client({ connectionString: url.toString() });
  await db.connect();
  const previousDatabaseUrl = process.env.DATABASE_URL;
  try {
    process.env.DATABASE_URL = url.toString();
    const { dueTenderNotifications } = await import('../server/repositories/repairTenderRepository.mjs');
    await db.query(`create temporary table repair_tender_notifications (
      recipient text, notice_key text, status text, task_id text,
      next_attempt_at timestamptz default now(), updated_at timestamptz default now()
    )`);
    await db.query(`insert into repair_tender_notifications(recipient,notice_key,status,task_id)
      values ('employee','initial','accepted','accepted-task'),('employee','new','pending',null),
             ('employee','interrupted','sending',null)`);
    const due = await dueTenderNotifications(db, ['employee']);
    assert.deepEqual(due.map(row => row.notice_key), ['new']);
    const { rows } = await db.query('select notice_key,status,task_id from repair_tender_notifications order by notice_key');
    assert.deepEqual(rows, [
      { notice_key: 'initial', status: 'accepted', task_id: 'accepted-task' },
      { notice_key: 'interrupted', status: 'unknown', task_id: null },
      { notice_key: 'new', status: 'pending', task_id: null },
    ]);
  } finally {
    if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDatabaseUrl;
    await db.end();
  }
});

test('automotive parts use the delivery address and preserve service classification for installation', () => {
  const tires = row('10', { businessName: '青岛某公司轮胎采购' });
  assert.equal(isRepairCandidate(tires), true);
  const supply = classifyTender(tires, detail('配套售后提供安装指导\n交货地点：即墨区'));
  assert.equal(supply.category, 'parts');
  assert.equal(supply.place, '即墨区');
  assert.equal(classifyTender(tires, detail('交货地点：烟台市\n采购人地址：青岛市')), null);
  assert.equal(classifyTender(tires, detail('交货地点：采购人指定地点')).place, '交货地点待核实');
  assert.equal(classifyTender(tires, detail('供应商负责现场安装及动平衡\n服务地点：城阳区')).category, 'service');
  assert.equal(classifyTender(row('11', { businessName: '青岛车队车辆维修配件采购' }),
    detail('零部件供应\n供货地点：李沧区')).category, 'parts');
  assert.equal(classifyTender(row('12', { businessName: '青岛叉车轮胎采购' }), detail('交货地点：青岛市')), null);
  assert.equal(classifyTender(row('13', { businessName: '青岛数据中心 UPS 蓄电池采购' }),
    detail('交货地点：青岛市')), null);
  assert.equal(classifyTender(row('14', { businessName: '青岛车辆及设备采购' }), detail('交货地点：青岛市')), null);
  assert.equal(classifyTender(tires, detail('采购内容为叉车专用轮胎')), null);
  assert.equal(classifyTender(row('15', { businessName: '东风轮胎印刷品（含设计）项目' }),
    detail('交货地点：青岛市')), null);
});

test('classification upgrade backfills cached parts without repeating the initial summary', async () => {
  const day = 86400000;
  const old = row('old-part', { businessName: '青岛公司轮胎采购', releaseTime: activation - day });
  const fresh = row('fresh-part', { businessName: '青岛公司刹车片采购', releaseTime: activation + day });
  const visited = [];
  const cache = new Map([[old.id, { revision: 'old', summary: null }]]);
  const result = await scanRepairTenders({
    now: activation + day, historyDays: 30,
    state: { activated_at: activation, checked_through: activation + day, initialized: true, classification_version: 0 },
    source: {
      list: async (from) => { assert.equal(from, activation - 29 * day); return [old, fresh]; },
      detail: async () => detail('交货地点：西海岸新区', { registrationEndTime: activation + 2 * day })
    },
    ...memoryAvailability(cache),
    loadCache: async () => cache,
    saveCache: async (id, revision, summary) => {
      cache.set(id, { revision, summary });
      visited.push([id, summary.category]);
    }
  });
  assert.deepEqual(visited, [['old-part', 'parts'], ['fresh-part', 'parts']]);
  assert.deepEqual(result.deliveries.map(item => item.key), ['fresh-part']);
});

test('classification upgrade removes a cached transport false positive before scheduling delivery', async () => {
  const candidate = row('transport', { businessName: '器械灭菌服务', remarks: '使用专用密闭车辆',
    releaseTime: activation + 1 });
  const cache = new Map([[candidate.id, { revision: '4|old', summary: {
    id: candidate.id, publishedAt: candidate.releaseTime, deadline: activation + 1000, category: 'service'
  } }]]);
  const result = await scanRepairTenders({
    now: activation + 2, historyDays: 60,
    state: { activated_at: activation, checked_through: activation, initialized: true, classification_version: 4 },
    source: { list: async () => [candidate], detail: async () =>
      detail('使用专用密闭车辆，负责器械保养', { tendererName: '山东省青岛监狱' }) },
    ...memoryAvailability(cache), loadCache: async () => cache,
    saveCache: async (id, revision, summary) => cache.set(id, { revision, summary })
  });
  assert.equal(cache.get(candidate.id).summary, null);
  assert.deepEqual(result.deliveries, []);
});

test('overlapping source pages are split into smaller time windows to recover missing notices', async () => {
  const requests = [];
  const original = { id: '1', releaseTime: activation };
  const next = { id: '2', releaseTime: activation + 1 };
  const source = publicNotices({ fetcher: async (_, init) => {
    const { releaseStartTime: from, releaseEndTime: to, pageNum } = JSON.parse(init.body);
    requests.push([from, to, pageNum]);
    const singleTimestamp = from === to;
    const list = [from === activation ? original : next];
    return Response.json({ success: true, data: { list, totalCount: singleTimestamp ? 1 : 2, pageSize: 1 } });
  } });
  assert.deepEqual(await source.list(activation, activation + 1), [original, next]);
  assert.equal(requests.length, 4);
});

test('real notice patterns distinguish vehicle repair, vehicle parts, buildings and external branches', () => {
  const supply = row('1', { businessName: '车辆配件采购招标（修理分公司）项目招标采购公告' });
  assert.equal(classifyTender(supply, detail('提供车辆维修配件及外修业务配套配件',
    { tendererName: '青岛某交通发展集团有限公司修理分公司' })).category, 'parts');
  for (const businessName of ['即墨汽车总站东部圆弧屋顶防水维修工程采购公告',
    '青岛某公司屋顶光伏项目设备采购与安装项目', '青岛某厂车辆维修设施更新采购项目',
    '青岛某公司管道保温层及保护层维修项目', '电客车门止挡组成、安装角铁等内装系统备件询价采购']) {
    assert.equal(classifyTender(row('2', { businessName }), detail('车辆进场并安装设备')), null);
  }
  assert.equal(classifyTender(row('3', { businessName: '2026年武威公司-车辆维修-公务用车维修保养项目公告' }),
    detail('项目类别：车辆维修', { tendererName: '青岛啤酒武威有限责任公司' })), null);
  assert.equal(classifyTender(row('4', { businessName: '2026年10月深圳青岛啤酒朝日有限公司车辆维修直接采购公告' }),
    detail('项目类别：车辆维修', { tendererName: '深圳青岛啤酒朝日有限公司' })), null);
});

test('enterprise group robot sends one Markdown message to the configured conversation', async () => {
  const { sendGroupMarkdown } = await import('../server/integrations/dingtalk/groupMessages.mjs');
  const group = { robotCode: 'fixture-robot', openConversationId: 'cid-fixture' };
  const markdown = { title: '汽修招标', text: '[原公告](https://example.com)' };
  const token = async () => 'fixture-token';
  const result = await sendGroupMarkdown(group, markdown, {
    token,
    fetcher: async (url, request) => {
      assert.equal(url, 'https://api.dingtalk.com/v1.0/robot/groupMessages/send');
      assert.equal(request.headers['x-acs-dingtalk-access-token'], 'fixture-token');
      assert.deepEqual(JSON.parse(request.body), { ...group, msgKey: 'sampleMarkdown', msgParam: JSON.stringify(markdown) });
      return Response.json({ processQueryKey: 'fixture-message' });
    }
  });
  assert.deepEqual(result, { status: 'sent', taskId: 'fixture-message' });
  assert.deepEqual(await sendGroupMarkdown(group, markdown, {
    token, fetcher: async () => Response.json({ code: 'rateLimited' }, { status: 429 })
  }), { status: 'failed', retryable: true });
  assert.deepEqual(await sendGroupMarkdown(group, markdown, {
    token, fetcher: async () => { throw new Error('connection interrupted'); }
  }), { status: 'unknown' });
});

test('signed DingTalk webhook uses the configured group and refuses other origins', async () => {
  const { signedGroupWebhook, sendGroupMarkdown } = await import('../server/integrations/dingtalk/groupMessages.mjs');
  const { createHmac } = await import('node:crypto');
  const secret = 'SECfixture';
  const env = { REPAIR_TENDER_GROUP_NUMBER: '101', REPAIR_TENDER_GROUP_WEBHOOK_SECRET: secret,
    REPAIR_TENDER_GROUP_WEBHOOK_URL: 'https://oapi.dingtalk.com/robot/send?access_token=fixture' };
  const group = signedGroupWebhook(env);
  assert.equal(group.key, 'group:webhook:101');
  assert.equal(signedGroupWebhook({ ...env, REPAIR_TENDER_GROUP_WEBHOOK_URL: 'https://example.com/robot/send?access_token=fixture' }), undefined);
  const markdown = { title: '汽修招标', text: '公告' };
  const timestamp = 1796016000000;
  const result = await sendGroupMarkdown(group, markdown, { now: () => timestamp, fetcher: async (url, request) => {
    assert.equal(url.searchParams.get('timestamp'), String(timestamp));
    assert.equal(url.searchParams.get('sign'), createHmac('sha256', secret).update(timestamp + '\n' + secret).digest('base64'));
    assert.equal(request.redirect, 'error');
    assert.deepEqual(JSON.parse(request.body), { msgtype: 'markdown', markdown });
    return Response.json({ errcode: 0 });
  } });
  assert.deepEqual(result, { status: 'sent' });
});

test('participation uses the earliest explicit deadline and labels its source', () => {
  const first = participationDeadline(detail('', {
    tenderDocGetEndTime: activation + 1000, bidEndTime: activation + 2000
  }), row('docs'));
  assert.deepEqual(first, { deadline: activation + 1000, deadlineKind: 'documents' });
  const second = participationDeadline(detail('', {
    registrationEndTime: activation + 1000, bidEndTime: activation + 2000
  }), row('register'));
  assert.deepEqual(second, { deadline: activation + 1000, deadlineKind: 'registration' });
  const third = participationDeadline(detail('响应截止：2026年11月30日15时'), row('submit'));
  assert.deepEqual(third, { deadline: Date.parse('2026-11-30T15:00:00+08:00'), deadlineKind: 'submission' });
});

test('a later cutoff amendment can reopen a cached project outside the scan window', async () => {
  const existing = row('reopen');
  const original = classifyTender(existing, detail('维修地点：黄岛区', { registrationEndTime: activation - 1 }));
  const cache = new Map([[existing.id, { revision: 'previous', summary: original }]]);
  const amendment = row('amend', { noticeType: 2, purchaseProjectCode: original.projectKey, releaseTime: activation + 1 });
  const result = await scanRepairTenders({
    ...memoryAvailability(cache),
    state: { activated_at: activation, initialized: true, classification_version: tenderClassificationVersion },
    now: activation + 2, historyDays: 60,
    source: { list: async () => [amendment],
      detail: async () => ({ biddingChangeNotice: { registrationEndTime: activation + 99 } }) },
    loadCache: async () => cache, saveCache: async () => {}
  });
  assert.equal(result.deliveries[0].key, existing.id);
  assert.equal(result.deliveries[0].notices[0].deadline, activation + 99);
});

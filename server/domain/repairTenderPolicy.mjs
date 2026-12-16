import { noticeUrl } from '../integrations/qingdaoProcurement/publicNotices.mjs';

export const tenderClassificationVersion = 5;

const vehicleTypes = /车辆|汽车|车队|公务用车|公务车|公车|校车|客车|货车|大巴|公交车|警车|救护车|消防车|出租车|机动车|环卫车|特种车|底盘|拖车/;
const vehicle = new RegExp(vehicleTypes.source + '|汽修|汽配|钣金|喷漆');
const parts = /轮胎|电瓶|动力电池|机油滤芯|空气滤芯|燃油滤芯|机油滤清器|空气滤清器|燃油滤清器|刹车片|制动片|刹车盘|雨刮(?:片|器)?|车用尿素|变速箱|减震器|滤芯|滤清器|蓄电池|机油|润滑油|防冻液|冷却液|制动液|配件|零部件|耗材/;
const vehicleParts = /汽配|轮胎|电瓶|车用尿素|动力电池|机油滤芯|机油滤清器|刹车片|制动片|刹车盘|雨刮(?:片|器)?|变速箱|减震器/;
const nonAutomotive = /叉车|铲车|堆高机|挖掘机|装载机|起重机|生产设备|工业设备|矿山设备|制冷设备|伺服电机|不间断电源|数据中心|输送机|AGV|UPS/i;
const repairAction = '维修|修理|维保|维护|保养|大修|翻修|钣金|喷漆|补胎|道路救援|换胎';
const vehicleObject = '(?:' + vehicleTypes.source + ')';
const automotivePart = '(?:' + vehicleParts.source + ')';
const component = '(?:发动机|底盘|车身|变速箱|轮胎|制动系统|刹车系统)';
const qualifier = '(?:的|进行|开展|提供|实施|定点|日常|日常性|例行|专项|年度|定期|故障|综合|集中|检测、?|整车|及其|\\s){0,8}';
const repairTarget = '(?:' + vehicleObject + '(?:的?' + component + ')?|' + automotivePart + ')';
const targetThenAction = new RegExp(repairTarget + qualifier + '(?:' + repairAction + ')');
const actionThenTarget = new RegExp('(?:' + repairAction + ')(?:本单位|所属|在用|各类|故障|受损|的|\\s)*' +
  repairTarget + '(?=$|[\\s，。；、,;）)]|服务|项目|采购|业务)');
const targetParts = new RegExp(vehicleObject + '(?:用|专用|维修用|维修|保养用|原厂|配套|的){0,2}(?:' + parts.source + ')');
const partsInstallation = /(?:负责|包含|提供|含)(?:现场|上门|免费)?(?:安装|更换)(?=$|[，。；、及和与\s])/;
const repairSupplies = /(?:维修|保养|维保|修理)(?:用|所需)?的?(?:配件|零部件|材料|耗材)/g;

const unrelatedScope = /屋顶|防水|光伏|站房|维修设施|钣金件|印刷品|广告制作|宣传物料|锅炉房|消防施工|消防改造|厂站发电机|管道保温|电客车|动车组|轨道车辆/;
const externalBeerBranch = /(?:深圳|广州|珠海|东莞|佛山|宿迁|廊坊|南宁|宝鸡|武威|荣成|枣庄|烟台)青岛啤酒/;
const local = /青岛|黄岛|胶州|平度|莱西|即墨|城阳|崂山|李沧|市南区|市北区|西海岸新区/;
const serviceLocation = /(?:维修|服务|送修)(?:服务)?(?:地点|区域|范围|地址)\s*[:：]\s*([^\n；;]{2,180})/g;
const supplyLocation = /(?:交货|交付|送货|收货|到货|供货)(?:地点|区域|范围|地址)\s*[:：]\s*([^\n；;]{2,180})/g;
const generalLocation = /(?:履约|实施|项目)(?:地点|区域|地址)\s*[:：]\s*([^\n；;]{2,180})/g;

function hasVehicleService(text) {
  const scope = text.replace(repairSupplies, '配件');
  return targetThenAction.test(scope) || actionThenTarget.test(scope) ||
    /汽修服务|(?:轮胎|刹车片)(?:的)?(?:安装|更换)|(?:安装|更换)(?:车辆的?)?(?:轮胎|刹车片)/.test(scope);
}

export function tenderText(value) {
  return String(value ?? '').replace(/<\/(?:p|div|tr|li)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&')
    .replace(/&#(\d{1,5});/g, (_, code) => String.fromCharCode(Number(code)));
}

export function isRepairCandidate(row) {
  const labels = [row.businessName, row.purchaseProjectName, row.bidSectionName, row.remarks].join(' ');
  return [1, 6].includes(Number(row.noticeType)) && (vehicle.test(labels) || vehicleParts.test(labels));
}

function dateValue(value) {
  if (typeof value === 'number') return value > 0 ? value : null;
  const match = String(value ?? '').match(/(20\d\d)[-/.年](\d{1,2})[-/.月](\d{1,2})日?\s*(?:(\d{1,2})[:时](\d{1,2})?)?/);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(value => value || undefined);
  return Date.parse(year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0') +
    'T' + (hour ?? '23').padStart(2, '0') + ':' + (minute ?? (hour ? '00' : '59')).padStart(2, '0') +
    (hour ? ':00+08:00' : ':59.999+08:00')) || null;
}

export function participationDeadline(detail, row) {
  const data = detail.biddingChangeNotice ?? detail.biddingNotice ?? detail.inquiryNoticeDetailVo ?? {};
  const section = data.bidSectionList?.find(item => item.tradeId === row.id) ?? {};
  const body = tenderText([section.noticeInfo, data.noticeInfo, data.detailInfo].filter(Boolean).join('\n'));
  const entries = [
    ['registration', section.registrationEndTime || data.registrationEndTime || row.registrationEndTime],
    ['documents', section.tenderDocGetEndTime || data.tenderDocGetEndTime || row.tenderDocGetEndTime],
    ['submission', section.bidEndTime || data.bidEndTime || row.bidEndTime]
  ];
  for (const match of body.matchAll(/(报名|采购文件获取|招标文件获取|响应|报价|询价|投标)(?:的)?(?:结束|截止)(?:日期|时间)?\s*[:：]\s*([^\n]+)/g)) {
    const kind = match[1] === '报名' ? 'registration' : match[1].endsWith('文件获取') ? 'documents' : 'submission';
    entries.push([kind, match[2]]);
  }
  const deadlines = entries.map(([deadlineKind, value]) => ({ deadlineKind, deadline: dateValue(value) }))
    .filter(entry => entry.deadline !== null);
  deadlines.sort((a, b) => a.deadline - b.deadline);
  return deadlines[0] ?? { deadline: null, deadlineKind: null };
}

export function classifyTender(row, detail) {
  const data = detail.biddingNotice ?? detail.inquiryNoticeDetailVo;
  if (!data) throw new Error('采购公告详情缺少正文结构');
  const section = data.bidSectionList?.find(item => item.tradeId === row.id) ?? {};
  const title = tenderText(row.businessName).trim();
  const body = tenderText([section.noticeInfo, data.noticeInfo, section.projectOverview, data.detailInfo].filter(Boolean).join('\n'));
  const content = title + '\n' + body;
  if (!vehicle.test(content) && !vehicleParts.test(content)) return null;
  if ((nonAutomotive.test(title) && !vehicle.test(title)) ||
      (nonAutomotive.test(body) && !vehicle.test(content)) || unrelatedScope.test(title)) return null;
  const scopeTitle = title.replace(/[（(][^）)]{0,24}公司[）)]/g, '');
  const partsInTitle = vehicleParts.test(scopeTitle) || targetParts.test(scopeTitle);
  const includesService = hasVehicleService(scopeTitle) || hasVehicleService(body) ||
    (partsInTitle && partsInstallation.test(body));
  const category = includesService ? 'service' : 'parts';
  if (!includesService && !partsInTitle && !vehicleParts.test(body) && !targetParts.test(body)) return null;
  const locationPattern = category === 'parts' ? supplyLocation : serviceLocation;
  const specificLocations = [...body.matchAll(locationPattern)].map(match => match[1].trim());
  const generalLocations = [...body.matchAll(generalLocation)].map(match => match[1].trim());
  const locations = (specificLocations.length ? specificLocations : [...generalLocations, section.address])
    .filter(Boolean).map(tenderText)
    .filter(place => local.test(place) || !/指定地点|指定地址|详见|另行通知|待定|以.+为准/.test(place));
  if (locations.length && !locations.some(place => local.test(place))) return null;
  // 青岛啤酒等外地分公司公告可能同时出现青岛总部名称。
  const localTitle = local.test(title.replace(/青岛啤酒(?:股份有限公司)?/g, ''));
  const branch = title.match(/(?:^|[-（(]|年(?:\d{1,2}月)?)([\u4e00-\u9fff]{2,6})(?:分?公司)(?:[-（(]|$)/)?.[1];
  const buyer = tenderText(data.tendererName ?? row.tendererName);
  const explicitLocal = locations.find(place => local.test(place));
  const buyerBranch = buyer.match(/青岛啤酒[（(]([^）)]+)[）)]/)?.[1];
  const localBuyer = buyerBranch ? local.test(buyerBranch) : local.test(buyer);
  const otherBranch = externalBeerBranch.test(buyer) || (branch && !local.test(branch) && buyer.includes(branch));
  if (!explicitLocal && !localTitle && (otherBranch || !localBuyer)) return null;
  return {
    id: row.id, title, category, classificationVersion: tenderClassificationVersion, url: noticeUrl(row),
    publishedAt: row.releaseTime,
    place: explicitLocal ?? (category === 'parts' ? '交货地点待核实' : '服务地点待核实'),
    ...participationDeadline(detail, row),
    invitationOnly: /仅限[^。\n]{0,100}(?:受邀|邀请)|未获邀供应商不具备/.test(body),
    hasAttachments: Boolean(data.remarksFileDtoList?.length || section.remarksFileDtoList?.length),
    projectKey: String(row.bidSectionCode || row.purchaseProjectCode || '')
  };
}

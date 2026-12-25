import { fitsWorkText, workText, workUrl } from '../../integrations/dingtalk/workText.mjs';
import { repairTenderDeadlineLabel } from '../../../shared/repairTenderDeadline.mjs';

const formatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short'
});
const escape = value => String(value).replace(/[\\`*_{}\[\]<>#|\r\n]/g, ' ');

function tenderSummary(row) {
  const initial = row.notice_key === 'initial';
  const title = initial ? '汽修招标 · 首次报名汇总' : '汽修招标 · 新公告';
  const lines = row.notices.map(notice => {
    const deadline = notice.deadline ? formatter.format(notice.deadline) : '待核实';
    const details = [notice.category === 'parts' ? '配件采购' : '维修服务', escape(notice.place), repairTenderDeadlineLabel(notice.deadlineKind) + ' ' + deadline];
    if (notice.invitationOnly) details.push('公告注明仅限获邀供应商');
    if (notice.hasAttachments) details.push('附件请查看原公告');
    return { title: escape(notice.title), url: notice.url, details: details.join(' · ') };
  });
  return { title, notices: lines };
}

export function tenderMarkdown(row) {
  const { title, notices } = tenderSummary(row);
  const lines = notices.map(n => '[' + n.title + '](' + n.url + ')\n\n' + n.details);
  const text = '### ' + title + '\n\n' + (lines.join('\n\n') || '本次未查到可确认仍能报名的项目。');
  return { title, text };
}

export function tenderMessage(row, recipient, env) {
  const { title, notices } = tenderSummary(row);
  const sections = [{ text: title }, ...notices.map(n => ({text: n.title + '\n' + n.details, url: n.url}))];
  if (!notices.length) sections.push({text: '本次未查到可确认仍能报名的项目。'});
  if (!fitsWorkText(sections, env)) {
    if (notices.length === 1) {
      const [notice] = notices;
      return workText(env, recipient, [title, notice.title, notice.details], '查看公告', new URL(notice.url));
    }
    const url = workUrl(env);
    url.searchParams.set('repairTenders', 'true');
    const preview = notices.slice(0, 3).map(n => n.title + ' · ' + n.details);
    return workText(env, recipient, [title, `共 ${notices.length} 条公告`, ...preview], '打开汽修招标', url);
  }
  return { agent_id: Number(env.DINGTALK_AGENT_ID), userid_list: recipient, to_all_user: false,
    sections };
}

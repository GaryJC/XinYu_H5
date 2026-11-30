import { repairTenderDeadlineLabel } from '../../../shared/repairTenderDeadline.mjs';

const formatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short'
});
const escape = value => String(value).replace(/[\\`*_{}\[\]<>#|\r\n]/g, ' ');

export function tenderMarkdown(row) {
  const initial = row.notice_key === 'initial';
  const title = initial ? '汽修招标 · 首次报名汇总' : '汽修招标 · 新公告';
  const lines = row.notices.map(notice => {
    const deadline = notice.deadline ? formatter.format(notice.deadline) : '待核实';
    const details = [notice.category === 'parts' ? '配件采购' : '维修服务', escape(notice.place), repairTenderDeadlineLabel(notice.deadlineKind) + ' ' + deadline];
    if (notice.invitationOnly) details.push('公告注明仅限获邀供应商');
    if (notice.hasAttachments) details.push('附件请查看原公告');
    return '[' + escape(notice.title) + '](' + notice.url + ')\n\n' + details.join(' · ');
  });
  const text = '### ' + title + '\n\n' + (lines.join('\n\n') || '本次未查到可确认仍能报名的项目。');
  return { title, text };
}

export function tenderMessage(row, recipient, env) {
  return { agent_id: Number(env.DINGTALK_AGENT_ID), userid_list: recipient, to_all_user: false,
    msg: { msgtype: 'markdown', markdown: tenderMarkdown(row) } };
}

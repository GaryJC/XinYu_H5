export function repairTenderDeadlineLabel(kind) {
  switch (kind) {
    case 'registration': return '报名截止';
    case 'documents': return '采购文件获取截止';
    case 'submission': return '提交截止';
    default: return '公告所列截止';
  }
}

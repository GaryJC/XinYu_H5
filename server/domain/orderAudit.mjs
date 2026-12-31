// Keep full audit records in PostgreSQL only. Never send event snapshots to the browser.
export function orderAuditEntry({actor, action, at}) {
  const migration = actor?.startsWith("系统迁移");
  return { at, actor: migration ? "系统" : actor, action: summary(action || "", migration) };
}

function summary(action, migration) {
  if (action.startsWith("润丰同步签名文字改为联系人")) return "润丰同步时改用联系人姓名，原签名不变";
  if (action.startsWith("补充 updated JSON 润丰关联编号")) return "补充润丰关联编号";
  if (migration) return "系统更新委托单记录";

  const removed = /^删除维修照片（文件 ([^）]+)）/.exec(action);
  if (removed) return `删除维修照片 ${removed[1].split("、").length} 张`;
  const pull = /^从润丰维修单回拉所属单位和车型\s+\S+\s+(\{.*)$/s.exec(action);
  if (pull) {
    try {
      const changes = JSON.parse(pull[1]);
      const fields = [
        (changes.org || changes.oc) && "所属单位",
        (changes.model || changes.mc) && "车型"
      ].filter(Boolean);
      if (fields.length) return "已从润丰更新" + fields.join("和");
    } catch { /* Older or incomplete payload. */ }
    return "已从润丰更新维修单";
  }
  const prefix = action.split(/修改前事件快照|（文件\s|\{|\[\s*["{]/, 1)[0];
  const label = prefix === action ? action : prefix.replace(/[：:，；。\s]+$/, "").trim();
  if (!label || /\bfile_[a-z0-9_-]+/i.test(label)) return "更新委托单记录";
  return label;
}

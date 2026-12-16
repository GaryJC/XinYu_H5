import { classifyTender, isRepairCandidate, participationDeadline, tenderClassificationVersion } from '../../domain/repairTenderPolicy.mjs';

export { tenderClassificationVersion };

const day = 86400000;
const endingTypes = new Set([3, 4, 5, 8, 9]);

export async function scanRepairTenders({
  source, state, now, historyDays, loadCache, saveCache, loadKnownUpdates, saveUpdates, loadOpen
}) {
  const activated = Number(state.activated_at);
  const checked = Number(state.checked_through ?? activated);
  const recent = Math.max(activated, checked - day);
  const from = !state.initialized ? activated - historyDays * day
    : state.classification_version === tenderClassificationVersion ? recent
    : Math.min(recent, now - historyDays * day);
  const rows = await source.list(from, now);
  const candidates = rows.filter(isRepairCandidate);
  const cached = await loadCache(candidates.map(row => row.id));
  let attachmentsToReview = 0;
  let unknownDeadlines = 0;
  for (const row of candidates) {
    const revision = [tenderClassificationVersion, row.releaseTime, row.publishStatus, row.registrationEndTime,
      row.tenderDocGetEndTime, row.bidEndTime, row.businessName].join('|');
    const existing = cached.get(row.id);
    let notice;
    if (existing?.revision === revision) {
      notice = existing.summary;
    } else {
      notice = classifyTender(row, await source.detail(row));
      await saveCache(row.id, revision, notice);
    }
    if (notice?.hasAttachments) attachmentsToReview++;
    if (notice && !notice.deadline) unknownDeadlines++;
  }

  const changes = [];
  for (const row of rows) {
    const projectKey = row.bidSectionCode || row.purchaseProjectCode;
    const type = Number(row.noticeType);
    if (projectKey && (type === 2 || endingTypes.has(type))) {
      changes.push({ row, projectKey, closed: endingTypes.has(type) });
    }
  }
  const { projects, updates } = await loadKnownUpdates(
    [...new Set(changes.map(change => change.projectKey))], changes.map(change => change.row.id));
  const newUpdates = [];
  const changedProjects = new Set();
  for (const { row, projectKey, closed } of changes) {
    if (!projects.has(projectKey)) continue;
    if (updates.has(row.id)) {
      if (updates.get(row.id) && row.releaseTime >= activated) changedProjects.add(projectKey);
      continue;
    }
    const cutoff = closed ? null : participationDeadline(await source.detail(row), row);
    if (cutoff?.deadline && row.releaseTime >= activated) changedProjects.add(projectKey);
    newUpdates.push({ id: row.id, project_key: projectKey, published_at: row.releaseTime, closed,
      deadline: cutoff?.deadline ?? null, deadline_kind: cutoff?.deadlineKind ?? null });
  }
  await saveUpdates(newUpdates);
  const notices = await loadOpen(candidates.map(row => row.id), now, [...changedProjects]);
  const deliveries = notices.filter(notice => notice.publishedAt >= activated ||
    (state.initialized && changedProjects.has(notice.projectKey)))
    .map(notice => ({ key: notice.id, notices: [notice] }));
  if (!state.initialized) {
    const open = notices.filter(notice => notice.publishedAt < activated);
    open.sort((a, b) => a.deadline - b.deadline);
    deliveries.unshift({ key: 'initial', notices: open });
  }
  return { deliveries, rows: rows.length, attachmentsToReview, unknownDeadlines };
}

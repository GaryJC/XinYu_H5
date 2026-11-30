import { repairTenderRoles } from '../../shared/roles.mjs';
import { requireAnyRole } from '../domain/accessPolicy.mjs';
import { HttpError } from '../http/HttpError.mjs';
import { sendJson } from '../http/response.mjs';
import { listRepairTenders } from '../repositories/repairTenderRepository.mjs';

export async function handleRepairTenders(req, res, url, user) {
  if (req.method !== 'GET' || url.pathname !== '/api/repair-tenders') return false;
  requireAnyRole(user, repairTenderRoles);
  const category = url.searchParams.get('category');
  if (category !== null && !['service', 'parts'].includes(category)) throw new HttpError(400, '公告分类参数无效');
  const availability = url.searchParams.get('availability') ?? 'open';
  if (!['open', 'expired'].includes(availability)) throw new HttpError(400, '公告时效参数无效');
  const cursor = url.searchParams.get('cursor');
  const parts = cursor?.match(/^(\d{1,15})\.(\d{1,40})$/);
  if (cursor !== null && !parts) throw new HttpError(400, '公告分页参数无效');
  res.setHeader('Cache-Control', 'no-store');
  sendJson(res, 200, await listRepairTenders({ cursor: parts ? { publishedAt: Number(parts[1]), id: parts[2] } : null, category, availability }));
  return true;
}

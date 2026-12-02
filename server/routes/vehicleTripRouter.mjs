import { readJson, sendJson } from '../http/response.mjs';
import { HttpError } from '../http/HttpError.mjs';
import { findFileRecord } from '../repositories/fileRepository.mjs';
import { readStoredFile, readStoredThumbnail } from '../storage.mjs';
import { vehicleTripService as service } from '../services/vehicleTripService.mjs';

async function readInput(req) {
  const input = await readJson(req);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, '请求内容必须为对象');
  return input;
}

// These branches restrict their data to active cars or the signed-in applicant.
export function isSessionOnlyVehicleTripRequest(method,url) {
  if(method==='GET'){
    return (url.pathname==='/api/company-vehicles'&&url.searchParams.get('all')!=='true')
      || (url.pathname==='/api/vehicle-trip-requests'&&url.searchParams.get('scope')==='mine');
  }
  return method==='POST'&&/^\/api\/vehicle-trip-requests\/[^/]+\/(cancel|return)$/.test(url.pathname);
}

export async function handleVehicleTrips(req, res, url, user) {
  const fileMatch = url.pathname.match(/^\/api\/files\/([^/]+)\/content$/);
  if (fileMatch && req.method === 'GET') {
    const file = await findFileRecord(fileMatch[1]);
    if (!file.kind.startsWith('trip_')) return false;
    await service.authorizeFile(user, file.id);
    const stored = url.searchParams.get('size') === 'thumbnail' ? await readStoredThumbnail(file.id) : await readStoredFile(file.id);
    res.statusCode = 200;
    res.setHeader('Content-Type', stored.mimeType || stored.record.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', 'sandbox');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    res.end(stored.body);
    return true;
  }
  if (url.pathname === '/api/company-vehicles/import') {
    if(req.method!=='POST')throw new HttpError(405,'不支持的请求方法');
    sendJson(res,200,await service.importVehicles(user,await readInput(req)));return true;
  }
  if (url.pathname === '/api/company-vehicles') {
    if (req.method === 'GET') sendJson(res, 200, await service.vehicles(user, url.searchParams.get('all') === 'true'));
    else if (req.method === 'POST') sendJson(res, 201, await service.saveVehicle(user, await readInput(req)));
    else throw new HttpError(405, '不支持的请求方法');
    return true;
  }
  const car = url.pathname.match(/^\/api\/company-vehicles\/([^/]+)$/);
  if (car) {
    if (req.method !== 'PUT') throw new HttpError(405, '不支持的请求方法');
    sendJson(res, 200, await service.saveVehicle(user, await readInput(req), car[1]));
    return true;
  }
  if (url.pathname === '/api/vehicle-trip-requests') {
    if (req.method === 'GET') sendJson(res, 200, await service.list(user, Object.fromEntries(url.searchParams)));
    else if (req.method === 'POST') sendJson(res, 201, await service.create(user, await readInput(req)));
    else throw new HttpError(405, '不支持的请求方法');
    return true;
  }
  if (url.pathname === '/api/vehicle-trip-requests/usage' || url.pathname === '/api/vehicle-trip-requests/missed-returns') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    const report = url.pathname.endsWith('/usage') ? service.usage : service.missedReturns;
    sendJson(res, 200, await report(user, Object.fromEntries(url.searchParams)));
    return true;
  }
  const trip = url.pathname.match(/^\/api\/vehicle-trip-requests\/([^/]+)(?:\/(approve|reject|cancel|depart|return|proxy-return|approve-return|reject-return|attachments))?$/);
  if (!trip) return false;
  if (!trip[2] && req.method === 'GET') sendJson(res, 200, await service.detail(user, trip[1]));
  else if (trip[2] && req.method === 'POST') {
    const input = await readInput(req);
    sendJson(res, 200, trip[2] === 'attachments' ? await service.upload(user, trip[1], input) : await service.act(user, trip[1], trip[2], input));
  } else throw new HttpError(405, '不支持的请求方法');
  return true;
}

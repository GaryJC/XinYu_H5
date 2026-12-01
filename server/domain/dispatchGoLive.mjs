const firstLiveDate = '2026-12-01';
const firstLiveTime = Date.parse(firstLiveDate + 'T00:00:00+08:00');

export function isPreGoLiveRepairOrder(order) {
  if (process.env.APP_ENV !== 'production') return false;
  const arrivalDate = order.arrivalDate?.trim();
  // Imported orders can have a recent database creation time.
  if (/^\d{4}-\d{2}-\d{2}$/.test(arrivalDate)) return arrivalDate < firstLiveDate;
  return order.createdAt != null && new Date(order.createdAt).getTime() < firstLiveTime;
}

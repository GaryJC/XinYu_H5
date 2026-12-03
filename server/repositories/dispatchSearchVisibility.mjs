// Both list repositories use wo for the parent work order. The caller binds the search term.
export function dispatchSearchVisibility(query, bind) {
  if (process.env.APP_ENV !== 'production' || !(query.view === 'dispatch' || query.personal === 'true')) return '';
  const ordinary = 'not exists (select 1 from dispatch_search_only_orders h where h.order_id=wo.id)';
  if (!query.search?.trim()) return ordinary;
  const search = bind(query.search.toLowerCase());
  return `(${ordinary} or ${search} in (lower(wo.id),lower(wo.dispatch_no),lower(wo.vehicle_plate)))`;
}

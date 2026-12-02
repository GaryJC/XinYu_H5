// Persist the audience description even when the local role currently has zero members.
export async function queueRoleBroadcast(db,{eventId,orderId,shopId,kind,role,payload}) {
  await db.query(`insert into dispatch_role_broadcasts(event_id,order_id,shop_id,kind,role,payload)
    values($1,$2,$3,$4,$5,$6) on conflict(event_id,kind) do nothing`,[eventId,orderId,shopId,kind,role,{...payload,audienceRole:role}]);
}


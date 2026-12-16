import { randomUUID } from 'node:crypto';
import { pool } from '../database/pool.mjs';

export async function saveCorrectionPreview(user, before, after, fileId, evidence) {
  const id = randomUUID();
  await pool.query(`insert into vehicle_archive_corrections
    (id,shop_id,actor_id,actor_name,archive_id,before_data,after_data,license_file_id,license_evidence)
    values ($1,$2,$3,$4,$5, $6,$7,$8,$9)`,
    [id,user.shopId,user.id,user.name,before.id,before,after,fileId,evidence]);
  return id;
}

// Commit the audit intent before crossing the database boundary. Never replay an uncertain write.
export async function claimCorrection(user, id) {
  const {rows} = await pool.query(`update vehicle_archive_corrections
    set status='submitting',submitted_at=now()
    where id=$1 and shop_id=$2 and actor_id=$3 and status='preview'
      and created_at>now()-interval '10 minutes'
    returning before_data as before,after_data as after,license_file_id as file_id`,
    [id,user.shopId,user.id]);
  return rows[0];
}

export async function finishCorrection(id,status) {
  await pool.query(`update vehicle_archive_corrections set status=$2,
    confirmed_at=case when $2='confirmed' then now() end where id=$1 and status='submitting'`,[id,status]);
}

import {notificationRoleUser,listNotificationRoleMembers,RoleLookupError} from '../integrations/dingtalk/liveRoles.mjs';
import { pool } from '../database/pool.mjs';
import { notificationConfiguration, sendWorkNotification } from '../integrations/dingtalk/notifications.mjs';
import { insuranceMessageBody } from '../integrations/dingtalk/vehicleInsuranceNotifications.mjs';
import { dueInsurance, queueInsurance, claimInsurance, sealInsurance, insuranceContext, finishInsurance } from '../repositories/vehicleInsuranceRepository.mjs';
import { hasAnyRole, vehicleManagerRoles } from '../../shared/roles.mjs';
import { insuranceReminder } from '../../shared/vehicleInsurance.mjs';

export async function queueInsuranceReminders({ database = pool, list = listNotificationRoleMembers, env = process.env } = {}) {
  const mode = notificationConfiguration(env);
  if (mode === 'disabled') return;
  const shops = new Map();
  for (const car of await dueInsurance(database)) {
    if (mode === 'dingtalk' && !shops.has(car.shop_id)) {
      shops.set(car.shop_id, (await list(vehicleManagerRoles)).ids);
    }
    await queueInsurance(database, car, shops.get(car.shop_id));
  }
}

export async function deliverInsuranceReminder({ database = pool, send = sendWorkNotification, env = process.env } = {}) {
  if (notificationConfiguration(env) === 'disabled') return false;
  let row = await claimInsurance(database);
  if (!row) return false;
  let result;
  let started = false;
  try {
    const context = await notificationRoleUser(await insuranceContext(database, row),{env});
    if (!context?.active || !context.vehicle_active || context.shop_id !== context.vehicle_shop ||
        !hasAnyRole(context, vehicleManagerRoles) || context.end_date !== row.end_date ||
        insuranceReminder(context.end_date) !== row.milestone) {
      result = { status: 'suppressed', error: '保险日期、提醒阶段或收件人已变化' };
    } else {
      const sealed = await sealInsurance(database, row, context.dingtalk_user_id);
      if (!sealed) return true;
      row = sealed;
      started = true;
      result = await send({ ...row, payload: context }, context.dingtalk_user_id,
        { env, buildMessage: insuranceMessageBody, source: 'vehicle-insurance' });
    }
  } catch(error) {
    result = started ? { status: 'unknown', error: '发送结果不确定，请核对通知记录' }
      : { status: 'failed', error: '发送前校验失败，将重试', retryable: true,...(error instanceof RoleLookupError?{roleLookupFailed:true}:{}) };
  }
  await finishInsurance(database, row, result);
  return true;
}

export function startVehicleInsuranceNotifications() {
  if (notificationConfiguration() === 'disabled') return async () => {};
  let running;
  let stopped = false;
  let lastScan = 0;
  const tick = () => {
    if (running || stopped) return;
    running = (async () => {
      if (Date.now() - lastScan >= 3600000) {
        try {
          await queueInsuranceReminders();
          lastScan = Date.now();
        } catch (error) {
          console.error('保险提醒扫描：', error.message);
        }
      }
      for (let i = 0; i < 10 && !stopped; i++) {
        if (!await deliverInsuranceReminder()) break;
      }
    })().catch(error => console.error('保险提醒投递：', error.message)).finally(() => { running = undefined; });
  };
  const timer = setInterval(tick, 60000);
  timer.unref();
  tick();
  return async () => { stopped = true; clearInterval(timer); await running; };
}

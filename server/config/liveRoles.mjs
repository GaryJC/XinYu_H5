export function liveRolesEnabled(env=process.env) {
  if(env.APP_ENV==='production'||env.DISPATCH_NOTIFICATION_MODE==='dingtalk')return true;
  return Boolean(env.DINGTALK_APP_KEY)&&env.DISPATCH_NOTIFICATION_MODE!=='mock';
}


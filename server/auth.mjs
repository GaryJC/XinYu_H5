import {currentRoleUser} from './integrations/dingtalk/liveRoles.mjs';
import { getDingTalkAccessToken } from "./integrations/dingtalk/accessToken.mjs";
import crypto from "node:crypto";
import { HttpError } from "./http/HttpError.mjs";
import {
  createAuthSession,
  findUserByDingTalkUserId,
  findUserById,
  findActiveSessionUser,
  saveVerifiedRoles,
  markUserLogin,
  saveDingTalkUserSnapshot,
  upsertDevelopmentUser,
  upsertUserFromDingTalk
} from "./repositories/userRepository.mjs";
import { getDingTalkUserProfile, resolveDingTalkOrganizationMapping } from "./integrations/dingtalk/organization.mjs";


import { employeeBindingService } from "./services/employeeBindingService.mjs";
import { requiresEmployeeBinding } from "./domain/employeeBinding.mjs";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;




export async function loginWithDingTalk(authCode, context = {}) {
  if (!authCode || typeof authCode !== "string") throw new HttpError(400, "缺少钉钉 authCode");
  const dingUserId = await getDingTalkUserId(authCode);
  const existingUser = await findUserByDingTalkUserId(dingUserId);
  const profile = await getDingTalkUserProfile({ userId: dingUserId, accessToken: await getDingTalkAccessToken() });
  await saveDingTalkUserSnapshot(profile);
  const mapping = resolveDingTalkOrganizationMapping(profile, { shopId: existingUser?.shopId || "shop-hq" });
  const user = await upsertUserFromDingTalk({ profile, mapping, existingUser });
  if (!user) {
    console.warn(`[auth] Unmapped DingTalk user: ${dingUserId}`);
    throw new HttpError(403, "当前钉钉账号未分配有效应用角色（服务顾问、前台业务员、维修工 / 维修技师、仓管、外包、公司管理员），请联系钉钉管理员");
  }
  if (!user.active) throw new HttpError(403, "当前员工账号已停用");

  return createSessionForUser(user, context, mapping?.homeRoute || defaultHomeRoute(user.role));
}

export async function loginForDevelopment(persona, context = {}) {
  assertDevelopmentAuthEnabled();
  const definition = developmentPersona(persona);
  if (definition.deniedReason) throw new HttpError(403, definition.deniedReason);

  const user = await upsertDevelopmentUser(definition);
  if (!user.active) throw new HttpError(403, "当前员工账号已停用");
  return createSessionForUser(user, context, definition.homeRoute);
}

function assertDevelopmentAuthEnabled() {
  if (process.env.APP_ENV !== "development" || process.env.ENABLE_DEV_AUTH !== "true") {
    throw new HttpError(404, "Not found");
  }
}

function developmentPersona(persona) {
  const definitions = {
    advisor: { id: "u_dev_advisor", name: "张三（测试）", role: "advisor", active: true, shopId: "shop-hq", homeRoute: "order-create" },
    manager: { id: "u_dev_manager", name: "Gary（测试）", role: "manager", active: true, shopId: "shop-hq", homeRoute: "workbench" },
    technician: { id: "u_dev_technician", name: "李富强", role: "technician", active: true, shopId: "shop-hq", homeRoute: "workbench" },
    "technician-peer": { id: "u_demo_parts_technician_b", name: "维修工乙（模拟）", role: "technician", active: true, shopId: "shop-hq", homeRoute: "workbench" },
    warehouse: { id: "u_dev_warehouse", name: "仓管（测试）", role: "warehouse", active: true, shopId: "shop-hq", homeRoute: "workbench" },
    frontdesk: { id: "u_dev_frontdesk", name: "前台业务员（测试）", role: "frontdesk", active: true, shopId: "shop-hq", homeRoute: "workbench" },
    employee: { id: "u_dev_employee", name: "普通员工（测试）", role: "employee", active: true, shopId: "shop-hq", homeRoute: "vehicle-trips" },
    unassigned: { id: "u_dev_unassigned", name: "未分配岗位员工（测试）", role: "employee", active: true, shopId: "shop-hq", homeRoute: "vehicle-trips" },
    disabled: { id: "u_dev_disabled", name: "停用员工（测试）", role: "advisor", active: false, shopId: "shop-hq", homeRoute: "order-create" }
  };
  const definition = definitions[persona];
  if (!definition) throw new HttpError(400, "未知的测试身份");
  return definition;
}

async function createSessionForUser(user, context, homeRoute) {
  if (requiresEmployeeBinding(user)) {
    try {
      const binding = await employeeBindingService.status(user);
      if (!binding.required) user = { ...user, legacyEmployeeCode: binding.employeeCode };
    } catch (error) {
      // Issue an authenticated session for the binding screen only; business APIs stay blocked.
      if (!(error instanceof HttpError) || ![503, 409].includes(error.status)) throw error;
    }
  }
  const token = createTokenForUser(user.id);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await createAuthSession({
    token,
    userId: user.id,
    userAgent: context.userAgent || "",
    ipAddress: context.ipAddress || "",
    expiresAt
  });
  await markUserLogin(user.id);
  return {
    token,
    user: { ...user, lastLoginAt: new Date().toISOString(), homeRoute },
    expiresAt: expiresAt.toISOString()
  };
}

function defaultHomeRoute(role) {
  return role === "employee" ? "vehicle-trips" : role === "advisor" ? "order-create" : "workbench";
}

export async function authenticateRequest(req,{verifyRoles=true}={}) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  const token = match[1].trim();
  if (!token) return null;

  const payload = await verifySessionToken(token);
  if (!payload) throw new HttpError(401, "登录已失效，请重新进入钉钉应用");
  const user = await findActiveSessionUser(token, payload.userId);
  if (!user || !user.active) throw new HttpError(401, "登录用户不存在或已停用");
  if(!verifyRoles)return user;
  let verified;
  try {verified=await currentRoleUser(user,{coalesce:req.method==='GET'});}
  catch {throw new HttpError(503,'暂时无法核对钉钉角色，请稍后重试');}
  if(!verified.active)throw new HttpError(403,'当前账号无有效钉钉身份');
  if(verified!==user&&(user.role!==verified.role||JSON.stringify(user.roles)!==JSON.stringify(verified.roles)
      ||Boolean(user.inspectorRoleMember)!==verified.inspectorRoleMember
      ||Boolean(user.outsourcingRoleMember)!==verified.outsourcingRoleMember)) {
    if(!await saveVerifiedRoles(verified))throw new HttpError(403,'当前账号状态已变化');
  }
  const {dingTalkRoles,...actor}=verified;
  return actor;
}

async function verifySessionToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  const expected = sign(`${header}.${body}`);
  if (!timingSafeEqual(signature, expected)) return null;

  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!payload?.userId || !payload?.sessionId || !payload?.exp) return null;
  if (Date.now() >= Number(payload.exp) * 1000) return null;
  return payload;
}

async function getDingTalkUserId(authCode) {
  const token = await getDingTalkAccessToken();
  const url = new URL("https://oapi.dingtalk.com/topapi/v2/user/getuserinfo");
  url.searchParams.set("access_token", token);
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ code: authCode })
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.errcode) {
    throw new HttpError(502, `钉钉免登失败：${payload?.errmsg || response.status}`);
  }
  const userId = payload?.result?.userid;
  if (!userId) throw new HttpError(502, "钉钉免登未返回 userid");
  return userId;
}


export function createTokenForUser(userId) {
  const sessionId = crypto.randomUUID();
  const header = encodeJson({ alg: "HS256", typ: "JWT" });
  const payload = encodeJson({
    sessionId,
    userId,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor((Date.now() + SESSION_TTL_MS) / 1000)
  });
  return `${header}.${payload}.${sign(`${header}.${payload}`)}`;
}

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function sign(value) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new HttpError(500, "未配置 JWT_SECRET");
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}

function timingSafeEqual(left, right) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) return false;
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

import assert from "node:assert/strict";
import test from "node:test";
process.env.DATABASE_URL ||= "postgres://unused:unused@127.0.0.1:1/unused";
process.env.JWT_SECRET = "employee-binding-test-secret";
const { pool } = await import("../server/database/pool.mjs");
const { createTokenForUser } = await import("../server/auth.mjs");
const { handleApiRequest } = await import("../server/routes/apiRouter.mjs");
test("unbound authenticated technicians can read identity but cannot reach repair or management routers", async t => {
  t.mock.method(pool, "query", async sql => {
    if (sql.includes("from users join auth_sessions")) return { rows: [{ id: "u", name: "李富强", role: "technician", active: true, shop_id: "shop-hq" }] };
    assert.fail(`Unexpected business query: ${sql}`);
  });
  const req = { method: "GET", headers: { authorization: `Bearer ${createTokenForUser("u")}` } };
  let body;
  const res = { setHeader() {}, end(value) { body = JSON.parse(value); } };
  assert.equal(await handleApiRequest(req, res, new URL("http://local/api/auth/me")), true);
  assert.equal(body.name, "李富强");
  for (const route of ["/api/dispatch/tasks", "/api/admin/access-users", "/api/dashboard/analytics"]) {
    await assert.rejects(() => handleApiRequest(req, res, new URL(`http://local${route}`)), e => e.status === 403 && e.message.includes("员工编码"));
  }
});

test('only managers, advisors and front desk employees reach draft validation through the real HTTP router',async t=>{
  const {Readable}=await import('node:stream');
  let role='employee',roles;
  t.mock.method(pool,'query',async sql=>{
    if(sql.includes('from users join auth_sessions'))return {rows:[{id:'u',name:'开单员工',role,roles,active:true,shop_id:'shop-hq'}]};
    assert.fail(`Unexpected query: ${sql}`);
  });
  for(const memberships of [['advisor'],['frontdesk'],['manager','frontdesk'],['technician','advisor'],['manager'],['employee'],['technician'],['inspector'],['warehouse'],['outsourcing']]){
    roles=memberships;role=roles[0];
    const req=Readable.from([Buffer.from(JSON.stringify({draft:{paperOrder:{photoIds:[]}}}))]);
    req.method='POST';req.headers={authorization:`Bearer ${createTokenForUser('u')}`};
    await assert.rejects(()=>handleApiRequest(req,{setHeader(){},end(){}},new URL('http://local/api/work-orders')),e=>roles.some(r=>['advisor','frontdesk','manager'].includes(r))?e.status===400&&e.message.includes('纸质委托书照片'):e.status===403);
  }
});

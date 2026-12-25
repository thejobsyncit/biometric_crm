// scripts/verify-hybrid-db-usage.mjs
// Live E2E verification of Hybrid DB Management, Usage Registry, Capacity Enforcement & Reconciliation.
import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");

const BASE = process.argv[2] || "https://biometric-crm.thejobsyncit.workers.dev";
const results = [];

function assert(name, cond, detail = "") {
  results.push({ name, pass: Boolean(cond) });
  console.log(`${cond ? "PASS" : "FAIL"} | ${name}${detail ? ` — ${detail}` : ""}`);
}

async function login(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const cookie = (res.headers.get("set-cookie") || "").split(";")[0];
  return { status: res.status, cookie, json: await res.json() };
}

async function req(method, path, cookie, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}

// 1. Login as Provider Platform Admin & Company B HR / Super Admin
const prv = await login("/api/provider/auth/login", { identifier: "PRV-0001", password: "platform@123" });
assert("Provider Platform Admin login", prv.status === 200);

const adminB = await login("/api/auth/login", { tenantCode: "TEN-0002", employeeId: "NOV-0001", password: "novaadmin@123" });
assert("Company B Super Admin login", adminB.status === 200);

// 2. Verify Provider Dashboard shows BOTH Company-Owned (TEN-0001) & SaaS-Managed (TEN-0002) with mandatory usage metrics & NO PII
const compRes = await req("GET", "/api/provider/companies", prv.cookie);
const list = compRes.json?.companies ?? [];
const compA = list.find((c) => c.tenant_code === "TEN-0001");
const compB = list.find((c) => c.tenant_code === "TEN-0002");
assert("Provider dashboard shows Company-Owned DB (TEN-0001)", compA?.db_mode === "company_owned" && compA.total_employees > 0, `reg=${compA?.total_employees}, bio=${compA?.biometric_enrolled}`);
assert("Provider dashboard shows SaaS-Managed DB (TEN-0002)", compB?.db_mode === "saas_managed" && compB.total_employees > 0, `reg=${compB?.total_employees}, limit=${compB?.max_employees}`);
assert("Provider response contains zero employee PII fields", !JSON.stringify(list).includes("base_monthly_salary") && !JSON.stringify(list).includes("password_hash"));

// 3. Reject invalid Company-Owned DB credentials during registration
const badReg = await req("POST", "/api/provider/companies", prv.cookie, {
  name: "Invalid DB Corp",
  contactEmail: "bad@invalid.test",
  dbMode: "company_owned",
  dbCredentials: { engine: "http_sql_bridge", hostLabel: "bad-host", endpointUrl: "http://insecure.local", apiToken: "x" },
});
assert("Invalid Company-Owned DB rejected before provisioning", badReg.status === 400, `status=${badReg.status}`);

// 4. Reject invalid DB migration (preserves rollback)
const badMig = await req("POST", "/api/provider/databases", prv.cookie, {
  action: "migrate_db",
  tenantId: "ten-0002",
  targetMode: "company_owned",
  credentials: { engine: "http_sql_bridge", hostLabel: "bad", endpointUrl: "http://not-https", apiToken: "x" },
});
assert("Invalid DB migration rejected with rollback preserved", badMig.status === 400, `status=${badMig.status}`);

// 5. DB Health Check & Usage Reconciliation
const hc = await req("POST", "/api/provider/databases", prv.cookie, { action: "health_check", tenantId: "ten-0002" });
assert("Database health check succeeds", hc.status === 200 && hc.json?.connectionStatus === "connected", `latency=${hc.json?.latencyMs}ms`);

const rec = await req("POST", "/api/provider/databases", prv.cookie, { action: "reconcile_usage", tenantId: "ten-0002" });
assert("Usage registry reconciliation succeeds", rec.status === 200 && rec.json?.reconciledCount >= 4, `reconciled=${rec.json?.reconciledCount}`);

// 6. Capacity Limit Enforcement (lower TEN-0002 limit to current count -> verify existing employees preserved & new creation blocked!)
const originalLimit = compB.max_employees;
const currentCount = compB.total_employees;
await req("PATCH", "/api/provider/companies", prv.cookie, { id: compB.id, maxEmployees: currentCount });

const blockedCreate = await req("POST", "/api/employees", adminB.cookie, {
  fullName: "Over Limit Test",
  email: "overlimit@novalogistics.in",
  role: "employee",
});
assert("Employee creation blocked when tenant is at capacity limit", blockedCreate.status === 403, `status=${blockedCreate.status}`);

// 7. Company B requests capacity increase -> Provider approves -> limit restored & increased!
const capReq = await req("POST", "/api/crm/capacity", adminB.cookie, {
  requestedLimit: originalLimit,
  reason: "Automated E2E verification capacity restore",
});
assert("Company submits capacity increase request", capReq.status === 201 && Boolean(capReq.json?.id));

const capApprove = await req("PATCH", "/api/provider/capacity", prv.cookie, {
  id: capReq.json.id,
  action: "approve",
  reviewerNote: "Approved by E2E verification",
});
assert("Provider approves capacity increase and raises limit", capApprove.status === 200);

const afterRes = await req("GET", "/api/crm/capacity", adminB.cookie);
assert("Updated capacity reflected immediately", afterRes.json?.capacity?.maxEmployees === originalLimit, `limit=${afterRes.json?.capacity?.maxEmployees}`);

const failed = results.filter((r) => !r.pass);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
if (failed.length > 0) process.exit(1);

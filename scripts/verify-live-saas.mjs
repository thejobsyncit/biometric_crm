// scripts/verify-live-saas.mjs
// Live end-to-end verification of multi-tenant isolation, dual-app boundaries, role guards, and biometric simulator.
import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");

const BASE = process.argv[2] || "https://biometric-crm.thejobsyncit.workers.dev";
const results = [];

function assert(name, condition, detail = "") {
  results.push({ name, pass: Boolean(condition), detail });
  console.log(`${condition ? "PASS" : "FAIL"} | ${name}${detail ? ` — ${detail}` : ""}`);
}

async function login(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const setCookie = res.headers.get("set-cookie") || "";
  const cookie = setCookie.split(";")[0];
  const json = await res.json();
  return { status: res.status, cookie, json };
}

async function get(path, cookie) {
  const res = await fetch(`${BASE}${path}`, {
    headers: cookie ? { Cookie: cookie } : {},
  });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}

// 1. Public self-register must be blocked (403)
const reg = await fetch(`${BASE}/api/auth/register`, { method: "POST" });
assert("Public self-registration disabled", reg.status === 403, `status=${reg.status}`);

// 2. Login Company A HR, Company A Manager, Company B HR, and Provider Platform Admin
const hrA = await login("/api/auth/login", { tenantCode: "TEN-0001", employeeId: "EMP-0001", password: "testhr@123" });
assert("Company A HR login", hrA.status === 200 && hrA.cookie.startsWith("gjs_crm_session="));

const mgrA = await login("/api/auth/login", { tenantCode: "TEN-0001", employeeId: "EMP-0020", password: "manager@123" });
assert("Company A Dept Manager login", mgrA.status === 200);

const hrB = await login("/api/auth/login", { tenantCode: "TEN-0002", employeeId: "NOV-0002", password: "novahr@123" });
assert("Company B HR login", hrB.status === 200);

const prvAdmin = await login("/api/provider/auth/login", { identifier: "PRV-0001", password: "platform@123" });
assert("Provider Platform Admin login", prvAdmin.status === 200 && prvAdmin.cookie.startsWith("gjs_provider_session="));

// 3. Cross-App Isolation (Customer cannot hit Provider API; Provider cannot hit Customer Payroll/Employees)
const crmHitsProvider = await get("/api/provider/companies", hrA.cookie);
assert("Customer cookie rejected on Provider API", crmHitsProvider.status === 401, `status=${crmHitsProvider.status}`);

const prvHitsPayroll = await get("/api/crm/payroll", prvAdmin.cookie);
assert("Provider cookie rejected on Customer Payroll API", prvHitsPayroll.status === 401, `status=${prvHitsPayroll.status}`);

// 4. Role Boundary Checks (Department Manager blocked from Payroll & Biometric Enrollment)
const mgrPayroll = await get("/api/crm/payroll", mgrA.cookie);
assert("Department Manager blocked from Payroll", mgrPayroll.status === 403, `status=${mgrPayroll.status}`);

const mgrEnroll = await get("/api/crm/biometric/enroll", mgrA.cookie);
assert("Department Manager blocked from Biometric Enrollment", mgrEnroll.status === 403, `status=${mgrEnroll.status}`);

// 5. Cross-Tenant Isolation (Company A HR sees ONLY TEN-0001; Company B HR sees ONLY TEN-0002)
const empsA = await get("/api/employees", hrA.cookie);
const empsB = await get("/api/employees", hrB.cookie);
const codesA = (empsA.json?.employees ?? []).map((e) => e.employeeCode);
const codesB = (empsB.json?.employees ?? []).map((e) => e.employeeCode);
assert(
  "Cross-tenant isolation: Company A sees no NOV-* employees",
  codesA.includes("EMP-0001") && !codesA.some((c) => c.startsWith("NOV-")),
  `A=${codesA.join(",")}`
);
assert(
  "Cross-tenant isolation: Company B sees no EMP-* employees",
  codesB.includes("NOV-0002") && !codesB.some((c) => c.startsWith("EMP-")),
  `B=${codesB.join(",")}`
);

// 6. Provider sees aggregated company stats for both TEN-0001 & TEN-0002
const companiesRes = await get("/api/provider/companies", prvAdmin.cookie);
const tenantCodes = (companiesRes.json?.companies ?? []).map((c) => c.tenant_code);
assert(
  "Provider Platform Admin sees aggregated tenants",
  tenantCodes.includes("TEN-0001") && tenantCodes.includes("TEN-0002"),
  `tenants=${tenantCodes.join(",")}`
);

// 7. Biometric Device Simulator -> Heartbeat + Punch Ingestion + Deduplication
const hb = await fetch(`${BASE}/api/biometric/heartbeat`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Device-Serial": "ZKT-MG-0001", "X-Device-Token": "dev-secret-gate-01" },
  body: JSON.stringify({ firmwareVersion: "sim-1.0" }),
});
assert("Biometric device heartbeat authenticated", hb.status === 200);

const ts = new Date().toISOString();
const punchPayload = { event: { deviceUserId: "114", capturedAt: ts, verifyMode: "fingerprint", hardwareStatusCode: 0 } };
const ev1 = await fetch(`${BASE}/api/biometric/events`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Device-Serial": "ZKT-MG-0001", "X-Device-Token": "dev-secret-gate-01" },
  body: JSON.stringify(punchPayload),
});
const ev1Json = await ev1.json();
assert("Biometric punch event ingested for TEN-0001", ev1.status === 200 && ev1Json.processed === 1 && ev1Json.tenantId === "ten-0001");

const ev2 = await fetch(`${BASE}/api/biometric/events`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Device-Serial": "ZKT-MG-0001", "X-Device-Token": "dev-secret-gate-01" },
  body: JSON.stringify(punchPayload),
});
const ev2Json = await ev2.json();
assert("Duplicate biometric punch deduplicated", ev2.status === 200 && ev2Json.deduplicated === 1);

const failed = results.filter((r) => !r.pass);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
if (failed.length > 0) process.exit(1);

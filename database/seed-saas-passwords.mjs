// database/seed-saas-passwords.mjs
// Sets PBKDF2-SHA256 password hashes for all Provider Portal users and Company B users in Cloudflare D1.
import dns from "node:dns";
import fs from "node:fs";
import path from "node:path";

dns.setDefaultResultOrder("ipv4first");

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

async function hashPassword(password) {
  const iterations = 100_000;
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMaterial,
    32 * 8
  );
  const toHex = (bytes) =>
    Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `pbkdf2_sha256$${iterations}$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}

loadEnvLocal();

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID;
const apiToken = process.env.CLOUDFLARE_D1_API_TOKEN || process.env.CLOUDFLARE_API_TOKEN;

const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;

async function runQuery(sql, params) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ sql, params }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(JSON.stringify(data.errors ?? data));
  }
}

const PROVIDER_PASSWORDS = [
  ["PRV-0001", "platform@123"],
  ["PRV-0002", "pm@12345"],
  ["PRV-0003", "support@123"],
  ["PRV-0004", "device@123"],
];

const COMPANY_B_PASSWORDS = [
  ["NOV-0001", "novaadmin@123"],
  ["NOV-0002", "novahr@123"],
  ["NOV-0003", "novamgr@123"],
  ["NOV-0004", "novaemp@123"],
];

for (const [code, plain] of PROVIDER_PASSWORDS) {
  const hash = await hashPassword(plain);
  await runQuery("UPDATE provider_users SET password_hash = ? WHERE staff_code = ?", [hash, code]);
  console.log(`Updated provider password: ${code}`);
}

for (const [code, plain] of COMPANY_B_PASSWORDS) {
  const hash = await hashPassword(plain);
  await runQuery("UPDATE employees SET password_hash = ? WHERE employee_code = ?", [hash, code]);
  console.log(`Updated Company B password: ${code}`);
}

// Also generate a demo device token hash for dev-gate-01 and dev-nov-01
const devTokenHash = await hashPassword("dev-secret-gate-01");
await runQuery("UPDATE biometric_devices SET device_token_hash = ? WHERE id IN ('dev-gate-01', 'dev-nov-01')", [devTokenHash]);
console.log("Updated biometric device auth token hashes.");

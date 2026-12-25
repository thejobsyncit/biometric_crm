// database/seed-demo-passwords.mjs
// Sets PBKDF2-SHA256 password hashes for the 5 seeded demo accounts in Cloudflare D1.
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

if (!accountId || !databaseId || !apiToken) {
  console.error("Missing Cloudflare D1 credentials in .env.local.");
  process.exit(1);
}

const DEMO_USERS = [
  ["EMP-0001", "testhr@123"],
  ["EMP-0014", "emp@123"],
  ["EMP-0019", "temp@123"],
  ["EMP-0020", "manager@123"],
  ["EMP-0021", "admin@123"],
];

const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;

for (const [employeeCode, plain] of DEMO_USERS) {
  const hashed = await hashPassword(plain);
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sql: "UPDATE employees SET password_hash = ? WHERE employee_code = ?",
      params: [hashed, employeeCode],
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    console.error(`Failed for ${employeeCode}:`, data.errors ?? data);
    process.exit(1);
  }
  console.log(`Updated password hash for ${employeeCode}`);
}

console.log("All 5 demo password hashes updated in Cloudflare D1.");

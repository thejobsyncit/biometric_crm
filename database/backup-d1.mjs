// database/backup-d1.mjs
// Exports existing Cloudflare D1 tables to database/backups/ before running migrations.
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

loadEnvLocal();

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID;
const apiToken = process.env.CLOUDFLARE_D1_API_TOKEN || process.env.CLOUDFLARE_API_TOKEN;

if (!accountId || !databaseId || !apiToken) {
  console.error("Missing Cloudflare D1 credentials in .env.local.");
  process.exit(1);
}

const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;

async function queryD1(sql) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ sql }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(JSON.stringify(data.errors ?? data));
  }
  return data.result;
}

const tablesRes = await queryD1(
  "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name"
);
const tables = tablesRes[0].results.map((r) => r.name);

const backup = { exportedAt: new Date().toISOString(), databaseId, tables: {} };
for (const table of tables) {
  const rows = await queryD1(`SELECT * FROM "${table}"`);
  backup.tables[table] = rows[0].results;
}

const outDir = path.resolve(process.cwd(), "database", "backups");
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `d1_backup_${Date.now()}.json`);
fs.writeFileSync(outFile, JSON.stringify(backup, null, 2), "utf8");
console.log(`Backed up ${tables.length} tables to ${outFile}`);

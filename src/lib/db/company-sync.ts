// src/lib/db/company-sync.ts
// Universal Automatic Company-Owned DB Sync Engine.
// Automatically intercepts EVERY INSERT / UPDATE / DELETE on all 22 tenant CRM tables
// via `d1Run` and mirrors the exact rows in real-time to the company's external database
// (Supabase Management API / PostgREST, Neon Serverless PostgreSQL, Cloudflare D1, Turso/libSQL)
// without needing per-route sync code!

import {
  POSTGRES_TENANT_STATEMENTS,
  TENANT_TABLE_NAMES,
} from "@/lib/db/company-schema-bootstrap";
import {
  decryptDbCredentials,
  type CompanyOwnedDbCredentials,
} from "@/lib/db/crypto-credentials";
import { d1All, d1First, d1Query, type D1Meta, type D1Param } from "@/lib/db/d1";

export interface MirrorSyncResult {
  synced: boolean;
  provider?: string;
  error?: string;
}

// Platform-only tables that live exclusively in the SaaS control plane (never mirrored to company DBs).
// Every other table with a `tenant_id` (`ten-...`) — including any NEW tables added in the future —
// is automatically mirrored to Company-Owned DBs in real-time!
const PLATFORM_ONLY_TABLES = new Set<string>([
  "companies",
  "company_db_configs",
  "provider_users",
  "employee_usage_registry",
  "usage_sync_queue",
  "capacity_increase_requests",
  "login_activity_logs",
  "platform_incidents",
  "platform_settings",
  "device_sync_logs",
  "sqlite_master",
  "sqlite_sequence",
]);

// Automatically extract valid PostgreSQL column names per table from POSTGRES_TENANT_STATEMENTS
const ALLOWED_COLUMNS_BY_TABLE: Record<string, Set<string>> = (() => {
  const map: Record<string, Set<string>> = {};
  for (const stmt of POSTGRES_TENANT_STATEMENTS) {
    const tblMatch = stmt.match(/CREATE TABLE IF NOT EXISTS\s+([a-z_]+)/i);
    if (!tblMatch) continue;
    const table = tblMatch[1].toLowerCase();
    const bodyStart = stmt.indexOf("(");
    const bodyEnd = stmt.lastIndexOf(")");
    if (bodyStart === -1 || bodyEnd === -1) continue;
    const cols = new Set<string>();
    const lines = stmt.slice(bodyStart + 1, bodyEnd).split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || /^(UNIQUE|PRIMARY|FOREIGN|CHECK|CONSTRAINT)\b/i.test(line)) continue;
      const colMatch = line.match(/^([a-z_][a-z0-9_]*)\s+/i);
      if (colMatch) cols.add(colMatch[1].toLowerCase());
    }
    map[table] = cols;
  }
  return map;
})();

// Short-lived cache of tenant DB mode so SaaS-managed tenants pay zero extra DB roundtrips
const tenantModeCache = new Map<
  string,
  { isCompanyOwned: boolean; creds: CompanyOwnedDbCredentials | null; expiresAt: number }
>();

export function clearTenantSyncCache(tenantId?: string) {
  if (tenantId) tenantModeCache.delete(tenantId);
  else tenantModeCache.clear();
}

export async function getCompanyOwnedCreds(tenantId: string): Promise<CompanyOwnedDbCredentials | null> {
  const now = Date.now();
  const cached = tenantModeCache.get(tenantId);
  if (cached && cached.expiresAt > now) {
    return cached.isCompanyOwned ? cached.creds : null;
  }

  const cfg = await d1First<{ db_mode: string; encrypted_credentials: string | null }>(
    `SELECT db_mode, encrypted_credentials FROM company_db_configs WHERE tenant_id = ? LIMIT 1`,
    [tenantId]
  );

  if (!cfg || cfg.db_mode !== "company_owned" || !cfg.encrypted_credentials) {
    tenantModeCache.set(tenantId, {
      isCompanyOwned: false,
      creds: null,
      expiresAt: now + 30_000,
    });
    return null;
  }

  const creds = await decryptDbCredentials(cfg.encrypted_credentials);
  tenantModeCache.set(tenantId, {
    isCompanyOwned: Boolean(creds),
    creds,
    expiresAt: now + 30_000,
  });
  return creds;
}

function formatIst12Hour(isoValue: unknown): string | null {
  if (!isoValue || typeof isoValue !== "string") return null;
  const d = new Date(isoValue);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })
    .format(d)
    .toUpperCase();
}

function sanitizeRowForExternalSchema(
  table: string,
  row: Record<string, unknown>
): Record<string, unknown> {
  const allowed = ALLOWED_COLUMNS_BY_TABLE[table];
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (allowed && !allowed.has(k.toLowerCase())) continue;
    // Avoid FK mismatch when default template shift IDs don't exist in company's own shifts table
    if (k === "shift_id" && (v === "sh-general" || v === "sh-night")) {
      clean[k] = null;
      continue;
    }
    if (k === "raw_payload" || k === "tasks" || k === "old_values" || k === "new_values") {
      if (typeof v === "string") {
        try {
          clean[k] = JSON.parse(v);
        } catch {
          clean[k] = v;
        }
        continue;
      }
    }
    clean[k] = v;
  }

  // Auto-populate human-readable 12-hour IST AM/PM columns for attendance_daily
  if (table === "attendance_daily") {
    clean.check_in_time_ist = formatIst12Hour(row.check_in_at);
    clean.check_out_time_ist = formatIst12Hour(row.check_out_at);
  }

  return clean;
}

function sqlLiteral(val: unknown): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "NULL";
  if (typeof val === "boolean") return val ? "1" : "0";
  if (typeof val === "object") {
    const json = JSON.stringify(val).replace(/'/g, "''");
    return `'${json}'`;
  }
  const str = String(val).replace(/'/g, "''");
  return `'${str}'`;
}

function buildPgUpsertSql(
  table: string,
  row: Record<string, unknown>,
  conflictCol = "id"
): string {
  const cols = Object.keys(row);
  const colList = cols.map((c) => `"${c}"`).join(", ");
  const valList = cols.map((c) => sqlLiteral(row[c])).join(", ");
  const updates = cols
    .filter((c) => c !== conflictCol)
    .map((c) => `"${c}" = EXCLUDED."${c}"`)
    .join(", ");
  return `INSERT INTO "${table}" (${colList}) VALUES (${valList}) ON CONFLICT ("${conflictCol}") DO UPDATE SET ${updates}`;
}

function buildSqliteUpsertSql(table: string, row: Record<string, unknown>): string {
  const cols = Object.keys(row);
  const colList = cols.map((c) => `"${c}"`).join(", ");
  const valList = cols.map((c) => sqlLiteral(row[c])).join(", ");
  return `INSERT OR REPLACE INTO "${table}" (${colList}) VALUES (${valList})`;
}

async function executeUpsertOnExternalDb(
  creds: CompanyOwnedDbCredentials,
  table: string,
  rawRow: Record<string, unknown>,
  conflictCol = "id"
): Promise<MirrorSyncResult> {
  const row = sanitizeRowForExternalSchema(table, rawRow);
  if (Object.keys(row).length === 0) return { synced: false, error: "Empty row after sanitization." };

  // 1. Supabase
  if (creds.cloudProvider === "supabase" && creds.projectUrl && creds.apiToken) {
    const base = creds.projectUrl.replace(/\/+$/, "");
    const token = creds.apiToken.trim();

    if (token.startsWith("sbp_")) {
      try {
        const projectRef = new URL(base).hostname.split(".")[0];
        const sql = buildPgUpsertSql(table, row, conflictCol);
        const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ query: sql }),
          cache: "no-store",
        });
        if (!res.ok) {
          const text = (await res.text().catch(() => "")).slice(0, 160);
          return { synced: false, provider: "supabase_mgmt", error: `HTTP ${res.status}: ${text}` };
        }
        return { synced: true, provider: "supabase_mgmt" };
      } catch (err) {
        return {
          synced: false,
          provider: "supabase_mgmt",
          error: err instanceof Error ? err.message : "Supabase Management API error",
        };
      }
    }

    // Supabase PostgREST (/rest/v1/{table})
    try {
      const headers: Record<string, string> = {
        apikey: token,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      };
      if (token.startsWith("eyJ")) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(`${base}/rest/v1/${table}?on_conflict=${encodeURIComponent(conflictCol)}`, {
        method: "POST",
        headers,
        body: JSON.stringify(row),
        cache: "no-store",
      });
      if (!res.ok) {
        const text = (await res.text().catch(() => "")).slice(0, 160);
        return { synced: false, provider: "supabase_rest", error: `HTTP ${res.status}: ${text}` };
      }
      return { synced: true, provider: "supabase_rest" };
    } catch (err) {
      return {
        synced: false,
        provider: "supabase_rest",
        error: err instanceof Error ? err.message : "Supabase PostgREST error",
      };
    }
  }

  // 2. Neon Serverless PostgreSQL
  if (creds.cloudProvider === "neon" && creds.connectionUri) {
    try {
      const host = new URL(creds.connectionUri).hostname;
      const sql = buildPgUpsertSql(table, row, conflictCol);
      const res = await fetch(`https://${host}/sql`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Neon-Connection-String": creds.connectionUri,
        },
        body: JSON.stringify({ query: sql, params: [] }),
        cache: "no-store",
      });
      if (!res.ok) {
        const text = (await res.text().catch(() => "")).slice(0, 160);
        return { synced: false, provider: "neon", error: `HTTP ${res.status}: ${text}` };
      }
      return { synced: true, provider: "neon" };
    } catch (err) {
      return {
        synced: false,
        provider: "neon",
        error: err instanceof Error ? err.message : "Neon sync error",
      };
    }
  }

  // 3. Cloudflare D1
  if (creds.engine === "cloudflare_d1" && creds.accountId && creds.databaseId && creds.apiToken) {
    try {
      const sql = buildSqliteUpsertSql(table, row);
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${creds.accountId}/d1/database/${creds.databaseId}/query`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${creds.apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ sql }),
          cache: "no-store",
        }
      );
      if (!res.ok) return { synced: false, provider: "cloudflare_d1", error: `HTTP ${res.status}` };
      return { synced: true, provider: "cloudflare_d1" };
    } catch (err) {
      return {
        synced: false,
        provider: "cloudflare_d1",
        error: err instanceof Error ? err.message : "Cloudflare D1 sync error",
      };
    }
  }

  // 4. Turso / libSQL
  if ((creds.engine === "turso_libsql" || creds.cloudProvider === "turso_libsql") && creds.apiToken) {
    const rawUrl = (creds.endpointUrl || creds.connectionUri || "").trim();
    if (rawUrl) {
      try {
        const httpUrl = rawUrl.replace(/^libsql:\/\//i, "https://").replace(/\/+$/, "");
        const sql = buildSqliteUpsertSql(table, row);
        const res = await fetch(`${httpUrl}/v2/pipeline`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${creds.apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            requests: [{ type: "execute", stmt: { sql } }, { type: "close" }],
          }),
          cache: "no-store",
        });
        if (!res.ok) return { synced: false, provider: "turso", error: `HTTP ${res.status}` };
        return { synced: true, provider: "turso" };
      } catch (err) {
        return {
          synced: false,
          provider: "turso",
          error: err instanceof Error ? err.message : "Turso sync error",
        };
      }
    }
  }

  return { synced: false, error: "Provider does not support direct HTTPS row sync." };
}

async function executeDeleteOnExternalDb(
  creds: CompanyOwnedDbCredentials,
  table: string,
  id: string
): Promise<void> {
  if (creds.cloudProvider === "supabase" && creds.projectUrl && creds.apiToken) {
    const base = creds.projectUrl.replace(/\/+$/, "");
    const token = creds.apiToken.trim();
    if (token.startsWith("sbp_")) {
      const projectRef = new URL(base).hostname.split(".")[0];
      await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query: `DELETE FROM "${table}" WHERE id = ${sqlLiteral(id)}` }),
        cache: "no-store",
      }).catch(() => undefined);
      return;
    }
    const headers: Record<string, string> = { apikey: token };
    if (token.startsWith("eyJ")) headers.Authorization = `Bearer ${token}`;
    await fetch(`${base}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers,
      cache: "no-store",
    }).catch(() => undefined);
    return;
  }

  if (creds.cloudProvider === "neon" && creds.connectionUri) {
    const host = new URL(creds.connectionUri).hostname;
    await fetch(`https://${host}/sql`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Neon-Connection-String": creds.connectionUri },
      body: JSON.stringify({ query: `DELETE FROM "${table}" WHERE id = ${sqlLiteral(id)}`, params: [] }),
      cache: "no-store",
    }).catch(() => undefined);
  }
}

/**
 * Universal D1 Write Interceptor — called automatically by `d1Run()` for EVERY write
 * across the entire application. Mirrors INSERT / UPDATE / DELETE on all 22 CRM tables
 * directly into the tenant's Company-Owned DB without per-route boilerplate!
 */
export async function autoMirrorD1Write(
  sql: string,
  params: D1Param[],
  meta: D1Meta
): Promise<void> {
  try {
    const trimmed = sql.trim();
    let op: "insert" | "update" | "delete" | null = null;
    let table = "";

    const insMatch = trimmed.match(/^INSERT\s+(?:OR\s+\w+\s+)?INTO\s+["`]?([a-z_][a-z0-9_]*)["`]?/i);
    const updMatch = trimmed.match(/^UPDATE\s+["`]?([a-z_][a-z0-9_]*)["`]?/i);
    const delMatch = trimmed.match(/^DELETE\s+FROM\s+["`]?([a-z_][a-z0-9_]*)["`]?/i);

    if (insMatch) {
      op = "insert";
      table = insMatch[1].toLowerCase();
    } else if (updMatch) {
      op = "update";
      table = updMatch[1].toLowerCase();
    } else if (delMatch) {
      op = "delete";
      table = delMatch[1].toLowerCase();
    }

    if (!op || PLATFORM_ONLY_TABLES.has(table)) return;

    // Extract tenantId from params (all tenant IDs follow `ten-...`)
    const tenantParam = params.find(
      (p): p is string => typeof p === "string" && p.startsWith("ten-")
    );
    if (!tenantParam) return;

    const creds = await getCompanyOwnedCreds(tenantParam);
    if (!creds) return;

    if (op === "delete") {
      const idParam = params.find(
        (p): p is string => typeof p === "string" && p !== tenantParam && p.length >= 6
      );
      if (idParam) {
        await executeDeleteOnExternalDb(creds, table, idParam);
      }
      return;
    }

    let targetRow: Record<string, unknown> | null = null;

    // 1. For INSERT with last_row_id, fetch the exact inserted row from D1
    if (op === "insert" && meta.last_row_id && meta.last_row_id > 0) {
      targetRow = await d1First<Record<string, unknown>>(
        `SELECT * FROM "${table}" WHERE rowid = ? LIMIT 1`,
        [meta.last_row_id]
      );
    }

    // 2. Match ANY candidate id param (supports both prefixed IDs like `emp-xxxx` AND 32-char hex UUIDs!)
    if (!targetRow) {
      const candidateIds = params.filter(
        (p): p is string =>
          typeof p === "string" &&
          p !== tenantParam &&
          p.length >= 6 &&
          p.length <= 64 &&
          !p.includes(" ") &&
          !p.includes("@") &&
          !p.includes(":")
      );
      for (const cid of candidateIds) {
        const found = await d1First<Record<string, unknown>>(
          `SELECT * FROM "${table}" WHERE id = ? AND tenant_id = ? LIMIT 1`,
          [cid, tenantParam]
        );
        if (found) {
          targetRow = found;
          break;
        }
      }
    }

    // 3. Fallback: latest row for this tenant in this table
    if (!targetRow) {
      targetRow = await d1First<Record<string, unknown>>(
        `SELECT * FROM "${table}" WHERE tenant_id = ? ORDER BY rowid DESC LIMIT 1`,
        [tenantParam]
      );
    }

    if (targetRow) {
      const res = await executeUpsertOnExternalDb(creds, table, targetRow, "id");
      if (!res.synced && res.error) {
        await d1Query(
          `UPDATE company_db_configs SET last_error = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE tenant_id = ?`,
          [`Auto-sync ${table}: ${res.error}`.slice(0, 250), tenantParam]
        ).catch(() => undefined);
      }
    }
  } catch {
    // Never fail a primary CRM write if external mirroring encounters a transient error
  }
}

export async function mirrorTenantRecordToCompanyDb(
  tenantId: string,
  table: string,
  row: Record<string, unknown>,
  conflictCol = "id"
): Promise<MirrorSyncResult> {
  try {
    const creds = await getCompanyOwnedCreds(tenantId);
    if (!creds) return { synced: false };

    const result = await executeUpsertOnExternalDb(creds, table, row, conflictCol);
    if (!result.synced && result.error) {
      await d1Query(
        `UPDATE company_db_configs SET last_error = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE tenant_id = ?`,
        [`Sync ${table}: ${result.error}`.slice(0, 250), tenantId]
      );
    }
    return result;
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : "Unknown mirror error",
    };
  }
}

/**
 * Universal Full-Tenant Backfill Sync: automatically loops over ALL 22 CRM tables
 * in foreign-key dependency order and pushes every tenant record into their Company-Owned DB.
 */
export async function syncAllTenantDataToCompanyDb(tenantId: string): Promise<{
  ok: boolean;
  syncedCounts: Record<string, number>;
  errors: string[];
}> {
  clearTenantSyncCache(tenantId);
  const creds = await getCompanyOwnedCreds(tenantId);
  if (!creds) {
    return {
      ok: false,
      syncedCounts: {},
      errors: ["Tenant is not configured with a valid Company-Owned DB."],
    };
  }

  const syncedCounts: Record<string, number> = {};
  const errors: string[] = [];

  // Loop through ALL 22 tables in FK dependency order automatically!
  for (const table of TENANT_TABLE_NAMES) {
    let rows: Record<string, unknown>[] = [];
    try {
      rows = await d1All<Record<string, unknown>>(
        `SELECT * FROM "${table}" WHERE tenant_id = ?`,
        [tenantId]
      );
    } catch {
      // Skip if a table doesn't exist in D1 yet
      continue;
    }

    if (rows.length === 0) continue;

    let count = 0;
    for (const row of rows) {
      const res = await executeUpsertOnExternalDb(creds, table, row, "id");
      if (res.synced) {
        count += 1;
      } else if (res.error && errors.length < 5) {
        errors.push(`${table}: ${res.error}`);
      }
    }
    syncedCounts[table] = count;
  }

  return {
    ok: errors.length === 0,
    syncedCounts,
    errors,
  };
}

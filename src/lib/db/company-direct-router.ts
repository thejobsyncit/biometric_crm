// src/lib/db/company-direct-router.ts
// True Direct Company-Owned DB Router (Zero Company Business Data in SaaS D1).
// For company_owned tenants with Direct SQL credentials (Supabase sbp_, Neon, Company D1, Turso, HTTPS SQL Bridge),
// reads AND writes go 100% directly to the company's own database without storing business records in SaaS D1.

import type { CompanyOwnedDbCredentials } from "@/lib/db/crypto-credentials";
import type { D1Param, D1QueryResult } from "@/lib/db/d1";

/**
 * Tables that ALWAYS live in the SaaS Platform Control Plane D1 (never routed away).
 * Any query touching one of these tables runs against SaaS D1.
 */
const SAAS_CONTROL_TABLES = [
  "companies",
  "company_db_configs",
  "provider_users",
  "employee_usage_registry",
  "usage_sync_queue",
  "capacity_increase_requests",
  "login_activity_logs",
  "platform_incidents",
  "platform_settings",
  "biometric_devices",
  "device_sync_logs",
  "sqlite_master",
  "sqlite_sequence",
];

const SAAS_TABLE_REGEX = new RegExp(
  `\\b(?:FROM|JOIN|INTO|UPDATE)\\s+["\`]?(?:${SAAS_CONTROL_TABLES.join("|")})["\`]?\\b`,
  "i"
);

export function isSaasControlPlaneQuery(sql: string): boolean {
  return SAAS_TABLE_REGEX.test(sql);
}

/**
 * Returns true if the company's DB credentials support full Direct SQL Read + Write
 * (so 0% of company business data needs to be stored in SaaS D1).
 */
export function supportsDirectSqlRouting(creds: CompanyOwnedDbCredentials | null): boolean {
  if (!creds) return false;
  if (creds.engine === "cloudflare_d1" && creds.accountId && creds.databaseId && creds.apiToken) {
    return true;
  }
  if (creds.cloudProvider === "supabase" && creds.projectUrl && creds.apiToken?.trim().startsWith("sbp_")) {
    return true;
  }
  if (creds.cloudProvider === "neon" && creds.connectionUri) {
    return true;
  }
  if ((creds.engine === "turso_libsql" || creds.cloudProvider === "turso_libsql") && creds.apiToken && (creds.endpointUrl || creds.connectionUri)) {
    return true;
  }
  if (creds.endpointUrl && creds.endpointUrl.startsWith("https://")) {
    return true;
  }
  return false;
}

function sqlLiteral(val: D1Param): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "NULL";
  if (typeof val === "boolean") return val ? "1" : "0";
  return `'${String(val).replace(/'/g, "''")}'`;
}

/**
 * Translates SQLite-flavored SQL + `?` positional params into PostgreSQL SQL
 * with safely escaped literals (for Supabase Management API / Neon / Postgres).
 */
export function translateSqliteToPostgres(sql: string, params: D1Param[]): string {
  let pg = sql
    .replace(/strftime\('%Y-%m-%dT%H:%M:%fZ',\s*'now'\)/gi, "NOW()")
    .replace(/datetime\('now'\)/gi, "NOW()")
    .replace(/date\('now'\)/gi, "CURRENT_DATE")
    // Handle `shift_date LIKE ?` or `holiday_date LIKE ?` on PostgreSQL DATE columns
    .replace(/\b([a-z_]*date)\s+LIKE\s+\?/gi, "$1::text LIKE ?")
    // Avoid FK violation for default template shift IDs on fresh company DBs
    .replace(/'sh-general'/g, "NULL");

  // Translate `INSERT OR IGNORE INTO ...` -> `INSERT INTO ... ON CONFLICT DO NOTHING`
  if (/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(pg)) {
    pg = pg.replace(/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i, "INSERT INTO");
    if (!/\bON\s+CONFLICT\b/i.test(pg)) {
      pg = `${pg.replace(/;\s*$/, "")} ON CONFLICT DO NOTHING`;
    }
  }

  // Bind `?` positional parameters safely
  let idx = 0;
  pg = pg.replace(/\?/g, () => {
    const val = idx < params.length ? params[idx] : null;
    idx += 1;
    // Also null out `'sh-general'` when passed as a parameter value for shift_id
    if (val === "sh-general") return "NULL";
    return sqlLiteral(val);
  });

  return pg;
}

/**
 * Executes a SQL query DIRECTLY against the company's own database.
 * Returns null if the provider does not support direct SQL execution.
 */
export async function executeDirectOnCompanyDb<T = Record<string, unknown>>(
  creds: CompanyOwnedDbCredentials,
  sql: string,
  params: D1Param[] = []
): Promise<D1QueryResult<T> | null> {
  // 1. Company Cloudflare D1 (Native SQLite — no dialect translation needed!)
  if (creds.engine === "cloudflare_d1" && creds.accountId && creds.databaseId && creds.apiToken) {
    const url = `https://api.cloudflare.com/client/v4/accounts/${creds.accountId}/d1/database/${creds.databaseId}/query`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sql, params }),
      cache: "no-store",
    });
    const data = (await res.json()) as {
      success?: boolean;
      result?: D1QueryResult<T>[];
      errors?: { message: string }[];
    };
    if (!res.ok || !data.success || !data.result?.[0]) {
      throw new Error(data.errors?.[0]?.message || `Company D1 error (HTTP ${res.status})`);
    }
    return data.result[0];
  }

  // 2. Supabase Direct SQL via Management API (sbp_ Personal Access Token)
  if (creds.cloudProvider === "supabase" && creds.projectUrl && creds.apiToken?.trim().startsWith("sbp_")) {
    const projectRef = new URL(creds.projectUrl.replace(/\/+$/, "")).hostname.split(".")[0];
    const pgSql = translateSqliteToPostgres(sql, params);
    const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.apiToken.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query: pgSql }),
      cache: "no-store",
    });
    if (!res.ok) {
      const errText = (await res.text().catch(() => "")).slice(0, 200);
      throw new Error(`Company Supabase SQL error (HTTP ${res.status}): ${errText}`);
    }
    const rows = (await res.json().catch(() => [])) as T[];
    return {
      results: Array.isArray(rows) ? rows : [],
      success: true,
      meta: { changes: Array.isArray(rows) ? rows.length : 1 },
    };
  }

  // 3. Neon Serverless PostgreSQL Direct SQL
  if (creds.cloudProvider === "neon" && creds.connectionUri) {
    const host = new URL(creds.connectionUri).hostname;
    const pgSql = translateSqliteToPostgres(sql, params);
    const res = await fetch(`https://${host}/sql`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Neon-Connection-String": creds.connectionUri,
      },
      body: JSON.stringify({ query: pgSql, params: [] }),
      cache: "no-store",
    });
    if (!res.ok) {
      const errText = (await res.text().catch(() => "")).slice(0, 200);
      throw new Error(`Company Neon SQL error (HTTP ${res.status}): ${errText}`);
    }
    const data = (await res.json().catch(() => ({}))) as { rows?: T[]; rowCount?: number };
    return {
      results: Array.isArray(data.rows) ? data.rows : [],
      success: true,
      meta: { changes: data.rowCount ?? 0 },
    };
  }

  // 4. Turso / libSQL Direct SQL
  if ((creds.engine === "turso_libsql" || creds.cloudProvider === "turso_libsql") && creds.apiToken) {
    const rawUrl = (creds.endpointUrl || creds.connectionUri || "").trim();
    if (rawUrl) {
      const httpUrl = rawUrl.replace(/^libsql:\/\//i, "https://").replace(/\/+$/, "");
      const res = await fetch(`${httpUrl}/v2/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${creds.apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requests: [
            {
              type: "execute",
              stmt: {
                sql,
                args: params.map((p) =>
                  p === null
                    ? { type: "null" }
                    : typeof p === "number"
                      ? { type: Number.isInteger(p) ? "integer" : "float", value: String(p) }
                      : { type: "text", value: String(p) }
                ),
              },
            },
            { type: "close" },
          ],
        }),
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`Company Turso SQL error (HTTP ${res.status})`);
      }
      const data = (await res.json()) as {
        results?: Array<{
          response?: {
            result?: {
              cols?: Array<{ name: string }>;
              rows?: Array<Array<{ value?: unknown; type?: string }>>;
              affected_row_count?: number;
            };
          };
        }>;
      };
      const r = data.results?.[0]?.response?.result;
      const cols = r?.cols ?? [];
      const rows = (r?.rows ?? []).map((rowCells) => {
        const obj: Record<string, unknown> = {};
        cols.forEach((c, i) => {
          const cell = rowCells[i];
          obj[c.name] = cell?.type === "null" ? null : cell?.value ?? null;
        });
        return obj as T;
      });
      return {
        results: rows,
        success: true,
        meta: { changes: r?.affected_row_count ?? 0 },
      };
    }
  }

  // 5. Custom HTTPS SQL Bridge
  if (creds.endpointUrl && creds.endpointUrl.startsWith("https://")) {
    const res = await fetch(creds.endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(creds.apiToken ? { Authorization: `Bearer ${creds.apiToken}` } : {}),
      },
      body: JSON.stringify({ sql, params }),
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Company HTTPS SQL Bridge error (HTTP ${res.status})`);
    }
    return (await res.json()) as D1QueryResult<T>;
  }

  return null;
}

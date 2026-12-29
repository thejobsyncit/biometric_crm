// src/lib/db/company-sync.ts
// Mirrors tenant records directly into a Company-Owned external database
// (Supabase Management API or PostgREST, Neon Serverless PostgreSQL, Cloudflare D1, Turso/libSQL)
// whenever employees, departments, designations, shifts, holidays, or payroll profiles are created/updated.

import {
  decryptDbCredentials,
  type CompanyOwnedDbCredentials,
} from "@/lib/db/crypto-credentials";
import { d1All, d1First, d1Run } from "@/lib/db/d1";

export interface MirrorSyncResult {
  synced: boolean;
  provider?: string;
  error?: string;
}

function sqlLiteral(val: unknown): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "NULL";
  if (typeof val === "boolean") return val ? "1" : "0";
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
  row: Record<string, unknown>,
  conflictCol = "id"
): Promise<MirrorSyncResult> {
  // 1. Supabase
  if (creds.cloudProvider === "supabase" && creds.projectUrl && creds.apiToken) {
    const base = creds.projectUrl.replace(/\/+$/, "");
    const token = creds.apiToken.trim();

    // 1a. Supabase Management API (sbp_ token) — executes SQL directly, bypasses RLS
    if (token.startsWith("sbp_")) {
      try {
        const projectRef = new URL(base).hostname.split(".")[0];
        const sql = buildPgUpsertSql(table, row, conflictCol);
        const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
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

    // 1b. Supabase PostgREST (/rest/v1/{table}) — works with service_role / sb_secret_ / anon keys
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
      if (!res.ok) {
        return { synced: false, provider: "cloudflare_d1", error: `HTTP ${res.status}` };
      }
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
        if (!res.ok) {
          return { synced: false, provider: "turso", error: `HTTP ${res.status}` };
        }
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

/**
 * Mirrors a single table row into the tenant's Company-Owned DB if `db_mode = 'company_owned'`.
 * Safe no-op for `saas_managed` tenants. Never throws so primary CRM writes always succeed.
 */
export async function mirrorTenantRecordToCompanyDb(
  tenantId: string,
  table: string,
  row: Record<string, unknown>,
  conflictCol = "id"
): Promise<MirrorSyncResult> {
  try {
    const cfg = await d1First<{ db_mode: string; encrypted_credentials: string | null }>(
      `SELECT db_mode, encrypted_credentials FROM company_db_configs WHERE tenant_id = ? LIMIT 1`,
      [tenantId]
    );
    if (!cfg || cfg.db_mode !== "company_owned" || !cfg.encrypted_credentials) {
      return { synced: false };
    }

    const creds = await decryptDbCredentials(cfg.encrypted_credentials);
    if (!creds) return { synced: false, error: "Unable to decrypt company DB credentials." };

    const result = await executeUpsertOnExternalDb(creds, table, row, conflictCol);
    if (!result.synced && result.error) {
      await d1Run(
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
 * Full tenant backfill sync: pushes all existing departments, designations, shifts,
 * employees, and payroll_profiles for a Company-Owned tenant into their external DB
 * (Supabase / Neon / D1 / Turso).
 */
export async function syncAllTenantDataToCompanyDb(tenantId: string): Promise<{
  ok: boolean;
  syncedCounts: Record<string, number>;
  errors: string[];
}> {
  const cfg = await d1First<{ db_mode: string; encrypted_credentials: string | null }>(
    `SELECT db_mode, encrypted_credentials FROM company_db_configs WHERE tenant_id = ? LIMIT 1`,
    [tenantId]
  );
  if (!cfg || cfg.db_mode !== "company_owned" || !cfg.encrypted_credentials) {
    return { ok: false, syncedCounts: {}, errors: ["Tenant is not configured with a Company-Owned DB."] };
  }
  const creds = await decryptDbCredentials(cfg.encrypted_credentials);
  if (!creds) {
    return { ok: false, syncedCounts: {}, errors: ["Failed to decrypt company DB credentials."] };
  }

  const syncedCounts: Record<string, number> = {
    departments: 0,
    designations: 0,
    shifts: 0,
    employees: 0,
    payroll_profiles: 0,
  };
  const errors: string[] = [];

  const [departments, designations, shifts, employees, payrollProfiles] = await Promise.all([
    d1All<Record<string, unknown>>(
      `SELECT id, tenant_id, name, code, manager_id, created_at FROM departments WHERE tenant_id = ?`,
      [tenantId]
    ),
    d1All<Record<string, unknown>>(
      `SELECT id, tenant_id, title, department_id, created_at FROM designations WHERE tenant_id = ?`,
      [tenantId]
    ),
    d1All<Record<string, unknown>>(
      `SELECT id, tenant_id, name, start_time, end_time, is_overnight, grace_period_mins, full_day_mins, half_day_mins, break_policy, max_break_mins, created_at, updated_at FROM shifts WHERE tenant_id = ?`,
      [tenantId]
    ),
    d1All<Record<string, unknown>>(
      `SELECT id, tenant_id, employee_code, full_name, email, phone, department, department_id, designation, role, manager_id, shift_start, shift_end, grace_period_mins, is_attendance_exempt, password_hash, must_change_password, is_active, joined_on, created_at, updated_at FROM employees WHERE tenant_id = ?`,
      [tenantId]
    ),
    d1All<Record<string, unknown>>(
      `SELECT id, tenant_id, employee_id, pay_type, monthly_ctc, monthly_stipend, basic_pct, hra_pct, medical_travel, pf_pct, enable_pf, enable_esi, employee_lwf, employer_lwf, professional_tax, working_hours_per_day, default_ot_rate, base_monthly_salary, hra, allowances, fixed_deductions, bank_account_last4, currency, updated_at FROM payroll_profiles WHERE tenant_id = ?`,
      [tenantId]
    ),
  ]);

  const groups: [string, Record<string, unknown>[]][] = [
    ["departments", departments],
    ["designations", designations],
    ["shifts", shifts],
    ["employees", employees],
    ["payroll_profiles", payrollProfiles],
  ];

  for (const [table, rows] of groups) {
    for (const row of rows) {
      const res = await executeUpsertOnExternalDb(creds, table, row, "id");
      if (res.synced) {
        syncedCounts[table] += 1;
      } else if (res.error && errors.length < 5) {
        errors.push(`${table}: ${res.error}`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    syncedCounts,
    errors,
  };
}

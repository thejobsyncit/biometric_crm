// src/lib/db/d1.ts
// Cloudflare D1 helper: automatically uses native Workers `env.DB` binding on Cloudflare Workers,
// and falls back to the Cloudflare D1 REST API during local Node.js `next dev`.

export type D1Param = string | number | boolean | null;

export interface D1Meta {
  changes?: number;
  last_row_id?: number;
  rows_read?: number;
  rows_written?: number;
  duration?: number;
}

export interface D1QueryResult<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta?: D1Meta;
}

/** Minimal structural type for Cloudflare Workers D1Database binding */
export interface D1Binding {
  prepare(query: string): {
    bind(...values: D1Param[]): {
      all<T = Record<string, unknown>>(): Promise<D1QueryResult<T>>;
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<D1QueryResult>;
    };
  };
}

interface CloudflareD1ApiResponse<T> {
  success: boolean;
  errors?: Array<{ code: number; message: string }>;
  result?: Array<D1QueryResult<T>>;
}

async function resolveWorkersD1Binding(): Promise<D1Binding | undefined> {
  try {
    // Dynamic specifier prevents Next.js Node.js bundler from failing on `cloudflare:workers`
    const modName = "cloudflare:workers";
    const mod = (await import(/* webpackIgnore: true */ modName)) as {
      env?: { DB?: D1Binding };
    };
    return mod?.env?.DB;
  } catch {
    return undefined;
  }
}

function getD1ApiConfig() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID;
  const apiToken = process.env.CLOUDFLARE_D1_API_TOKEN || process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !databaseId || !apiToken) {
    throw new Error(
      "Missing Cloudflare D1 config. Bind `DB` in cloudflare.config.ts or set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, and CLOUDFLARE_D1_API_TOKEN in .env.local."
    );
  }

  return { accountId, databaseId, apiToken };
}

export function isD1Configured(binding?: D1Binding): boolean {
  if (binding) return true;
  if (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers") {
    return true;
  }
  return Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID &&
      process.env.CLOUDFLARE_D1_DATABASE_ID &&
      (process.env.CLOUDFLARE_D1_API_TOKEN || process.env.CLOUDFLARE_API_TOKEN)
  );
}

/**
 * Executes a parameterized SQL statement on Cloudflare D1, OR routes 100% directly to the
 * company's own database (zero SaaS D1 storage) when the tenant is `company_owned` with Direct SQL credentials.
 */
export async function d1Query<T = Record<string, unknown>>(
  sql: string,
  params: D1Param[] = [],
  binding?: D1Binding
): Promise<D1QueryResult<T>> {
  // True Direct Company-Owned DB Routing (Zero Company Data in SaaS D1)
  const tenantParam = params.find(
    (p): p is string => typeof p === "string" && p.startsWith("ten-")
  );
  if (tenantParam) {
    try {
      const { isSaasControlPlaneQuery, supportsDirectSqlRouting, executeDirectOnCompanyDb } =
        await import("@/lib/db/company-direct-router");
      if (!isSaasControlPlaneQuery(sql)) {
        const { getCompanyOwnedCreds } = await import("@/lib/db/company-sync");
        const creds = await getCompanyOwnedCreds(tenantParam);
        if (creds && supportsDirectSqlRouting(creds)) {
          const directRes = await executeDirectOnCompanyDb<T>(creds, sql, params);
          if (directRes) return directRes;
        }
      }
    } catch (directErr) {
      // If direct company DB query fails, rethrow so caller sees the real company DB error
      // rather than silently leaking company data into SaaS D1!
      if (directErr instanceof Error && directErr.message.startsWith("Company ")) {
        throw directErr;
      }
    }
  }

  const activeBinding = binding ?? (await resolveWorkersD1Binding());
  if (activeBinding) {
    return activeBinding.prepare(sql).bind(...params).all<T>();
  }

  const { accountId, databaseId, apiToken } = getD1ApiConfig();
  if (typeof process !== "undefined" && process.versions?.node) {
    const dns = await import("node:dns");
    dns.setDefaultResultOrder("ipv4first");
  }
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ sql, params }),
    cache: "no-store",
  });

  const data = (await response.json()) as CloudflareD1ApiResponse<T>;

  if (!response.ok || !data.success || !data.result?.[0]) {
    const errMsg =
      data.errors?.map((e) => `${e.code}: ${e.message}`).join("; ") ||
      `HTTP ${response.status}`;
    throw new Error(`Cloudflare D1 query failed: ${errMsg}`);
  }

  return data.result[0];
}

export async function d1All<T = Record<string, unknown>>(
  sql: string,
  params: D1Param[] = [],
  binding?: D1Binding
): Promise<T[]> {
  const res = await d1Query<T>(sql, params, binding);
  return res.results;
}

export async function d1First<T = Record<string, unknown>>(
  sql: string,
  params: D1Param[] = [],
  binding?: D1Binding
): Promise<T | null> {
  const res = await d1Query<T>(sql, params, binding);
  return res.results[0] ?? null;
}

export async function d1Run(
  sql: string,
  params: D1Param[] = [],
  binding?: D1Binding
): Promise<D1Meta> {
  // True Direct Company-Owned DB Routing (Zero Company Data in SaaS D1)
  const tenantParam = params.find(
    (p): p is string => typeof p === "string" && p.startsWith("ten-")
  );
  if (tenantParam) {
    try {
      const { isSaasControlPlaneQuery, supportsDirectSqlRouting, executeDirectOnCompanyDb } =
        await import("@/lib/db/company-direct-router");
      if (!isSaasControlPlaneQuery(sql)) {
        const { getCompanyOwnedCreds } = await import("@/lib/db/company-sync");
        const creds = await getCompanyOwnedCreds(tenantParam);
        if (creds && supportsDirectSqlRouting(creds)) {
          const directRes = await executeDirectOnCompanyDb(creds, sql, params);
          if (directRes) return directRes.meta ?? { changes: 1 };
        }
      }
    } catch (directErr) {
      if (directErr instanceof Error && directErr.message.startsWith("Company ")) {
        throw directErr;
      }
    }
  }

  const activeBinding = binding ?? (await resolveWorkersD1Binding());
  let meta: D1Meta = {};

  if (activeBinding) {
    const res = await activeBinding.prepare(sql).bind(...params).run();
    meta = res.meta ?? {};
  } else {
    const res = await d1Query(sql, params, binding);
    meta = res.meta ?? {};
  }

  // Fallback Mirror for PostgREST-only (anon key) Supabase tenants that cannot run Direct SQL
  try {
    const { autoMirrorD1Write } = await import("@/lib/db/company-sync");
    await autoMirrorD1Write(sql, params, meta);
  } catch {
    // Never block primary CRM writes on external sync errors
  }

  return meta;
}

// src/lib/db/d1.ts
// Cloudflare D1 helper: supports both native Workers D1 binding and D1 HTTP API (for local `next dev`).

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

function getD1ApiConfig() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !databaseId || !apiToken) {
    throw new Error(
      "Missing Cloudflare D1 config. Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, and CLOUDFLARE_API_TOKEN in .env.local."
    );
  }

  return { accountId, databaseId, apiToken };
}

export function isD1Configured(binding?: D1Binding): boolean {
  if (binding) return true;
  return Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID &&
      process.env.CLOUDFLARE_D1_DATABASE_ID &&
      process.env.CLOUDFLARE_API_TOKEN
  );
}

/**
 * Executes a parameterized SQL statement on Cloudflare D1.
 * Pass `binding` when running inside a Cloudflare Worker; omit to use the D1 REST API from Node/Next.js.
 */
export async function d1Query<T = Record<string, unknown>>(
  sql: string,
  params: D1Param[] = [],
  binding?: D1Binding
): Promise<D1QueryResult<T>> {
  if (binding) {
    return binding.prepare(sql).bind(...params).all<T>();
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
  const res = await d1Query(sql, params, binding);
  return res.meta ?? {};
}

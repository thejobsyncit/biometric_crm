import { NextResponse } from "next/server";
import { requireProviderAuth } from "@/lib/auth/guards";
import type { CompanyOwnedDbCredentials } from "@/lib/db/crypto-credentials";
import { d1All } from "@/lib/db/d1";
import { syncAllTenantDataToCompanyDb } from "@/lib/db/company-sync";
import {
  checkTenantDbHealth,
  migrateCompanyDatabaseMode,
  validateCompanyDbConnection,
  type DbMode,
} from "@/lib/db/tenant-router";
import { reconcileTenantUsage } from "@/lib/db/usage-sync";

export async function GET() {
  const auth = await requireProviderAuth(["platform_admin", "support_engineer"]);
  if ("error" in auth) return auth.error;

  // Never select or return encrypted_credentials to the frontend
  const [configs, failedSyncs] = await Promise.all([
    d1All(
      `SELECT db.id, db.tenant_id, c.tenant_code, c.name AS company_name,
              db.db_mode, db.provider_engine, db.host_label, db.connection_status,
              db.health_latency_ms, db.storage_used_mb, db.backup_status,
              db.last_backup_at, db.last_health_check_at, db.last_error, db.migration_state
       FROM company_db_configs db
       JOIN companies c ON c.id = db.tenant_id
       ORDER BY c.tenant_code ASC`
    ),
    d1All(
      `SELECT q.id, q.tenant_id, c.tenant_code, q.event_type, q.status, q.attempts, q.last_error, q.created_at
       FROM usage_sync_queue q
       JOIN companies c ON c.id = q.tenant_id
       WHERE q.status IN ('failed', 'pending')
       ORDER BY q.created_at DESC LIMIT 25`
    ),
  ]);

  return NextResponse.json({ configs, failedSyncs });
}

export async function POST(request: Request) {
  const auth = await requireProviderAuth(["platform_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    action?: "test_connection" | "health_check" | "reconcile_usage" | "migrate_db" | "sync_to_company_db";
    tenantId?: string;
    targetMode?: DbMode;
    credentials?: CompanyOwnedDbCredentials;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (body.action === "test_connection") {
    if (!body.credentials) {
      return NextResponse.json({ error: "credentials are required." }, { status: 400 });
    }
    const result = await validateCompanyDbConnection(body.credentials);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }

  if (body.action === "health_check" && body.tenantId) {
    const result = await checkTenantDbHealth(body.tenantId);
    return NextResponse.json(result);
  }

  if (body.action === "reconcile_usage" && body.tenantId) {
    const result = await reconcileTenantUsage(body.tenantId);
    return NextResponse.json({ ok: true, ...result });
  }

  if (body.action === "sync_to_company_db" && body.tenantId) {
    const result = await syncAllTenantDataToCompanyDb(body.tenantId);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }

  if (body.action === "migrate_db" && body.tenantId && body.targetMode) {
    const result = await migrateCompanyDatabaseMode({
      tenantId: body.tenantId,
      targetMode: body.targetMode,
      credentials: body.credentials,
      actorProviderId: session.id,
    });
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }

  return NextResponse.json({ error: "Invalid database action or missing tenantId." }, { status: 400 });
}

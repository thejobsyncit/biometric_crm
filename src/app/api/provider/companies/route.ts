import { NextResponse } from "next/server";
import { logAudit, requireProviderAuth } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import {
  encryptDbCredentials,
  type CompanyOwnedDbCredentials,
} from "@/lib/db/crypto-credentials";
import { d1All, d1First, d1Run } from "@/lib/db/d1";
import { mirrorTenantRecordToCompanyDb } from "@/lib/db/company-sync";
import {
  autoProvisionCompanyDatabase,
  type SchemaProvisionResult,
} from "@/lib/db/company-schema-bootstrap";
import { validateCompanyDbConnection, type DbMode } from "@/lib/db/tenant-router";
import { computeCompanyUsageMetrics, syncEmployeeUsageEvent } from "@/lib/db/usage-sync";
import { generateRoleEmployeeCode } from "@/lib/auth/employee-code";
import { getIstDateString } from "@/lib/time/ist";

interface RawCompanyStatsRow {
  id: string;
  tenant_code: string;
  name: string;
  industry: string | null;
  contact_email: string;
  contact_phone: string | null;
  status: string;
  subscription_plan: string;
  subscription_status: string;
  subscription_valid_until: string;
  max_employees: number;
  created_at: string;
  updated_at?: string;
  db_mode: DbMode | null;
  provider_engine: string | null;
  host_label: string | null;
  connection_status: string | null;
  health_latency_ms: number | null;
  storage_used_mb: number | null;
  backup_status: string | null;
  reg_active: number | null;
  reg_inactive: number | null;
  reg_archived: number | null;
  reg_biometric: number | null;
  last_synced_at: string | null;
  failed_syncs: number | null;
  checked_in_now: number | null;
  authorized_devices: number | null;
  total_logins: number | null;
}

export async function GET() {
  const auth = await requireProviderAuth(["platform_admin", "project_manager"]);
  if ("error" in auth) return auth.error;

  const today = getIstDateString();

  const [rows, adminRows] = await Promise.all([
    d1All<RawCompanyStatsRow>(
      `SELECT
         c.id, c.tenant_code, c.name, c.industry, c.contact_email, c.contact_phone,
         c.status, c.subscription_plan, c.subscription_status, c.subscription_valid_until,
         c.max_employees, c.created_at, c.updated_at,
         db.db_mode, db.provider_engine, db.host_label, db.connection_status,
         db.health_latency_ms, db.storage_used_mb, db.backup_status,
         (SELECT SUM(CASE WHEN u.enrollment_status = 'active' THEN 1 ELSE 0 END) FROM employee_usage_registry u WHERE u.tenant_id = c.id) AS reg_active,
         (SELECT SUM(CASE WHEN u.enrollment_status = 'inactive' THEN 1 ELSE 0 END) FROM employee_usage_registry u WHERE u.tenant_id = c.id) AS reg_inactive,
         (SELECT SUM(CASE WHEN u.enrollment_status = 'archived' THEN 1 ELSE 0 END) FROM employee_usage_registry u WHERE u.tenant_id = c.id) AS reg_archived,
         (SELECT SUM(CASE WHEN u.enrollment_status IN ('active','inactive') AND u.biometric_enrolled = 1 THEN 1 ELSE 0 END) FROM employee_usage_registry u WHERE u.tenant_id = c.id) AS reg_biometric,
         (SELECT MAX(u.last_synced_at) FROM employee_usage_registry u WHERE u.tenant_id = c.id) AS last_synced_at,
         (SELECT COUNT(*) FROM usage_sync_queue q WHERE q.tenant_id = c.id AND q.status = 'failed') AS failed_syncs,
         (SELECT COUNT(*) FROM attendance_daily a WHERE a.tenant_id = c.id AND a.shift_date = ? AND a.check_in_at IS NOT NULL AND a.check_out_at IS NULL) AS checked_in_now,
         (SELECT COUNT(*) FROM biometric_devices d WHERE d.tenant_id = c.id AND d.auth_status = 'authorized') AS authorized_devices,
         (SELECT COUNT(*) FROM login_activity_logs l WHERE l.tenant_id = c.id AND l.event_type = 'login') AS total_logins
       FROM companies c
       LEFT JOIN company_db_configs db ON db.tenant_id = c.id
       ORDER BY c.created_at DESC`,
      [today]
    ),
    d1All<{
      tenant_id: string;
      employee_code: string;
      full_name: string;
      email: string;
      is_active: number;
    }>(
      `SELECT tenant_id, employee_code, full_name, email, is_active
       FROM employees
       WHERE role = 'super_admin'
       ORDER BY is_active DESC, created_at ASC`
    ),
  ]);

  const adminByTenant = new Map<
    string,
    { employee_code: string; full_name: string; email: string; is_active: number }
  >();
  for (const adm of adminRows) {
    if (!adminByTenant.has(adm.tenant_id)) {
      adminByTenant.set(adm.tenant_id, adm);
    }
  }

  const companies = rows.map((r) => {
    const usage = computeCompanyUsageMetrics({
      activeEmployees: Number(r.reg_active ?? 0),
      inactiveEmployees: Number(r.reg_inactive ?? 0),
      archivedEmployees: Number(r.reg_archived ?? 0),
      biometricEnrolled: Number(r.reg_biometric ?? 0),
      maxEmployees: Number(r.max_employees ?? 100),
    });

    return {
      id: r.id,
      tenant_code: r.tenant_code,
      name: r.name,
      industry: r.industry,
      contact_email: r.contact_email,
      contact_phone: r.contact_phone,
      status: r.status,
      subscription_plan: r.subscription_plan,
      subscription_status: r.subscription_status,
      subscription_valid_until: r.subscription_valid_until,
      db_mode: r.db_mode ?? "saas_managed",
      provider_engine: r.provider_engine ?? "cloudflare_d1",
      host_label: r.host_label ?? "gojobsync-saas-d1-cluster",
      connection_status: r.connection_status ?? "connected",
      health_latency_ms: r.health_latency_ms ?? 15,
      storage_used_mb: r.storage_used_mb ?? 0,
      backup_status: r.backup_status ?? "healthy",
      total_employees: usage.totalRegistered,
      active_employees: usage.activeEmployees,
      inactive_employees: usage.inactiveEmployees,
      biometric_enrolled: usage.biometricEnrolled,
      not_biometric_enrolled: usage.notBiometricEnrolled,
      max_employees: usage.maxEmployees,
      remaining_capacity: usage.remainingCapacity,
      utilization_pct: usage.utilizationPct,
      alert_level: usage.alertLevel,
      last_synced_at: r.last_synced_at,
      failed_syncs: Number(r.failed_syncs ?? 0),
      checked_in_now: Number(r.checked_in_now ?? 0),
      authorized_devices: Number(r.authorized_devices ?? 0),
      total_logins: Number(r.total_logins ?? 0),
      created_at: r.created_at,
      updated_at: r.updated_at ?? r.created_at,
      admin_code: adminByTenant.get(r.id)?.employee_code ?? null,
      admin_name: adminByTenant.get(r.id)?.full_name ?? null,
      admin_email: adminByTenant.get(r.id)?.email ?? null,
      admin_active: adminByTenant.get(r.id) ? Boolean(adminByTenant.get(r.id)!.is_active) : null,
    };
  });

  return NextResponse.json({ companies });
}

export async function POST(request: Request) {
  const auth = await requireProviderAuth(["platform_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    name?: string;
    industry?: string;
    contactEmail?: string;
    contactPhone?: string;
    subscriptionPlan?: "starter" | "growth" | "enterprise";
    subscriptionValidUntil?: string;
    maxEmployees?: number;
    dbMode?: DbMode;
    dbCredentials?: CompanyOwnedDbCredentials;
    adminName?: string;
    adminEmail?: string;
    adminPassword?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = (body.name ?? "").trim();
  const contactEmail = (body.contactEmail ?? "").trim().toLowerCase();
  const adminName = (body.adminName ?? "").trim() || `${name} Admin`;
  const adminEmail = (body.adminEmail ?? contactEmail).trim().toLowerCase();
  const adminPassword = (body.adminPassword ?? "").trim() || "CompanyAdmin@123";
  const dbMode: DbMode = body.dbMode === "company_owned" ? "company_owned" : "saas_managed";

  if (!name || !contactEmail) {
    return NextResponse.json(
      { error: "Company name and contact email are required." },
      { status: 400 }
    );
  }

  const planDefaults: Record<string, number> = {
    starter: 50,
    growth: 200,
    enterprise: 500,
  };
  const plan = body.subscriptionPlan || "growth";
  const maxEmployees = Math.max(1, Number(body.maxEmployees ?? planDefaults[plan] ?? 200));

  // If Option A: Company-Owned Database, validate connectivity & auto-provision all 22 CRM tables!
  let encryptedCreds: string | null = null;
  let hostLabel = "gojobsync-saas-d1-cluster";
  let providerEngine = "cloudflare_d1";
  let healthLatency = 14;
  let schemaProvisioning: SchemaProvisionResult | null = null;

  if (dbMode === "company_owned") {
    if (!body.dbCredentials) {
      return NextResponse.json(
        { error: "Company-owned database mode requires connection credentials." },
        { status: 400 }
      );
    }
    const validation = await validateCompanyDbConnection(body.dbCredentials);
    if (!validation.ok) {
      return NextResponse.json(
        { error: `Company database connectivity check failed: ${validation.error}` },
        { status: 400 }
      );
    }
    schemaProvisioning = await autoProvisionCompanyDatabase(body.dbCredentials);
    encryptedCreds = await encryptDbCredentials(body.dbCredentials);
    hostLabel = body.dbCredentials.hostLabel || "company-owned-db";
    providerEngine = body.dbCredentials.engine;
    healthLatency = validation.latencyMs;
  }

  const countRow = await d1First<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM companies`);
  const nextNum = (countRow?.cnt ?? 0) + 1;
  const tenantId = `ten-${String(nextNum).padStart(4, "0")}-${crypto.randomUUID().slice(0, 4)}`;
  const tenantCode = `TEN-${String(nextNum).padStart(4, "0")}`;

  await d1Run(
    `INSERT INTO companies (
       id, tenant_code, name, industry, contact_email, contact_phone,
       status, subscription_plan, subscription_status, subscription_valid_until,
       max_employees, created_by_provider_id
     ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, 'active', ?, ?, ?)`,
    [
      tenantId,
      tenantCode,
      name,
      body.industry?.trim() || "General",
      contactEmail,
      body.contactPhone?.trim() || null,
      plan,
      body.subscriptionValidUntil || "2027-12-31",
      maxEmployees,
      session.id,
    ]
  );

  // Store Hybrid DB Config
  await d1Run(
    `INSERT INTO company_db_configs (
       tenant_id, db_mode, provider_engine, host_label, encrypted_credentials,
       connection_status, health_latency_ms, backup_status, last_health_check_at, updated_by_provider_id
     ) VALUES (?, ?, ?, ?, ?, 'connected', ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?)`,
    [
      tenantId,
      dbMode,
      providerEngine,
      hostLabel,
      encryptedCreds,
      healthLatency,
      dbMode === "company_owned" ? "customer_managed" : "healthy",
      session.id,
    ]
  );

  // Create default department & initial Company Super Admin
  const deptId = `dept-${crypto.randomUUID().slice(0, 8)}`;
  await d1Run(
    `INSERT INTO departments (id, tenant_id, name, code) VALUES (?, ?, 'Operations', 'OPS')`,
    [deptId, tenantId]
  );

  const adminId = `emp-${crypto.randomUUID().slice(0, 8)}`;
  const adminCode = await generateRoleEmployeeCode("super_admin", tenantId, tenantCode);
  const passwordHash = await hashPassword(adminPassword);

  await d1Run(
    `INSERT INTO employees (
       id, tenant_id, employee_code, full_name, email, department, designation,
       role, shift_id, password_hash, must_change_password, is_active, created_by
     ) VALUES (?, ?, ?, ?, ?, 'Administration', 'Company Super Admin', 'super_admin', 'sh-general', ?, 0, 1, NULL)`,
    [adminId, tenantId, adminCode, adminName, adminEmail, passwordHash]
  );

  // Sync initial department & Company Super Admin into Company-Owned DB (Supabase / Neon / D1 / Turso)
  if (dbMode === "company_owned") {
    await mirrorTenantRecordToCompanyDb(tenantId, "departments", {
      id: deptId,
      tenant_id: tenantId,
      name: "Operations",
      code: "OPS",
    });
    await mirrorTenantRecordToCompanyDb(tenantId, "employees", {
      id: adminId,
      tenant_id: tenantId,
      employee_code: adminCode,
      full_name: adminName,
      email: adminEmail,
      department: "Administration",
      designation: "Company Super Admin",
      role: "super_admin",
      password_hash: passwordHash,
      must_change_password: 0,
      is_active: 1,
    });
  }

  // Sync initial employee to centralized minimal usage registry
  await syncEmployeeUsageEvent({
    tenantId,
    eventType: "employee_created",
    employeeId: adminId,
    actorId: session.id,
  });

  await logAudit({
    tenantId,
    actorScope: "provider",
    actorId: session.id,
    action: "REGISTER_COMPANY",
    entityType: "company",
    entityId: tenantId,
    newValues: { tenantCode, name, plan, maxEmployees, dbMode },
  });

  return NextResponse.json(
    {
      ok: true,
      tenantId,
      tenantCode,
      dbMode,
      maxEmployees,
      companyAdmin: { employeeCode: adminCode, email: adminEmail, tempPassword: adminPassword },
      schemaProvisioning,
    },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireProviderAuth(["platform_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    id?: string;
    status?: "onboarding" | "active" | "inactive" | "suspended";
    subscriptionPlan?: "starter" | "growth" | "enterprise";
    subscriptionStatus?: "trial" | "active" | "past_due" | "expired" | "cancelled";
    subscriptionValidUntil?: string;
    maxEmployees?: number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: "Company id is required." }, { status: 400 });
  }

  // Note: Reducing maxEmployees NEVER deletes existing employee records (Section 7).
  const maxEmp =
    body.maxEmployees !== undefined ? Math.max(1, Number(body.maxEmployees)) : null;

  await d1Run(
    `UPDATE companies
     SET status = COALESCE(?, status),
         subscription_plan = COALESCE(?, subscription_plan),
         subscription_status = COALESCE(?, subscription_status),
         subscription_valid_until = COALESCE(?, subscription_valid_until),
         max_employees = COALESCE(?, max_employees),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?`,
    [
      body.status ?? null,
      body.subscriptionPlan ?? null,
      body.subscriptionStatus ?? null,
      body.subscriptionValidUntil ?? null,
      maxEmp,
      body.id,
    ]
  );

  await logAudit({
    tenantId: body.id,
    actorScope: "provider",
    actorId: session.id,
    action: "UPDATE_COMPANY_CONFIG_OR_LIMIT",
    entityType: "company",
    entityId: body.id,
    newValues: body as Record<string, unknown>,
  });

  return NextResponse.json({ ok: true });
}

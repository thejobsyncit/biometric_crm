// src/lib/db/company-schema-bootstrap.ts
// Automatically provisions all required GoJobSync CRM tables inside a Company-Owned database
// upon connection (Cloudflare D1, Neon Serverless PostgreSQL, Turso/libSQL, HTTPS SQL Bridge)
// and returns the exact idempotent PostgreSQL DDL script for TCP-only providers (Supabase/RDS/Cloud SQL/Azure).

import type { CompanyOwnedDbCredentials } from "@/lib/db/crypto-credentials";

export const TENANT_TABLE_NAMES = [
  "shifts",
  "departments",
  "designations",
  "employees",
  "company_role_permissions",
  "biometric_devices",
  "employee_device_mappings",
  "raw_biometric_punches",
  "attendance_daily",
  "attendance_breaks",
  "attendance_regularizations",
  "leave_types",
  "leave_balances",
  "leave_requests",
  "work_reports",
  "company_holidays",
  "payroll_profiles",
  "payroll_runs",
  "payslips",
  "support_tickets",
  "notifications",
  "audit_logs",
] as const;

export const POSTGRES_TENANT_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS shifts (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    is_overnight INTEGER NOT NULL DEFAULT 0,
    grace_period_mins INTEGER NOT NULL DEFAULT 15,
    full_day_mins INTEGER NOT NULL DEFAULT 480,
    half_day_mins INTEGER NOT NULL DEFAULT 240,
    break_policy TEXT NOT NULL DEFAULT 'optional',
    max_break_mins INTEGER NOT NULL DEFAULT 60,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS departments (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    manager_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS designations (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    title TEXT NOT NULL,
    department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    employee_code TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    department TEXT,
    department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
    designation TEXT,
    role TEXT NOT NULL DEFAULT 'employee',
    manager_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
    shift_id TEXT REFERENCES shifts(id) ON DELETE SET NULL,
    shift_start TEXT NOT NULL DEFAULT '09:30',
    shift_end TEXT NOT NULL DEFAULT '18:30',
    grace_period_mins INTEGER NOT NULL DEFAULT 15,
    is_attendance_exempt INTEGER NOT NULL DEFAULT 0,
    password_hash TEXT NOT NULL,
    must_change_password INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    joined_on DATE NOT NULL DEFAULT CURRENT_DATE,
    exited_on DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, email)
  )`,
  `CREATE TABLE IF NOT EXISTS company_role_permissions (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    can_approve_leave INTEGER NOT NULL DEFAULT 1,
    can_forward_leave_to_hr INTEGER NOT NULL DEFAULT 1,
    can_view_dept_reports INTEGER NOT NULL DEFAULT 1,
    can_manage_employees INTEGER NOT NULL DEFAULT 0,
    can_manage_payroll INTEGER NOT NULL DEFAULT 0,
    can_register_biometric INTEGER NOT NULL DEFAULT 0,
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, employee_id)
  )`,
  `CREATE TABLE IF NOT EXISTS biometric_devices (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    serial_number TEXT NOT NULL UNIQUE,
    device_name TEXT NOT NULL,
    manufacturer TEXT NOT NULL DEFAULT 'Generic',
    protocol TEXT NOT NULL DEFAULT 'http_webhook',
    location_label TEXT,
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    auth_status TEXT NOT NULL DEFAULT 'authorized',
    sync_status TEXT NOT NULL DEFAULT 'online',
    is_active INTEGER NOT NULL DEFAULT 1,
    last_heartbeat_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS employee_device_mappings (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    device_id TEXT REFERENCES biometric_devices(id) ON DELETE CASCADE,
    device_user_id TEXT NOT NULL,
    effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    effective_to TIMESTAMPTZ,
    assigned_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS raw_biometric_punches (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    device_id TEXT NOT NULL REFERENCES biometric_devices(id) ON DELETE RESTRICT,
    device_user_id TEXT NOT NULL,
    employee_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
    captured_at TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    verify_mode TEXT NOT NULL DEFAULT 'unknown',
    hardware_status_code SMALLINT,
    is_ignored_debounce INTEGER NOT NULL DEFAULT 0,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (device_id, device_user_id, captured_at)
  )`,
  `CREATE TABLE IF NOT EXISTS attendance_daily (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    shift_id TEXT REFERENCES shifts(id) ON DELETE SET NULL,
    shift_date DATE NOT NULL,
    check_in_at TIMESTAMPTZ,
    check_out_at TIMESTAMPTZ,
    check_in_time_ist TEXT,
    check_out_time_ist TEXT,
    check_in_source TEXT,
    check_out_source TEXT,
    check_in_verify_mode TEXT,
    gross_work_mins INTEGER NOT NULL DEFAULT 0,
    total_break_mins INTEGER NOT NULL DEFAULT 0,
    net_work_mins INTEGER NOT NULL DEFAULT 0,
    late_by_mins INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'absent',
    is_regularized INTEGER NOT NULL DEFAULT 0,
    regularized_by TEXT,
    regularization_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (employee_id, shift_date)
  )`,
  `CREATE TABLE IF NOT EXISTS attendance_breaks (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    attendance_daily_id TEXT NOT NULL REFERENCES attendance_daily(id) ON DELETE CASCADE,
    break_start_at TIMESTAMPTZ NOT NULL,
    break_end_at TIMESTAMPTZ,
    duration_mins INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'web_crm',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS attendance_regularizations (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    attendance_daily_id TEXT NOT NULL REFERENCES attendance_daily(id) ON DELETE CASCADE,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    requested_check_in TIMESTAMPTZ,
    requested_check_out TIMESTAMPTZ,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    reviewed_by TEXT,
    reviewed_at TIMESTAMPTZ,
    reviewer_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS leave_types (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    annual_quota NUMERIC(5,2) NOT NULL DEFAULT 0,
    is_paid INTEGER NOT NULL DEFAULT 1,
    UNIQUE (tenant_id, code)
  )`,
  `CREATE TABLE IF NOT EXISTS leave_balances (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    leave_type_id TEXT NOT NULL REFERENCES leave_types(id) ON DELETE RESTRICT,
    year SMALLINT NOT NULL,
    allocated_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    used_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    UNIQUE (employee_id, leave_type_id, year)
  )`,
  `CREATE TABLE IF NOT EXISTS leave_requests (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    leave_type_id TEXT NOT NULL REFERENCES leave_types(id) ON DELETE RESTRICT,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    total_days NUMERIC(4,1) NOT NULL,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    forwarded_to_hr INTEGER NOT NULL DEFAULT 0,
    manager_note TEXT,
    conflict_flagged INTEGER NOT NULL DEFAULT 0,
    reviewed_by TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS work_reports (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    attendance_daily_id TEXT UNIQUE REFERENCES attendance_daily(id) ON DELETE SET NULL,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    shift_date DATE NOT NULL,
    summary TEXT,
    tasks JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'draft',
    submitted_at TIMESTAMPTZ,
    reviewed_by TEXT,
    reviewed_at TIMESTAMPTZ,
    manager_comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (employee_id, shift_date)
  )`,
  `CREATE TABLE IF NOT EXISTS company_holidays (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    holiday_date DATE NOT NULL,
    name TEXT NOT NULL,
    is_optional INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, holiday_date)
  )`,
  `CREATE TABLE IF NOT EXISTS payroll_profiles (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    employee_id TEXT NOT NULL UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
    pay_type TEXT NOT NULL DEFAULT 'full_time',
    monthly_ctc NUMERIC(12,2) NOT NULL DEFAULT 25000,
    monthly_stipend NUMERIC(12,2) NOT NULL DEFAULT 7000,
    basic_pct NUMERIC(5,2) NOT NULL DEFAULT 50,
    hra_pct NUMERIC(5,2) NOT NULL DEFAULT 50,
    medical_travel NUMERIC(10,2) NOT NULL DEFAULT 1750,
    pf_pct NUMERIC(5,2) NOT NULL DEFAULT 12,
    enable_pf INTEGER NOT NULL DEFAULT 1,
    enable_esi INTEGER NOT NULL DEFAULT 1,
    employee_lwf NUMERIC(10,2) NOT NULL DEFAULT 20,
    employer_lwf NUMERIC(10,2) NOT NULL DEFAULT 40,
    professional_tax NUMERIC(10,2) NOT NULL DEFAULT 208,
    working_hours_per_day NUMERIC(4,2) NOT NULL DEFAULT 8,
    default_ot_rate NUMERIC(10,2) NOT NULL DEFAULT 0,
    base_monthly_salary NUMERIC(12,2) NOT NULL DEFAULT 0,
    hra NUMERIC(12,2) NOT NULL DEFAULT 0,
    allowances NUMERIC(12,2) NOT NULL DEFAULT 0,
    fixed_deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
    bank_account_last4 TEXT,
    currency TEXT NOT NULL DEFAULT 'INR',
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS payroll_runs (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    month_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'finalized',
    total_employees INTEGER NOT NULL DEFAULT 0,
    total_gross NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_deductions NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_net NUMERIC(14,2) NOT NULL DEFAULT 0,
    generated_by TEXT,
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, month_key)
  )`,
  `CREATE TABLE IF NOT EXISTS payslips (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    payroll_run_id TEXT NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    month_key TEXT NOT NULL,
    pay_type TEXT NOT NULL DEFAULT 'full_time',
    prorata_enabled INTEGER NOT NULL DEFAULT 0,
    calendar_days INTEGER NOT NULL DEFAULT 30,
    working_days INTEGER NOT NULL DEFAULT 30,
    paid_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    paid_sundays INTEGER NOT NULL DEFAULT 0,
    present_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    half_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    paid_leave_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    lop_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    absent_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    monthly_ctc NUMERIC(12,2) NOT NULL DEFAULT 0,
    basic_da NUMERIC(12,2) NOT NULL DEFAULT 0,
    hra NUMERIC(12,2) NOT NULL DEFAULT 0,
    medical_travel NUMERIC(12,2) NOT NULL DEFAULT 0,
    special_allowance NUMERIC(12,2) NOT NULL DEFAULT 0,
    gross_salary NUMERIC(12,2) NOT NULL DEFAULT 0,
    emp_pf NUMERIC(12,2) NOT NULL DEFAULT 0,
    emp_esi NUMERIC(12,2) NOT NULL DEFAULT 0,
    emp_lwf NUMERIC(12,2) NOT NULL DEFAULT 0,
    professional_tax NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_comp_b NUMERIC(12,2) NOT NULL DEFAULT 0,
    employer_pf NUMERIC(12,2) NOT NULL DEFAULT 0,
    employer_esi NUMERIC(12,2) NOT NULL DEFAULT 0,
    employer_lwf NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_comp_c NUMERIC(12,2) NOT NULL DEFAULT 0,
    chargeable_late_mins INTEGER NOT NULL DEFAULT 0,
    late_deduction NUMERIC(12,2) NOT NULL DEFAULT 0,
    lop_deduction NUMERIC(12,2) NOT NULL DEFAULT 0,
    overtime_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
    overtime_pay NUMERIC(12,2) NOT NULL DEFAULT 0,
    bonus NUMERIC(12,2) NOT NULL DEFAULT 0,
    other_deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
    net_salary NUMERIC(12,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, employee_id, month_key)
  )`,
  `CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    ticket_number TEXT NOT NULL UNIQUE,
    created_by_employee_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
    category TEXT NOT NULL DEFAULT 'general',
    priority TEXT NOT NULL DEFAULT 'medium',
    subject TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    resolution_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    recipient_scope TEXT NOT NULL DEFAULT 'customer',
    recipient_id TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    tenant_id TEXT,
    actor_scope TEXT NOT NULL DEFAULT 'customer',
    actor_id TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    old_values JSONB,
    new_values JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
];

export const POSTGRES_TENANT_SCHEMA_SQL =
  "-- GoJobSync Biometric CRM — Auto-Generated Company PostgreSQL Schema (22 Tables)\n\n" +
  POSTGRES_TENANT_STATEMENTS.map((s) => `${s};`).join("\n\n") +
  "\n\n-- Ensure IST 12-hour readable columns exist on existing attendance_daily tables\n" +
  "ALTER TABLE IF EXISTS public.attendance_daily ADD COLUMN IF NOT EXISTS check_in_time_ist TEXT;\n" +
  "ALTER TABLE IF EXISTS public.attendance_daily ADD COLUMN IF NOT EXISTS check_out_time_ist TEXT;\n\n" +
  "-- Grant PostgREST API access & disable RLS on CRM tables for GoJobSync backend sync\n" +
  "GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;\n" +
  "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;\n" +
  TENANT_TABLE_NAMES.map((t) => `ALTER TABLE IF EXISTS public."${t}" DISABLE ROW LEVEL SECURITY;`).join("\n") +
  "\n\n-- Refresh Supabase PostgREST schema cache immediately\n" +
  "NOTIFY pgrst, 'reload schema';\n";

export const SQLITE_TENANT_STATEMENTS: string[] = POSTGRES_TENANT_STATEMENTS.map((stmt) =>
  stmt
    .replace(/TIMESTAMPTZ NOT NULL DEFAULT NOW\(\)/g, "TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))")
    .replace(/TIMESTAMPTZ/g, "TEXT")
    .replace(/DATE NOT NULL DEFAULT CURRENT_DATE/g, "TEXT NOT NULL DEFAULT (date('now'))")
    .replace(/\bDATE\b/g, "TEXT")
    .replace(/JSONB NOT NULL DEFAULT '\{\}'::jsonb/g, "TEXT NOT NULL DEFAULT '{}'")
    .replace(/JSONB NOT NULL DEFAULT '\[\]'::jsonb/g, "TEXT NOT NULL DEFAULT '[]'")
    .replace(/\bJSONB\b/g, "TEXT")
    .replace(/NUMERIC\([0-9,]+\)/g, "REAL")
    .replace(/\bSMALLINT\b/g, "INTEGER")
);

export interface SchemaProvisionResult {
  provisioned: boolean;
  mode: "live_auto_created" | "manual_sql_ready" | "failed";
  tablesCreated: number;
  totalTables: number;
  message: string;
  sqlScript?: string;
}

/**
 * Automatically creates all 22 GoJobSync CRM tables in the company's database over HTTPS
 * for Cloudflare D1, Neon Serverless PostgreSQL, Turso/libSQL, and HTTP SQL Bridges.
 * For TCP-only PostgreSQL hosts (Supabase/AWS RDS/Cloud SQL/Azure) running on Cloudflare Workers,
 * returns the exact 22-table idempotent SQL script ready for 1-click run in their SQL Editor.
 */
export async function autoProvisionCompanyDatabase(
  creds: CompanyOwnedDbCredentials
): Promise<SchemaProvisionResult> {
  const totalTables = TENANT_TABLE_NAMES.length;

  // 1. Cloudflare D1 (Live HTTPS auto-creation)
  if (creds.engine === "cloudflare_d1" && creds.accountId && creds.databaseId && creds.apiToken) {
    try {
      const url = `https://api.cloudflare.com/client/v4/accounts/${creds.accountId}/d1/database/${creds.databaseId}/query`;
      let executed = 0;
      for (const sql of SQLITE_TENANT_STATEMENTS) {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${creds.apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ sql }),
          cache: "no-store",
        });
        const data = (await res.json()) as { success?: boolean; errors?: { message: string }[] };
        if (!res.ok || !data.success) {
          return {
            provisioned: false,
            mode: "failed",
            tablesCreated: executed,
            totalTables,
            message: `D1 schema bootstrap stopped at table ${executed + 1}: ${data.errors?.[0]?.message || res.status}`,
          };
        }
        executed += 1;
      }
      return {
        provisioned: true,
        mode: "live_auto_created",
        tablesCreated: executed,
        totalTables,
        message: `Auto-created all ${executed} CRM tables in company Cloudflare D1 database.`,
      };
    } catch (err) {
      return {
        provisioned: false,
        mode: "failed",
        tablesCreated: 0,
        totalTables,
        message: err instanceof Error ? err.message : "Failed to auto-create D1 tables.",
      };
    }
  }

  // 2. Neon Serverless PostgreSQL (Live HTTPS SQL auto-creation!)
  if (creds.cloudProvider === "neon" && creds.connectionUri) {
    try {
      const parsed = new URL(creds.connectionUri);
      const neonSqlUrl = `https://${parsed.hostname}/sql`;
      let executed = 0;
      for (const query of POSTGRES_TENANT_STATEMENTS) {
        const res = await fetch(neonSqlUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Neon-Connection-String": creds.connectionUri,
          },
          body: JSON.stringify({ query, params: [] }),
          cache: "no-store",
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => `HTTP ${res.status}`);
          return {
            provisioned: false,
            mode: "failed",
            tablesCreated: executed,
            totalTables,
            message: `Neon table bootstrap failed at table ${executed + 1}: ${errText.slice(0, 140)}`,
            sqlScript: POSTGRES_TENANT_SCHEMA_SQL,
          };
        }
        executed += 1;
      }
      return {
        provisioned: true,
        mode: "live_auto_created",
        tablesCreated: executed,
        totalTables,
        message: `Auto-created all ${executed} PostgreSQL CRM tables in Neon database!`,
      };
    } catch (err) {
      return {
        provisioned: false,
        mode: "failed",
        tablesCreated: 0,
        totalTables,
        message: err instanceof Error ? err.message : "Failed to auto-create Neon tables.",
        sqlScript: POSTGRES_TENANT_SCHEMA_SQL,
      };
    }
  }

  // 3. Turso / libSQL Cloud (Live HTTP pipeline auto-creation)
  if ((creds.engine === "turso_libsql" || creds.cloudProvider === "turso_libsql") && creds.apiToken) {
    const rawUrl = (creds.endpointUrl || creds.connectionUri || "").trim();
    if (rawUrl) {
      try {
        const httpUrl = rawUrl.replace(/^libsql:\/\//i, "https://").replace(/\/+$/, "");
        const requests = [
          ...SQLITE_TENANT_STATEMENTS.map((sql) => ({ type: "execute", stmt: { sql } })),
          { type: "close" },
        ];
        const res = await fetch(`${httpUrl}/v2/pipeline`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${creds.apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ requests }),
          cache: "no-store",
        });
        if (!res.ok) {
          return {
            provisioned: false,
            mode: "failed",
            tablesCreated: 0,
            totalTables,
            message: `Turso schema bootstrap failed (HTTP ${res.status}).`,
          };
        }
        return {
          provisioned: true,
          mode: "live_auto_created",
          tablesCreated: totalTables,
          totalTables,
          message: `Auto-created all ${totalTables} CRM tables in company Turso database!`,
        };
      } catch (err) {
        return {
          provisioned: false,
          mode: "failed",
          tablesCreated: 0,
          totalTables,
          message: err instanceof Error ? err.message : "Failed to auto-create Turso tables.",
        };
      }
    }
  }

  // 4. Custom HTTPS SQL Bridge (Live HTTPS auto-creation)
  if (creds.endpointUrl && creds.endpointUrl.startsWith("https://")) {
    try {
      const statements =
        creds.engine === "postgres_http" ? POSTGRES_TENANT_STATEMENTS : SQLITE_TENANT_STATEMENTS;
      let executed = 0;
      for (const sql of statements) {
        const res = await fetch(creds.endpointUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(creds.apiToken ? { Authorization: `Bearer ${creds.apiToken}` } : {}),
          },
          body: JSON.stringify({ sql, params: [] }),
          cache: "no-store",
        });
        if (!res.ok) {
          return {
            provisioned: false,
            mode: "failed",
            tablesCreated: executed,
            totalTables,
            message: `HTTPS SQL Bridge schema bootstrap failed at table ${executed + 1} (HTTP ${res.status}).`,
            sqlScript: POSTGRES_TENANT_SCHEMA_SQL,
          };
        }
        executed += 1;
      }
      return {
        provisioned: true,
        mode: "live_auto_created",
        tablesCreated: executed,
        totalTables,
        message: `Auto-created all ${executed} CRM tables via HTTPS SQL Bridge!`,
      };
    } catch (err) {
      return {
        provisioned: false,
        mode: "failed",
        tablesCreated: 0,
        totalTables,
        message: err instanceof Error ? err.message : "HTTPS SQL Bridge schema creation failed.",
        sqlScript: POSTGRES_TENANT_SCHEMA_SQL,
      };
    }
  }

  // 4b. Supabase Management API (if sbp_ Personal Access Token + Project URL provided -> 100% live auto-create!)
  if (
    creds.cloudProvider === "supabase" &&
    creds.projectUrl &&
    creds.apiToken?.trim().startsWith("sbp_")
  ) {
    try {
      const host = new URL(creds.projectUrl).hostname;
      const projectRef = host.split(".")[0];
      const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${creds.apiToken.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: POSTGRES_TENANT_SCHEMA_SQL }),
        cache: "no-store",
      });
      if (res.ok) {
        return {
          provisioned: true,
          mode: "live_auto_created",
          tablesCreated: totalTables,
          totalTables,
          message: `Auto-created all ${totalTables} PostgreSQL CRM tables in Supabase project (${projectRef})!`,
        };
      }
      const errText = await res.text().catch(() => `HTTP ${res.status}`);
      return {
        provisioned: false,
        mode: "manual_sql_ready",
        tablesCreated: 0,
        totalTables,
        message: `Supabase Management API returned ${res.status} (${errText.slice(0, 100)}). Use the 1-click SQL script below in Supabase SQL Editor.`,
        sqlScript: POSTGRES_TENANT_SCHEMA_SQL,
      };
    } catch {
      // fall through to manual_sql_ready
    }
  }

  // 5. TCP-only PostgreSQL (Supabase without SQL RPC, AWS RDS, GCP Cloud SQL, Azure, Railway, Render, DigitalOcean, Aiven, CockroachDB)
  // Cloudflare Workers edge runtime cannot open raw TCP port 5432 directly without Hyperdrive/SQL bridge,
  // so we return the complete idempotent 22-table PostgreSQL DDL script for 1-click copy into Supabase / pgAdmin SQL Editor.
  return {
    provisioned: false,
    mode: "manual_sql_ready",
    tablesCreated: 0,
    totalTables,
    message:
      "Connection validated! Because this PostgreSQL provider uses TCP port 5432 (not HTTPS SQL), copy & run the 22-table SQL script below in your Supabase / PostgreSQL SQL Editor (or attach an HTTPS SQL Bridge URL for zero-click auto-creation).",
    sqlScript: POSTGRES_TENANT_SCHEMA_SQL,
  };
}

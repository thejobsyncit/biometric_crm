-- Cloudflare D1 Migration: 0002_multitenant_saas.sql
-- Transforms single-tenant Biometric CRM into a Two-Application Multi-Tenant SaaS Platform.

PRAGMA foreign_keys = ON;

-- ============================================================
-- 1. PROVIDER USERS (Software 2: Provider Admin Portal)
-- ============================================================
CREATE TABLE IF NOT EXISTS provider_users (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  staff_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL
    CHECK (role IN ('platform_admin', 'project_manager', 'support_engineer', 'device_manager')),
  password_hash TEXT NOT NULL,
  permissions_json TEXT NOT NULL DEFAULT '{}',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_by TEXT REFERENCES provider_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ============================================================
-- 2. COMPANIES / TENANTS
-- ============================================================
CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  industry TEXT,
  contact_email TEXT NOT NULL,
  contact_phone TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('onboarding', 'active', 'inactive', 'suspended')),
  subscription_plan TEXT NOT NULL DEFAULT 'growth'
    CHECK (subscription_plan IN ('starter', 'growth', 'enterprise')),
  subscription_status TEXT NOT NULL DEFAULT 'active'
    CHECK (subscription_status IN ('trial', 'active', 'past_due', 'expired', 'cancelled')),
  subscription_valid_until TEXT NOT NULL DEFAULT '2027-12-31',
  max_employees INTEGER NOT NULL DEFAULT 250,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  working_days TEXT NOT NULL DEFAULT 'Mon,Tue,Wed,Thu,Fri,Sat',
  default_grace_mins INTEGER NOT NULL DEFAULT 15,
  created_by_provider_id TEXT REFERENCES provider_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Bootstrap default tenant so existing rows stay valid on ALTER TABLE
INSERT OR IGNORE INTO companies (
  id, tenant_code, name, industry, contact_email, status, subscription_plan, subscription_status, subscription_valid_until
) VALUES (
  'ten-0001', 'TEN-0001', 'Apex Manufacturing Pvt Ltd', 'Industrial Manufacturing', 'admin@apexmfg.in', 'active', 'enterprise', 'active', '2027-12-31'
);

-- ============================================================
-- 3. DEPARTMENTS, DESIGNATIONS & GRANULAR ROLE PERMISSIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  manager_id TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_dept_tenant_name ON departments(tenant_id, name);
CREATE UNIQUE INDEX IF NOT EXISTS uq_dept_tenant_code ON departments(tenant_id, code);

CREATE TABLE IF NOT EXISTS designations (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_desig_tenant_title ON designations(tenant_id, title);

CREATE TABLE IF NOT EXISTS company_role_permissions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  can_approve_leave INTEGER NOT NULL DEFAULT 1 CHECK (can_approve_leave IN (0, 1)),
  can_forward_leave_to_hr INTEGER NOT NULL DEFAULT 1 CHECK (can_forward_leave_to_hr IN (0, 1)),
  can_view_dept_reports INTEGER NOT NULL DEFAULT 1 CHECK (can_view_dept_reports IN (0, 1)),
  can_manage_employees INTEGER NOT NULL DEFAULT 0 CHECK (can_manage_employees IN (0, 1)),
  can_manage_payroll INTEGER NOT NULL DEFAULT 0 CHECK (can_manage_payroll IN (0, 1)),
  can_register_biometric INTEGER NOT NULL DEFAULT 0 CHECK (can_register_biometric IN (0, 1)),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_role_perm_tenant_emp ON company_role_permissions(tenant_id, employee_id);

-- ============================================================
-- 4. ADD TENANT SCOPING TO EXISTING CUSTOMER TABLES
-- ============================================================
ALTER TABLE shifts ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'ten-0001';
ALTER TABLE employees ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'ten-0001';
ALTER TABLE employees ADD COLUMN department_id TEXT;
ALTER TABLE employees ADD COLUMN designation_id TEXT;
ALTER TABLE biometric_devices ADD COLUMN tenant_id TEXT;
ALTER TABLE biometric_devices ADD COLUMN auth_status TEXT NOT NULL DEFAULT 'authorized';
ALTER TABLE biometric_devices ADD COLUMN manufacturer TEXT NOT NULL DEFAULT 'generic';
ALTER TABLE biometric_devices ADD COLUMN device_token_hash TEXT;
ALTER TABLE biometric_devices ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'synced';
ALTER TABLE biometric_devices ADD COLUMN last_error TEXT;
ALTER TABLE biometric_devices ADD COLUMN installed_at TEXT;
ALTER TABLE biometric_devices ADD COLUMN assigned_at TEXT;
ALTER TABLE employee_device_mappings ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'ten-0001';
ALTER TABLE raw_biometric_punches ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'ten-0001';
ALTER TABLE attendance_daily ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'ten-0001';
ALTER TABLE attendance_regularizations ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'ten-0001';
ALTER TABLE leave_types ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'ten-0001';
ALTER TABLE leave_balances ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'ten-0001';
ALTER TABLE leave_requests ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'ten-0001';
ALTER TABLE leave_requests ADD COLUMN forwarded_to_hr INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leave_requests ADD COLUMN manager_note TEXT;
ALTER TABLE leave_requests ADD COLUMN hr_reviewed_by TEXT;
ALTER TABLE leave_requests ADD COLUMN hr_reviewed_at TEXT;
ALTER TABLE audit_logs ADD COLUMN tenant_id TEXT;
ALTER TABLE audit_logs ADD COLUMN actor_scope TEXT NOT NULL DEFAULT 'customer';

CREATE INDEX IF NOT EXISTS idx_employees_tenant ON employees(tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_employees_tenant_dept ON employees(tenant_id, department_id);
CREATE INDEX IF NOT EXISTS idx_attendance_tenant_date ON attendance_daily(tenant_id, shift_date);
CREATE INDEX IF NOT EXISTS idx_leaves_tenant_status ON leave_requests(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_devices_tenant ON biometric_devices(tenant_id, auth_status);
CREATE INDEX IF NOT EXISTS idx_raw_punches_tenant ON raw_biometric_punches(tenant_id, captured_at);
CREATE INDEX IF NOT EXISTS idx_audit_tenant ON audit_logs(tenant_id, created_at);

-- ============================================================
-- 5. BIOMETRIC ENROLLMENTS & DEVICE SYNC LOGS
-- ============================================================
CREATE TABLE IF NOT EXISTS biometric_enrollments (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES biometric_devices(id) ON DELETE RESTRICT,
  device_user_id TEXT NOT NULL,
  verify_mode TEXT NOT NULL DEFAULT 'fingerprint'
    CHECK (verify_mode IN ('rfid', 'fingerprint', 'face', 'palm', 'pin')),
  enrollment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (enrollment_status IN ('pending', 'in_progress', 'enrolled', 'failed', 'revoked')),
  external_template_ref TEXT,
  initiated_by TEXT REFERENCES employees(id) ON DELETE SET NULL,
  completed_at TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_enrollments_tenant ON biometric_enrollments(tenant_id, enrollment_status);

CREATE TABLE IF NOT EXISTS device_sync_logs (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  device_id TEXT NOT NULL REFERENCES biometric_devices(id) ON DELETE CASCADE,
  tenant_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'warning', 'error')),
  records_processed INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_device_sync_device ON device_sync_logs(device_id, created_at);

-- ============================================================
-- 6. PAYROLL PROFILES, RUNS & PAYSLIPS
-- ============================================================
CREATE TABLE IF NOT EXISTS payroll_profiles (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
  base_monthly_salary REAL NOT NULL DEFAULT 0,
  hra REAL NOT NULL DEFAULT 0,
  allowances REAL NOT NULL DEFAULT 0,
  fixed_deductions REAL NOT NULL DEFAULT 0,
  bank_account_last4 TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_payroll_profiles_tenant ON payroll_profiles(tenant_id);

CREATE TABLE IF NOT EXISTS payroll_runs (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  month_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalized', 'paid')),
  total_employees INTEGER NOT NULL DEFAULT 0,
  total_gross REAL NOT NULL DEFAULT 0,
  total_deductions REAL NOT NULL DEFAULT 0,
  total_net REAL NOT NULL DEFAULT 0,
  generated_by TEXT,
  generated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payroll_run_tenant_month ON payroll_runs(tenant_id, month_key);

CREATE TABLE IF NOT EXISTS payslips (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  payroll_run_id TEXT NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  month_key TEXT NOT NULL,
  working_days INTEGER NOT NULL DEFAULT 26,
  present_days REAL NOT NULL DEFAULT 0,
  half_days REAL NOT NULL DEFAULT 0,
  paid_leave_days REAL NOT NULL DEFAULT 0,
  lop_days REAL NOT NULL DEFAULT 0,
  gross_salary REAL NOT NULL DEFAULT 0,
  lop_deduction REAL NOT NULL DEFAULT 0,
  other_deductions REAL NOT NULL DEFAULT 0,
  net_salary REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payslip_emp_month ON payslips(tenant_id, employee_id, month_key);

-- ============================================================
-- 7. SUPPORT TICKETS, LOGIN ACTIVITY, INCIDENTS & PLATFORM SETTINGS
-- ============================================================
CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  ticket_number TEXT NOT NULL UNIQUE,
  tenant_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  created_by_employee_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
  created_by_provider_id TEXT REFERENCES provider_users(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'general'
    CHECK (category IN ('attendance', 'device', 'payroll', 'onboarding', 'technical', 'billing', 'general')),
  priority TEXT NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'pending', 'resolved', 'closed')),
  assigned_to_provider_id TEXT REFERENCES provider_users(id) ON DELETE SET NULL,
  resolution_note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_tickets_tenant ON support_tickets(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_tickets_assigned ON support_tickets(assigned_to_provider_id, status);

CREATE TABLE IF NOT EXISTS login_activity_logs (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  actor_scope TEXT NOT NULL CHECK (actor_scope IN ('customer', 'provider')),
  actor_id TEXT,
  actor_role TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('login', 'logout', 'failed_login')),
  ip_address TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_login_activity_tenant ON login_activity_logs(tenant_id, created_at);

CREATE TABLE IF NOT EXISTS platform_incidents (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  title TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical')),
  component TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved')),
  reported_by TEXT REFERENCES provider_users(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

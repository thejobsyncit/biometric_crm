-- Cloudflare D1 Migration: 0003_hybrid_db_and_usage.sql
-- Adds Hybrid Database Management (Company-Owned vs SaaS-Managed),
-- Centralized Minimal Employee Usage Registry, Sync Queue, and Capacity Requests.

PRAGMA foreign_keys = ON;

-- ============================================================
-- 1. COMPANY DATABASE CONFIGURATIONS (Encrypted Credentials)
-- ============================================================
CREATE TABLE IF NOT EXISTS company_db_configs (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL UNIQUE REFERENCES companies(id) ON DELETE CASCADE,
  db_mode TEXT NOT NULL DEFAULT 'saas_managed'
    CHECK (db_mode IN ('saas_managed', 'company_owned')),
  provider_engine TEXT NOT NULL DEFAULT 'cloudflare_d1'
    CHECK (provider_engine IN ('cloudflare_d1', 'http_sql_bridge', 'postgres_http', 'turso_libsql')),
  host_label TEXT,
  encrypted_credentials TEXT,
  connection_status TEXT NOT NULL DEFAULT 'connected'
    CHECK (connection_status IN ('connected', 'degraded', 'disconnected', 'migrating', 'pending_validation')),
  health_latency_ms INTEGER,
  storage_used_mb REAL NOT NULL DEFAULT 0,
  backup_status TEXT NOT NULL DEFAULT 'healthy'
    CHECK (backup_status IN ('healthy', 'scheduled', 'failed', 'customer_managed')),
  last_backup_at TEXT,
  last_health_check_at TEXT,
  last_error TEXT,
  migration_state TEXT NOT NULL DEFAULT 'idle'
    CHECK (migration_state IN ('idle', 'validating', 'migrating', 'completed', 'rolled_back')),
  updated_by_provider_id TEXT REFERENCES provider_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ============================================================
-- 2. CENTRALIZED MINIMAL EMPLOYEE USAGE REGISTRY (NO PII / NO TEMPLATES)
-- ============================================================
CREATE TABLE IF NOT EXISTS employee_usage_registry (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_ref TEXT NOT NULL,
  enrollment_status TEXT NOT NULL DEFAULT 'active'
    CHECK (enrollment_status IN ('active', 'inactive', 'archived', 'deleted')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  biometric_enrolled INTEGER NOT NULL DEFAULT 0 CHECK (biometric_enrolled IN (0, 1)),
  enrolled_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  sync_source TEXT NOT NULL DEFAULT 'reconciliation'
    CHECK (sync_source IN ('event', 'reconciliation'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_usage_tenant_emp_ref
  ON employee_usage_registry(tenant_id, employee_ref);

CREATE INDEX IF NOT EXISTS idx_usage_tenant_status
  ON employee_usage_registry(tenant_id, enrollment_status, biometric_enrolled);

-- ============================================================
-- 3. USAGE SYNC QUEUE (Idempotent Event Outbox & Failure Recovery)
-- ============================================================
CREATE TABLE IF NOT EXISTS usage_sync_queue (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  idempotency_key TEXT NOT NULL UNIQUE,
  tenant_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL
    CHECK (event_type IN (
      'employee_created',
      'employee_activated',
      'employee_deactivated',
      'employee_archived',
      'employee_deleted',
      'biometric_enrolled',
      'biometric_revoked'
    )),
  employee_ref TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'synced', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  synced_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_sync_queue_tenant_status
  ON usage_sync_queue(tenant_id, status);

-- ============================================================
-- 4. EMPLOYEE CAPACITY INCREASE REQUESTS
-- ============================================================
CREATE TABLE IF NOT EXISTS capacity_increase_requests (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  requested_by_employee_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
  current_limit INTEGER NOT NULL,
  requested_limit INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by_provider_id TEXT REFERENCES provider_users(id) ON DELETE SET NULL,
  reviewer_note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  reviewed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_capacity_req_tenant ON capacity_increase_requests(tenant_id, status);

-- ============================================================
-- 5. SEED DEFAULT DB CONFIGS FOR EXISTING COMPANIES
-- ============================================================
INSERT OR IGNORE INTO company_db_configs (id, tenant_id, db_mode, provider_engine, host_label, connection_status, health_latency_ms, storage_used_mb, backup_status, last_backup_at, last_health_check_at)
SELECT
  'dbcfg-' || id,
  id,
  CASE WHEN id = 'ten-0001' THEN 'company_owned' ELSE 'saas_managed' END,
  'cloudflare_d1',
  CASE WHEN id = 'ten-0001' THEN 'apex-dedicated-d1.internal' ELSE 'gojobsync-saas-d1-cluster' END,
  'connected',
  18,
  CASE WHEN id = 'ten-0001' THEN 14.2 ELSE 6.8 END,
  CASE WHEN id = 'ten-0001' THEN 'customer_managed' ELSE 'healthy' END,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM companies;

-- Backfill minimal usage registry for existing employees (opaque ref = 'ref_' || hex(id), NO PII)
INSERT OR IGNORE INTO employee_usage_registry (tenant_id, employee_ref, enrollment_status, is_active, biometric_enrolled, enrolled_at, last_synced_at, sync_source)
SELECT
  e.tenant_id,
  'ref_' || e.id,
  CASE WHEN e.is_active = 1 THEN 'active' ELSE 'inactive' END,
  e.is_active,
  CASE WHEN EXISTS (
    SELECT 1 FROM employee_device_mappings m
    WHERE m.employee_id = e.id AND m.tenant_id = e.tenant_id AND m.effective_to IS NULL
  ) OR EXISTS (
    SELECT 1 FROM biometric_enrollments be
    WHERE be.employee_id = e.id AND be.tenant_id = e.tenant_id AND be.enrollment_status = 'enrolled'
  ) THEN 1 ELSE 0 END,
  e.created_at,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  'reconciliation'
FROM employees e;

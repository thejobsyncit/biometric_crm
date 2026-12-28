-- Migration 0010: Scope leave_types.code uniqueness per tenant (tenant_id, code)
-- Previously 0001_init.sql had a global UNIQUE on code, blocking other companies from using CL/SL/EL/LOP.

CREATE TABLE leave_balances_bak AS SELECT * FROM leave_balances;
CREATE TABLE leave_requests_bak AS SELECT * FROM leave_requests;

DROP TABLE leave_requests;
DROP TABLE leave_balances;

CREATE TABLE leave_types_new (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL DEFAULT 'ten-0001',
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  annual_quota REAL NOT NULL DEFAULT 0,
  is_paid INTEGER NOT NULL DEFAULT 1 CHECK (is_paid IN (0, 1)),
  UNIQUE (tenant_id, code)
);

INSERT INTO leave_types_new (id, tenant_id, code, name, annual_quota, is_paid)
SELECT id, tenant_id, code, name, annual_quota, is_paid
FROM leave_types;

DROP TABLE leave_types;
ALTER TABLE leave_types_new RENAME TO leave_types;

CREATE INDEX IF NOT EXISTS idx_leave_types_tenant ON leave_types(tenant_id);

CREATE TABLE leave_balances (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  leave_type_id TEXT NOT NULL REFERENCES leave_types(id) ON DELETE RESTRICT,
  year INTEGER NOT NULL,
  allocated_days REAL NOT NULL DEFAULT 0,
  used_days REAL NOT NULL DEFAULT 0,
  tenant_id TEXT NOT NULL DEFAULT 'ten-0001'
);

INSERT INTO leave_balances (id, employee_id, leave_type_id, year, allocated_days, used_days, tenant_id)
SELECT id, employee_id, leave_type_id, year, allocated_days, used_days, tenant_id
FROM leave_balances_bak;

CREATE UNIQUE INDEX uq_leave_balance ON leave_balances(employee_id, leave_type_id, year);

CREATE TABLE leave_requests (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  leave_type_id TEXT NOT NULL REFERENCES leave_types(id) ON DELETE RESTRICT,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  total_days REAL NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled_by_punch')),
  conflict_flagged INTEGER NOT NULL DEFAULT 0 CHECK (conflict_flagged IN (0, 1)),
  reviewed_by TEXT REFERENCES employees(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  tenant_id TEXT NOT NULL DEFAULT 'ten-0001',
  forwarded_to_hr INTEGER NOT NULL DEFAULT 0,
  manager_note TEXT,
  hr_reviewed_by TEXT,
  hr_reviewed_at TEXT
);

INSERT INTO leave_requests (
  id, employee_id, leave_type_id, start_date, end_date, total_days, reason, status,
  conflict_flagged, reviewed_by, reviewed_at, created_at, tenant_id,
  forwarded_to_hr, manager_note, hr_reviewed_by, hr_reviewed_at
)
SELECT
  id, employee_id, leave_type_id, start_date, end_date, total_days, reason, status,
  conflict_flagged, reviewed_by, reviewed_at, created_at, tenant_id,
  forwarded_to_hr, manager_note, hr_reviewed_by, hr_reviewed_at
FROM leave_requests_bak;

DROP TABLE leave_requests_bak;
DROP TABLE leave_balances_bak;

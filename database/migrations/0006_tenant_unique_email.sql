-- Migration 0006: Scope employee email uniqueness per company (tenant_id, email)
-- Allows the same person / email to hold separate employee accounts across multiple companies.

PRAGMA defer_foreign_keys = ON;

DROP TABLE IF EXISTS employees_new;
CREATE TABLE employees_new (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  department TEXT,
  designation TEXT,
  role TEXT NOT NULL DEFAULT 'employee'
    CHECK (role IN ('super_admin', 'hr_admin', 'manager', 'employee')),
  manager_id TEXT REFERENCES employees_new(id) ON DELETE SET NULL,
  shift_id TEXT REFERENCES shifts(id) ON DELETE SET NULL,
  password_hash TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1 CHECK (must_change_password IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_by TEXT REFERENCES employees_new(id) ON DELETE RESTRICT,
  joined_on TEXT NOT NULL DEFAULT (date('now')),
  exited_on TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  tenant_id TEXT NOT NULL DEFAULT 'ten-0001',
  department_id TEXT,
  designation_id TEXT,
  shift_start TEXT NOT NULL DEFAULT '09:30',
  shift_end TEXT NOT NULL DEFAULT '18:30',
  grace_period_mins INTEGER NOT NULL DEFAULT 15,
  is_attendance_exempt INTEGER NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, email)
);

INSERT INTO employees_new (
  id, employee_code, full_name, email, phone, department, designation,
  role, manager_id, shift_id, password_hash, must_change_password, is_active,
  created_by, joined_on, exited_on, created_at, updated_at,
  tenant_id, department_id, designation_id,
  shift_start, shift_end, grace_period_mins, is_attendance_exempt
)
SELECT
  id, employee_code, full_name, email, phone, department, designation,
  role, manager_id, shift_id, password_hash, must_change_password, is_active,
  created_by, joined_on, exited_on, created_at, updated_at,
  tenant_id, department_id, designation_id,
  shift_start, shift_end, grace_period_mins, is_attendance_exempt
FROM employees;

DROP TABLE employees;
ALTER TABLE employees_new RENAME TO employees;

CREATE INDEX IF NOT EXISTS idx_employees_tenant_email ON employees (tenant_id, LOWER(email));

CREATE TRIGGER IF NOT EXISTS trg_enforce_admin_employee_creation
BEFORE INSERT ON employees
WHEN NEW.created_by IS NOT NULL
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM employees
      WHERE id = NEW.created_by
        AND is_active = 1
        AND role IN ('super_admin', 'hr_admin')
    )
    THEN RAISE(ABORT, 'Only active super_admin or hr_admin can create employees')
  END;
END;

PRAGMA defer_foreign_keys = OFF;

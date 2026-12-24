-- Cloudflare D1 (SQLite) Migration: 0001_init.sql
-- Biometric Attendance CRM — 13 tables, 7 enum constraints, partial indexes, admin trigger

PRAGMA foreign_keys = ON;

-- ============================================================
-- 1. SHIFTS & ADMIN-PROVISIONED EMPLOYEES
-- ============================================================
CREATE TABLE IF NOT EXISTS shifts (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  name TEXT NOT NULL UNIQUE,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  is_overnight INTEGER NOT NULL DEFAULT 0 CHECK (is_overnight IN (0, 1)),
  grace_period_mins INTEGER NOT NULL DEFAULT 15,
  full_day_mins INTEGER NOT NULL DEFAULT 480,
  half_day_mins INTEGER NOT NULL DEFAULT 240,
  break_policy TEXT NOT NULL DEFAULT 'optional'
    CHECK (break_policy IN ('disabled', 'optional', 'mandatory')),
  max_break_mins INTEGER NOT NULL DEFAULT 60,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  department TEXT,
  designation TEXT,
  role TEXT NOT NULL DEFAULT 'employee'
    CHECK (role IN ('super_admin', 'hr_admin', 'manager', 'employee')),
  manager_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
  shift_id TEXT REFERENCES shifts(id) ON DELETE SET NULL,
  password_hash TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1 CHECK (must_change_password IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_by TEXT REFERENCES employees(id) ON DELETE RESTRICT,
  joined_on TEXT NOT NULL DEFAULT (date('now')),
  exited_on TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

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

-- ============================================================
-- 2. BIOMETRIC HARDWARE & RAW PUNCH INGESTION
-- ============================================================
CREATE TABLE IF NOT EXISTS biometric_devices (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  serial_number TEXT NOT NULL UNIQUE,
  device_name TEXT NOT NULL,
  location_label TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  comm_key_hash TEXT,
  allowed_ip TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  last_heartbeat_at TEXT,
  registered_by TEXT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS employee_device_mappings (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  device_id TEXT REFERENCES biometric_devices(id) ON DELETE CASCADE,
  device_user_id TEXT NOT NULL,
  effective_from TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  effective_to TEXT,
  assigned_by TEXT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_device_slot
  ON employee_device_mappings(device_id, device_user_id)
  WHERE device_id IS NOT NULL AND effective_to IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_global_slot
  ON employee_device_mappings(device_user_id)
  WHERE device_id IS NULL AND effective_to IS NULL;

CREATE TABLE IF NOT EXISTS raw_biometric_punches (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  device_id TEXT NOT NULL REFERENCES biometric_devices(id) ON DELETE RESTRICT,
  device_user_id TEXT NOT NULL,
  employee_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
  captured_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  verify_mode TEXT NOT NULL DEFAULT 'unknown'
    CHECK (verify_mode IN ('rfid', 'fingerprint', 'face', 'palm', 'pin', 'web_crm', 'unknown')),
  hardware_status_code INTEGER,
  is_ignored_debounce INTEGER NOT NULL DEFAULT 0 CHECK (is_ignored_debounce IN (0, 1)),
  raw_payload TEXT NOT NULL DEFAULT '{}'
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_raw_punch
  ON raw_biometric_punches(device_id, device_user_id, captured_at);

CREATE INDEX IF NOT EXISTS idx_raw_punches_unmapped
  ON raw_biometric_punches(device_id, captured_at)
  WHERE employee_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_raw_punches_emp_time
  ON raw_biometric_punches(employee_id, captured_at);

-- ============================================================
-- 3. DAILY ATTENDANCE, OPTIONAL BREAKS & REGULARIZATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS attendance_daily (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  shift_id TEXT REFERENCES shifts(id) ON DELETE SET NULL,
  shift_date TEXT NOT NULL,
  check_in_at TEXT,
  check_out_at TEXT,
  check_in_source TEXT
    CHECK (check_in_source IS NULL OR check_in_source IN ('biometric', 'web_crm', 'manual_regularization')),
  check_out_source TEXT
    CHECK (check_out_source IS NULL OR check_out_source IN ('biometric', 'web_crm', 'manual_regularization')),
  check_in_verify_mode TEXT
    CHECK (check_in_verify_mode IS NULL OR check_in_verify_mode IN ('rfid', 'fingerprint', 'face', 'palm', 'pin', 'web_crm', 'unknown')),
  gross_work_mins INTEGER NOT NULL DEFAULT 0,
  total_break_mins INTEGER NOT NULL DEFAULT 0,
  net_work_mins INTEGER NOT NULL DEFAULT 0,
  late_by_mins INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'absent'
    CHECK (status IN ('present', 'half_day', 'absent', 'on_leave', 'incomplete_punch', 'leave_conflict', 'weekly_off', 'holiday')),
  is_regularized INTEGER NOT NULL DEFAULT 0 CHECK (is_regularized IN (0, 1)),
  regularized_by TEXT REFERENCES employees(id) ON DELETE SET NULL,
  regularization_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_emp_date
  ON attendance_daily(employee_id, shift_date);

CREATE TABLE IF NOT EXISTS attendance_breaks (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  attendance_daily_id TEXT NOT NULL REFERENCES attendance_daily(id) ON DELETE CASCADE,
  break_start_at TEXT NOT NULL,
  break_end_at TEXT,
  duration_mins INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'web_crm'
    CHECK (source IN ('biometric', 'web_crm', 'manual_regularization')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_breaks_daily
  ON attendance_breaks(attendance_daily_id);

CREATE TABLE IF NOT EXISTS attendance_regularizations (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  attendance_daily_id TEXT NOT NULL REFERENCES attendance_daily(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  requested_check_in TEXT,
  requested_check_out TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled_by_punch')),
  reviewed_by TEXT REFERENCES employees(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  reviewer_note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ============================================================
-- 4. LEAVE MANAGEMENT & WORK REPORTS
-- ============================================================
CREATE TABLE IF NOT EXISTS leave_types (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  annual_quota REAL NOT NULL DEFAULT 0,
  is_paid INTEGER NOT NULL DEFAULT 1 CHECK (is_paid IN (0, 1))
);

CREATE TABLE IF NOT EXISTS leave_balances (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  leave_type_id TEXT NOT NULL REFERENCES leave_types(id) ON DELETE RESTRICT,
  year INTEGER NOT NULL,
  allocated_days REAL NOT NULL DEFAULT 0,
  used_days REAL NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_leave_balance
  ON leave_balances(employee_id, leave_type_id, year);

CREATE TABLE IF NOT EXISTS leave_requests (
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
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_leave_emp_dates
  ON leave_requests(employee_id, start_date, end_date);

CREATE TABLE IF NOT EXISTS work_reports (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  attendance_daily_id TEXT UNIQUE REFERENCES attendance_daily(id) ON DELETE SET NULL,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  shift_date TEXT NOT NULL,
  summary TEXT,
  tasks TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'submitted', 'pending_after_checkout', 'reviewed')),
  submitted_at TEXT,
  reviewed_by TEXT REFERENCES employees(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  manager_comment TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_work_report_emp_date
  ON work_reports(employee_id, shift_date);

-- ============================================================
-- 5. AUDIT LOGS
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  actor_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  old_values TEXT,
  new_values TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_entity
  ON audit_logs(entity_type, entity_id, created_at);

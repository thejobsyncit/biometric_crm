-- Cloudflare D1 Migration: 0004_enterprise_features.sql
-- Adds Holiday Calendar, In-App Notifications, and Overtime Payroll columns.

PRAGMA foreign_keys = ON;

-- 1. Company Holiday Calendar
CREATE TABLE IF NOT EXISTS company_holidays (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  holiday_date TEXT NOT NULL,
  name TEXT NOT NULL,
  is_optional INTEGER NOT NULL DEFAULT 0 CHECK (is_optional IN (0, 1)),
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_holiday_tenant_date
  ON company_holidays(tenant_id, holiday_date);

-- 2. In-App Notifications (Customer CRM & Provider Portal)
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  recipient_scope TEXT NOT NULL CHECK (recipient_scope IN ('customer', 'provider')),
  recipient_id TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'success', 'warning', 'error')),
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
  ON notifications(recipient_scope, recipient_id, is_read, created_at);

-- 3. Overtime Payroll Columns
ALTER TABLE payroll_profiles ADD COLUMN overtime_hourly_rate REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN overtime_hours REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN overtime_pay REAL NOT NULL DEFAULT 0;

-- 4. Seed sample holidays & welcome notifications for TEN-0001 and TEN-0002
INSERT OR IGNORE INTO company_holidays (id, tenant_id, holiday_date, name, is_optional) VALUES
  ('hol-a-1', 'ten-0001', '2026-12-25', 'Christmas Day', 0),
  ('hol-a-2', 'ten-0001', '2027-01-01', 'New Year Day', 0),
  ('hol-a-3', 'ten-0001', '2027-01-14', 'Pongal', 0),
  ('hol-b-1', 'ten-0002', '2026-12-25', 'Christmas Day', 0);

INSERT OR IGNORE INTO notifications (id, tenant_id, recipient_scope, recipient_id, title, message, severity) VALUES
  ('ntf-1', 'ten-0001', 'customer', 'emp-0001', 'Monthly Payroll Ready', 'December 2026 attendance & overtime data is ready for payroll run.', 'info'),
  ('ntf-2', 'ten-0001', 'customer', 'emp-0014', 'Biometric Sync Active', 'Your morning biometric punch on ZKT-MG-0001 was synced successfully.', 'success'),
  ('ntf-3', NULL, 'provider', 'prv-0001', 'Hybrid DB Monitoring Active', 'All subscribed company databases (Company-Owned & SaaS-Managed) are healthy.', 'success');

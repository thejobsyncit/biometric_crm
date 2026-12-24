-- Cloudflare D1 Seed: 0002_saas_seed.sql
-- Seeds 4 Provider Admin Portal users, 2 Companies (TEN-0001 & TEN-0002), departments, designations,
-- permissions, devices, payroll profiles, leave balances, attendance, and support tickets.

PRAGMA foreign_keys = ON;

-- 1. Provider Users (Software 2 — completely separate from Customer CRM employees)
INSERT OR IGNORE INTO provider_users (id, staff_code, full_name, email, role, password_hash, permissions_json, is_active) VALUES
  ('prv-0001', 'PRV-0001', 'Arvind Krishnan', 'platform@gojobsync.io', 'platform_admin', 'REPLACE_WITH_HASH', '{"all":true}', 1),
  ('prv-0002', 'PRV-0002', 'Divya Menon', 'pm@gojobsync.io', 'project_manager', 'REPLACE_WITH_HASH', '{"onboarding":true,"tickets":true,"devices_view":true}', 1),
  ('prv-0003', 'PRV-0003', 'Vikram Rao', 'support@gojobsync.io', 'support_engineer', 'REPLACE_WITH_HASH', '{"tickets":true,"health":true,"logs":true,"incidents":true}', 1),
  ('prv-0004', 'PRV-0004', 'Deepak Verma', 'devices@gojobsync.io', 'device_manager', 'REPLACE_WITH_HASH', '{"devices_manage":true,"authorize":true,"transfer":true}', 1);

-- 2. Companies (Tenants)
INSERT OR IGNORE INTO companies (id, tenant_code, name, industry, contact_email, contact_phone, status, subscription_plan, subscription_status, subscription_valid_until, max_employees, created_by_provider_id) VALUES
  ('ten-0001', 'TEN-0001', 'Apex Manufacturing Pvt Ltd', 'Industrial Manufacturing', 'admin@apexmfg.in', '+91-98400-11001', 'active', 'enterprise', 'active', '2027-12-31', 500, 'prv-0001'),
  ('ten-0002', 'TEN-0002', 'Nova Precision Logistics', 'Warehousing & Logistics', 'admin@novalogistics.in', '+91-98400-22002', 'active', 'growth', 'active', '2027-06-30', 150, 'prv-0001');

-- 3. Departments for Company A (TEN-0001) & Company B (TEN-0002)
INSERT OR IGNORE INTO departments (id, tenant_id, name, code, manager_id) VALUES
  ('dept-a-ops', 'ten-0001', 'Production & Operations', 'OPS', 'emp-0020'),
  ('dept-a-qa', 'ten-0001', 'Quality Assurance', 'QA', NULL),
  ('dept-a-hr', 'ten-0001', 'Human Resources', 'HR', 'emp-0001'),
  ('dept-b-wh', 'ten-0002', 'Warehouse Operations', 'WH', 'emp-b-mgr');

-- 4. Designations
INSERT OR IGNORE INTO designations (id, tenant_id, title, department_id) VALUES
  ('desig-a-1', 'ten-0001', 'Line Operator', 'dept-a-ops'),
  ('desig-a-2', 'ten-0001', 'Team Lead', 'dept-a-ops'),
  ('desig-a-3', 'ten-0001', 'HR Manager', 'dept-a-hr'),
  ('desig-a-4', 'ten-0001', 'QA Engineer', 'dept-a-qa'),
  ('desig-b-1', 'ten-0002', 'Warehouse Supervisor', 'dept-b-wh'),
  ('desig-b-2', 'ten-0002', 'Dispatch Associate', 'dept-b-wh');

-- 5. Assign existing Company A employees to departments & tenant
UPDATE employees SET tenant_id = 'ten-0001', department = 'Human Resources', department_id = 'dept-a-hr' WHERE id = 'emp-0001';
UPDATE employees SET tenant_id = 'ten-0001', department = 'Production & Operations', department_id = 'dept-a-ops', manager_id = 'emp-0020' WHERE id = 'emp-0014';
UPDATE employees SET tenant_id = 'ten-0001', department = 'Production & Operations', department_id = 'dept-a-ops', manager_id = 'emp-0020' WHERE id = 'emp-0019';
UPDATE employees SET tenant_id = 'ten-0001', department = 'Production & Operations', department_id = 'dept-a-ops' WHERE id = 'emp-0020';
UPDATE employees SET tenant_id = 'ten-0001', department = 'Administration' WHERE id = 'emp-0021';

-- 6. Company B (TEN-0002) Employees for Cross-Tenant Isolation Testing
INSERT OR IGNORE INTO employees (id, tenant_id, employee_code, full_name, email, department, department_id, designation, role, shift_id, password_hash, must_change_password, is_active, created_by, joined_on) VALUES
  ('emp-b-admin', 'ten-0002', 'NOV-0001', 'Sanjay Kulkarni', 'admin@novalogistics.in', 'Administration', NULL, 'Company Admin', 'super_admin', 'sh-general', 'REPLACE_WITH_HASH', 0, 1, NULL, '2026-01-10'),
  ('emp-b-hr', 'ten-0002', 'NOV-0002', 'Priya Iyer', 'hr@novalogistics.in', 'Human Resources', NULL, 'HR Lead', 'hr_admin', 'sh-general', 'REPLACE_WITH_HASH', 0, 1, 'emp-b-admin', '2026-01-12'),
  ('emp-b-mgr', 'ten-0002', 'NOV-0003', 'Manoj Nair', 'manager@novalogistics.in', 'Warehouse Operations', 'dept-b-wh', 'Warehouse Supervisor', 'manager', 'sh-general', 'REPLACE_WITH_HASH', 0, 1, 'emp-b-hr', '2026-01-15'),
  ('emp-b-emp', 'ten-0002', 'NOV-0004', 'Kiran Das', 'employee@novalogistics.in', 'Warehouse Operations', 'dept-b-wh', 'Dispatch Associate', 'employee', 'sh-general', 'REPLACE_WITH_HASH', 0, 1, 'emp-b-hr', '2026-02-01');

-- 7. Company Role Permissions for Department Managers
INSERT OR IGNORE INTO company_role_permissions (id, tenant_id, employee_id, can_approve_leave, can_forward_leave_to_hr, can_view_dept_reports, can_manage_employees, can_manage_payroll, can_register_biometric) VALUES
  ('perm-a-mgr', 'ten-0001', 'emp-0020', 1, 1, 1, 0, 0, 0),
  ('perm-b-mgr', 'ten-0002', 'emp-b-mgr', 1, 1, 1, 0, 0, 0);

-- 8. Assign Biometric Devices to Tenants
UPDATE biometric_devices SET tenant_id = 'ten-0001', auth_status = 'authorized', manufacturer = 'generic', sync_status = 'synced', last_heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = 'dev-gate-01';

INSERT OR IGNORE INTO biometric_devices (id, tenant_id, serial_number, device_name, location_label, timezone, is_active, auth_status, manufacturer, sync_status, last_heartbeat_at, registered_by) VALUES
  ('dev-nov-01', 'ten-0002', 'BIO-NOV-2001', 'Nova Warehouse Gate 1', 'Dock A', 'Asia/Kolkata', 1, 'authorized', 'generic', 'synced', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'emp-b-admin');

-- 9. Payroll Profiles (Company A & B)
INSERT OR IGNORE INTO payroll_profiles (id, tenant_id, employee_id, base_monthly_salary, hra, allowances, fixed_deductions, bank_account_last4) VALUES
  ('pay-a-1', 'ten-0001', 'emp-0014', 28000, 6000, 2000, 1800, '4821'),
  ('pay-a-2', 'ten-0001', 'emp-0019', 22000, 4500, 1500, 1200, '7719'),
  ('pay-a-3', 'ten-0001', 'emp-0020', 48000, 12000, 4000, 3200, '9032'),
  ('pay-b-1', 'ten-0002', 'emp-b-emp', 25000, 5000, 1500, 1500, '3310');

-- 10. Leave Balances (2026)
INSERT OR IGNORE INTO leave_balances (id, tenant_id, employee_id, leave_type_id, year, allocated_days, used_days) VALUES
  ('lb-a-14-cl', 'ten-0001', 'emp-0014', 'lt-cl', 2026, 12, 2),
  ('lb-a-14-sl', 'ten-0001', 'emp-0014', 'lt-sl', 2026, 8, 1),
  ('lb-a-14-el', 'ten-0001', 'emp-0014', 'lt-el', 2026, 15, 0),
  ('lb-a-19-cl', 'ten-0001', 'emp-0019', 'lt-cl', 2026, 12, 0),
  ('lb-b-emp-cl', 'ten-0002', 'emp-b-emp', 'lt-cl', 2026, 12, 1);

-- 11. Sample Attendance Rows
INSERT OR IGNORE INTO attendance_daily (id, tenant_id, employee_id, shift_id, shift_date, check_in_at, check_out_at, check_in_source, check_in_verify_mode, gross_work_mins, total_break_mins, net_work_mins, late_by_mins, status) VALUES
  ('att-a-14-today', 'ten-0001', 'emp-0014', 'sh-general', '2026-12-24', '2026-12-24T08:57:00Z', NULL, 'biometric', 'fingerprint', 240, 15, 225, 0, 'present'),
  ('att-a-19-today', 'ten-0001', 'emp-0019', 'sh-general', '2026-12-24', '2026-12-24T09:28:00Z', NULL, 'biometric', 'face', 210, 0, 210, 13, 'present'),
  ('att-b-emp-today', 'ten-0002', 'emp-b-emp', 'sh-general', '2026-12-24', '2026-12-24T09:05:00Z', NULL, 'biometric', 'rfid', 230, 0, 230, 0, 'present');

-- 12. Sample Support Tickets & Platform Settings
INSERT OR IGNORE INTO support_tickets (id, ticket_number, tenant_id, created_by_employee_id, category, priority, subject, description, status, assigned_to_provider_id) VALUES
  ('tkt-1001', 'TKT-1001', 'ten-0001', 'emp-0001', 'device', 'high', 'Shop Floor Terminal 2 Firmware Sync', 'Need authorization and heartbeat verification for newly installed gate reader.', 'in_progress', 'prv-0003'),
  ('tkt-1002', 'TKT-1002', 'ten-0002', 'emp-b-hr', 'onboarding', 'medium', 'Add 50 additional employee seats', 'Requesting plan limit check for Q1 hiring batch.', 'open', 'prv-0002');

INSERT OR IGNORE INTO platform_settings (key, value, updated_by) VALUES
  ('platform_name', 'GoJobSync Biometric SaaS', 'prv-0001'),
  ('backup_last_status', 'healthy', 'prv-0003'),
  ('backup_last_run_at', '2026-12-24T04:00:00Z', 'prv-0003'),
  ('device_heartbeat_timeout_mins', '15', 'prv-0004');

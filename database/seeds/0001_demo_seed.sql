-- Cloudflare D1 Seed: 0001_demo_seed.sql
-- Initial shifts, leave types, and demo accounts (replace password_hash with real bcrypt/scrypt hashes before production)

PRAGMA foreign_keys = ON;

-- 1. Shifts
INSERT OR IGNORE INTO shifts (id, name, start_time, end_time, is_overnight, grace_period_mins, full_day_mins, half_day_mins, break_policy, max_break_mins) VALUES
  ('sh-general', 'General Shift', '09:00', '18:00', 0, 15, 480, 240, 'optional', 60),
  ('sh-night', 'Night Production Shift', '22:00', '06:00', 1, 10, 480, 240, 'mandatory', 45);

-- 2. Leave Types
INSERT OR IGNORE INTO leave_types (id, code, name, annual_quota, is_paid) VALUES
  ('lt-cl', 'CL', 'Casual Leave', 12, 1),
  ('lt-sl', 'SL', 'Sick Leave', 8, 1),
  ('lt-el', 'EL', 'Earned Leave', 15, 1),
  ('lt-lop', 'LOP', 'Loss of Pay', 0, 0);

-- 3. Bootstrap Super Admin & HR Admin (created_by IS NULL for initial bootstrap)
INSERT OR IGNORE INTO employees (id, employee_code, full_name, email, department, designation, role, shift_id, password_hash, must_change_password, is_active, created_by, joined_on) VALUES
  ('emp-0021', 'EMP-0021', 'Demo Super Admin', 'admin@demo.local', 'Administration', 'Administrator', 'super_admin', 'sh-general', 'REPLACE_WITH_HASH', 0, 1, NULL, '2025-01-01'),
  ('emp-0001', 'EMP-0001', 'Ananya Nair', 'testhr@gmail.com', 'Human Resources', 'HR Manager', 'hr_admin', 'sh-general', 'REPLACE_WITH_HASH', 0, 1, 'emp-0021', '2025-01-01');

-- 4. Manager & Employees (created_by = HR Admin, passes trg_enforce_admin_employee_creation)
INSERT OR IGNORE INTO employees (id, employee_code, full_name, email, department, designation, role, manager_id, shift_id, password_hash, must_change_password, is_active, created_by, joined_on) VALUES
  ('emp-0020', 'EMP-0020', 'Demo Manager', 'manager@demo.local', 'Operations', 'Team Lead', 'manager', NULL, 'sh-general', 'REPLACE_WITH_HASH', 0, 1, 'emp-0001', '2025-01-15'),
  ('emp-0014', 'EMP-0014', 'Rohit Sharma', 'testemp@gmail.com', 'Production Line A', 'Line Operator', 'employee', 'emp-0020', 'sh-general', 'REPLACE_WITH_HASH', 0, 1, 'emp-0001', '2025-03-01'),
  ('emp-0019', 'EMP-0019', 'Karthik Rajan', 'karthik.r@plantcrm.in', 'Quality Assurance', 'QA Trainee', 'employee', 'emp-0020', 'sh-general', 'REPLACE_WITH_HASH', 1, 1, 'emp-0001', '2025-06-01');

-- 5. Sample Biometric Device & Mapping
INSERT OR IGNORE INTO biometric_devices (id, serial_number, device_name, location_label, timezone, is_active, registered_by) VALUES
  ('dev-gate-01', 'ZKT-MG-0001', 'Main Gate Terminal 01', 'Main Gate', 'Asia/Kolkata', 1, 'emp-0021');

INSERT OR IGNORE INTO employee_device_mappings (id, employee_id, device_id, device_user_id, assigned_by) VALUES
  ('map-101', 'emp-0001', NULL, '101', 'emp-0001'),
  ('map-114', 'emp-0014', NULL, '114', 'emp-0001');

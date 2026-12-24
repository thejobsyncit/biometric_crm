-- Cloudflare D1 Migration: 0005_gojobsync_payroll_engine.sql
-- Adds full GoJobSync CTC/Intern structure, Component A/B/C payslip breakdown, and shift/exempt defaults.

PRAGMA foreign_keys = ON;

-- 1. Employee Shift & Attendance-Exempt Defaults
ALTER TABLE employees ADD COLUMN shift_start TEXT NOT NULL DEFAULT '09:30';
ALTER TABLE employees ADD COLUMN shift_end TEXT NOT NULL DEFAULT '18:30';
ALTER TABLE employees ADD COLUMN grace_period_mins INTEGER NOT NULL DEFAULT 15;
ALTER TABLE employees ADD COLUMN is_attendance_exempt INTEGER NOT NULL DEFAULT 0;

UPDATE employees SET is_attendance_exempt = 1 WHERE role = 'super_admin';

-- 2. GoJobSync Payroll Profile Structure (Full-Time CTC vs Intern Stipend)
ALTER TABLE payroll_profiles ADD COLUMN pay_type TEXT NOT NULL DEFAULT 'full_time';
ALTER TABLE payroll_profiles ADD COLUMN monthly_ctc REAL NOT NULL DEFAULT 25000;
ALTER TABLE payroll_profiles ADD COLUMN monthly_stipend REAL NOT NULL DEFAULT 7000;
ALTER TABLE payroll_profiles ADD COLUMN basic_pct REAL NOT NULL DEFAULT 50;
ALTER TABLE payroll_profiles ADD COLUMN hra_pct REAL NOT NULL DEFAULT 50;
ALTER TABLE payroll_profiles ADD COLUMN medical_travel REAL NOT NULL DEFAULT 1750;
ALTER TABLE payroll_profiles ADD COLUMN pf_pct REAL NOT NULL DEFAULT 12;
ALTER TABLE payroll_profiles ADD COLUMN enable_pf INTEGER NOT NULL DEFAULT 1;
ALTER TABLE payroll_profiles ADD COLUMN enable_esi INTEGER NOT NULL DEFAULT 1;
ALTER TABLE payroll_profiles ADD COLUMN employee_lwf REAL NOT NULL DEFAULT 20;
ALTER TABLE payroll_profiles ADD COLUMN employer_lwf REAL NOT NULL DEFAULT 40;
ALTER TABLE payroll_profiles ADD COLUMN professional_tax REAL NOT NULL DEFAULT 208;
ALTER TABLE payroll_profiles ADD COLUMN working_hours_per_day REAL NOT NULL DEFAULT 8;
ALTER TABLE payroll_profiles ADD COLUMN default_ot_rate REAL NOT NULL DEFAULT 0;

-- Backfill existing profiles' monthly_ctc from base + hra + allowances where > 0
UPDATE payroll_profiles
SET monthly_ctc = CASE
  WHEN (base_monthly_salary + hra + allowances) > 0 THEN (base_monthly_salary + hra + allowances)
  ELSE 25000
END;

-- 3. Full Component A / B / C + Attendance/Permission/Late/OT Payslip Columns
ALTER TABLE payslips ADD COLUMN pay_type TEXT NOT NULL DEFAULT 'full_time';
ALTER TABLE payslips ADD COLUMN monthly_ctc REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN basic_da REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN hra REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN medical_travel REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN special_allowance REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN emp_pf REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN emp_esi REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN emp_lwf REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN professional_tax REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN total_comp_b REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN employer_pf REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN employer_esi REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN employer_lwf REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN total_comp_c REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN calendar_days INTEGER NOT NULL DEFAULT 30;
ALTER TABLE payslips ADD COLUMN paid_days REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN paid_sundays INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN absent_days REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN chargeable_late_mins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN late_deduction REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN bonus REAL NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN prorata_enabled INTEGER NOT NULL DEFAULT 0;

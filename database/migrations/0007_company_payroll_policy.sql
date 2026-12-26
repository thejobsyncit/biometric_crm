-- Migration 0007: Per-company customizable payroll & management policy settings (Company Super Admin only)

CREATE TABLE IF NOT EXISTS company_payroll_policies (
  tenant_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  payroll_mode TEXT NOT NULL DEFAULT 'standard' CHECK (payroll_mode IN ('standard', 'pro_rata')),
  paid_sundays_rule TEXT NOT NULL DEFAULT 'full_week' CHECK (paid_sundays_rule IN ('full_week', 'always', 'disabled')),
  default_shift_start TEXT NOT NULL DEFAULT '09:30',
  default_shift_end TEXT NOT NULL DEFAULT '18:30',
  working_hours_per_day REAL NOT NULL DEFAULT 8,
  monthly_permission_quota_mins INTEGER NOT NULL DEFAULT 60,
  default_monthly_ctc REAL NOT NULL DEFAULT 25000,
  default_intern_stipend REAL NOT NULL DEFAULT 7000,
  basic_pct REAL NOT NULL DEFAULT 50,
  hra_pct REAL NOT NULL DEFAULT 50,
  medical_travel REAL NOT NULL DEFAULT 1750,
  pf_pct REAL NOT NULL DEFAULT 12,
  enable_pf INTEGER NOT NULL DEFAULT 1 CHECK (enable_pf IN (0, 1)),
  enable_esi INTEGER NOT NULL DEFAULT 1 CHECK (enable_esi IN (0, 1)),
  esi_gross_ceiling REAL NOT NULL DEFAULT 21000,
  employee_lwf REAL NOT NULL DEFAULT 20,
  employer_lwf REAL NOT NULL DEFAULT 40,
  professional_tax REAL NOT NULL DEFAULT 208,
  default_ot_rate REAL NOT NULL DEFAULT 0,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Migration 0009: Allow 'hr_admin' in support_tickets.escalation_stage
-- Employee -> Department Head (manager) -> HR Admin (hr_admin) -> Company Admin (super_admin) -> Provider

PRAGMA foreign_keys = OFF;

CREATE TABLE support_tickets_new (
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
  resolved_at TEXT,
  escalation_stage TEXT NOT NULL DEFAULT 'department_head'
    CHECK (escalation_stage IN ('department_head', 'hr_admin', 'company_admin', 'provider', 'resolved')),
  department_id TEXT,
  dept_head_note TEXT,
  dept_head_action_at TEXT,
  company_admin_note TEXT,
  company_admin_action_at TEXT
);

INSERT INTO support_tickets_new (
  id, ticket_number, tenant_id, created_by_employee_id, created_by_provider_id,
  category, priority, subject, description, status, assigned_to_provider_id,
  resolution_note, created_at, updated_at, resolved_at,
  escalation_stage, department_id, dept_head_note, dept_head_action_at,
  company_admin_note, company_admin_action_at
)
SELECT
  id, ticket_number, tenant_id, created_by_employee_id, created_by_provider_id,
  category, priority, subject, description, status, assigned_to_provider_id,
  resolution_note, created_at, updated_at, resolved_at,
  escalation_stage, department_id, dept_head_note, dept_head_action_at,
  company_admin_note, company_admin_action_at
FROM support_tickets;

DROP TABLE support_tickets;
ALTER TABLE support_tickets_new RENAME TO support_tickets;

CREATE INDEX IF NOT EXISTS idx_tickets_tenant ON support_tickets(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_tickets_assigned ON support_tickets(assigned_to_provider_id, status);

PRAGMA foreign_keys = ON;

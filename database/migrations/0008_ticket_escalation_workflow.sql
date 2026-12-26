-- Migration 0008: 3-tier Support Ticket Escalation Workflow
-- Employee -> Department Head (manager) -> Company Admin (super_admin) -> Provider

ALTER TABLE support_tickets ADD COLUMN escalation_stage TEXT NOT NULL DEFAULT 'department_head'
  CHECK (escalation_stage IN ('department_head', 'company_admin', 'provider', 'resolved'));
ALTER TABLE support_tickets ADD COLUMN department_id TEXT;
ALTER TABLE support_tickets ADD COLUMN dept_head_note TEXT;
ALTER TABLE support_tickets ADD COLUMN dept_head_action_at TEXT;
ALTER TABLE support_tickets ADD COLUMN company_admin_note TEXT;
ALTER TABLE support_tickets ADD COLUMN company_admin_action_at TEXT;

-- Legacy open tickets without stage default to provider; resolved/closed to resolved
UPDATE support_tickets
SET escalation_stage = CASE
  WHEN status IN ('resolved', 'closed') THEN 'resolved'
  ELSE 'provider'
END;

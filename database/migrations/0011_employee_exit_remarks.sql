-- Migration 0011: Store exit_reason and exit_remarks for exited/terminated employees
ALTER TABLE employees ADD COLUMN exit_reason TEXT;
ALTER TABLE employees ADD COLUMN exit_remarks TEXT;

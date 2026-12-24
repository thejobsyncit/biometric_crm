// src/lib/db/usage-sync.ts
// Centralized minimal employee usage registry, capacity limit enforcement,
// idempotent event synchronization, and reconciliation across Company-Owned & SaaS-Managed DBs.

import { logAudit } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";

export type UsageSyncEventType =
  | "employee_created"
  | "employee_activated"
  | "employee_deactivated"
  | "employee_archived"
  | "employee_deleted"
  | "biometric_enrolled"
  | "biometric_revoked";

export interface CompanyUsageMetrics {
  totalRegistered: number; // active + inactive (excludes archived & deleted)
  activeEmployees: number;
  inactiveEmployees: number;
  archivedEmployees: number;
  biometricEnrolled: number;
  notBiometricEnrolled: number;
  maxEmployees: number;
  remainingCapacity: number;
  utilizationPct: number;
  alertLevel: "ok" | "warning" | "limit_reached";
}

/**
 * Consistent pure counting rules (Section 4 & Section 7):
 * - Registered count = active + inactive (archived & deleted do not consume capacity).
 * - Reducing maxEmployees never deletes existing employees; remainingCapacity floors at 0.
 */
export function computeCompanyUsageMetrics(params: {
  activeEmployees: number;
  inactiveEmployees: number;
  archivedEmployees?: number;
  biometricEnrolled: number;
  maxEmployees: number;
}): CompanyUsageMetrics {
  const active = Math.max(0, params.activeEmployees);
  const inactive = Math.max(0, params.inactiveEmployees);
  const archived = Math.max(0, params.archivedEmployees ?? 0);
  const totalRegistered = active + inactive;
  const biometricEnrolled = Math.min(totalRegistered, Math.max(0, params.biometricEnrolled));
  const notBiometricEnrolled = Math.max(0, totalRegistered - biometricEnrolled);
  const maxEmployees = Math.max(1, params.maxEmployees);
  const remainingCapacity = Math.max(0, maxEmployees - totalRegistered);
  const utilizationPct = Math.round((totalRegistered / maxEmployees) * 100);
  const alertLevel =
    totalRegistered >= maxEmployees
      ? "limit_reached"
      : utilizationPct >= 80
        ? "warning"
        : "ok";

  return {
    totalRegistered,
    activeEmployees: active,
    inactiveEmployees: inactive,
    archivedEmployees: archived,
    biometricEnrolled,
    notBiometricEnrolled,
    maxEmployees,
    remainingCapacity,
    utilizationPct,
    alertLevel,
  };
}

/** Converts an internal employee ID into an opaque non-PII registry reference. */
export function toEmployeeUsageRef(employeeId: string): string {
  return employeeId.startsWith("ref_") ? employeeId : `ref_${employeeId}`;
}

/**
 * Reads live capacity metrics from the centralized usage registry & checks whether
 * the company is allowed to register another employee.
 */
export async function checkEmployeeCapacity(tenantId: string): Promise<{
  allowed: boolean;
  metrics: CompanyUsageMetrics;
}> {
  const [company, counts] = await Promise.all([
    d1First<{ max_employees: number }>(
      `SELECT max_employees FROM companies WHERE id = ? LIMIT 1`,
      [tenantId]
    ),
    d1First<{
      active_cnt: number;
      inactive_cnt: number;
      archived_cnt: number;
      bio_cnt: number;
    }>(
      `SELECT
         SUM(CASE WHEN enrollment_status = 'active' THEN 1 ELSE 0 END) AS active_cnt,
         SUM(CASE WHEN enrollment_status = 'inactive' THEN 1 ELSE 0 END) AS inactive_cnt,
         SUM(CASE WHEN enrollment_status = 'archived' THEN 1 ELSE 0 END) AS archived_cnt,
         SUM(CASE WHEN enrollment_status IN ('active', 'inactive') AND biometric_enrolled = 1 THEN 1 ELSE 0 END) AS bio_cnt
       FROM employee_usage_registry
       WHERE tenant_id = ?`,
      [tenantId]
    ),
  ]);

  const metrics = computeCompanyUsageMetrics({
    activeEmployees: Number(counts?.active_cnt ?? 0),
    inactiveEmployees: Number(counts?.inactive_cnt ?? 0),
    archivedEmployees: Number(counts?.archived_cnt ?? 0),
    biometricEnrolled: Number(counts?.bio_cnt ?? 0),
    maxEmployees: Number(company?.max_employees ?? 100),
  });

  return {
    allowed: metrics.totalRegistered < metrics.maxEmployees,
    metrics,
  };
}

/**
 * Idempotently records and applies an employee lifecycle or biometric enrollment event
 * to `employee_usage_registry` (with outbox duplicate prevention & failure recovery).
 */
export async function syncEmployeeUsageEvent(params: {
  tenantId: string;
  eventType: UsageSyncEventType;
  employeeId: string;
  actorId?: string | null;
  idempotencyKey?: string;
}): Promise<{ ok: boolean; deduplicated?: boolean; error?: string }> {
  const employeeRef = toEmployeeUsageRef(params.employeeId);
  const idemKey =
    params.idempotencyKey ||
    `${params.tenantId}:${params.eventType}:${employeeRef}:${Date.now()}`;

  // Duplicate prevention check
  const existing = await d1First<{ id: string; status: string }>(
    `SELECT id, status FROM usage_sync_queue WHERE idempotency_key = ? LIMIT 1`,
    [idemKey]
  );
  if (existing && existing.status === "synced") {
    return { ok: true, deduplicated: true };
  }

  if (!existing) {
    await d1Run(
      `INSERT INTO usage_sync_queue (idempotency_key, tenant_id, event_type, employee_ref, status, attempts)
       VALUES (?, ?, ?, ?, 'pending', 1)`,
      [idemKey, params.tenantId, params.eventType, employeeRef]
    );
  }

  try {
    await applyUsageEventToRegistry(params.tenantId, params.eventType, employeeRef);

    await d1Run(
      `UPDATE usage_sync_queue
       SET status = 'synced', last_error = NULL, synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE idempotency_key = ?`,
      [idemKey]
    );

    await logAudit({
      tenantId: params.tenantId,
      actorScope: "system",
      actorId: params.actorId ?? null,
      action: `USAGE_SYNC_${params.eventType.toUpperCase()}`,
      entityType: "employee_usage_registry",
      entityId: employeeRef,
      newValues: { eventType: params.eventType },
    });

    return { ok: true };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Unknown sync error";
    await d1Run(
      `UPDATE usage_sync_queue
       SET status = 'failed', attempts = attempts + 1, last_error = ?
       WHERE idempotency_key = ?`,
      [errMsg, idemKey]
    );
    return { ok: false, error: errMsg };
  }
}

async function applyUsageEventToRegistry(
  tenantId: string,
  eventType: UsageSyncEventType,
  employeeRef: string
): Promise<void> {
  if (eventType === "employee_created") {
    await d1Run(
      `INSERT INTO employee_usage_registry (tenant_id, employee_ref, enrollment_status, is_active, biometric_enrolled, sync_source)
       VALUES (?, ?, 'active', 1, 0, 'event')
       ON CONFLICT(tenant_id, employee_ref) DO UPDATE SET
         enrollment_status = 'active',
         is_active = 1,
         last_synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
         sync_source = 'event'`,
      [tenantId, employeeRef]
    );
    return;
  }

  if (eventType === "employee_activated") {
    await d1Run(
      `UPDATE employee_usage_registry
       SET enrollment_status = 'active', is_active = 1,
           last_synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), sync_source = 'event'
       WHERE tenant_id = ? AND employee_ref = ?`,
      [tenantId, employeeRef]
    );
    return;
  }

  if (eventType === "employee_deactivated") {
    await d1Run(
      `UPDATE employee_usage_registry
       SET enrollment_status = 'inactive', is_active = 0,
           last_synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), sync_source = 'event'
       WHERE tenant_id = ? AND employee_ref = ?`,
      [tenantId, employeeRef]
    );
    return;
  }

  if (eventType === "employee_archived" || eventType === "employee_deleted") {
    const status = eventType === "employee_archived" ? "archived" : "deleted";
    await d1Run(
      `UPDATE employee_usage_registry
       SET enrollment_status = ?, is_active = 0, biometric_enrolled = 0,
           last_synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), sync_source = 'event'
       WHERE tenant_id = ? AND employee_ref = ?`,
      [status, tenantId, employeeRef]
    );
    return;
  }

  if (eventType === "biometric_enrolled" || eventType === "biometric_revoked") {
    const bioFlag = eventType === "biometric_enrolled" ? 1 : 0;
    await d1Run(
      `INSERT INTO employee_usage_registry (tenant_id, employee_ref, enrollment_status, is_active, biometric_enrolled, sync_source)
       VALUES (?, ?, 'active', 1, ?, 'event')
       ON CONFLICT(tenant_id, employee_ref) DO UPDATE SET
         biometric_enrolled = excluded.biometric_enrolled,
         last_synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
         sync_source = 'event'`,
      [tenantId, employeeRef, bioFlag]
    );
  }
}

/**
 * Full backend reconciliation: recomputes the minimal usage registry from authoritative
 * employee & biometric records and retries any failed sync queue events.
 */
export async function reconcileTenantUsage(tenantId: string): Promise<{
  reconciledCount: number;
  retriedEvents: number;
}> {
  const empRows = await d1All<{ id: string; is_active: number; bio_enrolled: number; created_at: string }>(
    `SELECT
       e.id,
       e.is_active,
       e.created_at,
       CASE WHEN EXISTS (
         SELECT 1 FROM employee_device_mappings m
         WHERE m.employee_id = e.id AND m.tenant_id = e.tenant_id AND m.effective_to IS NULL
       ) OR EXISTS (
         SELECT 1 FROM biometric_enrollments be
         WHERE be.employee_id = e.id AND be.tenant_id = e.tenant_id AND be.enrollment_status = 'enrolled'
       ) THEN 1 ELSE 0 END AS bio_enrolled
     FROM employees e
     WHERE e.tenant_id = ?`,
    [tenantId]
  );

  for (const row of empRows) {
    const ref = toEmployeeUsageRef(row.id);
    const status = row.is_active === 1 ? "active" : "inactive";
    await d1Run(
      `INSERT INTO employee_usage_registry (tenant_id, employee_ref, enrollment_status, is_active, biometric_enrolled, enrolled_at, last_synced_at, sync_source)
       VALUES (?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'reconciliation')
       ON CONFLICT(tenant_id, employee_ref) DO UPDATE SET
         enrollment_status = excluded.enrollment_status,
         is_active = excluded.is_active,
         biometric_enrolled = excluded.biometric_enrolled,
         last_synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
         sync_source = 'reconciliation'`,
      [tenantId, ref, status, row.is_active, row.bio_enrolled, row.created_at]
    );
  }

  // Retry any failed or pending queue events for this tenant
  const failedEvents = await d1All<{
    id: string;
    event_type: UsageSyncEventType;
    employee_ref: string;
  }>(
    `SELECT id, event_type, employee_ref
     FROM usage_sync_queue
     WHERE tenant_id = ? AND status IN ('failed', 'pending')`,
    [tenantId]
  );

  for (const ev of failedEvents) {
    await applyUsageEventToRegistry(tenantId, ev.event_type, ev.employee_ref);
    await d1Run(
      `UPDATE usage_sync_queue
       SET status = 'synced', last_error = NULL, synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
      [ev.id]
    );
  }

  return { reconciledCount: empRows.length, retriedEvents: failedEvents.length };
}

import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";

async function listLeavesForSession(tenantId: string, employeeId: string, isHr: boolean) {
  return d1All(
    isHr
      ? `SELECT lr.id, lt.code AS leaveCode, lr.start_date AS startDate, lr.end_date AS endDate,
                lr.total_days AS days, lr.reason, lr.status, lr.conflict_flagged AS conflictFlagged
         FROM leave_requests lr
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         WHERE lr.tenant_id = ?
         ORDER BY lr.created_at DESC`
      : `SELECT lr.id, lt.code AS leaveCode, lr.start_date AS startDate, lr.end_date AS endDate,
                lr.total_days AS days, lr.reason, lr.status, lr.conflict_flagged AS conflictFlagged
         FROM leave_requests lr
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         WHERE lr.tenant_id = ? AND lr.employee_id = ?
         ORDER BY lr.created_at DESC`,
    isHr ? [tenantId] : [tenantId, employeeId]
  );
}

async function ensureLeaveType(tenantId: string, code: string): Promise<string> {
  const existing = await d1First<{ id: string }>(
    `SELECT id FROM leave_types WHERE tenant_id = ? AND UPPER(code) = UPPER(?) LIMIT 1`,
    [tenantId, code]
  );
  if (existing) return existing.id;

  const shared = await d1First<{ id: string }>(
    `SELECT id FROM leave_types WHERE UPPER(code) = UPPER(?) LIMIT 1`,
    [code]
  );
  if (shared) return shared.id;

  const id = `lt-${code.toLowerCase()}`;
  await d1Run(
    `INSERT OR IGNORE INTO leave_types (id, tenant_id, code, name, is_paid, annual_quota)
     VALUES (?, ?, ?, ?, 1, 12)`,
    [id, tenantId, code, code]
  );
  return id;
}

// Delegates to tenant-isolated D1 leave_requests (backwards-compatible shape for /employee/leaves)
export async function GET() {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const isHr = session.role === "hr_admin" || session.role === "super_admin";
  const leaves = await listLeavesForSession(session.tenantId, session.id, isHr);
  return NextResponse.json({ leaves });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { leaveCode?: string; startDate?: string; endDate?: string; reason?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const leaveCode = (body.leaveCode ?? "CL").trim().toUpperCase();
  const startDate = (body.startDate ?? "").trim();
  const endDate = (body.endDate ?? startDate).trim();
  const reason = (body.reason ?? "").trim() || "Leave request";

  if (!startDate || !endDate) {
    return NextResponse.json({ error: "Start date and end date are required." }, { status: 400 });
  }

  const startMs = new Date(startDate).getTime();
  const endMs = new Date(endDate).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return NextResponse.json({ error: "End date must be on or after start date." }, { status: 400 });
  }

  const totalDays = Math.floor((endMs - startMs) / 86400000) + 1;
  const leaveTypeId = await ensureLeaveType(session.tenantId, leaveCode);

  const existingPending = await d1First<{ id: string }>(
    `SELECT id FROM leave_requests
     WHERE tenant_id = ? AND employee_id = ? AND leave_type_id = ?
       AND start_date = ? AND end_date = ? AND status = 'pending'
     LIMIT 1`,
    [session.tenantId, session.id, leaveTypeId, startDate, endDate]
  );
  if (existingPending) {
    const isHr = session.role === "hr_admin" || session.role === "super_admin";
    const leaves = await listLeavesForSession(session.tenantId, session.id, isHr);
    return NextResponse.json({ ok: true, id: existingPending.id, leaves, deduplicated: true });
  }

  const id = `lv-${crypto.randomUUID().slice(0, 8)}`;

  await d1Run(
    `INSERT INTO leave_requests (id, tenant_id, employee_id, leave_type_id, start_date, end_date, total_days, reason, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [id, session.tenantId, session.id, leaveTypeId, startDate, endDate, totalDays, reason]
  );

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "APPLY_LEAVE",
    entityType: "leave_request",
    entityId: id,
    newValues: { leaveCode, startDate, endDate, totalDays },
  });

  const isHr = session.role === "hr_admin" || session.role === "super_admin";
  const leaves = await listLeavesForSession(session.tenantId, session.id, isHr);
  return NextResponse.json({ leaves }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { id?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: "Leave id is required." }, { status: 400 });
  }

  const existing = await d1First<{
    id: string;
    leave_type_id: string;
    total_days: number;
    start_date: string;
    status: string;
  }>(
    `SELECT id, leave_type_id, total_days, start_date, status
     FROM leave_requests
     WHERE id = ? AND tenant_id = ? AND employee_id = ?
     LIMIT 1`,
    [body.id, session.tenantId, session.id]
  );

  if (!existing) {
    return NextResponse.json({ error: "Leave request not found." }, { status: 404 });
  }

  await d1Run(
    `UPDATE leave_requests
     SET status = 'cancelled_by_punch',
         conflict_flagged = 0
     WHERE id = ? AND tenant_id = ? AND employee_id = ?`,
    [body.id, session.tenantId, session.id]
  );

  if (existing.status === "approved") {
    const leaveYear = Number.parseInt(existing.start_date.slice(0, 4), 10) || 2026;
    await d1Run(
      `UPDATE leave_balances
       SET used_days = MAX(0, used_days - ?)
       WHERE tenant_id = ? AND employee_id = ? AND leave_type_id = ? AND year = ?`,
      [existing.total_days, session.tenantId, session.id, existing.leave_type_id, leaveYear]
    );
  }

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "CANCEL_LEAVE_BY_PUNCH",
    entityType: "leave_request",
    entityId: body.id,
    newValues: { restoredDays: existing.status === "approved" ? existing.total_days : 0 },
  });

  const isHr = session.role === "hr_admin" || session.role === "super_admin";
  const leaves = await listLeavesForSession(session.tenantId, session.id, isHr);
  return NextResponse.json({ leaves });
}

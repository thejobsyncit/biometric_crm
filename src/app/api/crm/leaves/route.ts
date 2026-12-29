import { NextResponse } from "next/server";
import { getManagerPermissions, logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";

export async function GET() {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  if (session.role === "employee") {
    const leaves = await d1All(
      `SELECT lr.id, lr.employee_id, e.employee_code, e.full_name, e.department,
              lt.code AS leave_code, lt.name AS leave_name, lr.start_date, lr.end_date,
              lr.total_days, lr.reason, lr.status, lr.forwarded_to_hr, lr.manager_note, lr.conflict_flagged, lr.created_at
       FROM leave_requests lr
       JOIN employees e ON e.id = lr.employee_id
       JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE lr.tenant_id = ? AND lr.employee_id = ?
       ORDER BY lr.created_at DESC`,
      [session.tenantId, session.id]
    );
    return NextResponse.json({ leaves });
  }

  if (session.role === "manager") {
    const mgr = await d1First<{ department_id: string | null; department: string | null }>(
      `SELECT department_id, department FROM employees WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [session.id, session.tenantId]
    );
    const deptId = mgr?.department_id ?? session.departmentId;
    const deptName = mgr?.department?.trim() || null;
    if (!deptId && !deptName) {
      return NextResponse.json({ leaves: [] });
    }
    const whereClause =
      deptId && deptName
        ? `(e.department_id = ? OR LOWER(TRIM(e.department)) = LOWER(TRIM(?)))`
        : deptId
          ? `e.department_id = ?`
          : `LOWER(TRIM(e.department)) = LOWER(TRIM(?))`;
    const params =
      deptId && deptName
        ? [session.tenantId, deptId, deptName]
        : [session.tenantId, (deptId ?? deptName)!];

    const leaves = await d1All(
      `SELECT lr.id, lr.employee_id, e.employee_code, e.full_name, e.department,
              lt.code AS leave_code, lt.name AS leave_name, lr.start_date, lr.end_date,
              lr.total_days, lr.reason, lr.status, lr.forwarded_to_hr, lr.manager_note, lr.conflict_flagged, lr.created_at
       FROM leave_requests lr
       JOIN employees e ON e.id = lr.employee_id
       JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE lr.tenant_id = ? AND ${whereClause}
       ORDER BY lr.created_at DESC`,
      params
    );
    return NextResponse.json({ leaves });
  }

  // HR & Company Super Admin see all tenant leave requests
  const leaves = await d1All(
    `SELECT lr.id, lr.employee_id, e.employee_code, e.full_name, e.department, e.role AS applicant_role,
            lt.code AS leave_code, lt.name AS leave_name, lr.start_date, lr.end_date,
            lr.total_days, lr.reason, lr.status, lr.forwarded_to_hr, lr.manager_note, lr.conflict_flagged, lr.created_at
     FROM leave_requests lr
     JOIN employees e ON e.id = lr.employee_id
     JOIN leave_types lt ON lt.id = lr.leave_type_id
     WHERE lr.tenant_id = ?
     ORDER BY lr.created_at DESC`,
    [session.tenantId]
  );
  return NextResponse.json({ leaves });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { leaveTypeId?: string; startDate?: string; endDate?: string; reason?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const leaveTypeId = (body.leaveTypeId ?? "").trim();
  const startDate = (body.startDate ?? "").trim();
  const endDate = (body.endDate ?? startDate).trim();
  const reason = (body.reason ?? "").trim();

  if (!leaveTypeId || !startDate || !reason) {
    return NextResponse.json(
      { error: "Leave type, start date, and reason are required." },
      { status: 400 }
    );
  }

  const startMs = new Date(startDate).getTime();
  const endMs = new Date(endDate).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return NextResponse.json({ error: "Invalid leave date range." }, { status: 400 });
  }

  const totalDays = Math.floor((endMs - startMs) / 86400000) + 1;

  const existingPending = await d1First<{ id: string }>(
    `SELECT id FROM leave_requests
     WHERE tenant_id = ? AND employee_id = ? AND leave_type_id = ?
       AND start_date = ? AND end_date = ? AND status = 'pending'
     LIMIT 1`,
    [session.tenantId, session.id, leaveTypeId, startDate, endDate]
  );
  if (existingPending) {
    return NextResponse.json(
      { ok: true, id: existingPending.id, totalDays, deduplicated: true },
      { status: 200 }
    );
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
    newValues: { startDate, endDate, totalDays, leaveTypeId },
  });

  return NextResponse.json({ ok: true, id, totalDays }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireCustomerAuth(["manager", "hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    id?: string;
    action?: "approve" | "reject" | "forward_to_hr";
    note?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.id || !body.action) {
    return NextResponse.json({ error: "Leave request id and action are required." }, { status: 400 });
  }

  const reqRow = await d1First<{
    id: string;
    tenant_id: string;
    employee_id: string;
    leave_type_id: string;
    total_days: number;
    department_id: string | null;
    applicant_role: string;
    status: string;
  }>(
    `SELECT lr.id, lr.tenant_id, lr.employee_id, lr.leave_type_id, lr.total_days, lr.status, e.department_id, e.role AS applicant_role
     FROM leave_requests lr
     JOIN employees e ON e.id = lr.employee_id
     WHERE lr.id = ? AND lr.tenant_id = ?`,
    [body.id, session.tenantId]
  );

  if (!reqRow) {
    return NextResponse.json({ error: "Leave request not found in your company." }, { status: 404 });
  }

  if (session.role !== "super_admin" && (reqRow.employee_id === session.id || reqRow.applicant_role === "hr_admin")) {
    return NextResponse.json(
      { error: "HR leave requests must be reviewed by your reporting head (Company Super Admin)." },
      { status: 403 }
    );
  }

  if (session.role === "manager") {
    if (!session.departmentId || reqRow.department_id !== session.departmentId) {
      return NextResponse.json(
        { error: "Forbidden: you can only act on leave requests in your assigned department." },
        { status: 403 }
      );
    }

    const perms = await getManagerPermissions(session.tenantId, session.id);

    if (body.action === "forward_to_hr") {
      if (!perms.canForwardLeaveToHr) {
        return NextResponse.json(
          { error: "Forbidden: forwarding leave to HR is disabled for your account." },
          { status: 403 }
        );
      }
      await d1Run(
        `UPDATE leave_requests
         SET forwarded_to_hr = 1, manager_note = ?
         WHERE id = ? AND tenant_id = ?`,
        [body.note?.trim() || "Forwarded to HR by Department Manager", reqRow.id, session.tenantId]
      );
      return NextResponse.json({ ok: true, id: reqRow.id, forwardedToHr: true });
    }

    if (!perms.canApproveLeave) {
      return NextResponse.json(
        { error: "Forbidden: leave approval permission is not enabled for your account. Forward to HR instead." },
        { status: 403 }
      );
    }
  }

  const nextStatus = body.action === "approve" ? "approved" : "rejected";
  await d1Run(
    `UPDATE leave_requests
     SET status = ?,
         reviewed_by = ?,
         reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
         manager_note = COALESCE(?, manager_note),
         hr_reviewed_by = CASE WHEN ? IN ('hr_admin', 'super_admin') THEN ? ELSE hr_reviewed_by END,
         hr_reviewed_at = CASE WHEN ? IN ('hr_admin', 'super_admin') THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE hr_reviewed_at END
     WHERE id = ? AND tenant_id = ?`,
    [
      nextStatus,
      session.id,
      body.note?.trim() || null,
      session.role,
      session.id,
      session.role,
      reqRow.id,
      session.tenantId,
    ]
  );

  if (nextStatus === "approved" && reqRow.status !== "approved") {
    const existingBal = await d1First<{ id: string }>(
      `SELECT id FROM leave_balances
       WHERE tenant_id = ? AND employee_id = ? AND leave_type_id = ? LIMIT 1`,
      [session.tenantId, reqRow.employee_id, reqRow.leave_type_id]
    );
    if (existingBal) {
      await d1Run(
        `UPDATE leave_balances
         SET used_days = used_days + ?
         WHERE id = ? AND tenant_id = ?`,
        [reqRow.total_days, existingBal.id, session.tenantId]
      );
    } else {
      const lt = await d1First<{ annual_quota: number }>(
        `SELECT annual_quota FROM leave_types WHERE id = ? AND tenant_id = ? LIMIT 1`,
        [reqRow.leave_type_id, session.tenantId]
      );
      await d1Run(
        `INSERT OR IGNORE INTO leave_balances (id, tenant_id, employee_id, leave_type_id, year, allocated_days, used_days)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          `lb-${reqRow.employee_id}-${reqRow.leave_type_id}`,
          session.tenantId,
          reqRow.employee_id,
          reqRow.leave_type_id,
          new Date().getUTCFullYear(),
          lt?.annual_quota ?? 0,
          reqRow.total_days,
        ]
      );
    }
  }

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: nextStatus === "approved" ? "APPROVE_LEAVE" : "REJECT_LEAVE",
    entityType: "leave_request",
    entityId: reqRow.id,
    newValues: { status: nextStatus, note: body.note ?? null },
  });

  return NextResponse.json({ ok: true, id: reqRow.id, status: nextStatus });
}

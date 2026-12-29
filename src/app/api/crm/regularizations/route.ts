import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { mirrorTenantRecordToCompanyDb } from "@/lib/db/company-sync";
import { d1All, d1First, d1Run } from "@/lib/db/d1";
import { istDateTimeToUtcIso } from "@/lib/time/ist";

export async function GET() {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const isEmp = session.role === "employee";
  const rows = await d1All(
    isEmp
      ? `SELECT r.id, a.shift_date, r.requested_check_in, r.requested_check_out,
                r.reason, r.status, r.reviewer_note, r.created_at
         FROM attendance_regularizations r
         JOIN attendance_daily a ON a.id = r.attendance_daily_id
         WHERE r.tenant_id = ? AND r.employee_id = ?
         ORDER BY r.created_at DESC`
      : `SELECT r.id, r.employee_id, e.employee_code, e.full_name, e.department,
                a.shift_date, r.requested_check_in, r.requested_check_out,
                r.reason, r.status, r.reviewer_note, r.created_at
         FROM attendance_regularizations r
         JOIN attendance_daily a ON a.id = r.attendance_daily_id
         JOIN employees e ON e.id = r.employee_id
         WHERE r.tenant_id = ?
         ORDER BY r.created_at DESC`,
    isEmp ? [session.tenantId, session.id] : [session.tenantId]
  );

  return NextResponse.json({ regularizations: rows });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    shiftDate?: string;
    requestedCheckIn?: string;
    requestedCheckOut?: string;
    reason?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const shiftDate = (body.shiftDate ?? "").trim();
  const reason = (body.reason ?? "").trim();
  if (!shiftDate || !reason) {
    return NextResponse.json({ error: "shiftDate and reason are required." }, { status: 400 });
  }

  let daily = await d1First<{ id: string }>(
    `SELECT id FROM attendance_daily WHERE tenant_id = ? AND employee_id = ? AND shift_date = ? LIMIT 1`,
    [session.tenantId, session.id, shiftDate]
  );

  if (!daily) {
    const newAttId = `att-${crypto.randomUUID().slice(0, 8)}`;
    await d1Run(
      `INSERT INTO attendance_daily (id, tenant_id, employee_id, shift_date, status)
       VALUES (?, ?, ?, ?, 'incomplete_punch')`,
      [newAttId, session.tenantId, session.id, shiftDate]
    );
    daily = { id: newAttId };
  }

  const existingReg = await d1First<{ id: string }>(
    `SELECT id FROM attendance_regularizations
     WHERE tenant_id = ? AND employee_id = ? AND attendance_daily_id = ? AND status = 'pending'
     LIMIT 1`,
    [session.tenantId, session.id, daily.id]
  );
  if (existingReg) {
    return NextResponse.json({ ok: true, id: existingReg.id, deduplicated: true }, { status: 200 });
  }

  const id = `reg-${crypto.randomUUID().slice(0, 8)}`;
  await d1Run(
    `INSERT INTO attendance_regularizations (
       id, tenant_id, attendance_daily_id, employee_id,
       requested_check_in, requested_check_out, reason, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [
      id,
      session.tenantId,
      daily.id,
      session.id,
      body.requestedCheckIn ? istDateTimeToUtcIso(shiftDate, body.requestedCheckIn) : null,
      body.requestedCheckOut ? istDateTimeToUtcIso(shiftDate, body.requestedCheckOut) : null,
      reason,
    ]
  );

  return NextResponse.json({ ok: true, id }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireCustomerAuth(["manager", "hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { id?: string; action?: "approve" | "reject"; reviewerNote?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.id || !body.action) {
    return NextResponse.json({ error: "id and action are required." }, { status: 400 });
  }

  const reg = await d1First<{
    id: string;
    attendance_daily_id: string;
    employee_id: string;
    requested_check_in: string | null;
    requested_check_out: string | null;
  }>(
    `SELECT id, attendance_daily_id, employee_id, requested_check_in, requested_check_out
     FROM attendance_regularizations WHERE id = ? AND tenant_id = ?`,
    [body.id, session.tenantId]
  );

  if (!reg) {
    return NextResponse.json({ error: "Regularization request not found." }, { status: 404 });
  }

  const nextStatus = body.action === "approve" ? "approved" : "rejected";
  await d1Run(
    `UPDATE attendance_regularizations
     SET status = ?, reviewed_by = ?, reviewer_note = ?, reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ? AND tenant_id = ?`,
    [nextStatus, session.id, body.reviewerNote?.trim() || null, reg.id, session.tenantId]
  );

  if (nextStatus === "approved") {
    await d1Run(
      `UPDATE attendance_daily
       SET check_in_at = COALESCE(?, check_in_at),
           check_out_at = COALESCE(?, check_out_at),
           check_out_source = 'manual_regularization',
           status = 'present',
           is_regularized = 1,
           regularized_by = ?,
           regularization_reason = ?,
           net_work_mins = CASE WHEN net_work_mins = 0 THEN 480 ELSE net_work_mins END,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND tenant_id = ?`,
      [
        reg.requested_check_in,
        reg.requested_check_out,
        session.id,
        body.reviewerNote?.trim() || "Regularized",
        reg.attendance_daily_id,
        session.tenantId,
      ]
    );
    const savedAtt = await d1First<Record<string, unknown>>(
      `SELECT id, tenant_id, employee_id, shift_date, check_in_at, check_out_at,
              check_in_source, check_out_source, check_in_verify_mode,
              gross_work_mins, total_break_mins, net_work_mins, late_by_mins,
              status, is_regularized, regularization_reason, created_at, updated_at
       FROM attendance_daily WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [reg.attendance_daily_id, session.tenantId]
    );
    if (savedAtt) {
      await mirrorTenantRecordToCompanyDb(session.tenantId, "attendance_daily", savedAtt, "id");
    }
  }

  // Send in-app notification to the employee
  await d1Run(
    `INSERT INTO notifications (tenant_id, recipient_scope, recipient_id, title, message, severity)
     VALUES (?, 'customer', ?, ?, ?, ?)`,
    [
      session.tenantId,
      reg.employee_id,
      `Regularization ${nextStatus === "approved" ? "Approved" : "Rejected"}`,
      body.reviewerNote?.trim() || `Your missed-punch regularization request was ${nextStatus}.`,
      nextStatus === "approved" ? "success" : "warning",
    ]
  );

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: `REGULARIZATION_${nextStatus.toUpperCase()}`,
    entityType: "attendance_regularization",
    entityId: reg.id,
  });

  return NextResponse.json({ ok: true, status: nextStatus });
}

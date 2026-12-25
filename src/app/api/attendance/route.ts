import { NextResponse } from "next/server";
import { requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";

export async function GET() {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const isHrOrAdmin = session.role === "hr_admin" || session.role === "super_admin";

  const [records, regularizations] = await Promise.all([
    d1All(
      isHrOrAdmin
        ? `SELECT a.id, a.shift_date AS shiftDate, a.check_in_at AS checkInAt, a.check_out_at AS checkOutAt,
                  COALESCE(a.check_in_verify_mode, 'unknown') AS verifyMode,
                  a.gross_work_mins AS grossWorkMins, a.total_break_mins AS totalBreakMins,
                  a.net_work_mins AS netWorkMins, a.late_by_mins AS lateByMins, a.status,
                  e.employee_code AS employeeCode, e.full_name AS fullName
           FROM attendance_daily a
           JOIN employees e ON e.id = a.employee_id
           WHERE a.tenant_id = ?
           ORDER BY a.shift_date DESC LIMIT 100`
        : `SELECT id, shift_date AS shiftDate, check_in_at AS checkInAt, check_out_at AS checkOutAt,
                  COALESCE(check_in_verify_mode, 'unknown') AS verifyMode,
                  gross_work_mins AS grossWorkMins, total_break_mins AS totalBreakMins,
                  net_work_mins AS netWorkMins, late_by_mins AS lateByMins, status
           FROM attendance_daily
           WHERE tenant_id = ? AND employee_id = ?
           ORDER BY shift_date DESC LIMIT 60`,
      isHrOrAdmin ? [session.tenantId] : [session.tenantId, session.id]
    ),
    d1All(
      isHrOrAdmin
        ? `SELECT id, employee_id AS employeeId, attendance_daily_id AS attendanceDailyId,
                  requested_check_in AS requestedCheckIn, requested_check_out AS requestedCheckOut,
                  reason, status, reviewer_note AS reviewerNote, created_at AS createdAt
           FROM attendance_regularizations WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50`
        : `SELECT id, employee_id AS employeeId, attendance_daily_id AS attendanceDailyId,
                  requested_check_in AS requestedCheckIn, requested_check_out AS requestedCheckOut,
                  reason, status, reviewer_note AS reviewerNote, created_at AS createdAt
           FROM attendance_regularizations WHERE tenant_id = ? AND employee_id = ? ORDER BY created_at DESC LIMIT 30`,
      isHrOrAdmin ? [session.tenantId] : [session.tenantId, session.id]
    ),
  ]);

  return NextResponse.json({ records, regularizations });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { action?: string; shiftDate?: string; requestedOut?: string; reason?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  // Employees cannot directly mutate biometric attendance; only regularization requests are allowed
  if (body.action === "regularize") {
    const shiftDate = (body.shiftDate ?? "").trim();
    const reason = (body.reason ?? "").trim();
    if (!shiftDate || !reason) {
      return NextResponse.json({ error: "shiftDate and reason are required." }, { status: 400 });
    }

    const daily = await d1First<{ id: string }>(
      `SELECT id FROM attendance_daily WHERE tenant_id = ? AND employee_id = ? AND shift_date = ? LIMIT 1`,
      [session.tenantId, session.id, shiftDate]
    );
    if (!daily) {
      return NextResponse.json({ error: "Attendance record not found for that date." }, { status: 404 });
    }

    const id = `reg-${crypto.randomUUID().slice(0, 8)}`;
    await d1Run(
      `INSERT INTO attendance_regularizations (id, tenant_id, attendance_daily_id, employee_id, requested_check_out, reason, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [id, session.tenantId, daily.id, session.id, body.requestedOut ? `${shiftDate}T${body.requestedOut}:00Z` : null, reason]
    );
    return NextResponse.json({ ok: true, id }, { status: 201 });
  }

  return NextResponse.json(
    { error: "Direct attendance modification is disabled. Use biometric terminals or submit a regularization request." },
    { status: 403 }
  );
}

import { NextResponse } from "next/server";
import { requireCustomerAuth } from "@/lib/auth/guards";
import { d1All } from "@/lib/db/d1";

// Delegates to tenant-isolated D1 leave_requests (backwards-compatible shape for /employee/leaves)
export async function GET() {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const isHr = session.role === "hr_admin" || session.role === "super_admin";
  const leaves = await d1All(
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
    isHr ? [session.tenantId] : [session.tenantId, session.id]
  );

  return NextResponse.json({ leaves });
}

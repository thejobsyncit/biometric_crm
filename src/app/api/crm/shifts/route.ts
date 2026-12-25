import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1Run } from "@/lib/db/d1";

export async function GET() {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin", "manager"]);
  if ("error" in auth) return auth.error;

  const shifts = await d1All(
    `SELECT id, name, start_time, end_time, is_overnight, grace_period_mins,
            full_day_mins, half_day_mins, break_policy, max_break_mins
     FROM shifts
     WHERE tenant_id = ? OR tenant_id = 'ten-0001'
     ORDER BY start_time ASC`,
    [auth.session.tenantId]
  );
  return NextResponse.json({ shifts });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    name?: string;
    startTime?: string;
    endTime?: string;
    isOvernight?: boolean;
    gracePeriodMins?: number;
    fullDayMins?: number;
    halfDayMins?: number;
    breakPolicy?: "disabled" | "optional" | "mandatory";
    maxBreakMins?: number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = (body.name ?? "").trim();
  const startTime = (body.startTime ?? "").trim();
  const endTime = (body.endTime ?? "").trim();
  if (!name || !startTime || !endTime) {
    return NextResponse.json({ error: "name, startTime, and endTime are required." }, { status: 400 });
  }

  const id = `sh-${crypto.randomUUID().slice(0, 8)}`;
  await d1Run(
    `INSERT INTO shifts (id, tenant_id, name, start_time, end_time, is_overnight, grace_period_mins, full_day_mins, half_day_mins, break_policy, max_break_mins)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      session.tenantId,
      name,
      startTime,
      endTime,
      body.isOvernight ? 1 : 0,
      Number(body.gracePeriodMins ?? 15),
      Number(body.fullDayMins ?? 480),
      Number(body.halfDayMins ?? 240),
      body.breakPolicy ?? "optional",
      Number(body.maxBreakMins ?? 60),
    ]
  );

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "CREATE_SHIFT",
    entityType: "shift",
    entityId: id,
    newValues: { name, startTime, endTime },
  });

  return NextResponse.json({ ok: true, id }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;

  let body: { employeeId?: string; shiftId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.employeeId || !body.shiftId) {
    return NextResponse.json({ error: "employeeId and shiftId are required." }, { status: 400 });
  }

  await d1Run(
    `UPDATE employees SET shift_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ? AND tenant_id = ?`,
    [body.shiftId, body.employeeId, auth.session.tenantId]
  );
  return NextResponse.json({ ok: true });
}

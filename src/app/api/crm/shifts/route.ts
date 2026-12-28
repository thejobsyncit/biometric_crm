import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";

export async function GET() {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin", "manager"]);
  if ("error" in auth) return auth.error;

  const shifts = await d1All(
    `SELECT id, name, start_time, end_time, is_overnight, grace_period_mins,
            full_day_mins, half_day_mins, break_policy, max_break_mins
     FROM shifts
     WHERE tenant_id = ?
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
  const auth = await requireCustomerAuth(["hr_admin", "super_admin", "manager"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    id?: string;
    name?: string;
    startTime?: string;
    endTime?: string;
    isOvernight?: boolean;
    gracePeriodMins?: number;
    employeeId?: string;
    shiftId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  // Case 1: Edit an existing shift policy
  if (body.id) {
    const existing = await d1First<{ id: string; tenant_id: string; name: string }>(
      `SELECT id, tenant_id, name FROM shifts WHERE id = ? AND tenant_id = ?`,
      [body.id, session.tenantId]
    );
    if (!existing) {
      return NextResponse.json({ error: "Shift not found for your company." }, { status: 404 });
    }

    const name = (body.name ?? "").trim();
    const startTime = (body.startTime ?? "").trim();
    const endTime = (body.endTime ?? "").trim();
    if (!name || !startTime || !endTime) {
      return NextResponse.json({ error: "name, startTime, and endTime are required." }, { status: 400 });
    }

    await d1Run(
      `UPDATE shifts
       SET name = ?, start_time = ?, end_time = ?, is_overnight = ?, grace_period_mins = ?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND tenant_id = ?`,
      [
        name,
        startTime,
        endTime,
        body.isOvernight ? 1 : 0,
        Number(body.gracePeriodMins ?? 15),
        body.id,
        session.tenantId,
      ]
    );

    await logAudit({
      tenantId: session.tenantId,
      actorScope: "customer",
      actorId: session.id,
      action: "UPDATE_SHIFT",
      entityType: "shift",
      entityId: body.id,
      newValues: { name, startTime, endTime, isOvernight: Boolean(body.isOvernight), gracePeriodMins: Number(body.gracePeriodMins ?? 15) },
    });

    return NextResponse.json({ ok: true });
  }

  // Case 2: Assign shift to an employee
  if (!body.employeeId || !body.shiftId) {
    return NextResponse.json({ error: "id (to edit shift) or employeeId + shiftId is required." }, { status: 400 });
  }

  if (session.role === "manager") {
    const [mgr, emp] = await Promise.all([
      d1First<{ department_id: string | null; department: string | null }>(
        `SELECT department_id, department FROM employees WHERE id = ? AND tenant_id = ? LIMIT 1`,
        [session.id, session.tenantId]
      ),
      d1First<{ department_id: string | null; department: string | null }>(
        `SELECT department_id, department FROM employees WHERE id = ? AND tenant_id = ? LIMIT 1`,
        [body.employeeId, session.tenantId]
      ),
    ]);
    if (!emp) {
      return NextResponse.json({ error: "Employee not found in your company." }, { status: 404 });
    }
    const sameId = Boolean(mgr?.department_id && emp.department_id && mgr.department_id === emp.department_id);
    const sameName = Boolean(
      mgr?.department &&
        emp.department &&
        mgr.department.trim().toLowerCase() === emp.department.trim().toLowerCase()
    );
    if (!sameId && !sameName) {
      return NextResponse.json(
        { error: "Forbidden: you can only assign shifts for employees in your department." },
        { status: 403 }
      );
    }
  }

  await d1Run(
    `UPDATE employees SET shift_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ? AND tenant_id = ?`,
    [body.shiftId, body.employeeId, session.tenantId]
  );

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "ASSIGN_SHIFT",
    entityType: "employee",
    entityId: body.employeeId,
    newValues: { shiftId: body.shiftId },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const url = new URL(request.url);
  let id = url.searchParams.get("id")?.trim() ?? "";
  if (!id) {
    try {
      const body = (await request.json()) as { id?: string };
      id = (body.id ?? "").trim();
    } catch {
      // ignore empty body
    }
  }

  if (!id) {
    return NextResponse.json({ error: "Shift id is required." }, { status: 400 });
  }

  const existing = await d1First<{ id: string; name: string }>(
    `SELECT id, name FROM shifts WHERE id = ? AND tenant_id = ?`,
    [id, session.tenantId]
  );
  if (!existing) {
    return NextResponse.json({ error: "Shift not found for your company." }, { status: 404 });
  }

  await d1Run(`DELETE FROM shifts WHERE id = ? AND tenant_id = ?`, [id, session.tenantId]);

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "DELETE_SHIFT",
    entityType: "shift",
    entityId: id,
    oldValues: { name: existing.name },
  });

  return NextResponse.json({ ok: true });
}

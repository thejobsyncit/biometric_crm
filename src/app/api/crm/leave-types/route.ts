import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";
import { getIstDateString } from "@/lib/time/ist";

const DEFAULT_LEAVE_TYPES = [
  { suffix: "lt-cl", code: "CL", name: "Casual Leave", quota: 12, isPaid: 1 },
  { suffix: "lt-sl", code: "SL", name: "Sick Leave", quota: 8, isPaid: 1 },
  { suffix: "lt-el", code: "EL", name: "Earned Leave", quota: 15, isPaid: 1 },
  { suffix: "lt-lop", code: "LOP", name: "Loss of Pay", quota: 0, isPaid: 0 },
];

export async function GET() {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let leaveTypes = await d1All<{
    id: string;
    code: string;
    name: string;
    annual_quota: number;
    is_paid: number;
  }>(
    `SELECT id, code, name, annual_quota, is_paid
     FROM leave_types
     WHERE tenant_id = ?
     ORDER BY code ASC`,
    [session.tenantId]
  );

  if (leaveTypes.length === 0) {
    for (const d of DEFAULT_LEAVE_TYPES) {
      await d1Run(
        `INSERT OR IGNORE INTO leave_types (id, tenant_id, code, name, annual_quota, is_paid)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [`${session.tenantId}-${d.suffix}`, session.tenantId, d.code, d.name, d.quota, d.isPaid]
      );
    }
    leaveTypes = await d1All(
      `SELECT id, code, name, annual_quota, is_paid
       FROM leave_types
       WHERE tenant_id = ?
       ORDER BY code ASC`,
      [session.tenantId]
    );
  }

  return NextResponse.json({ leaveTypes });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    id?: string;
    code?: string;
    name?: string;
    annualQuota?: number;
    isPaid?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const code = (body.code ?? "").trim().toUpperCase().slice(0, 12);
  const name = (body.name ?? "").trim();
  const annualQuota = Math.max(0, Number(body.annualQuota ?? 0));
  const isPaid = body.isPaid === false ? 0 : 1;

  if (!code || !name || Number.isNaN(annualQuota)) {
    return NextResponse.json(
      { error: "Code, name, and valid annual quota are required." },
      { status: 400 }
    );
  }

  const yearNum = Number(getIstDateString().slice(0, 4));

  if (body.id) {
    const existing = await d1First<{ id: string }>(
      `SELECT id FROM leave_types WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [body.id, session.tenantId]
    );
    if (!existing) {
      return NextResponse.json({ error: "Leave type not found in your company." }, { status: 404 });
    }

    await d1Run(
      `UPDATE leave_types
       SET code = ?, name = ?, annual_quota = ?, is_paid = ?
       WHERE id = ? AND tenant_id = ?`,
      [code, name, annualQuota, isPaid, body.id, session.tenantId]
    );

    // Sync current year allocated_days for all employees in this company
    await d1Run(
      `UPDATE leave_balances
       SET allocated_days = ?
       WHERE tenant_id = ? AND leave_type_id = ? AND year = ?`,
      [annualQuota, session.tenantId, body.id, yearNum]
    );

    await logAudit({
      tenantId: session.tenantId,
      actorScope: "customer",
      actorId: session.id,
      action: "UPDATE_LEAVE_TYPE",
      entityType: "leave_type",
      entityId: body.id,
      newValues: { code, name, annualQuota, isPaid },
    });

    return NextResponse.json({ ok: true, id: body.id });
  }

  const duplicate = await d1First<{ id: string }>(
    `SELECT id FROM leave_types WHERE tenant_id = ? AND UPPER(code) = ? LIMIT 1`,
    [session.tenantId, code]
  );
  if (duplicate) {
    return NextResponse.json(
      { error: `Leave code '${code}' already exists for your company.` },
      { status: 409 }
    );
  }

  const newId = `lt-${crypto.randomUUID().slice(0, 8)}`;
  await d1Run(
    `INSERT INTO leave_types (id, tenant_id, code, name, annual_quota, is_paid)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [newId, session.tenantId, code, name, annualQuota, isPaid]
  );

  // Initialize balances for active employees in this company
  if (annualQuota > 0) {
    const emps = await d1All<{ id: string }>(
      `SELECT id FROM employees WHERE tenant_id = ? AND is_active = 1`,
      [session.tenantId]
    );
    for (const emp of emps) {
      await d1Run(
        `INSERT OR IGNORE INTO leave_balances (id, tenant_id, employee_id, leave_type_id, year, allocated_days, used_days)
         VALUES (?, ?, ?, ?, ?, ?, 0)`,
        [`lb-${emp.id}-${newId}`, session.tenantId, emp.id, newId, yearNum, annualQuota]
      );
    }
  }

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "CREATE_LEAVE_TYPE",
    entityType: "leave_type",
    entityId: newId,
    newValues: { code, name, annualQuota, isPaid },
  });

  return NextResponse.json({ ok: true, id: newId }, { status: 201 });
}

export async function DELETE(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "Leave type id is required." }, { status: 400 });
  }

  const used = await d1First<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM leave_requests WHERE tenant_id = ? AND leave_type_id = ?`,
    [session.tenantId, id]
  );
  if ((used?.cnt ?? 0) > 0) {
    return NextResponse.json(
      { error: "Cannot delete leave type that already has leave requests. Set its quota to 0 instead." },
      { status: 409 }
    );
  }

  await d1Run(`DELETE FROM leave_balances WHERE tenant_id = ? AND leave_type_id = ?`, [
    session.tenantId,
    id,
  ]);
  await d1Run(`DELETE FROM leave_types WHERE tenant_id = ? AND id = ?`, [session.tenantId, id]);

  return NextResponse.json({ ok: true });
}

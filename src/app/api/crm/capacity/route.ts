import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1Run } from "@/lib/db/d1";
import { checkEmployeeCapacity } from "@/lib/db/usage-sync";

export async function GET() {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const [capacity, requests] = await Promise.all([
    checkEmployeeCapacity(session.tenantId),
    d1All(
      `SELECT id, current_limit, requested_limit, reason, status, reviewer_note, created_at, reviewed_at
       FROM capacity_increase_requests
       WHERE tenant_id = ?
       ORDER BY created_at DESC`,
      [session.tenantId]
    ),
  ]);

  return NextResponse.json({ capacity: capacity.metrics, requests });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { requestedLimit?: number; reason?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { metrics } = await checkEmployeeCapacity(session.tenantId);
  const requestedLimit = Number(body.requestedLimit ?? 0);
  const reason = (body.reason ?? "").trim();

  if (!Number.isInteger(requestedLimit) || requestedLimit <= metrics.maxEmployees) {
    return NextResponse.json(
      { error: `Requested limit must be greater than current limit (${metrics.maxEmployees}).` },
      { status: 400 }
    );
  }
  if (!reason) {
    return NextResponse.json({ error: "Reason is required." }, { status: 400 });
  }

  const id = `cap-${crypto.randomUUID().slice(0, 8)}`;
  await d1Run(
    `INSERT INTO capacity_increase_requests (id, tenant_id, requested_by_employee_id, current_limit, requested_limit, reason, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    [id, session.tenantId, session.id, metrics.maxEmployees, requestedLimit, reason]
  );

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "REQUEST_CAPACITY_INCREASE",
    entityType: "capacity_request",
    entityId: id,
    newValues: { currentLimit: metrics.maxEmployees, requestedLimit },
  });

  return NextResponse.json({ ok: true, id }, { status: 201 });
}

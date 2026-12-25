import { NextResponse } from "next/server";
import { logAudit, requireProviderAuth } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";

export async function GET() {
  const auth = await requireProviderAuth(["platform_admin", "project_manager"]);
  if ("error" in auth) return auth.error;

  const requests = await d1All(
    `SELECT r.id, r.tenant_id, c.tenant_code, c.name AS company_name,
            r.current_limit, r.requested_limit, r.reason, r.status,
            r.reviewer_note, r.created_at, r.reviewed_at
     FROM capacity_increase_requests r
     JOIN companies c ON c.id = r.tenant_id
     ORDER BY r.created_at DESC`
  );

  return NextResponse.json({ requests });
}

export async function PATCH(request: Request) {
  const auth = await requireProviderAuth(["platform_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { id?: string; action?: "approve" | "reject"; reviewerNote?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.id || !body.action) {
    return NextResponse.json({ error: "Request id and action are required." }, { status: 400 });
  }

  const reqRow = await d1First<{
    id: string;
    tenant_id: string;
    requested_limit: number;
    status: string;
  }>(
    `SELECT id, tenant_id, requested_limit, status FROM capacity_increase_requests WHERE id = ?`,
    [body.id]
  );

  if (!reqRow) {
    return NextResponse.json({ error: "Capacity request not found." }, { status: 404 });
  }

  const nextStatus = body.action === "approve" ? "approved" : "rejected";
  await d1Run(
    `UPDATE capacity_increase_requests
     SET status = ?,
         reviewed_by_provider_id = ?,
         reviewer_note = ?,
         reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?`,
    [nextStatus, session.id, body.reviewerNote?.trim() || null, reqRow.id]
  );

  if (nextStatus === "approved") {
    await d1Run(
      `UPDATE companies
       SET max_employees = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
      [reqRow.requested_limit, reqRow.tenant_id]
    );
  }

  await logAudit({
    tenantId: reqRow.tenant_id,
    actorScope: "provider",
    actorId: session.id,
    action: nextStatus === "approved" ? "APPROVE_CAPACITY_INCREASE" : "REJECT_CAPACITY_INCREASE",
    entityType: "capacity_request",
    entityId: reqRow.id,
    newValues: { status: nextStatus, requestedLimit: reqRow.requested_limit },
  });

  return NextResponse.json({ ok: true, status: nextStatus });
}

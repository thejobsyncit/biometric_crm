import { NextResponse } from "next/server";
import { logAudit, requireProviderAuth } from "@/lib/auth/guards";
import { d1All, d1Run } from "@/lib/db/d1";

export async function GET() {
  const auth = await requireProviderAuth([
    "platform_admin",
    "project_manager",
    "support_engineer",
  ]);
  if ("error" in auth) return auth.error;

  const [tickets, assignees] = await Promise.all([
    d1All(
      `SELECT st.id, st.ticket_number, st.tenant_id, c.tenant_code, c.name AS company_name,
              st.category, st.priority, st.subject, st.description, st.status,
              st.escalation_stage, st.dept_head_note, st.company_admin_note,
              st.assigned_to_provider_id, pu.full_name AS assignee_name,
              st.resolution_note, st.created_at, st.updated_at, st.resolved_at
       FROM support_tickets st
       LEFT JOIN companies c ON c.id = st.tenant_id
       LEFT JOIN provider_users pu ON pu.id = st.assigned_to_provider_id
       WHERE st.escalation_stage = 'provider' OR st.created_by_provider_id IS NOT NULL OR st.status IN ('resolved', 'closed')
       ORDER BY st.created_at DESC`
    ),
    d1All(
      `SELECT id, staff_code, full_name, role
       FROM provider_users
       WHERE is_active = 1 AND role IN ('support_engineer', 'project_manager', 'device_manager')
       ORDER BY full_name ASC`
    ),
  ]);

  return NextResponse.json({ tickets, assignees });
}

export async function PATCH(request: Request) {
  const auth = await requireProviderAuth([
    "platform_admin",
    "project_manager",
    "support_engineer",
  ]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    id?: string;
    status?: "open" | "in_progress" | "pending" | "resolved" | "closed";
    assignedToProviderId?: string | null;
    resolutionNote?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: "Ticket id is required." }, { status: 400 });
  }

  await d1Run(
    `UPDATE support_tickets
     SET status = COALESCE(?, status),
         escalation_stage = CASE WHEN ? IN ('resolved', 'closed') THEN 'resolved' ELSE escalation_stage END,
         assigned_to_provider_id = COALESCE(?, assigned_to_provider_id),
         resolution_note = COALESCE(?, resolution_note),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
         resolved_at = CASE WHEN ? IN ('resolved', 'closed') THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE resolved_at END
     WHERE id = ?`,
    [
      body.status ?? null,
      body.status ?? "",
      body.assignedToProviderId ?? null,
      body.resolutionNote ?? null,
      body.status ?? "",
      body.id,
    ]
  );

  await logAudit({
    tenantId: null,
    actorScope: "provider",
    actorId: session.id,
    action: "UPDATE_SUPPORT_TICKET",
    entityType: "support_ticket",
    entityId: body.id,
    newValues: body as Record<string, unknown>,
  });

  return NextResponse.json({ ok: true });
}

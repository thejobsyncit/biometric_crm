import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1Run } from "@/lib/db/d1";

export async function GET() {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const isScopedToSelf = session.role === "employee";
  const tickets = await d1All(
    isScopedToSelf
      ? `SELECT id, ticket_number, category, priority, subject, description, status, resolution_note, created_at, updated_at
         FROM support_tickets
         WHERE tenant_id = ? AND created_by_employee_id = ?
         ORDER BY created_at DESC`
      : `SELECT st.id, st.ticket_number, st.category, st.priority, st.subject, st.description,
                st.status, st.resolution_note, st.created_at, st.updated_at,
                e.employee_code, e.full_name AS reporter_name
         FROM support_tickets st
         LEFT JOIN employees e ON e.id = st.created_by_employee_id
         WHERE st.tenant_id = ?
         ORDER BY st.created_at DESC`,
    isScopedToSelf ? [session.tenantId, session.id] : [session.tenantId]
  );

  return NextResponse.json({ tickets });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { category?: string; priority?: string; subject?: string; description?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const subject = (body.subject ?? "").trim();
  const description = (body.description ?? "").trim();
  if (!subject || !description) {
    return NextResponse.json({ error: "Subject and description are required." }, { status: 400 });
  }

  const id = `tkt-${crypto.randomUUID().slice(0, 8)}`;
  const ticketNumber = `TKT-${String(Date.now()).slice(-5)}`;

  await d1Run(
    `INSERT INTO support_tickets (id, ticket_number, tenant_id, created_by_employee_id, category, priority, subject, description, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
    [
      id,
      ticketNumber,
      session.tenantId,
      session.id,
      body.category || "general",
      body.priority || "medium",
      subject,
      description,
    ]
  );

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "CREATE_SUPPORT_TICKET",
    entityType: "support_ticket",
    entityId: id,
    newValues: { ticketNumber, subject },
  });

  return NextResponse.json({ ok: true, id, ticketNumber }, { status: 201 });
}

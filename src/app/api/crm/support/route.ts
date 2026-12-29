import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";

export async function GET() {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  if (session.role === "employee") {
    const tickets = await d1All(
      `SELECT id, ticket_number, category, priority, subject, description, status,
              escalation_stage, dept_head_note, company_admin_note, resolution_note,
              created_at, updated_at
       FROM support_tickets
       WHERE tenant_id = ? AND created_by_employee_id = ?
       ORDER BY created_at DESC`,
      [session.tenantId, session.id]
    );
    return NextResponse.json({ tickets });
  }

  if (session.role === "manager") {
    const tickets = await d1All(
      `SELECT st.id, st.ticket_number, st.category, st.priority, st.subject, st.description,
              st.status, st.escalation_stage, st.department_id, st.dept_head_note,
              st.company_admin_note, st.resolution_note, st.created_at, st.updated_at,
              e.employee_code, e.full_name AS reporter_name, e.department AS reporter_department
       FROM support_tickets st
       LEFT JOIN employees e ON e.id = st.created_by_employee_id
       WHERE st.tenant_id = ?
         AND (st.department_id = ? OR ? IS NULL OR st.department_id IS NULL)
       ORDER BY CASE WHEN st.escalation_stage = 'department_head' THEN 0 ELSE 1 END, st.created_at DESC`,
      [session.tenantId, session.departmentId, session.departmentId]
    );
    return NextResponse.json({ tickets });
  }

  const priorityStage = session.role === "hr_admin" ? "hr_admin" : "company_admin";
  const tickets = await d1All(
    `SELECT st.id, st.ticket_number, st.category, st.priority, st.subject, st.description,
            st.status, st.escalation_stage, st.department_id, st.dept_head_note,
            st.company_admin_note, st.resolution_note, st.created_at, st.updated_at,
            e.employee_code, e.full_name AS reporter_name, e.department AS reporter_department
     FROM support_tickets st
     LEFT JOIN employees e ON e.id = st.created_by_employee_id
     WHERE st.tenant_id = ?
     ORDER BY CASE WHEN st.escalation_stage = ? THEN 0 ELSE 1 END, st.created_at DESC`,
    [session.tenantId, priorityStage]
  );

  return NextResponse.json({ tickets });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    category?: string;
    priority?: string;
    subject?: string;
    description?: string;
    targetStage?: "hr_admin" | "company_admin";
  };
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

  // Escalation starts at Department Head for employees, HR/Company Admin for managers, Provider for admins
  const initialStage =
    session.role === "employee"
      ? "department_head"
      : session.role === "manager"
        ? body.targetStage === "hr_admin"
          ? "hr_admin"
          : "company_admin"
        : "provider";

  const recentDup = await d1First<{ id: string; ticket_number: string; escalation_stage: string }>(
    `SELECT id, ticket_number, escalation_stage
     FROM support_tickets
     WHERE tenant_id = ? AND created_by_employee_id = ? AND LOWER(subject) = LOWER(?)
       AND status = 'open' AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-60 seconds')
     LIMIT 1`,
    [session.tenantId, session.id, subject]
  );
  if (recentDup) {
    return NextResponse.json(
      {
        ok: true,
        id: recentDup.id,
        ticketNumber: recentDup.ticket_number,
        escalationStage: recentDup.escalation_stage,
        deduplicated: true,
      },
      { status: 200 }
    );
  }

  const id = `tkt-${crypto.randomUUID().slice(0, 8)}`;
  const ticketNumber = `TKT-${String(Date.now()).slice(-5)}`;

  await d1Run(
    `INSERT INTO support_tickets (
       id, ticket_number, tenant_id, created_by_employee_id, department_id,
       category, priority, subject, description, status, escalation_stage
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
    [
      id,
      ticketNumber,
      session.tenantId,
      session.id,
      session.departmentId ?? null,
      body.category || "general",
      body.priority || "medium",
      subject,
      description,
      initialStage,
    ]
  );

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "CREATE_SUPPORT_TICKET",
    entityType: "support_ticket",
    entityId: id,
    newValues: { ticketNumber, subject, escalationStage: initialStage },
  });

  return NextResponse.json({ ok: true, id, ticketNumber, escalationStage: initialStage }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireCustomerAuth(["manager", "hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    id?: string;
    action?: "forward_to_hr" | "forward_to_company_admin" | "forward_to_provider" | "resolve";
    note?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.id || !body.action) {
    return NextResponse.json({ error: "Ticket id and action are required." }, { status: 400 });
  }

  const ticket = await d1First<{ id: string; escalation_stage: string }>(
    `SELECT id, escalation_stage FROM support_tickets WHERE id = ? AND tenant_id = ? LIMIT 1`,
    [body.id, session.tenantId]
  );
  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found in your company." }, { status: 404 });
  }

  const note = (body.note ?? "").trim() || null;

  if (body.action === "forward_to_hr") {
    if (session.role !== "manager" && session.role !== "super_admin") {
      return NextResponse.json({ error: "Only Department Head can forward tickets to HR." }, { status: 403 });
    }
    await d1Run(
      `UPDATE support_tickets
       SET escalation_stage = 'hr_admin',
           status = 'in_progress',
           dept_head_note = COALESCE(?, dept_head_note),
           dept_head_action_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND tenant_id = ?`,
      [note, body.id, session.tenantId]
    );
  } else if (body.action === "forward_to_company_admin") {
    if (session.role !== "manager" && session.role !== "hr_admin" && session.role !== "super_admin") {
      return NextResponse.json({ error: "Only Department Head or HR Admin can forward to Company Admin." }, { status: 403 });
    }
    await d1Run(
      `UPDATE support_tickets
       SET escalation_stage = 'company_admin',
           status = 'in_progress',
           dept_head_note = COALESCE(?, dept_head_note),
           dept_head_action_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND tenant_id = ?`,
      [note, body.id, session.tenantId]
    );
  } else if (body.action === "forward_to_provider") {
    if (session.role !== "super_admin") {
      return NextResponse.json({ error: "Only Company Super Admin can escalate tickets to the Provider." }, { status: 403 });
    }
    await d1Run(
      `UPDATE support_tickets
       SET escalation_stage = 'provider',
           status = 'in_progress',
           company_admin_note = COALESCE(?, company_admin_note),
           company_admin_action_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND tenant_id = ?`,
      [note, body.id, session.tenantId]
    );
  } else if (body.action === "resolve") {
    await d1Run(
      `UPDATE support_tickets
       SET escalation_stage = 'resolved',
           status = 'resolved',
           resolution_note = COALESCE(?, 'Resolved internally.'),
           resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND tenant_id = ?`,
      [note, body.id, session.tenantId]
    );
  } else {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: `TICKET_${body.action.toUpperCase()}`,
    entityType: "support_ticket",
    entityId: body.id,
    newValues: { note },
  });

  return NextResponse.json({ ok: true });
}

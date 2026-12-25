import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1Run } from "@/lib/db/d1";

export async function GET() {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;

  const holidays = await d1All(
    `SELECT id, holiday_date, name, is_optional
     FROM company_holidays
     WHERE tenant_id = ?
     ORDER BY holiday_date ASC`,
    [auth.session.tenantId]
  );
  return NextResponse.json({ holidays });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { holidayDate?: string; name?: string; isOptional?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const holidayDate = (body.holidayDate ?? "").trim();
  const name = (body.name ?? "").trim();
  if (!holidayDate || !name) {
    return NextResponse.json({ error: "holidayDate and name are required." }, { status: 400 });
  }

  const id = `hol-${crypto.randomUUID().slice(0, 8)}`;
  await d1Run(
    `INSERT INTO company_holidays (id, tenant_id, holiday_date, name, is_optional, created_by)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(tenant_id, holiday_date) DO UPDATE SET name = excluded.name, is_optional = excluded.is_optional`,
    [id, session.tenantId, holidayDate, name, body.isOptional ? 1 : 0, session.id]
  );

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "UPSERT_HOLIDAY",
    entityType: "company_holiday",
    entityId: id,
    newValues: { holidayDate, name },
  });

  return NextResponse.json({ ok: true, id }, { status: 201 });
}

export async function DELETE(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });

  await d1Run(`DELETE FROM company_holidays WHERE id = ? AND tenant_id = ?`, [
    id,
    auth.session.tenantId,
  ]);
  return NextResponse.json({ ok: true });
}

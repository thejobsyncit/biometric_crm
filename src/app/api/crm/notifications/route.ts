import { NextResponse } from "next/server";
import { getCustomerSession, getProviderSession } from "@/lib/auth/guards";
import { d1All, d1Run } from "@/lib/db/d1";

export async function GET(request: Request) {
  const scope = new URL(request.url).searchParams.get("scope") === "provider" ? "provider" : "customer";

  if (scope === "provider") {
    const session = await getProviderSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const notifications = await d1All(
      `SELECT id, title, message, severity, is_read, created_at
       FROM notifications
       WHERE recipient_scope = 'provider' AND recipient_id = ?
       ORDER BY created_at DESC LIMIT 20`,
      [session.id]
    );
    return NextResponse.json({ notifications });
  }

  const session = await getCustomerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const notifications = await d1All(
    `SELECT id, title, message, severity, is_read, created_at
     FROM notifications
     WHERE tenant_id = ? AND recipient_scope = 'customer' AND recipient_id = ?
     ORDER BY created_at DESC LIMIT 20`,
    [session.tenantId, session.id]
  );
  return NextResponse.json({ notifications });
}

export async function PATCH(request: Request) {
  let body: { scope?: "customer" | "provider"; id?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (body.scope === "provider") {
    const session = await getProviderSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    await d1Run(
      body.id
        ? `UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_scope = 'provider' AND recipient_id = ?`
        : `UPDATE notifications SET is_read = 1 WHERE recipient_scope = 'provider' AND recipient_id = ?`,
      body.id ? [body.id, session.id] : [session.id]
    );
    return NextResponse.json({ ok: true });
  }

  const session = await getCustomerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await d1Run(
    body.id
      ? `UPDATE notifications SET is_read = 1 WHERE id = ? AND tenant_id = ? AND recipient_scope = 'customer' AND recipient_id = ?`
      : `UPDATE notifications SET is_read = 1 WHERE tenant_id = ? AND recipient_scope = 'customer' AND recipient_id = ?`,
    body.id ? [body.id, session.tenantId, session.id] : [session.tenantId, session.id]
  );
  return NextResponse.json({ ok: true });
}

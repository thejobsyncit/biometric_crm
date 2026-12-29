import { NextResponse } from "next/server";
import { logAudit, requireProviderAuth } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { d1All, d1First, d1Run } from "@/lib/db/d1";
import type { ProviderRole } from "@/lib/types/saas";

const VALID_ROLES: ProviderRole[] = [
  "platform_admin",
  "project_manager",
  "support_engineer",
  "device_manager",
];

export async function GET() {
  const auth = await requireProviderAuth(["platform_admin"]);
  if ("error" in auth) return auth.error;

  const staff = await d1All(
    `SELECT id, staff_code, full_name, email, role, is_active, created_at
     FROM provider_users
     ORDER BY staff_code ASC`
  );
  return NextResponse.json({ staff });
}

export async function POST(request: Request) {
  const auth = await requireProviderAuth(["platform_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { fullName?: string; email?: string; role?: ProviderRole; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const fullName = (body.fullName ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase();
  const role = body.role;
  const password = (body.password ?? "").trim() || "Provider@123";

  if (!fullName || !email || !role || !VALID_ROLES.includes(role)) {
    return NextResponse.json(
      { error: "fullName, email, and valid provider role are required." },
      { status: 400 }
    );
  }

  const dup = await d1First<{ id: string }>(
    `SELECT id FROM provider_users WHERE LOWER(email) = ? LIMIT 1`,
    [email]
  );
  if (dup) {
    return NextResponse.json({ error: "Provider staff email already exists." }, { status: 409 });
  }

  const countRow = await d1First<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM provider_users`);
  const staffCode = `PRV-${String((countRow?.cnt ?? 0) + 1).padStart(4, "0")}`;
  const id = `prv-${crypto.randomUUID().slice(0, 8)}`;
  const hash = await hashPassword(password);

  await d1Run(
    `INSERT INTO provider_users (id, staff_code, full_name, email, role, password_hash, is_active, created_by)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
    [id, staffCode, fullName, email, role, hash, session.id]
  );

  await logAudit({
    tenantId: null,
    actorScope: "provider",
    actorId: session.id,
    action: "CREATE_PROVIDER_STAFF",
    entityType: "provider_user",
    entityId: id,
    newValues: { staffCode, email, role },
  });

  return NextResponse.json({ ok: true, id, staffCode, email, tempPassword: password }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireProviderAuth(["platform_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    id?: string;
    fullName?: string;
    email?: string;
    role?: ProviderRole;
    password?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!body.id) return NextResponse.json({ error: "id is required." }, { status: 400 });

  const existing = await d1First<{ id: string; staff_code: string; email: string; role: string }>(
    `SELECT id, staff_code, email, role FROM provider_users WHERE id = ?`,
    [body.id]
  );
  if (!existing) {
    return NextResponse.json({ error: "Provider staff not found." }, { status: 404 });
  }

  // Edit profile details if any edit field is supplied
  const isEdit =
    body.fullName !== undefined ||
    body.email !== undefined ||
    body.role !== undefined ||
    (body.password !== undefined && body.password.trim().length > 0);

  if (isEdit) {
    const fullName = (body.fullName ?? "").trim();
    const email = (body.email ?? "").trim().toLowerCase();
    const role = body.role;
    if (!fullName || !email || !role || !VALID_ROLES.includes(role)) {
      return NextResponse.json(
        { error: "fullName, email, and valid provider role are required." },
        { status: 400 }
      );
    }

    const dup = await d1First<{ id: string }>(
      `SELECT id FROM provider_users WHERE LOWER(email) = ? AND id != ? LIMIT 1`,
      [email, body.id]
    );
    if (dup) {
      return NextResponse.json({ error: "Another provider staff already uses this email." }, { status: 409 });
    }

    const newPassword = (body.password ?? "").trim();
    if (newPassword.length > 0) {
      if (newPassword.length < 8) {
        return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
      }
      const hash = await hashPassword(newPassword);
      await d1Run(
        `UPDATE provider_users
         SET full_name = ?, email = ?, role = ?, password_hash = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
        [fullName, email, role, hash, body.id]
      );
    } else {
      await d1Run(
        `UPDATE provider_users
         SET full_name = ?, email = ?, role = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
        [fullName, email, role, body.id]
      );
    }

    await logAudit({
      tenantId: null,
      actorScope: "provider",
      actorId: session.id,
      action: "UPDATE_PROVIDER_STAFF",
      entityType: "provider_user",
      entityId: body.id,
      newValues: { fullName, email, role, passwordChanged: newPassword.length > 0 },
    });

    return NextResponse.json({ ok: true });
  }

  // Toggle Active / Inactive
  if (body.id === session.id) {
    return NextResponse.json({ error: "You cannot deactivate your own active admin account." }, { status: 400 });
  }

  await d1Run(
    `UPDATE provider_users
     SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?`,
    [body.id]
  );

  await logAudit({
    tenantId: null,
    actorScope: "provider",
    actorId: session.id,
    action: "TOGGLE_PROVIDER_STAFF_STATUS",
    entityType: "provider_user",
    entityId: body.id,
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const auth = await requireProviderAuth(["platform_admin"]);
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
    return NextResponse.json({ error: "Staff id is required." }, { status: 400 });
  }
  if (id === session.id) {
    return NextResponse.json({ error: "You cannot delete your own logged-in admin account." }, { status: 400 });
  }

  const existing = await d1First<{ id: string; staff_code: string; email: string }>(
    `SELECT id, staff_code, email FROM provider_users WHERE id = ?`,
    [id]
  );
  if (!existing) {
    return NextResponse.json({ error: "Provider staff not found." }, { status: 404 });
  }

  await d1Run(`DELETE FROM provider_users WHERE id = ?`, [id]);

  await logAudit({
    tenantId: null,
    actorScope: "provider",
    actorId: session.id,
    action: "DELETE_PROVIDER_STAFF",
    entityType: "provider_user",
    entityId: id,
    oldValues: { staffCode: existing.staff_code, email: existing.email },
  });

  return NextResponse.json({ ok: true });
}

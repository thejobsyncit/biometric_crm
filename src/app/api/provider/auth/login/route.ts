import { NextResponse } from "next/server";
import {
  buildSessionCookieOptions,
  PROVIDER_SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  signSessionToken,
} from "@/lib/auth/crypto-session";
import { logLoginActivity } from "@/lib/auth/guards";
import { verifyPassword } from "@/lib/auth/password";
import { d1First } from "@/lib/db/d1";
import {
  PROVIDER_ROLE_HOME,
  type ProviderRole,
  type ProviderSession,
} from "@/lib/types/saas";

interface ProviderLoginRow {
  id: string;
  staff_code: string;
  full_name: string;
  email: string;
  role: ProviderRole;
  password_hash: string;
  permissions_json: string;
  is_active: number;
}

export async function POST(request: Request) {
  let body: { identifier?: string; email?: string; password?: string; expectedRole?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const identifier = (body.identifier ?? body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const expectedRole = body.expectedRole?.trim();

  if (!identifier || !password) {
    return NextResponse.json(
      { error: "Provider Staff ID / email and password are required." },
      { status: 400 }
    );
  }

  const row = await d1First<ProviderLoginRow>(
    `SELECT id, staff_code, full_name, email, role, password_hash, permissions_json, is_active
     FROM provider_users
     WHERE is_active = 1
       AND (LOWER(staff_code) = ? OR LOWER(email) = ?)
     LIMIT 1`,
    [identifier, identifier]
  );

  if (!row) {
    await logLoginActivity({
      tenantId: null,
      actorScope: "provider",
      actorId: null,
      actorRole: null,
      eventType: "failed_login",
      request,
    });
    return NextResponse.json(
      { error: "Invalid Provider Admin Portal credentials." },
      { status: 401 }
    );
  }

  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    await logLoginActivity({
      tenantId: null,
      actorScope: "provider",
      actorId: row.id,
      actorRole: row.role,
      eventType: "failed_login",
      request,
    });
    return NextResponse.json(
      { error: "Invalid Provider Admin Portal credentials." },
      { status: 401 }
    );
  }

  if (expectedRole && row.role !== expectedRole) {
    return NextResponse.json(
      { error: `This account is registered as "${row.role.replace("_", " ")}".` },
      { status: 403 }
    );
  }

  let permissions: Record<string, boolean> = {};
  try {
    permissions = JSON.parse(row.permissions_json || "{}");
  } catch {
    permissions = {};
  }

  const session: ProviderSession = {
    scope: "provider",
    id: row.id,
    staffCode: row.staff_code,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    permissions,
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
  };

  const token = await signSessionToken(session);
  const redirectTo = PROVIDER_ROLE_HOME[session.role];

  await logLoginActivity({
    tenantId: null,
    actorScope: "provider",
    actorId: session.id,
    actorRole: session.role,
    eventType: "login",
    request,
  });

  const response = NextResponse.json({ user: session, redirectTo });
  response.cookies.set(PROVIDER_SESSION_COOKIE, token, buildSessionCookieOptions());
  return response;
}

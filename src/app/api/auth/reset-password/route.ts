import { NextResponse } from "next/server";
import {
  buildSessionCookieOptions,
  CRM_SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  signSessionToken,
} from "@/lib/auth/crypto-session";
import { getCustomerSession, logAudit } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { d1Run } from "@/lib/db/d1";
import { CUSTOMER_ROLE_HOME, type CustomerSession } from "@/lib/types/saas";

export async function POST(request: Request) {
  const currentUser = await getCustomerSession();
  if (!currentUser) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let body: { newPassword?: string; confirmPassword?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const newPassword = body.newPassword ?? "";
  const confirmPassword = body.confirmPassword ?? newPassword;

  if (newPassword.length < 8) {
    return NextResponse.json(
      { error: "New password must be at least 8 characters long." },
      { status: 400 }
    );
  }

  if (newPassword !== confirmPassword) {
    return NextResponse.json({ error: "Passwords do not match." }, { status: 400 });
  }

  const hashed = await hashPassword(newPassword);
  await d1Run(
    `UPDATE employees
     SET password_hash = ?, must_change_password = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ? AND tenant_id = ?`,
    [hashed, currentUser.id, currentUser.tenantId]
  );

  await logAudit({
    tenantId: currentUser.tenantId,
    actorScope: "customer",
    actorId: currentUser.id,
    action: "PASSWORD_RESET",
    entityType: "employee",
    entityId: currentUser.id,
    newValues: { must_change_password: false },
  });

  const updatedSession: CustomerSession = {
    ...currentUser,
    mustChangePassword: false,
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
  };

  const token = await signSessionToken(updatedSession);
  const redirectTo = CUSTOMER_ROLE_HOME[updatedSession.role];
  const response = NextResponse.json({ user: updatedSession, redirectTo });
  response.cookies.set(CRM_SESSION_COOKIE, token, buildSessionCookieOptions());
  return response;
}

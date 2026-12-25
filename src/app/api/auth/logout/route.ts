import { NextResponse } from "next/server";
import {
  buildSessionCookieOptions,
  CRM_SESSION_COOKIE,
} from "@/lib/auth/crypto-session";
import { getCustomerSession, logLoginActivity } from "@/lib/auth/guards";
import { SESSION_COOKIE_NAME } from "@/lib/auth/navigation";

export async function POST(request: Request) {
  const session = await getCustomerSession();
  if (session) {
    await logLoginActivity({
      tenantId: session.tenantId,
      actorScope: "customer",
      actorId: session.id,
      actorRole: session.role,
      eventType: "logout",
      request,
    });
  }

  const response = NextResponse.json({ ok: true, redirectTo: "/login" });
  response.cookies.set(CRM_SESSION_COOKIE, "", buildSessionCookieOptions(0));
  response.cookies.set(SESSION_COOKIE_NAME, "", buildSessionCookieOptions(0));
  return response;
}

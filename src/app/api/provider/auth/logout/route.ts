import { NextResponse } from "next/server";
import {
  buildSessionCookieOptions,
  PROVIDER_SESSION_COOKIE,
} from "@/lib/auth/crypto-session";
import { getProviderSession, logLoginActivity } from "@/lib/auth/guards";

export async function POST(request: Request) {
  const session = await getProviderSession();
  if (session) {
    await logLoginActivity({
      tenantId: null,
      actorScope: "provider",
      actorId: session.id,
      actorRole: session.role,
      eventType: "logout",
      request,
    });
  }

  const response = NextResponse.json({ ok: true, redirectTo: "/provider/login" });
  response.cookies.set(PROVIDER_SESSION_COOKIE, "", buildSessionCookieOptions(0));
  return response;
}

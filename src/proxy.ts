import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  CRM_SESSION_COOKIE,
  PROVIDER_SESSION_COOKIE,
  verifySessionToken,
} from "@/lib/auth/crypto-session";
import {
  CUSTOMER_ROLE_HOME,
  PROVIDER_ROLE_HOME,
  type CustomerRole,
  type CustomerSession,
  type ProviderRole,
  type ProviderSession,
} from "@/lib/types/saas";

const CUSTOMER_PREFIXES = [
  "/employee",
  "/manager",
  "/team",
  "/hr",
  "/company-admin",
  "/admin",
  "/reset-password",
];

const CUSTOMER_ROLE_ALLOWED: Record<CustomerRole, string[]> = {
  employee: ["/employee"],
  manager: ["/manager", "/team", "/employee"],
  hr_admin: ["/hr", "/employee"],
  super_admin: ["/company-admin", "/hr", "/manager", "/team", "/employee"],
};

const PROVIDER_ROLE_ALLOWED: Record<ProviderRole, string[]> = {
  platform_admin: [
    "/provider/platform",
    "/provider/companies",
    "/provider/company-exits",
    "/provider/operations",
    "/provider/support",
    "/provider/devices",
  ],
  project_manager: [
    "/provider/companies",
    "/provider/company-exits",
    "/provider/operations",
    "/provider/support",
  ],
  support_engineer: ["/provider/support"],
  device_manager: ["/provider/devices"],
};

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // =========================================================================
  // SOFTWARE 2: PROVIDER ADMIN PORTAL (/provider/*) — STRICTLY ISOLATED
  // =========================================================================
  if (pathname === "/provider" || pathname.startsWith("/provider/")) {
    const providerToken = request.cookies.get(PROVIDER_SESSION_COOKIE)?.value;
    const providerSession = await verifySessionToken<ProviderSession>(
      providerToken,
      "provider"
    );

    if (pathname === "/provider/login") {
      if (providerSession) {
        return NextResponse.redirect(
          new URL(PROVIDER_ROLE_HOME[providerSession.role], request.url)
        );
      }
      return NextResponse.next();
    }

    if (!providerSession) {
      return NextResponse.redirect(new URL("/provider/login", request.url));
    }

    if (pathname === "/provider") {
      return NextResponse.redirect(
        new URL(PROVIDER_ROLE_HOME[providerSession.role], request.url)
      );
    }

    const allowed = PROVIDER_ROLE_ALLOWED[providerSession.role] ?? [];
    if (!matchesPrefix(pathname, allowed)) {
      return NextResponse.redirect(
        new URL(PROVIDER_ROLE_HOME[providerSession.role], request.url)
      );
    }

    return NextResponse.next();
  }

  // =========================================================================
  // SOFTWARE 1: CUSTOMER CRM (/login, /employee, /manager, /hr, /company-admin)
  // =========================================================================
  const isLoginPage = pathname === "/login";
  const isCustomerProtected = matchesPrefix(pathname, CUSTOMER_PREFIXES);

  if (!isLoginPage && !isCustomerProtected) {
    return NextResponse.next();
  }

  const crmToken = request.cookies.get(CRM_SESSION_COOKIE)?.value;
  const crmSession = await verifySessionToken<CustomerSession>(crmToken, "customer");

  if (isLoginPage) {
    if (crmSession) {
      const target = crmSession.mustChangePassword
        ? "/reset-password"
        : CUSTOMER_ROLE_HOME[crmSession.role];
      return NextResponse.redirect(new URL(target, request.url));
    }
    return NextResponse.next();
  }

  if (!crmSession) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (crmSession.mustChangePassword) {
    if (pathname !== "/reset-password") {
      return NextResponse.redirect(new URL("/reset-password", request.url));
    }
    return NextResponse.next();
  }

  if (pathname === "/reset-password") {
    return NextResponse.redirect(
      new URL(CUSTOMER_ROLE_HOME[crmSession.role], request.url)
    );
  }

  const allowed = CUSTOMER_ROLE_ALLOWED[crmSession.role] ?? [];
  if (!matchesPrefix(pathname, allowed)) {
    return NextResponse.redirect(
      new URL(CUSTOMER_ROLE_HOME[crmSession.role], request.url)
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/login",
    "/reset-password",
    "/employee/:path*",
    "/manager/:path*",
    "/team/:path*",
    "/hr/:path*",
    "/company-admin/:path*",
    "/admin/:path*",
    "/provider",
    "/provider/:path*",
  ],
};

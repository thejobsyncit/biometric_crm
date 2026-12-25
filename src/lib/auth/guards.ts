// src/lib/auth/guards.ts
// Server-side authentication, role authorization, tenant isolation, and audit logging guards.

import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  CRM_SESSION_COOKIE,
  PROVIDER_SESSION_COOKIE,
  verifySessionToken,
} from "@/lib/auth/crypto-session";
import { d1First, d1Run } from "@/lib/db/d1";
import type {
  CustomerRole,
  CustomerSession,
  ManagerPermissions,
  ProviderRole,
  ProviderSession,
} from "@/lib/types/saas";

export async function getCustomerSession(): Promise<CustomerSession | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(CRM_SESSION_COOKIE)?.value;
  return verifySessionToken<CustomerSession>(raw, "customer");
}

export async function getProviderSession(): Promise<ProviderSession | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(PROVIDER_SESSION_COOKIE)?.value;
  return verifySessionToken<ProviderSession>(raw, "provider");
}

export async function requireCustomerAuth(
  allowedRoles?: CustomerRole[]
): Promise<{ session: CustomerSession } | { error: NextResponse }> {
  const session = await getCustomerSession();
  if (!session) {
    return {
      error: NextResponse.json(
        { error: "Customer CRM authentication required." },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return {
      error: NextResponse.json(
        { error: `Forbidden: role '${session.role}' cannot access this resource.` },
        { status: 403 }
      ),
    };
  }

  return { session };
}

export async function requireProviderAuth(
  allowedRoles?: ProviderRole[]
): Promise<{ session: ProviderSession } | { error: NextResponse }> {
  const session = await getProviderSession();
  if (!session) {
    return {
      error: NextResponse.json(
        { error: "Provider Admin Portal authentication required." },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return {
      error: NextResponse.json(
        { error: `Forbidden: provider role '${session.role}' cannot access this resource.` },
        { status: 403 }
      ),
    };
  }

  return { session };
}

export async function getManagerPermissions(
  tenantId: string,
  employeeId: string
): Promise<ManagerPermissions> {
  const row = await d1First<{
    can_approve_leave: number;
    can_forward_leave_to_hr: number;
    can_view_dept_reports: number;
    can_manage_employees: number;
    can_manage_payroll: number;
    can_register_biometric: number;
  }>(
    `SELECT can_approve_leave, can_forward_leave_to_hr, can_view_dept_reports,
            can_manage_employees, can_manage_payroll, can_register_biometric
     FROM company_role_permissions
     WHERE tenant_id = ? AND employee_id = ?
     LIMIT 1`,
    [tenantId, employeeId]
  );

  if (!row) {
    return {
      canApproveLeave: true,
      canForwardLeaveToHr: true,
      canViewDeptReports: true,
      canManageEmployees: false,
      canManagePayroll: false,
      canRegisterBiometric: false,
    };
  }

  return {
    canApproveLeave: Boolean(row.can_approve_leave),
    canForwardLeaveToHr: Boolean(row.can_forward_leave_to_hr),
    canViewDeptReports: Boolean(row.can_view_dept_reports),
    canManageEmployees: Boolean(row.can_manage_employees),
    canManagePayroll: Boolean(row.can_manage_payroll),
    canRegisterBiometric: Boolean(row.can_register_biometric),
  };
}

export async function logLoginActivity(params: {
  tenantId: string | null;
  actorScope: "customer" | "provider";
  actorId: string | null;
  actorRole: string | null;
  eventType: "login" | "logout" | "failed_login";
  request?: Request;
}): Promise<void> {
  try {
    const ip =
      params.request?.headers.get("cf-connecting-ip") ??
      params.request?.headers.get("x-forwarded-for") ??
      null;
    const ua = params.request?.headers.get("user-agent") ?? null;
    await d1Run(
      `INSERT INTO login_activity_logs (tenant_id, actor_scope, actor_id, actor_role, event_type, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        params.tenantId,
        params.actorScope,
        params.actorId,
        params.actorRole,
        params.eventType,
        ip,
        ua,
      ]
    );
  } catch {
    // Never block auth on telemetry write errors
  }
}

export async function logAudit(params: {
  tenantId: string | null;
  actorScope: "customer" | "provider" | "device" | "system";
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    await d1Run(
      `INSERT INTO audit_logs (tenant_id, actor_scope, actor_id, action, entity_type, entity_id, old_values, new_values)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.tenantId,
        params.actorScope,
        params.actorId,
        params.action,
        params.entityType,
        params.entityId,
        params.oldValues ? JSON.stringify(params.oldValues) : null,
        params.newValues ? JSON.stringify(params.newValues) : null,
      ]
    );
  } catch {
    // Never fail primary mutation on audit write issues
  }
}

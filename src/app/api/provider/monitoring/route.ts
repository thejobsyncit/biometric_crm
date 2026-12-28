import { NextResponse } from "next/server";
import { logAudit, requireProviderAuth } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";
import { getIstDateString } from "@/lib/time/ist";

export async function GET() {
  const auth = await requireProviderAuth([
    "platform_admin",
    "project_manager",
    "support_engineer",
  ]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const today = getIstDateString();

  const [companyStats, empTotal, checkedInNow, deviceStats, recentLogins, incidents, settings, auditLogs, providerStaff] =
    await Promise.all([
      d1All<{ status: string; cnt: number }>(
        `SELECT status, COUNT(*) AS cnt FROM companies GROUP BY status`
      ),
      d1First<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM employees`),
      d1First<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM attendance_daily
         WHERE shift_date = ? AND check_in_at IS NOT NULL AND check_out_at IS NULL`,
        [today]
      ),
      d1All<{ auth_status: string; sync_status: string; cnt: number }>(
        `SELECT auth_status, sync_status, COUNT(*) AS cnt
         FROM biometric_devices GROUP BY auth_status, sync_status`
      ),
      d1All(
        `SELECT l.id, c.tenant_code, c.name AS company_name, l.actor_scope, l.actor_role, l.event_type, l.created_at
         FROM login_activity_logs l
         LEFT JOIN companies c ON c.id = l.tenant_id
         ORDER BY l.created_at DESC
         LIMIT 25`
      ),
      d1All(
        `SELECT id, title, severity, component, status, notes, created_at, resolved_at
         FROM platform_incidents
         ORDER BY created_at DESC LIMIT 20`
      ),
      d1All<{ key: string; value: string }>(`SELECT key, value FROM platform_settings`),
      session.role === "platform_admin"
        ? d1All(
            `SELECT a.id, a.tenant_id, a.actor_scope, a.action, a.entity_type, a.entity_id, a.created_at
             FROM audit_logs a
             ORDER BY a.created_at DESC LIMIT 30`
          )
        : Promise.resolve([]),
      session.role === "platform_admin"
        ? d1All(
            `SELECT id, staff_code, full_name, email, role, is_active FROM provider_users ORDER BY staff_code ASC`
          )
        : Promise.resolve([]),
    ]);

  const totalCompanies = companyStats.reduce((s, r) => s + r.cnt, 0);
  const activeCompanies = companyStats.find((r) => r.status === "active")?.cnt ?? 0;

  return NextResponse.json({
    kpis: {
      totalCompanies,
      activeCompanies,
      inactiveCompanies: totalCompanies - activeCompanies,
      totalRegisteredEmployees: empTotal?.cnt ?? 0,
      currentCheckedInEmployees: checkedInNow?.cnt ?? 0,
      totalDevices: deviceStats.reduce((s, d) => s + d.cnt, 0),
      onlineDevices: deviceStats
        .filter((d) => d.auth_status === "authorized" && d.sync_status === "synced")
        .reduce((s, d) => s + d.cnt, 0),
    },
    recentLogins,
    incidents,
    settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
    auditLogs,
    providerStaff,
  });
}

export async function POST(request: Request) {
  const auth = await requireProviderAuth(["platform_admin", "support_engineer"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    action?: "create_incident" | "resolve_incident" | "update_setting";
    id?: string;
    title?: string;
    severity?: "info" | "warning" | "critical";
    component?: string;
    notes?: string;
    key?: string;
    value?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (body.action === "create_incident") {
    const id = `inc-${crypto.randomUUID().slice(0, 8)}`;
    await d1Run(
      `INSERT INTO platform_incidents (id, title, severity, component, status, reported_by, notes)
       VALUES (?, ?, ?, ?, 'open', ?, ?)`,
      [
        id,
        body.title?.trim() || "Platform Incident",
        body.severity || "warning",
        body.component?.trim() || "api",
        session.id,
        body.notes?.trim() || null,
      ]
    );
    return NextResponse.json({ ok: true, id }, { status: 201 });
  }

  if (body.action === "resolve_incident" && body.id) {
    await d1Run(
      `UPDATE platform_incidents
       SET status = 'resolved', resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
      [body.id]
    );
    return NextResponse.json({ ok: true });
  }

  if (body.action === "update_setting" && body.key && body.value !== undefined) {
    if (session.role !== "platform_admin") {
      return NextResponse.json({ error: "Only SaaS Platform Admin can modify platform settings." }, { status: 403 });
    }
    await d1Run(
      `INSERT INTO platform_settings (key, value, updated_by) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      [body.key, body.value, session.id]
    );
    await logAudit({
      tenantId: null,
      actorScope: "provider",
      actorId: session.id,
      action: "UPDATE_PLATFORM_SETTING",
      entityType: "platform_setting",
      entityId: null,
      newValues: { key: body.key, value: body.value },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid action." }, { status: 400 });
}

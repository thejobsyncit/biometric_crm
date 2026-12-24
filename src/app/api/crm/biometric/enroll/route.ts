import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";
import { syncEmployeeUsageEvent } from "@/lib/db/usage-sync";

export async function GET() {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const [devices, enrollments] = await Promise.all([
    d1All(
      `SELECT id, serial_number, device_name, location_label, manufacturer, auth_status, is_active, sync_status, last_heartbeat_at
       FROM biometric_devices
       WHERE tenant_id = ? AND auth_status = 'authorized' AND is_active = 1
       ORDER BY device_name ASC`,
      [session.tenantId]
    ),
    d1All(
      `SELECT be.id, be.employee_id, e.employee_code, e.full_name, be.device_id, d.device_name,
              be.device_user_id, be.verify_mode, be.enrollment_status, be.external_template_ref, be.created_at, be.completed_at
       FROM biometric_enrollments be
       JOIN employees e ON e.id = be.employee_id
       JOIN biometric_devices d ON d.id = be.device_id
       WHERE be.tenant_id = ?
       ORDER BY be.created_at DESC`,
      [session.tenantId]
    ),
  ]);

  return NextResponse.json({ devices, enrollments });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    employeeId?: string;
    deviceId?: string;
    deviceUserId?: string;
    verifyMode?: "rfid" | "fingerprint" | "face" | "palm" | "pin";
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const employeeId = (body.employeeId ?? "").trim();
  const deviceId = (body.deviceId ?? "").trim();
  const deviceUserId = (body.deviceUserId ?? "").trim();
  const verifyMode = body.verifyMode ?? "fingerprint";

  if (!employeeId || !deviceId || !deviceUserId) {
    return NextResponse.json(
      { error: "employeeId, deviceId, and deviceUserId are required." },
      { status: 400 }
    );
  }

  // Verify employee and device both belong to this tenant
  const [emp, device] = await Promise.all([
    d1First<{ id: string }>(
      `SELECT id FROM employees WHERE id = ? AND tenant_id = ? AND is_active = 1`,
      [employeeId, session.tenantId]
    ),
    d1First<{ id: string }>(
      `SELECT id FROM biometric_devices WHERE id = ? AND tenant_id = ? AND auth_status = 'authorized' AND is_active = 1`,
      [deviceId, session.tenantId]
    ),
  ]);

  if (!emp) {
    return NextResponse.json({ error: "Employee not found in your company." }, { status: 404 });
  }
  if (!device) {
    return NextResponse.json(
      { error: "Authorized biometric device not found for your company." },
      { status: 404 }
    );
  }

  // Close any previous active mapping for this slot on this device
  await d1Run(
    `UPDATE employee_device_mappings
     SET effective_to = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE tenant_id = ? AND device_id = ? AND device_user_id = ? AND effective_to IS NULL`,
    [session.tenantId, deviceId, deviceUserId]
  );

  await d1Run(
    `INSERT INTO employee_device_mappings (tenant_id, employee_id, device_id, device_user_id, assigned_by)
     VALUES (?, ?, ?, ?, ?)`,
    [session.tenantId, employeeId, deviceId, deviceUserId, session.id]
  );

  const enrollmentId = `enr-${crypto.randomUUID().slice(0, 8)}`;
  await d1Run(
    `INSERT INTO biometric_enrollments (
       id, tenant_id, employee_id, device_id, device_user_id, verify_mode, enrollment_status, initiated_by
     ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
    [enrollmentId, session.tenantId, employeeId, deviceId, deviceUserId, verifyMode, session.id]
  );

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "INITIATE_BIOMETRIC_ENROLLMENT",
    entityType: "biometric_enrollment",
    entityId: enrollmentId,
    newValues: { employeeId, deviceId, deviceUserId, verifyMode },
  });

  await syncEmployeeUsageEvent({
    tenantId: session.tenantId,
    eventType: "biometric_enrolled",
    employeeId,
    actorId: session.id,
  });

  return NextResponse.json(
    {
      ok: true,
      enrollmentId,
      status: "pending",
      message: "Enrollment queued. Complete biometric scan on the assigned terminal.",
    },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { enrollmentId?: string; status?: "enrolled" | "failed" | "revoked"; externalTemplateRef?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.enrollmentId || !body.status) {
    return NextResponse.json({ error: "enrollmentId and status are required." }, { status: 400 });
  }

  const row = await d1First<{ employee_id: string }>(
    `SELECT employee_id FROM biometric_enrollments WHERE id = ? AND tenant_id = ?`,
    [body.enrollmentId, session.tenantId]
  );

  await d1Run(
    `UPDATE biometric_enrollments
     SET enrollment_status = ?,
         external_template_ref = COALESCE(?, external_template_ref),
         completed_at = CASE WHEN ? = 'enrolled' THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE completed_at END
     WHERE id = ? AND tenant_id = ?`,
    [
      body.status,
      body.externalTemplateRef ?? `DEV-REF-${body.enrollmentId}`,
      body.status,
      body.enrollmentId,
      session.tenantId,
    ]
  );

  if (row && (body.status === "enrolled" || body.status === "revoked")) {
    await syncEmployeeUsageEvent({
      tenantId: session.tenantId,
      eventType: body.status === "enrolled" ? "biometric_enrolled" : "biometric_revoked",
      employeeId: row.employee_id,
      actorId: session.id,
    });
  }

  return NextResponse.json({ ok: true, enrollmentId: body.enrollmentId, status: body.status });
}

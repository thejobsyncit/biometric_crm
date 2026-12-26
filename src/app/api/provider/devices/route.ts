import { NextResponse } from "next/server";
import { logAudit, requireProviderAuth } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { d1All, d1First, d1Run } from "@/lib/db/d1";

export async function GET() {
  const auth = await requireProviderAuth([
    "platform_admin",
    "device_manager",
    "project_manager",
  ]);
  if ("error" in auth) return auth.error;

  const [devices, companies, syncLogs] = await Promise.all([
    d1All(
      `SELECT d.id, d.serial_number, d.device_name, d.location_label, d.manufacturer,
              d.tenant_id, c.tenant_code, c.name AS company_name,
              d.auth_status, d.is_active, d.sync_status, d.last_heartbeat_at, d.last_error, d.created_at
       FROM biometric_devices d
       LEFT JOIN companies c ON c.id = d.tenant_id
       ORDER BY d.created_at DESC`
    ),
    d1All(
      `SELECT id, tenant_code, name, status FROM companies ORDER BY name ASC`
    ),
    d1All(
      `SELECT l.id, l.device_id, d.serial_number, d.device_name, l.event_type, l.status,
              l.records_processed, l.error_message, l.created_at
       FROM device_sync_logs l
       JOIN biometric_devices d ON d.id = l.device_id
       WHERE l.status != 'ok'
          OR l.event_type NOT IN ('event_ingest', 'zkteco_attlog')
          OR l.id = (
            SELECT l2.id FROM device_sync_logs l2
            WHERE l2.device_id = l.device_id
              AND l2.event_type = l.event_type
              AND l2.status = 'ok'
            ORDER BY l2.created_at ASC
            LIMIT 1
          )
       ORDER BY l.created_at DESC
       LIMIT 30`
    ),
  ]);

  return NextResponse.json({ devices, companies, syncLogs });
}

export async function POST(request: Request) {
  const auth = await requireProviderAuth(["platform_admin", "device_manager"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    serialNumber?: string;
    deviceName?: string;
    locationLabel?: string;
    manufacturer?: string;
    tenantId?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const serialNumber = (body.serialNumber ?? "").trim().toUpperCase();
  const deviceName = (body.deviceName ?? "").trim();
  if (!serialNumber || !deviceName) {
    return NextResponse.json(
      { error: "Serial number and device name are required." },
      { status: 400 }
    );
  }

  const dup = await d1First<{ id: string }>(
    `SELECT id FROM biometric_devices WHERE serial_number = ? LIMIT 1`,
    [serialNumber]
  );
  if (dup) {
    return NextResponse.json({ error: `Device ${serialNumber} is already registered.` }, { status: 409 });
  }

  // Need a valid registered_by employee FK or fallback to bootstrap admin
  const bootstrapEmp = await d1First<{ id: string }>(`SELECT id FROM employees LIMIT 1`);
  const id = `dev-${crypto.randomUUID().slice(0, 8)}`;
  const rawToken = `bio_${crypto.randomUUID().replace(/-/g, "")}`;
  const tokenHash = await hashPassword(rawToken);

  await d1Run(
    `INSERT INTO biometric_devices (
       id, tenant_id, serial_number, device_name, location_label, manufacturer,
       auth_status, is_active, device_token_hash, sync_status, registered_by,
       assigned_at
     ) VALUES (?, ?, ?, ?, ?, ?, 'authorized', 1, ?, 'idle', ?, CASE WHEN ? IS NOT NULL THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE NULL END)`,
    [
      id,
      body.tenantId || null,
      serialNumber,
      deviceName,
      body.locationLabel?.trim() || "Main Gate",
      body.manufacturer?.trim() || "generic",
      tokenHash,
      bootstrapEmp?.id ?? "emp-0021",
      body.tenantId || null,
    ]
  );

  await logAudit({
    tenantId: body.tenantId || null,
    actorScope: "provider",
    actorId: session.id,
    action: "DEVICE_REGISTER",
    entityType: "biometric_device",
    entityId: id,
    newValues: { serialNumber, tenantId: body.tenantId || null },
  });

  return NextResponse.json(
    { ok: true, id, serialNumber, deviceToken: rawToken },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireProviderAuth(["platform_admin", "device_manager"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    id?: string;
    action?: "authorize" | "revoke" | "transfer" | "rotate_token";
    tenantId?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.id || !body.action) {
    return NextResponse.json({ error: "Device id and action are required." }, { status: 400 });
  }

  let newRawToken: string | undefined;

  if (body.action === "revoke") {
    await d1Run(
      `UPDATE biometric_devices SET auth_status = 'revoked', is_active = 0 WHERE id = ?`,
      [body.id]
    );
  } else if (body.action === "authorize") {
    await d1Run(
      `UPDATE biometric_devices SET auth_status = 'authorized', is_active = 1 WHERE id = ?`,
      [body.id]
    );
  } else if (body.action === "transfer") {
    await d1Run(
      `UPDATE biometric_devices
       SET tenant_id = ?, assigned_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
      [body.tenantId || null, body.id]
    );
  } else if (body.action === "rotate_token") {
    newRawToken = `bio_${crypto.randomUUID().replace(/-/g, "")}`;
    const tokenHash = await hashPassword(newRawToken);
    await d1Run(
      `UPDATE biometric_devices
       SET device_token_hash = ?, auth_status = 'authorized', is_active = 1
       WHERE id = ?`,
      [tokenHash, body.id]
    );
  }

  await logAudit({
    tenantId: body.tenantId || null,
    actorScope: "provider",
    actorId: session.id,
    action: `DEVICE_${body.action.toUpperCase()}`,
    entityType: "biometric_device",
    entityId: body.id,
    newValues: { action: body.action, tenantId: body.tenantId ?? null },
  });

  return NextResponse.json({ ok: true, ...(newRawToken ? { deviceToken: newRawToken } : {}) });
}

import { NextResponse } from "next/server";
import { verifyPassword } from "@/lib/auth/password";
import { d1First, d1Run } from "@/lib/db/d1";

export async function POST(request: Request) {
  let body: { serialNumber?: string; deviceToken?: string; firmwareVersion?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const serial = (request.headers.get("x-device-serial") ?? body.serialNumber ?? "").trim();
  const token = (request.headers.get("x-device-token") ?? body.deviceToken ?? "").trim();

  if (!serial || !token) {
    return NextResponse.json({ error: "Device credentials required." }, { status: 401 });
  }

  const device = await d1First<{
    id: string;
    tenant_id: string | null;
    auth_status: string;
    is_active: number;
    device_token_hash: string | null;
  }>(
    `SELECT id, tenant_id, auth_status, is_active, device_token_hash
     FROM biometric_devices WHERE serial_number = ? LIMIT 1`,
    [serial]
  );

  if (
    !device ||
    !device.is_active ||
    device.auth_status !== "authorized" ||
    !device.device_token_hash ||
    !(await verifyPassword(token, device.device_token_hash))
  ) {
    return NextResponse.json({ error: "Unauthorized biometric device." }, { status: 403 });
  }

  await d1Run(
    `UPDATE biometric_devices
     SET last_heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
         sync_status = 'synced',
         last_error = NULL
     WHERE id = ?`,
    [device.id]
  );

  await d1Run(
    `INSERT INTO device_sync_logs (device_id, tenant_id, event_type, status, records_processed)
     VALUES (?, ?, 'heartbeat', 'ok', 0)`,
    [device.id, device.tenant_id]
  );

  return NextResponse.json({ ok: true, deviceId: device.id, status: "online" });
}

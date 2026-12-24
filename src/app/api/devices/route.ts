import { NextResponse } from "next/server";
import { requireCustomerAuth } from "@/lib/auth/guards";
import { d1All } from "@/lib/db/d1";

// Returns only authorized biometric terminals assigned to the caller's tenant from Cloudflare D1
export async function GET() {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const [terminals, unmappedPunches] = await Promise.all([
    d1All(
      `SELECT id, serial_number AS serialNumber, device_name AS deviceName,
              location_label AS locationLabel, manufacturer, auth_status AS authStatus,
              sync_status AS syncStatus, last_heartbeat_at AS lastHeartbeatAt, is_active AS isActive
       FROM biometric_devices
       WHERE tenant_id = ?
       ORDER BY device_name ASC`,
      [session.tenantId]
    ),
    d1All(
      `SELECT p.id, d.device_name AS deviceName, p.device_user_id AS deviceUserId,
              p.captured_at AS capturedAt, p.verify_mode AS verifyMode
       FROM raw_biometric_punches p
       JOIN biometric_devices d ON d.id = p.device_id
       WHERE p.tenant_id = ? AND p.employee_id IS NULL
       ORDER BY p.captured_at DESC LIMIT 30`,
      [session.tenantId]
    ),
  ]);

  return NextResponse.json({ terminals, unmappedPunches });
}

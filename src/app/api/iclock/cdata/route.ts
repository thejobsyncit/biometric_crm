import { NextResponse } from "next/server";
import { parseZktecoAttlogBody } from "@/lib/biometric/adapter";
import { getIstDateString } from "@/lib/time/ist";
import { mirrorTenantRecordToCompanyDb } from "@/lib/db/company-sync";
import { d1First, d1Run } from "@/lib/db/d1";

// ZKTeco / eSSL ADMS Push Protocol Endpoint (/api/iclock/cdata)
// Note: Test against physical ZKTeco/eSSL hardware or verified ADMS simulator before production rollout.

export async function GET(request: Request) {
  const sn = (new URL(request.url).searchParams.get("SN") ?? "").trim().toUpperCase();
  if (!sn) {
    return new NextResponse("ERROR: Missing SN", { status: 400 });
  }

  const device = await d1First<{ id: string; tenant_id: string | null; auth_status: string; is_active: number }>(
    `SELECT id, tenant_id, auth_status, is_active FROM biometric_devices WHERE UPPER(serial_number) = ? LIMIT 1`,
    [sn]
  );

  if (!device || !device.is_active || device.auth_status !== "authorized" || !device.tenant_id) {
    return new NextResponse("ERROR: Unauthorized device", { status: 403 });
  }

  await d1Run(
    `UPDATE biometric_devices
     SET last_heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), sync_status = 'synced', last_error = NULL
     WHERE id = ?`,
    [device.id]
  );

  const handshake = [
    `GET OPTION FROM: ${sn}`,
    "ATTLOGStamp=9999",
    "OPERLOGStamp=9999",
    "ErrorDelay=30",
    "Delay=10",
    "TransTimes=00:00;14:05",
    "TransInterval=1",
    "Realtime=1",
    "TimeZone=330",
  ].join("\n");

  return new NextResponse(handshake, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const sn = (url.searchParams.get("SN") ?? "").trim().toUpperCase();
  const table = (url.searchParams.get("table") ?? "ATTLOG").toUpperCase();

  if (!sn) {
    return new NextResponse("ERROR: Missing SN", { status: 400 });
  }

  const device = await d1First<{ id: string; tenant_id: string | null; auth_status: string; is_active: number }>(
    `SELECT id, tenant_id, auth_status, is_active FROM biometric_devices WHERE UPPER(serial_number) = ? LIMIT 1`,
    [sn]
  );

  if (!device || !device.is_active || device.auth_status !== "authorized" || !device.tenant_id) {
    return new NextResponse("ERROR: Unauthorized device", { status: 403 });
  }

  if (table !== "ATTLOG") {
    return new NextResponse("OK: 0", { status: 200, headers: { "Content-Type": "text/plain" } });
  }

  const bodyText = await request.text();
  const events = parseZktecoAttlogBody(bodyText);
  let processed = 0;

  for (const event of events) {
    const dup = await d1First<{ id: string }>(
      `SELECT id FROM raw_biometric_punches WHERE device_id = ? AND device_user_id = ? AND captured_at = ? LIMIT 1`,
      [device.id, event.deviceUserId, event.capturedAt]
    );
    if (dup) continue;

    const mapping = await d1First<{ employee_id: string }>(
      `SELECT employee_id FROM employee_device_mappings
       WHERE tenant_id = ? AND device_user_id = ? AND effective_to IS NULL
         AND (device_id = ? OR device_id IS NULL)
       ORDER BY CASE WHEN device_id = ? THEN 0 ELSE 1 END LIMIT 1`,
      [device.tenant_id, event.deviceUserId, device.id, device.id]
    );

    const employeeId = mapping?.employee_id ?? null;

    await d1Run(
      `INSERT INTO raw_biometric_punches (
         tenant_id, device_id, device_user_id, employee_id, captured_at,
         verify_mode, hardware_status_code, raw_payload
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        device.tenant_id,
        device.id,
        event.deviceUserId,
        employeeId,
        event.capturedAt,
        event.verifyMode,
        event.hardwareStatusCode,
        JSON.stringify(event.rawPayload),
      ]
    );

    if (employeeId) {
      const shiftDate = getIstDateString(event.capturedAt);
      const existing = await d1First<{ id: string; check_in_at: string | null }>(
        `SELECT id, check_in_at FROM attendance_daily WHERE tenant_id = ? AND employee_id = ? AND shift_date = ? LIMIT 1`,
        [device.tenant_id, employeeId, shiftDate]
      );

      if (!existing) {
        await d1Run(
          `INSERT INTO attendance_daily (tenant_id, employee_id, shift_id, shift_date, check_in_at, check_in_source, check_in_verify_mode, status)
           VALUES (?, ?, 'sh-general', ?, ?, 'biometric', ?, 'present')`,
          [device.tenant_id, employeeId, shiftDate, event.capturedAt, event.verifyMode]
        );
      } else {
        const inMs = existing.check_in_at ? new Date(existing.check_in_at).getTime() : new Date(event.capturedAt).getTime();
        const grossMins = Math.max(0, Math.round((new Date(event.capturedAt).getTime() - inMs) / 60000));
        await d1Run(
          `UPDATE attendance_daily
           SET check_out_at = ?, check_out_source = 'biometric', gross_work_mins = ?, net_work_mins = ?,
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ? AND tenant_id = ?`,
          [event.capturedAt, grossMins, grossMins, existing.id, device.tenant_id]
        );
      }
      const savedAtt = await d1First<Record<string, unknown>>(
        `SELECT id, tenant_id, employee_id, shift_date, check_in_at, check_out_at,
                check_in_source, check_out_source, check_in_verify_mode,
                gross_work_mins, total_break_mins, net_work_mins, late_by_mins,
                status, is_regularized, created_at, updated_at
         FROM attendance_daily WHERE tenant_id = ? AND employee_id = ? AND shift_date = ? LIMIT 1`,
        [device.tenant_id, employeeId, shiftDate]
      );
      if (savedAtt) {
        await mirrorTenantRecordToCompanyDb(device.tenant_id, "attendance_daily", savedAtt, "id");
      }
    }

    processed++;
  }

  await d1Run(
    `UPDATE biometric_devices SET last_heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), sync_status = 'synced' WHERE id = ?`,
    [device.id]
  );
  const firstIngest = await d1First<{ id: string }>(
    `SELECT id FROM device_sync_logs
     WHERE device_id = ? AND event_type = 'zkteco_attlog' AND status = 'ok'
     LIMIT 1`,
    [device.id]
  );
  if (!firstIngest) {
    await d1Run(
      `INSERT INTO device_sync_logs (device_id, tenant_id, event_type, status, records_processed)
       VALUES (?, ?, 'zkteco_attlog', 'ok', ?)`,
      [device.id, device.tenant_id, processed]
    );
  }

  return new NextResponse(`OK: ${processed}`, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

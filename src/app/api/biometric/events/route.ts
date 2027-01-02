import { NextResponse } from "next/server";
import { verifyPassword } from "@/lib/auth/password";
import { normalizeBiometricEvent, parseZktecoAttlogBody } from "@/lib/biometric/adapter";
import { mirrorTenantRecordToCompanyDb } from "@/lib/db/company-sync";
import { d1First, d1Run } from "@/lib/db/d1";
import { getIstDateString, istDateTimeToUtcIso } from "@/lib/time/ist";

interface DeviceAuthRow {
  id: string;
  tenant_id: string | null;
  serial_number: string;
  manufacturer: string;
  auth_status: string;
  is_active: number;
  device_token_hash: string | null;
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const serial = (request.headers.get("x-device-serial") ?? url.searchParams.get("SN") ?? "").trim();
  const token = (request.headers.get("x-device-token") ?? url.searchParams.get("token") ?? "").trim();
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

  let body: Record<string, unknown> = {};
  let textEvents: Record<string, unknown>[] = [];

  if (contentType.includes("text/plain") || contentType.includes("text/csv")) {
    const rawText = await request.text();
    textEvents = parseZktecoAttlogBody(rawText).map((ev) => ({ ...ev }));
  } else {
    try {
      const parsed = await request.json();
      if (Array.isArray(parsed)) {
        body = { events: parsed };
      } else if (parsed && typeof parsed === "object") {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
  }

  const deviceSerial = serial || String(body.serialNumber ?? body.sn ?? "").trim();
  const deviceToken = token || String(body.deviceToken ?? body.token ?? "").trim();

  if (!deviceSerial || !deviceToken) {
    return NextResponse.json(
      { error: "Device serial number and device auth token are required." },
      { status: 401 }
    );
  }

  const device = await d1First<DeviceAuthRow>(
    `SELECT id, tenant_id, serial_number, manufacturer, auth_status, is_active, device_token_hash
     FROM biometric_devices
     WHERE serial_number = ?
     LIMIT 1`,
    [deviceSerial]
  );

  if (!device || !device.is_active || device.auth_status !== "authorized") {
    return NextResponse.json(
      { error: "Biometric device is not authorized or is inactive." },
      { status: 403 }
    );
  }

  if (!device.tenant_id) {
    return NextResponse.json(
      { error: "Biometric device is not assigned to any subscribed company." },
      { status: 403 }
    );
  }

  if (!device.device_token_hash || !(await verifyPassword(deviceToken, device.device_token_hash))) {
    await d1Run(
      `INSERT INTO device_sync_logs (device_id, tenant_id, event_type, status, error_message)
       VALUES (?, ?, 'auth_failure', 'error', 'Invalid device token')`,
      [device.id, device.tenant_id]
    );
    return NextResponse.json({ error: "Invalid device credentials." }, { status: 401 });
  }

  const rawEvents: Record<string, unknown>[] =
    textEvents.length > 0
      ? textEvents
      : Array.isArray(body.events)
        ? (body.events as Record<string, unknown>[])
        : Array.isArray(body.data)
          ? (body.data as Record<string, unknown>[])
          : Array.isArray(body.records)
            ? (body.records as Record<string, unknown>[])
            : Array.isArray(body.logs)
              ? (body.logs as Record<string, unknown>[])
              : body.event && typeof body.event === "object"
                ? [body.event as Record<string, unknown>]
                : Object.keys(body).length > 0
                  ? [body]
                  : [];

  if (rawEvents.length === 0) {
    return NextResponse.json({ error: "No biometric events provided." }, { status: 400 });
  }

  let processed = 0;
  let deduplicated = 0;
  let unmapped = 0;
  let invalid = 0;

  for (const raw of rawEvents) {
    const event = normalizeBiometricEvent(device.manufacturer, raw);
    if (!event) {
      invalid++;
      continue;
    }

    // Duplicate event check (device_id, device_user_id, captured_at)
    const dup = await d1First<{ id: string }>(
      `SELECT id FROM raw_biometric_punches
       WHERE device_id = ? AND device_user_id = ? AND captured_at = ?
       LIMIT 1`,
      [device.id, event.deviceUserId, event.capturedAt]
    );
    if (dup) {
      deduplicated++;
      continue;
    }

    // Resolve employee mapping strictly within this device's tenant_id
    const mapping = await d1First<{ employee_id: string }>(
      `SELECT employee_id
       FROM employee_device_mappings
       WHERE tenant_id = ?
         AND device_user_id = ?
         AND effective_to IS NULL
         AND (device_id = ? OR device_id IS NULL)
       ORDER BY CASE WHEN device_id = ? THEN 0 ELSE 1 END
       LIMIT 1`,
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

    if (!employeeId) {
      unmapped++;
      continue;
    }

    const shiftDate = getIstDateString(event.capturedAt);

    // Check if employee has an approved leave on this date (leave conflict flag)
    const approvedLeave = await d1First<{ id: string }>(
      `SELECT id FROM leave_requests
       WHERE tenant_id = ? AND employee_id = ? AND status = 'approved'
         AND start_date <= ? AND end_date >= ?
       LIMIT 1`,
      [device.tenant_id, employeeId, shiftDate, shiftDate]
    );

    const existingDaily = await d1First<{
      id: string;
      check_in_at: string | null;
      check_out_at: string | null;
      total_break_mins: number;
    }>(
      `SELECT id, check_in_at, check_out_at, total_break_mins
       FROM attendance_daily
       WHERE tenant_id = ? AND employee_id = ? AND shift_date = ?
       LIMIT 1`,
      [device.tenant_id, employeeId, shiftDate]
    );

    if (!existingDaily) {
      // First punch of the shift -> Check In
      const empShift = await d1First<{ shift_id: string | null; start_time: string | null; grace_period_mins: number | null }>(
        `SELECT e.shift_id, s.start_time, s.grace_period_mins
         FROM employees e
         LEFT JOIN shifts s ON s.id = e.shift_id
         WHERE e.id = ? AND e.tenant_id = ?`,
        [employeeId, device.tenant_id]
      );

      let lateByMins = 0;
      if (empShift?.start_time) {
        const [sh, sm] = empShift.start_time.split(":").map(Number);
        const shiftStart = new Date(
          istDateTimeToUtcIso(
            shiftDate,
            `${String(sh).padStart(2, "0")}:${String(sm).padStart(2, "0")}`
          )
        );
        const diffMins = Math.floor(
          (new Date(event.capturedAt).getTime() - shiftStart.getTime()) / 60000
        );
        const grace = empShift.grace_period_mins ?? 15;
        if (diffMins > grace) lateByMins = diffMins - grace;
      }

      const status = approvedLeave ? "leave_conflict" : "present";
      await d1Run(
        `INSERT INTO attendance_daily (
           tenant_id, employee_id, shift_id, shift_date, check_in_at,
           check_in_source, check_in_verify_mode, late_by_mins, status
         ) VALUES (?, ?, ?, ?, ?, 'biometric', ?, ?, ?)`,
        [
          device.tenant_id,
          employeeId,
          empShift?.shift_id ?? "sh-general",
          shiftDate,
          event.capturedAt,
          event.verifyMode,
          lateByMins,
          status,
        ]
      );
      const savedIn = await d1First<Record<string, unknown>>(
        `SELECT id, tenant_id, employee_id, shift_date, check_in_at, check_out_at,
                check_in_source, check_out_source, check_in_verify_mode,
                gross_work_mins, total_break_mins, net_work_mins, late_by_mins,
                status, is_regularized, created_at, updated_at
         FROM attendance_daily WHERE tenant_id = ? AND employee_id = ? AND shift_date = ? LIMIT 1`,
        [device.tenant_id, employeeId, shiftDate]
      );
      if (savedIn) {
        await mirrorTenantRecordToCompanyDb(device.tenant_id, "attendance_daily", savedIn, "id");
      }
    } else {
      // Subsequent punch -> Check Out & recalculate work duration
      const checkInMs = existingDaily.check_in_at
        ? new Date(existingDaily.check_in_at).getTime()
        : new Date(event.capturedAt).getTime();
      const checkOutMs = new Date(event.capturedAt).getTime();
      const grossMins = Math.max(0, Math.round((checkOutMs - checkInMs) / 60000));
      const netMins = Math.max(0, grossMins - (existingDaily.total_break_mins ?? 0));
      const isGojobsyncSat =
        device.tenant_id === "ten-0003-2aca" &&
        new Date(`${shiftDate}T00:00:00Z`).getUTCDay() === 6;
      const fullDayThreshold = isGojobsyncSat ? 360 : 420;
      const halfDayMinThreshold = isGojobsyncSat ? 180 : 240;
      const status = approvedLeave
        ? "leave_conflict"
        : netMins >= halfDayMinThreshold
          ? netMins >= fullDayThreshold
            ? "present"
            : "half_day"
          : "present";

      await d1Run(
        `UPDATE attendance_daily
         SET check_out_at = ?,
             check_out_source = 'biometric',
             gross_work_mins = ?,
             net_work_mins = ?,
             status = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ? AND tenant_id = ?`,
        [event.capturedAt, grossMins, netMins, status, existingDaily.id, device.tenant_id]
      );
      const savedOut = await d1First<Record<string, unknown>>(
        `SELECT id, tenant_id, employee_id, shift_date, check_in_at, check_out_at,
                check_in_source, check_out_source, check_in_verify_mode,
                gross_work_mins, total_break_mins, net_work_mins, late_by_mins,
                status, is_regularized, created_at, updated_at
         FROM attendance_daily WHERE id = ? AND tenant_id = ? LIMIT 1`,
        [existingDaily.id, device.tenant_id]
      );
      if (savedOut) {
        await mirrorTenantRecordToCompanyDb(device.tenant_id, "attendance_daily", savedOut, "id");
      }
    }

    if (approvedLeave) {
      await d1Run(
        `UPDATE leave_requests SET conflict_flagged = 1 WHERE id = ? AND tenant_id = ?`,
        [approvedLeave.id, device.tenant_id]
      );
    }

    processed++;
  }

  await d1Run(
    `UPDATE biometric_devices
     SET last_heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
         sync_status = 'synced',
         last_error = NULL
     WHERE id = ?`,
    [device.id]
  );

  const firstIngest = await d1First<{ id: string }>(
    `SELECT id FROM device_sync_logs
     WHERE device_id = ? AND event_type = 'event_ingest' AND status = 'ok'
     LIMIT 1`,
    [device.id]
  );

  if (!firstIngest || invalid > 0) {
    await d1Run(
      `INSERT INTO device_sync_logs (device_id, tenant_id, event_type, status, records_processed, error_message)
       VALUES (?, ?, 'event_ingest', ?, ?, ?)`,
      [
        device.id,
        device.tenant_id,
        invalid > 0 ? "partial" : "ok",
        processed,
        invalid > 0 ? `${invalid} invalid event(s)` : null,
      ]
    );
  }

  return NextResponse.json({
    ok: true,
    tenantId: device.tenant_id,
    deviceId: device.id,
    processed,
    deduplicated,
    unmapped,
    invalid,
  });
}

export const IST_TIME_ZONE = "Asia/Kolkata";
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // +05:30 (IST has no DST)

function toDate(value: Date | string | number): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Returns YYYY-MM-DD in IST (Asia/Kolkata).
 */
export function getIstDateString(
  value: Date | string | number = new Date()
): string {
  const d = toDate(value);
  if (!d) return "";
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Returns YYYY-MM in IST (Asia/Kolkata).
 */
export function getIstMonthKey(
  value: Date | string | number = new Date()
): string {
  return getIstDateString(value).slice(0, 7);
}

/**
 * Formats an ISO timestamp (or bare HH:mm) as HH:mm in IST (24-hour).
 */
export function formatIstTime(
  value: string | Date | null | undefined,
  fallback = "—"
): string {
  if (!value) return fallback;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
      return trimmed.slice(0, 5);
    }
  }
  const d = toDate(value);
  if (!d) return fallback;
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(11, 16);
}

/**
 * Formats an ISO timestamp as "YYYY-MM-DD HH:mm:ss IST" in IST.
 */
export function formatIstDateTime(
  value: string | Date | null | undefined,
  fallback = "—"
): string {
  if (!value) return fallback;
  const d = toDate(value);
  if (!d) return fallback;
  const istIso = new Date(d.getTime() + IST_OFFSET_MS).toISOString();
  return `${istIso.slice(0, 10)} ${istIso.slice(11, 19)} IST`;
}

/**
 * Converts a YYYY-MM-DD date and HH:mm IST wall-clock time into a UTC ISO string.
 */
export function istDateTimeToUtcIso(
  shiftDate: string,
  timeHHmm: string
): string {
  const cleanTime = timeHHmm.length === 5 ? `${timeHHmm}:00` : timeHHmm;
  const d = new Date(`${shiftDate}T${cleanTime}+05:30`);
  return Number.isNaN(d.getTime())
    ? new Date(`${shiftDate}T${cleanTime}Z`).toISOString()
    : d.toISOString();
}

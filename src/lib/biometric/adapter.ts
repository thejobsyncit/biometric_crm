// src/lib/biometric/adapter.ts
// Modular vendor-agnostic biometric hardware adapter layer.
// Supports Generic JSON, ZKTeco/eSSL ADMS, BioTime, Hikvision ISAPI, Matrix, Dahua, Anviz, Suprema, and custom bridges.

export type VerifyMode =
  | "rfid"
  | "fingerprint"
  | "face"
  | "palm"
  | "pin"
  | "web_crm"
  | "unknown";

export interface NormalizedPunchEvent {
  deviceUserId: string;
  capturedAt: string; // ISO-8601 UTC timestamp
  verifyMode: VerifyMode;
  hardwareStatusCode: number; // 0=CheckIn, 1=CheckOut, 2=BreakOut, 3=BreakIn
  rawPayload: Record<string, unknown>;
}

export interface BiometricVendorAdapter {
  manufacturer: string;
  normalize(raw: Record<string, unknown>): NormalizedPunchEvent | null;
}

const VALID_VERIFY_MODES = new Set<VerifyMode>([
  "rfid",
  "fingerprint",
  "face",
  "palm",
  "pin",
  "web_crm",
  "unknown",
]);

const ZK_VERIFY_MAP: Record<string, VerifyMode> = {
  "0": "pin",
  "1": "fingerprint",
  "2": "fingerprint",
  "3": "pin",
  "4": "rfid",
  "15": "face",
  "25": "palm",
};

const VERIFY_ALIASES: Record<string, VerifyMode> = {
  fp: "fingerprint",
  finger: "fingerprint",
  fingerprint: "fingerprint",
  fprint: "fingerprint",
  face: "face",
  faceid: "face",
  face_id: "face",
  facial: "face",
  rfid: "rfid",
  card: "rfid",
  icard: "rfid",
  proximity: "rfid",
  mifare: "rfid",
  palm: "palm",
  vein: "palm",
  pin: "pin",
  pwd: "pin",
  password: "pin",
  passcode: "pin",
  web: "web_crm",
  web_crm: "web_crm",
  mobile: "web_crm",
  app: "web_crm",
};

export function normalizeVerifyMode(val: unknown): VerifyMode {
  const str = String(val ?? "unknown").trim().toLowerCase();
  if (ZK_VERIFY_MAP[str]) return ZK_VERIFY_MAP[str];
  if (VERIFY_ALIASES[str]) return VERIFY_ALIASES[str];
  return VALID_VERIFY_MODES.has(str as VerifyMode) ? (str as VerifyMode) : "unknown";
}

function normalizeStatusCode(val: unknown): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  const str = String(val ?? "0").trim().toLowerCase();
  if (/^\d+$/.test(str)) return Number(str);
  if (str.includes("out") && str.includes("break")) return 2;
  if (str.includes("in") && str.includes("break")) return 3;
  if (str === "checkout" || str === "check_out" || str === "out") return 1;
  return 0;
}

function parseTimestamp(rawTs: unknown): Date | null {
  if (rawTs === null || rawTs === undefined || rawTs === "") return null;

  if (typeof rawTs === "number" && Number.isFinite(rawTs)) {
    const ms = rawTs < 1e12 ? rawTs * 1000 : rawTs;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const str = String(rawTs).trim();
  if (/^\d{10,13}$/.test(str)) {
    const num = Number(str);
    const ms = str.length <= 10 ? num * 1000 : num;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const normalized = str.includes(" ") && !str.includes("T") ? str.replace(" ", "T") : str;
  const isoCandidate =
    normalized.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(normalized)
      ? normalized
      : `${normalized}+05:30`;
  const d = new Date(isoCandidate);
  if (!Number.isNaN(d.getTime())) return d;

  const fallback = new Date(str);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

const genericAdapter: BiometricVendorAdapter = {
  manufacturer: "generic",
  normalize(raw) {
    const nested =
      raw.AccessControllerEvent && typeof raw.AccessControllerEvent === "object"
        ? (raw.AccessControllerEvent as Record<string, unknown>)
        : null;

    const deviceUserId = String(
      raw.deviceUserId ??
        raw.device_user_id ??
        raw.emp_code ??
        raw.empCode ??
        raw.employeeNoString ??
        raw.employeeNo ??
        raw.pin ??
        raw.PIN ??
        raw.userId ??
        raw.UserID ??
        raw.user_id ??
        raw.badgeNumber ??
        raw.cardNo ??
        raw.card_no ??
        nested?.employeeNoString ??
        nested?.employeeNo ??
        nested?.cardNo ??
        ""
    ).trim();

    const capturedAtRaw =
      raw.capturedAt ??
      raw.captured_at ??
      raw.timestamp ??
      raw.punch_time ??
      raw.punchTime ??
      raw.dateTime ??
      raw.eventTime ??
      raw.EventTime ??
      raw.logTime ??
      raw.LogDate ??
      raw.time;

    if (!deviceUserId || !capturedAtRaw) return null;

    const parsedDate = parseTimestamp(capturedAtRaw);
    if (!parsedDate) return null;

    const verifyRaw =
      raw.verifyMode ??
      raw.verify_mode ??
      raw.verify_type ??
      raw.verifyType ??
      raw.VerifyType ??
      raw.authType ??
      raw.mode ??
      raw.currentVerifyMode ??
      nested?.currentVerifyMode;

    const statusRaw =
      raw.hardwareStatusCode ??
      raw.hardware_status_code ??
      raw.punch_state ??
      raw.punchState ??
      raw.attendanceStatus ??
      raw.status ??
      raw.eventType ??
      0;

    return {
      deviceUserId,
      capturedAt: parsedDate.toISOString(),
      verifyMode: normalizeVerifyMode(verifyRaw),
      hardwareStatusCode: normalizeStatusCode(statusRaw),
      rawPayload: raw,
    };
  },
};

const ADAPTER_REGISTRY = new Map<string, BiometricVendorAdapter>([
  ["generic", genericAdapter],
]);

export function registerBiometricAdapter(adapter: BiometricVendorAdapter): void {
  ADAPTER_REGISTRY.set(adapter.manufacturer.toLowerCase(), adapter);
}

export function normalizeBiometricEvent(
  manufacturer: string,
  raw: Record<string, unknown>
): NormalizedPunchEvent | null {
  const adapter =
    ADAPTER_REGISTRY.get(manufacturer.toLowerCase()) ?? genericAdapter;
  return adapter.normalize(raw);
}

/**
 * Parses ZKTeco / eSSL ADMS tab-separated ATTLOG or comma-separated text body:
 *   <PIN>\t<YYYY-MM-DD HH:mm:ss>\t<Status>\t<Verify>\t<WorkCode>
 */
export function parseZktecoAttlogBody(bodyText: string): NormalizedPunchEvent[] {
  const events: NormalizedPunchEvent[] = [];
  for (const rawLine of bodyText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = line.includes("\t") ? line.split("\t") : line.split(",");
    if (cols.length < 2) continue;

    const pin = cols[0].trim();
    const parsed = parseTimestamp(cols[1].trim());
    if (!pin || !parsed) continue;

    const statusCode = normalizeStatusCode(cols[2] ?? 0);
    const verifyCode = cols[3] ?? "";

    events.push({
      deviceUserId: pin,
      capturedAt: parsed.toISOString(),
      verifyMode: normalizeVerifyMode(verifyCode),
      hardwareStatusCode: statusCode,
      rawPayload: { protocol: "zkteco_adms", line },
    });
  }
  return events;
}

for (const vendor of [
  "zkteco",
  "zkteco_adms",
  "essl",
  "biotime",
  "hikvision",
  "dahua",
  "matrix",
  "anviz",
  "realtime",
  "mantra",
  "morpho",
  "suprema",
]) {
  registerBiometricAdapter({
    manufacturer: vendor,
    normalize: genericAdapter.normalize,
  });
}

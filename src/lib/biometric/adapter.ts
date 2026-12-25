// src/lib/biometric/adapter.ts
// Modular vendor-agnostic biometric hardware adapter layer.
// Does not assume a specific manufacturer SDK; new hardware protocols register a normalizer here.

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

function normalizeVerifyMode(val: unknown): VerifyMode {
  const str = String(val ?? "unknown").toLowerCase() as VerifyMode;
  return VALID_VERIFY_MODES.has(str) ? str : "unknown";
}

const genericAdapter: BiometricVendorAdapter = {
  manufacturer: "generic",
  normalize(raw) {
    const deviceUserId = String(
      raw.deviceUserId ?? raw.device_user_id ?? raw.pin ?? raw.userId ?? ""
    ).trim();
    const capturedAtRaw = raw.capturedAt ?? raw.captured_at ?? raw.timestamp;
    if (!deviceUserId || !capturedAtRaw) return null;

    const parsedDate = new Date(String(capturedAtRaw));
    if (Number.isNaN(parsedDate.getTime())) return null;

    const statusCode = Number(
      raw.hardwareStatusCode ?? raw.hardware_status_code ?? raw.status ?? 0
    );

    return {
      deviceUserId,
      capturedAt: parsedDate.toISOString(),
      verifyMode: normalizeVerifyMode(raw.verifyMode ?? raw.verify_mode),
      hardwareStatusCode: Number.isFinite(statusCode) ? statusCode : 0,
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

const ZK_VERIFY_MAP: Record<string, VerifyMode> = {
  "0": "pin",
  "1": "fingerprint",
  "3": "pin",
  "4": "rfid",
  "15": "face",
  "25": "palm",
};

/**
 * Parses ZKTeco / eSSL ADMS tab-separated ATTLOG push body:
 *   <PIN>\t<YYYY-MM-DD HH:mm:ss>\t<Status>\t<Verify>\t<WorkCode>
 */
export function parseZktecoAttlogBody(bodyText: string): NormalizedPunchEvent[] {
  const events: NormalizedPunchEvent[] = [];
  for (const rawLine of bodyText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = line.split("\t");
    if (cols.length < 2) continue;

    const pin = cols[0].trim();
    const rawTs = cols[1].trim().replace(" ", "T");
    const isoCandidate = rawTs.endsWith("Z") || rawTs.includes("+") ? rawTs : `${rawTs}Z`;
    const parsed = new Date(isoCandidate);
    if (!pin || Number.isNaN(parsed.getTime())) continue;

    const statusCode = Number(cols[2] ?? 0);
    const verifyCode = String(cols[3] ?? "").trim();

    events.push({
      deviceUserId: pin,
      capturedAt: parsed.toISOString(),
      verifyMode: ZK_VERIFY_MAP[verifyCode] ?? "unknown",
      hardwareStatusCode: Number.isFinite(statusCode) ? statusCode : 0,
      rawPayload: { protocol: "zkteco_adms", line },
    });
  }
  return events;
}

registerBiometricAdapter({
  manufacturer: "zkteco_adms",
  normalize: genericAdapter.normalize,
});
registerBiometricAdapter({
  manufacturer: "essl",
  normalize: genericAdapter.normalize,
});


// src/lib/auth/crypto-session.ts
// HMAC-SHA256 signed session cookies using Web Crypto API (works in Node.js 20+, Edge, and Cloudflare Workers).

import type { CustomerSession, ProviderSession } from "@/lib/types/saas";

export const CRM_SESSION_COOKIE = "gjs_crm_session";
export const PROVIDER_SESSION_COOKIE = "gjs_provider_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

const DEFAULT_DEV_SECRET = "gjs-biometric-saas-hmac-secret-change-in-prod-2026";

function getSecret(): string {
  return process.env.AUTH_SESSION_SECRET || DEFAULT_DEV_SECRET;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function getHmacKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(getSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function signSessionToken<T extends { scope: "customer" | "provider"; exp: number }>(
  payload: T
): Promise<string> {
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const payloadB64 = bytesToBase64Url(payloadBytes);
  const key = await getHmacKey();
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payloadB64)
  );
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionToken<T extends CustomerSession | ProviderSession>(
  token: string | undefined,
  expectedScope: T["scope"]
): Promise<T | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const key = await getHmacKey();
    const expectedSigBuf = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(payloadB64)
    );
    const actualSigBytes = base64UrlToBytes(sigB64);
    if (!timingSafeEqual(new Uint8Array(expectedSigBuf), actualSigBytes)) {
      return null;
    }

    const parsed = JSON.parse(
      new TextDecoder().decode(base64UrlToBytes(payloadB64))
    ) as Partial<T>;

    if (parsed.scope !== expectedScope) return null;
    if (typeof parsed.exp !== "number" || Date.now() > parsed.exp) return null;
    if (!parsed.id || !parsed.role) return null;

    return parsed as T;
  } catch {
    return null;
  }
}

export function buildSessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

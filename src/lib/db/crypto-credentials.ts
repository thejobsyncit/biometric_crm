// src/lib/db/crypto-credentials.ts
// AES-256-GCM encryption for company-owned database credentials (Web Crypto API — Node.js & Cloudflare Workers).

const DEFAULT_CRED_SECRET = "gjs-hybrid-db-credential-key-change-in-prod-2026";

function getRawSecret(): string {
  return process.env.DB_CREDENTIAL_KEY || process.env.AUTH_SESSION_SECRET || DEFAULT_CRED_SECRET;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function getAesKey(): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(getRawSecret())
  );
  return crypto.subtle.importKey("raw", keyMaterial, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

import type { CloudDbProviderId } from "@/lib/db/cloud-providers";

export interface CompanyOwnedDbCredentials {
  engine: "cloudflare_d1" | "http_sql_bridge" | "postgres_http" | "turso_libsql";
  cloudProvider?: CloudDbProviderId;
  hostLabel: string;
  // Cloudflare D1
  accountId?: string;
  databaseId?: string;
  // Supabase / Turso / HTTP SQL Bridge
  projectUrl?: string;
  endpointUrl?: string;
  apiToken?: string;
  // Cloud PostgreSQL (URI or Host/Port/User/Pass)
  connectionUri?: string;
  host?: string;
  port?: number;
  databaseName?: string;
  username?: string;
  password?: string;
  sslMode?: "require" | "verify-full" | "prefer" | "disable";
}

export async function encryptDbCredentials(
  creds: CompanyOwnedDbCredentials
): Promise<string> {
  const key = await getAesKey();
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(JSON.stringify(creds));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    plaintext
  );
  return `aes256gcm$${toHex(iv)}$${toHex(new Uint8Array(encrypted))}`;
}

export async function decryptDbCredentials(
  ciphertext: string
): Promise<CompanyOwnedDbCredentials | null> {
  const parts = ciphertext.split("$");
  if (parts.length !== 3 || parts[0] !== "aes256gcm") return null;

  try {
    const key = await getAesKey();
    const iv = fromHex(parts[1]);
    const data = fromHex(parts[2]);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      data as BufferSource
    );
    return JSON.parse(new TextDecoder().decode(decrypted)) as CompanyOwnedDbCredentials;
  } catch {
    return null;
  }
}

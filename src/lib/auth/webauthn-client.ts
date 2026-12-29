'use client';

export interface StoredBiometricCredential {
  credentialId: string;
  employeeCode: string;
  fullName: string;
  enrolledAt: string;
}

const STORAGE_KEY = 'gjs_biometric_creds';

function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomChallenge(): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(32);
  const bytes = new Uint8Array(buffer);
  crypto.getRandomValues(bytes);
  return bytes;
}

export function getWebAuthnStatus(): { supported: boolean; reason?: string } {
  if (typeof window === 'undefined') {
    return { supported: false, reason: 'Unavailable during server rendering.' };
  }
  if (!window.isSecureContext) {
    return {
      supported: false,
      reason:
        'Biometric APIs require HTTPS or localhost. Use adb reverse tcp:3000 tcp:3000 or an HTTPS tunnel on mobile.',
    };
  }
  if (typeof PublicKeyCredential === 'undefined' || !navigator.credentials) {
    return {
      supported: false,
      reason: 'This browser does not support WebAuthn / Passkeys.',
    };
  }
  return { supported: true };
}

export function getStoredCredentials(): StoredBiometricCredential[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function enrollDeviceBiometric(
  employeeCode: string,
  fullName: string
): Promise<StoredBiometricCredential> {
  const status = getWebAuthnStatus();
  if (!status.supported) {
    throw new Error(status.reason);
  }

  const userBytes = new TextEncoder().encode(employeeCode);
  const userIdBuffer = new ArrayBuffer(userBytes.length);
  new Uint8Array(userIdBuffer).set(userBytes);

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: randomChallenge(),
      rp: {
        name: 'The JobSync Biometric CRM',
        id: window.location.hostname,
      },
      user: {
        id: new Uint8Array(userIdBuffer),
        name: employeeCode,
        displayName: fullName,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Biometric enrollment was cancelled.');
  }

  const record: StoredBiometricCredential = {
    credentialId: toBase64Url(credential.rawId),
    employeeCode,
    fullName,
    enrolledAt: new Date().toISOString(),
  };

  const existing = getStoredCredentials().filter(
    (c) => c.credentialId !== record.credentialId
  );
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify([record, ...existing]));

  return record;
}

export async function verifyDeviceBiometric(
  employeeCode?: string
): Promise<StoredBiometricCredential> {
  const status = getWebAuthnStatus();
  if (!status.supported) {
    throw new Error(status.reason);
  }

  const all = getStoredCredentials();
  const normalized = employeeCode?.trim().toLowerCase();
  const candidates = normalized
    ? all.filter((c) => c.employeeCode.toLowerCase() === normalized)
    : all;

  if (candidates.length === 0) {
    throw new Error(
      'No Fingerprint / Face ID enrolled on this device yet. Sign in and enroll on the Employee Dashboard first.'
    );
  }

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: randomChallenge(),
      rpId: window.location.hostname,
      allowCredentials: candidates.map((c) => ({
        type: 'public-key',
        id: fromBase64Url(c.credentialId),
      })),
      userVerification: 'required',
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error('Biometric verification was cancelled.');
  }

  const matchedId = toBase64Url(assertion.rawId);
  const matched =
    candidates.find((c) => c.credentialId === matchedId) ?? candidates[0];

  return matched;
}

'use client';

import React, { useEffect, useState } from 'react';
import {
  enrollDeviceBiometric,
  getStoredCredentials,
  getWebAuthnStatus,
  verifyDeviceBiometric,
} from '@/lib/auth/webauthn-client';

export default function MobileBiometricKioskPage() {
  const [serialNumber, setSerialNumber] = useState('ZKT-MG-0002');
  const [deviceToken, setDeviceToken] = useState('');
  const [deviceUserId, setDeviceUserId] = useState('');
  const [verifyMode, setVerifyMode] = useState<'fingerprint' | 'face'>('fingerprint');
  const [statusCode, setStatusCode] = useState<0 | 1>(0);
  const [simpleMode, setSimpleMode] = useState(false);
  const [showTerminalConfig, setShowTerminalConfig] = useState(false);
  const [bioSupported, setBioSupported] = useState(true);
  const [bioWarning, setBioWarning] = useState<string | null>(null);
  const [enrolledCount, setEnrolledCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const status = getWebAuthnStatus();
    setBioSupported(status.supported);
    setBioWarning(status.reason ?? null);
    setEnrolledCount(
      getStoredCredentials().filter((c) => c.employeeCode === `BADGE-${deviceUserId}`).length
    );

    // Restore saved terminal config or URL query params (?sn=...&token=...&badge=...)
    try {
      const params = new URLSearchParams(window.location.search);
      const urlSn = params.get('sn')?.trim();
      const urlToken = params.get('token')?.trim();
      const urlBadge = params.get('badge')?.trim();
      const urlMode = params.get('mode')?.trim();

      if (urlMode === 'badge') {
        setSimpleMode(true);
      }

      const savedSerial = window.localStorage.getItem('gjs_kiosk_serial');
      const savedToken = window.localStorage.getItem('gjs_kiosk_token');

      if (urlSn) {
        setSerialNumber(urlSn);
        window.localStorage.setItem('gjs_kiosk_serial', urlSn);
      } else if (savedSerial) {
        setSerialNumber(savedSerial);
      }

      if (urlToken) {
        setDeviceToken(urlToken);
        window.localStorage.setItem('gjs_kiosk_token', urlToken);
      } else if (savedToken) {
        setDeviceToken(savedToken);
      }

      if (urlBadge) {
        setDeviceUserId(urlBadge);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    setEnrolledCount(
      deviceUserId.trim()
        ? getStoredCredentials().filter((c) => c.employeeCode === `BADGE-${deviceUserId}`).length
        : 0
    );
  }, [deviceUserId]);

  const saveTerminalConfig = (sn: string, tok: string) => {
    try {
      window.localStorage.setItem('gjs_kiosk_serial', sn);
      window.localStorage.setItem('gjs_kiosk_token', tok);
    } catch {
      // ignore
    }
  };

  const handleEnrollBadge = async () => {
    setBusy(true);
    setResult(null);
    try {
      await enrollDeviceBiometric(`BADGE-${deviceUserId}`, `Badge #${deviceUserId}`);
      setEnrolledCount(
        getStoredCredentials().filter((c) => c.employeeCode === `BADGE-${deviceUserId}`).length
      );
      setResult({
        ok: true,
        text: `Phone Fingerprint / Face ID enrolled for Badge #${deviceUserId}. Now tap "Verify & Send Punch".`,
      });
    } catch (err) {
      setResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Enrollment failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSmartBadgePunch = async (punchStatus: 0 | 1) => {
    if (!serialNumber.trim() || !deviceToken.trim() || !deviceUserId.trim()) {
      setResult({
        ok: false,
        text: 'Enter Device Serial, Device Token (bio_...), and Badge ID first.',
      });
      return;
    }

    setBusy(true);
    setResult(null);
    saveTerminalConfig(serialNumber.trim(), deviceToken.trim());

    try {
      const badgeKey = `BADGE-${deviceUserId.trim()}`;
      const hasLocalCred = getStoredCredentials().some((c) => c.employeeCode === badgeKey);
      if (!hasLocalCred) {
        await enrollDeviceBiometric(badgeKey, `Badge #${deviceUserId.trim()}`);
        setEnrolledCount(
          getStoredCredentials().filter((c) => c.employeeCode === badgeKey).length
        );
      } else {
        await verifyDeviceBiometric(badgeKey);
      }

      const res = await fetch('/api/biometric/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Device-Serial': serialNumber.trim(),
          'X-Device-Token': deviceToken.trim(),
        },
        body: JSON.stringify({
          event: {
            deviceUserId: deviceUserId.trim(),
            capturedAt: new Date().toISOString(),
            verifyMode: 'fingerprint',
            hardwareStatusCode: punchStatus,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setResult({ ok: false, text: `${res.status}: ${data.error ?? 'Ingestion failed.'}` });
        return;
      }

      setResult({
        ok: true,
        text: `${punchStatus === 0 ? 'Check-In' : 'Check-Out'} verified with Fingerprint! Processed: ${data.processed ?? 0}`,
      });
    } catch (err) {
      setResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Fingerprint verification failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const sendHardwarePunch = async (withWebAuthn: boolean, overrideStatus?: 0 | 1) => {
    const activeStatus = overrideStatus ?? statusCode;
    if (!serialNumber.trim() || !deviceToken.trim() || !deviceUserId.trim()) {
      setResult({
        ok: false,
        text: 'Enter Device Serial, Device Token (bio_...), and Badge ID first.',
      });
      return;
    }

    setBusy(true);
    setResult(null);
    saveTerminalConfig(serialNumber.trim(), deviceToken.trim());

    try {
      if (withWebAuthn) {
        await verifyDeviceBiometric(`BADGE-${deviceUserId}`);
      }

      const res = await fetch('/api/biometric/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Device-Serial': serialNumber.trim(),
          'X-Device-Token': deviceToken.trim(),
        },
        body: JSON.stringify({
          event: {
            deviceUserId: deviceUserId.trim(),
            capturedAt: new Date().toISOString(),
            verifyMode,
            hardwareStatusCode: activeStatus,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setResult({ ok: false, text: `${res.status}: ${data.error ?? 'Ingestion failed.'}` });
        return;
      }

      setResult({
        ok: true,
        text: `Punch accepted! Processed: ${data.processed ?? 0}, Unmapped: ${data.unmapped ?? 0}, Deduplicated: ${data.deduplicated ?? 0}`,
      });
    } catch (err) {
      setResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Biometric punch failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    'w-full h-11 px-3.5 rounded-lg bg-[#F3F4F6] border border-transparent text-[14px] font-medium text-[#1E293B] placeholder:text-[#64748B] focus:bg-white focus:border-[#057B95] focus:outline-none';

  return (
    <main className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-sm space-y-5">
        <div className="border-b border-[#E2E8F0] pb-4 flex items-start gap-3">
          <img
            src="/gjs-icon.ico"
            alt="The JobSync"
            className="h-10 w-10 rounded-lg object-contain shrink-0 mt-0.5"
          />
          <div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#071F45] text-white text-[11px] font-semibold tracking-wide">
              Mobile Biometric Terminal (/kiosk)
            </span>
            <h1 className="text-[20px] font-bold text-[#071F45] mt-2">
              Phone Gate Punch Simulator
            </h1>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Verifies your phone&apos;s Fingerprint / Face ID and pushes directly to{' '}
              <code className="font-mono text-[#057B95]">/api/biometric/events</code>.
            </p>
          </div>
        </div>

        {!bioSupported && !simpleMode && bioWarning && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-900">
            {bioWarning}
          </div>
        )}

        <div className="flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSimpleMode(false)}
            className={`flex-1 py-1.5 rounded-md ${!simpleMode ? 'bg-white text-[#071F45] shadow-xs' : 'text-[#64748B]'}`}
          >
            Biometric Scan
          </button>
          <button
            type="button"
            onClick={() => setSimpleMode(true)}
            className={`flex-1 py-1.5 rounded-md ${simpleMode ? 'bg-white text-[#071F45] shadow-xs' : 'text-[#64748B]'}`}
          >
            Quick Badge Punch
          </button>
        </div>

        <div className="space-y-3">
          {simpleMode && deviceToken.trim() && !showTerminalConfig ? (
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
              <span className="font-semibold text-emerald-800">
                Terminal: <span className="font-mono">{serialNumber}</span> (Ready)
              </span>
              <button
                type="button"
                onClick={() => setShowTerminalConfig(true)}
                className="text-[#057B95] font-semibold hover:underline"
              >
                Change
              </button>
            </div>
          ) : (
            <>
              <div>
                <label className="block text-[12px] font-semibold text-[#071F45] mb-1">
                  Authorized Device Serial
                </label>
                <input
                  type="text"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  placeholder="e.g., ZKT-MG-0002"
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#071F45] mb-1">
                  Device Auth Token (from Provider Portal)
                </label>
                <input
                  type="password"
                  value={deviceToken}
                  onChange={(e) => setDeviceToken(e.target.value)}
                  placeholder="bio_..."
                  className={`${inputClass} font-mono`}
                />
              </div>
            </>
          )}

          {simpleMode ? (
            <div>
              <label className="block text-[12px] font-semibold text-[#071F45] mb-1">
                Employee Badge ID
              </label>
              <input
                type="text"
                value={deviceUserId}
                onChange={(e) => setDeviceUserId(e.target.value)}
                placeholder="Enter your Badge ID (e.g., 116, 117)"
                className={`${inputClass} font-mono text-base`}
              />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-semibold text-[#071F45] mb-1">
                    Employee Badge ID
                  </label>
                  <input
                    type="text"
                    value={deviceUserId}
                    onChange={(e) => setDeviceUserId(e.target.value)}
                    placeholder="e.g., 114"
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[#071F45] mb-1">
                    Punch Type
                  </label>
                  <select
                    value={statusCode}
                    onChange={(e) => setStatusCode(Number(e.target.value) as 0 | 1)}
                    className={inputClass}
                  >
                    <option value={0}>Check-In (0)</option>
                    <option value={1}>Check-Out (1)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#071F45] mb-1">
                  Reported Verify Mode
                </label>
                <select
                  value={verifyMode}
                  onChange={(e) => setVerifyMode(e.target.value as 'fingerprint' | 'face')}
                  className={inputClass}
                >
                  <option value="fingerprint">Fingerprint</option>
                  <option value="face">Face ID</option>
                </select>
              </div>
            </>
          )}
        </div>

        {result && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-[12px] font-medium ${
              result.ok
                ? 'border-emerald-200 bg-emerald-50 text-[#047857]'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {result.text}
          </div>
        )}

        {simpleMode ? (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => handleSmartBadgePunch(0)}
              disabled={!bioSupported || busy}
              className="h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-50"
            >
              {busy ? 'Scanning...' : 'Check In (Fingerprint)'}
            </button>
            <button
              type="button"
              onClick={() => handleSmartBadgePunch(1)}
              disabled={!bioSupported || busy}
              className="h-12 rounded-xl bg-[#071F45] hover:bg-[#054F6B] text-white text-sm font-bold disabled:opacity-50"
            >
              {busy ? 'Scanning...' : 'Check Out (Fingerprint)'}
            </button>
          </div>
        ) : (
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleEnrollBadge}
              disabled={!bioSupported || busy}
              className="w-full h-11 rounded-lg border border-[#E2E8F0] bg-[#F3F4F6] hover:bg-[#E2E8F0]/70 text-[#071F45] text-[13px] font-semibold disabled:opacity-50"
            >
              {enrolledCount > 0
                ? `Re-enroll Phone Biometric for Badge #${deviceUserId}`
                : `1. Enroll Phone Fingerprint / Face ID for Badge #${deviceUserId}`}
            </button>

            <button
              type="button"
              onClick={() => sendHardwarePunch(true)}
              disabled={!bioSupported || busy || enrolledCount === 0}
              className="w-full h-11 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold disabled:opacity-50"
            >
              2. Verify Phone Fingerprint / Face ID &amp; Send Punch
            </button>

            <button
              type="button"
              onClick={() => sendHardwarePunch(false)}
              disabled={busy}
              className="w-full h-10 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#475569] text-[12px] font-semibold disabled:opacity-50"
            >
              Send Direct Test Punch (Skip WebAuthn)
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

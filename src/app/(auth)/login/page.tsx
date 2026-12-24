"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { verifyDeviceBiometric } from "@/lib/auth/webauthn-client";
import type { UserRole } from "@/lib/crm-types";

const ROLE_PORTALS: {
  role: UserRole;
  label: string;
  subtitle: string;
  placeholder: string;
}[] = [
  {
    role: "employee",
    label: "Employee",
    subtitle: "Attendance, breaks, leaves & daily work reports",
    placeholder: "e.g., EMP-0014 or rohit.s@plantcrm.in",
  },
  {
    role: "hr_admin",
    label: "HR Admin",
    subtitle: "Employee IDs, unmapped punches, policies & payroll",
    placeholder: "e.g., EMP-0001 or ananya.hr@plantcrm.in",
  },
  {
    role: "super_admin",
    label: "Super Admin",
    subtitle: "Biometric terminal fleet, roles & plant-wide controls",
    placeholder: "e.g., EMP-0021 or meera.i@plantcrm.in",
  },
  {
    role: "manager",
    label: "Manager",
    subtitle: "Team live board, approvals & shift reports",
    placeholder: "e.g., EMP-0020 or suresh.m@plantcrm.in",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [selectedRole, setSelectedRole] = useState<UserRole>("employee");
  const [employeeId, setEmployeeId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bioSubmitting, setBioSubmitting] = useState(false);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("role");
    if (
      param === "employee" ||
      param === "hr_admin" ||
      param === "super_admin" ||
      param === "manager"
    ) {
      setSelectedRole(param);
    }
  }, []);

  const activePortal =
    ROLE_PORTALS.find((p) => p.role === selectedRole) ?? ROLE_PORTALS[0];

  async function handleBiometricSignIn() {
    setError(null);
    setBioSubmitting(true);
    try {
      const matched = await verifyDeviceBiometric(employeeId || undefined);
      const response = await fetch("/api/auth/webauthn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeCode: matched.employeeCode,
          credentialId: matched.credentialId,
          expectedRole: selectedRole,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Biometric sign-in failed.");
        return;
      }
      router.push(data.redirectTo ?? "/employee");
      router.refresh();
      window.location.assign(data.redirectTo ?? "/employee");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to verify Fingerprint / Face ID on this device."
      );
    } finally {
      setBioSubmitting(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId,
          password,
          expectedRole: selectedRole,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Unable to sign in. Please check your credentials.");
        return;
      }

      router.push(data.redirectTo ?? "/employee");
      router.refresh();
      window.location.assign(data.redirectTo ?? "/employee");
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen w-full flex-col bg-white text-[#071F45] lg:flex-row">
      <section
        aria-label="Shift workflow overview"
        className="relative m-4 flex min-h-[540px] flex-col justify-between overflow-hidden rounded-[20px] bg-[radial-gradient(ellipse_70%_55%_at_76%_36%,rgba(5,123,149,0.55)_0%,rgba(5,94,123,0.3)_48%,transparent_78%),linear-gradient(155deg,#071F45_0%,#054F6B_34%,#056A84_52%,#063D60_76%,#071F45_100%)] p-8 text-white sm:p-10 xl:p-12 lg:min-h-[calc(100vh-2rem)] lg:w-[52%]"
      >
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full border border-white/10" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -left-24 h-72 w-72 rounded-full border border-white/10" />

        <header className="relative z-10 flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/25 bg-white/15">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M13.5 5.5H8.5A4 4 0 0 0 8.5 13.5h3M10.5 18.5h5a4 4 0 0 0 0-8h-3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="15.5" cy="6.5" r="1.5" fill="currentColor" />
              <circle cx="8.5" cy="17.5" r="1.5" fill="currentColor" />
            </svg>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xl font-bold tracking-tight">GoJobSync</span>
            <span className="rounded-md border border-white/25 bg-white/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider">CRM</span>
          </div>
        </header>

        <div className="relative z-10 my-10 max-w-[490px] lg:my-auto">
          <div className="mb-5 inline-flex rounded-full border border-white/25 bg-[#071F45]/35 px-3.5 py-1.5 text-xs font-semibold tracking-wide">
            Biometric Attendance &amp; CRM
          </div>
          <h1 className="mb-4 text-4xl font-bold leading-tight tracking-tight sm:text-[42px]">Start your Shift</h1>
          <p className="text-[15px] leading-relaxed">
            Sign in with your Admin-issued Employee ID to track attendance, breaks, and daily work reports.
          </p>
        </div>

        <div className="relative z-10 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StepCard number="1" active> Punch at Biometric Terminal</StepCard>
          <StepCard number="2">Log in to your Laptop CRM</StepCard>
          <StepCard number="3">Log breaks &amp; daily work report</StepCard>
        </div>
      </section>

      <section className="flex w-full items-center justify-center bg-white px-6 py-10 lg:w-[48%] lg:px-12">
        <div className="w-full max-w-[420px]">
          <div className="mb-6 text-center">
            <h2 className="text-[28px] font-bold leading-tight tracking-tight">
              {activePortal.label} Sign In
            </h2>
            <p className="mt-1.5 text-[13px] text-[#64748B]">
              {activePortal.subtitle}
            </p>
          </div>

          {/* Role Workspace Selector */}
          <div
            role="tablist"
            aria-label="Select login role"
            className="mb-6 grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl bg-[#F3F4F6] p-1"
          >
            {ROLE_PORTALS.map((portal) => {
              const isSelected = selectedRole === portal.role;
              return (
                <button
                  key={portal.role}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    setSelectedRole(portal.role);
                    setError(null);
                  }}
                  className={`rounded-lg px-2.5 py-2 text-[12px] font-semibold transition-all ${
                    isSelected
                      ? "bg-white text-[#071F45] shadow-xs"
                      : "text-[#64748B] hover:text-[#071F45]"
                  }`}
                >
                  {portal.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="employeeId" className="mb-2 block text-[13px] font-semibold">Employee ID or Work Email</label>
              <input
                id="employeeId"
                name="employeeId"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                required
                value={employeeId}
                onChange={(event) => setEmployeeId(event.target.value)}
                placeholder={activePortal.placeholder}
                className="h-12 w-full rounded-lg border border-transparent bg-[#F3F4F6] px-4 text-sm font-medium text-[#1E293B] placeholder:text-[#64748B] transition-colors focus:border-[#057B95] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#057B95]/20"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-2 block text-[13px] font-semibold">Password</label>
              <div className="relative flex items-center">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  className="h-12 w-full rounded-lg border border-transparent bg-[#F3F4F6] px-4 pr-12 text-sm font-medium tracking-wider text-[#1E293B] placeholder:text-[#64748B] transition-colors focus:border-[#057B95] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#057B95]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 rounded-md p-1 text-[#64748B] hover:text-[#071F45] focus:outline-none focus:ring-2 focus:ring-[#057B95]"
                >
                  {showPassword ? <EyeIcon /> : <EyeOffIcon />}
                </button>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-[#64748B]">
                Use the temporary password issued by your HR Admin on first login.<br />
                Requires uppercase, lowercase, numbers, and symbols.
              </p>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] font-medium text-rose-700"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="h-12 w-full rounded-lg bg-[#057B95] text-sm font-semibold tracking-wide text-white transition-colors hover:bg-[#04667C] focus:outline-none focus:ring-2 focus:ring-[#057B95] focus:ring-offset-2 disabled:opacity-60"
            >
              {submitting ? "Signing In..." : "Log In"}
            </button>
          </form>

          <p className="mt-5 text-center text-[13px] text-[#64748B]">
            First time signing in?{" "}
            <a href="/reset-password" className="ml-1 rounded font-semibold text-[#057B95] hover:text-[#04667C] hover:underline focus:outline-none focus:ring-2 focus:ring-[#057B95]">
              Reset Temporary Password
            </a>
          </p>

          <div className="my-6 flex items-center gap-3" role="separator" aria-label="Notice">
            <div className="h-px flex-1 bg-[#E2E8F0]" />
            <span className="text-xs font-medium text-[#64748B]">Or</span>
            <div className="h-px flex-1 bg-[#E2E8F0]" />
          </div>

          <button
            type="button"
            onClick={handleBiometricSignIn}
            disabled={bioSubmitting || submitting}
            className="mb-3 flex h-12 w-full items-center justify-center gap-2.5 rounded-lg border border-[#057B95]/30 bg-[#057B95]/5 px-4 text-[13px] font-semibold text-[#057B95] transition-colors hover:bg-[#057B95]/10 focus:outline-none focus:ring-2 focus:ring-[#057B95] disabled:opacity-60"
          >
            <FingerprintIcon />
            <span>{bioSubmitting ? "Verifying Biometric..." : "Sign in with Fingerprint / Face ID"}</span>
          </button>

          <div className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5">
            <ShieldIcon />
            <span className="text-[13px] font-medium text-[#1E293B]">Admin-Issued IDs Only • Contact Plant HR</span>
          </div>

          <footer className="mt-8 text-center text-[11px] leading-relaxed text-[#64748B]">
            <p>By signing in you confirm access under your company&apos;s</p>
            <p>
              <a href="#attendance-policy" className="rounded font-semibold text-[#057B95] hover:text-[#04667C] hover:underline focus:outline-none focus:ring-2 focus:ring-[#057B95]">
                Attendance Policy and Biometric Privacy Terms.
              </a>
            </p>
          </footer>
        </div>
      </section>
    </main>
  );
}

function StepCard({ number, active = false, children }: { number: string; active?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex min-h-[140px] flex-col justify-between rounded-xl p-4 ${active ? "bg-white text-[#071F45] shadow-sm" : "border border-white/20 bg-white/15 text-white"}`}>
      <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold tabular-nums ${active ? "bg-[#071F45] text-white" : "bg-[#071F45]/40 text-white"}`}>
        {number}
      </div>
      <p className={`text-sm leading-snug ${active ? "font-bold" : "font-semibold"}`}>{children}</p>
    </div>
  );
}

function EyeIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M10.58 4.1A9.6 9.6 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg className="h-4 w-4 shrink-0 text-[#071F45]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function FingerprintIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12C2 6.5 6.5 2 12 2a10 10 0 0 1 8 4" />
      <path d="M5 19.5C5.5 18 6 15 6 12c0-.7.12-1.37.34-2" />
      <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
      <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
      <path d="M8.65 22c.21-.66.45-1.32.57-2" />
      <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
      <path d="M2 16h.01" />
      <path d="M21.8 16c.2-2 .131-5.354 0-6" />
      <path d="M9 6.8a6 6 0 0 1 9 5.2c0 .47 0 1.17-.02 2" />
    </svg>
  );
}

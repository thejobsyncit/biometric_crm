"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ProviderRole } from "@/lib/types/saas";

const PROVIDER_ROLES: { role: ProviderRole; label: string; placeholder: string; desc: string }[] = [
  {
    role: "platform_admin",
    label: "Platform Admin",
    placeholder: "e.g., PRV-0001 or platform@gojobsync.io",
    desc: "Companies, hybrid databases, employee usage & subscriptions",
  },
  {
    role: "project_manager",
    label: "Project Manager",
    placeholder: "e.g., PRV-0002 or pm@gojobsync.io",
    desc: "Company onboarding, subscriptions & support coordination",
  },
  {
    role: "support_engineer",
    label: "Support & Maint.",
    placeholder: "e.g., PRV-0003 or support@gojobsync.io",
    desc: "Support tickets, backend health, error logs & incidents",
  },
  {
    role: "device_manager",
    label: "Device Mgmt",
    placeholder: "e.g., PRV-0004 or devices@gojobsync.io",
    desc: "Authorize, assign, monitor & revoke biometric terminals",
  },
];

export default function ProviderLoginPage() {
  const router = useRouter();
  const [selectedRole, setSelectedRole] = useState<ProviderRole>("platform_admin");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const active = PROVIDER_ROLES.find((r) => r.role === selectedRole) ?? PROVIDER_ROLES[0];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/provider/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password, expectedRole: selectedRole }),
      });
      const data = (await res.json()) as { error?: string; redirectTo?: string };
      if (!res.ok) {
        setError(data.error ?? "Authentication failed.");
        return;
      }
      router.push(data.redirectTo ?? "/provider/platform");
      router.refresh();
      window.location.assign(data.redirectTo ?? "/provider/platform");
    } catch {
      setError("Network error while signing in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen w-full flex-col bg-white text-[#071F45] lg:h-screen lg:overflow-hidden lg:flex-row">
      {/* Left Showcase Panel — Same GoJobSync Navy-Teal Gradient */}
      <section className="relative m-3 flex min-h-[360px] flex-col justify-between overflow-hidden rounded-[20px] bg-[radial-gradient(ellipse_70%_55%_at_76%_36%,rgba(5,123,149,0.55)_0%,rgba(5,94,123,0.3)_48%,transparent_78%),linear-gradient(155deg,#071F45_0%,#054F6B_34%,#056A84_52%,#063D60_76%,#071F45_100%)] p-6 text-white sm:p-8 xl:p-10 lg:m-3 lg:h-[calc(100vh-1.5rem)] lg:w-[50%]">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/10" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -left-24 h-64 w-64 rounded-full border border-white/10" />

        <header className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/25 bg-white/15">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M13.5 5.5H8.5A4 4 0 0 0 8.5 13.5h3M10.5 18.5h5a4 4 0 0 0 0-8h-3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx="15.5" cy="6.5" r="1.5" fill="currentColor" />
                <circle cx="8.5" cy="17.5" r="1.5" fill="currentColor" />
              </svg>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold tracking-tight">GoJobSync</span>
              <span className="rounded-md border border-white/25 bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
                Provider
              </span>
            </div>
          </div>
          <Link
            href="/login"
            className="rounded-lg border border-white/25 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors"
          >
            ← Customer CRM
          </Link>
        </header>

        <div className="relative z-10 my-6 max-w-[460px] lg:my-auto">
          <div className="mb-3.5 inline-flex rounded-full border border-white/25 bg-[#071F45]/35 px-3 py-1 text-xs font-semibold tracking-wide">
            Software 2 · SaaS Control Plane
          </div>
          <h1 className="mb-3 text-3xl font-bold leading-tight tracking-tight xl:text-[40px]">
            Provider Admin Portal
          </h1>
          <p className="text-[14px] leading-relaxed text-white/90 xl:text-[15px]">
            Onboard subscribed companies, manage Company-Owned &amp; SaaS-Managed databases, monitor employee usage &amp; capacity, and authorize biometric terminals.
          </p>
        </div>

        <div className="relative z-10 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <StepCard number="1" active>Tenant &amp; Hybrid DB Control</StepCard>
          <StepCard number="2">Employee Usage &amp; Capacity</StepCard>
          <StepCard number="3">Biometric Device Fleet</StepCard>
        </div>
      </section>

      {/* Right Sign-In Panel — Zero-Scroll Laptop Layout */}
      <section className="flex w-full items-center justify-center bg-white px-6 py-6 lg:h-screen lg:w-[50%] lg:overflow-y-auto lg:px-10 lg:py-4">
        <div className="w-full max-w-[420px]">
          <div className="mb-5 text-center">
            <h2 className="text-[24px] xl:text-[26px] font-bold leading-tight tracking-tight">
              {active.label} Sign In
            </h2>
            <p className="mt-1 text-[12.5px] text-[#64748B]">{active.desc}</p>
          </div>

          <div
            role="tablist"
            aria-label="Select Provider role"
            className="mb-5 grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-[#F3F4F6] p-1"
          >
            {PROVIDER_ROLES.map((r) => {
              const isSelected = selectedRole === r.role;
              return (
                <button
                  key={r.role}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    setSelectedRole(r.role);
                    setError(null);
                  }}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all ${
                    isSelected
                      ? "bg-white text-[#071F45] shadow-xs"
                      : "text-[#64748B] hover:text-[#071F45]"
                  }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="providerId" className="mb-1 block text-[12.5px] font-semibold">
                Provider Staff Code or Email
              </label>
              <input
                id="providerId"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={active.placeholder}
                className="h-10 xl:h-11 w-full rounded-lg border border-transparent bg-[#F3F4F6] px-3.5 text-sm font-medium text-[#1E293B] placeholder:text-[#64748B] transition-colors focus:border-[#057B95] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#057B95]/20"
              />
            </div>

            <div>
              <label htmlFor="providerPassword" className="mb-1 block text-[12.5px] font-semibold">
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  id="providerPassword"
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter provider password"
                  className="h-10 xl:h-11 w-full rounded-lg border border-transparent bg-[#F3F4F6] px-3.5 pr-12 text-sm font-medium text-[#1E293B] placeholder:text-[#64748B] transition-colors focus:border-[#057B95] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#057B95]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 text-[11px] font-semibold text-[#64748B] hover:text-[#071F45]"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] font-medium text-rose-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="h-10 xl:h-11 w-full rounded-lg bg-[#057B95] hover:bg-[#04667C] text-sm font-semibold tracking-wide text-white transition-colors disabled:opacity-60"
            >
              {submitting ? "Verifying..." : `Sign In as ${active.label}`}
            </button>
          </form>

          <div className="mt-5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-[11.5px] text-[#475569] space-y-1">
            <p className="font-semibold text-[#071F45]">Isolated SaaS Provider Session</p>
            <p>Aggregated platform telemetry &amp; device management only — zero access to private company payroll or biometric templates.</p>
          </div>

          <footer className="mt-4 text-center text-[11.5px] text-[#64748B]">
            Looking for a company workspace?{" "}
            <Link href="/login" className="font-semibold text-[#057B95] hover:underline">
              Go to Customer CRM Login
            </Link>
          </footer>
        </div>
      </section>
    </main>
  );
}

function StepCard({ number, active = false, children }: { number: string; active?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex min-h-[92px] xl:min-h-[112px] flex-col justify-between rounded-xl p-3.5 ${active ? "bg-white text-[#071F45] shadow-sm" : "border border-white/20 bg-white/15 text-white"}`}>
      <div className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold tabular-nums ${active ? "bg-[#071F45] text-white" : "bg-[#071F45]/40 text-white"}`}>
        {number}
      </div>
      <p className={`text-[12.5px] leading-snug ${active ? "font-bold" : "font-semibold"}`}>{children}</p>
    </div>
  );
}

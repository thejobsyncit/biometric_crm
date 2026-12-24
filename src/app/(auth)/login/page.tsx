"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { CustomerRole } from "@/lib/types/saas";

const ROLE_PORTALS: {
  role: CustomerRole;
  label: string;
  subtitle: string;
  placeholder: string;
}[] = [
  {
    role: "employee",
    label: "Employee",
    subtitle: "Personal attendance, leaves, payslips & support",
    placeholder: "e.g., EMP-0014 or testemp@gmail.com",
  },
  {
    role: "manager",
    label: "Dept Manager",
    subtitle: "Assigned department attendance, leaves & reports",
    placeholder: "e.g., EMP-0020 or manager@demo.local",
  },
  {
    role: "hr_admin",
    label: "HR Admin",
    subtitle: "Employees, biometric enrollment, leaves & payroll",
    placeholder: "e.g., EMP-0001 or testhr@gmail.com",
  },
  {
    role: "super_admin",
    label: "Company Admin",
    subtitle: "Company governance, HR/Managers, permissions & KPIs",
    placeholder: "e.g., EMP-0021 or admin@demo.local",
  },
];

export default function CustomerLoginPage() {
  const router = useRouter();
  const [selectedRole, setSelectedRole] = useState<CustomerRole>("employee");
  const [tenantCode, setTenantCode] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantCode: tenantCode.trim() || undefined,
          employeeId,
          password,
          expectedRole: selectedRole,
        }),
      });

      const data = (await response.json()) as { error?: string; redirectTo?: string };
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
    <main className="flex min-h-screen w-full flex-col bg-white text-[#071F45] lg:h-screen lg:overflow-hidden lg:flex-row">
      {/* Left Showcase Panel */}
      <section className="relative m-3 flex min-h-[360px] flex-col justify-between overflow-hidden rounded-[20px] bg-[radial-gradient(ellipse_70%_55%_at_76%_36%,rgba(5,123,149,0.55)_0%,rgba(5,94,123,0.3)_48%,transparent_78%),linear-gradient(155deg,#071F45_0%,#054F6B_34%,#056A84_52%,#063D60_76%,#071F45_100%)] p-6 text-white sm:p-8 xl:p-10 lg:m-3 lg:h-[calc(100vh-1.5rem)] lg:w-[50%]">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/10" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -left-24 h-64 w-64 rounded-full border border-white/10" />

        <header className="relative z-10 flex items-center">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/25 bg-white/15 font-bold text-sm">
              GJ
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold tracking-tight">GoJobSync</span>
              <span className="rounded-md border border-white/25 bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
                CRM
              </span>
            </div>
          </div>
        </header>

        <div className="relative z-10 my-6 max-w-[460px] lg:my-auto">
          <div className="mb-3.5 inline-flex rounded-full border border-white/25 bg-[#071F45]/35 px-3 py-1 text-xs font-semibold tracking-wide">
            Multi-Tenant Biometric SaaS Platform
          </div>
          <h1 className="mb-3 text-3xl font-bold leading-tight tracking-tight xl:text-[40px]">
            Company Workforce CRM
          </h1>
          <p className="text-[14px] leading-relaxed text-white/90 xl:text-[15px]">
            Sign in to your company workspace with your HR-issued Employee ID. Strict tenant isolation keeps every company&apos;s attendance, leaves, and payroll private.
          </p>
        </div>

        <div className="relative z-10 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <StepCard number="1" active>Biometric Check-In &amp; Sync</StepCard>
          <StepCard number="2">Department &amp; HR Leave Flow</StepCard>
          <StepCard number="3">Attendance-Linked Payroll</StepCard>
        </div>
      </section>

      {/* Right Login Panel — zero vertical scroll on desktop/laptop */}
      <section className="flex w-full items-center justify-center bg-white px-6 py-6 lg:h-screen lg:w-[50%] lg:overflow-y-auto lg:px-10 lg:py-4">
        <div className="w-full max-w-[420px]">
          <div className="mb-4 text-center">
            <h2 className="text-[24px] xl:text-[26px] font-bold leading-tight tracking-tight">
              {activePortal.label} Sign In
            </h2>
            <p className="mt-1 text-[12.5px] text-[#64748B]">
              {activePortal.subtitle}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Select Customer CRM role"
            className="mb-4 grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-[#F3F4F6] p-1"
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
                  className={`rounded-lg px-2 py-1.5 text-[11.5px] font-semibold transition-all ${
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

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="tenantCode" className="mb-1 block text-[12.5px] font-semibold">
                Company Tenant Code <span className="font-normal text-[#64748B]">(optional, e.g. TEN-0001 / TEN-0002)</span>
              </label>
              <input
                id="tenantCode"
                name="tenantCode"
                type="text"
                value={tenantCode}
                onChange={(e) => setTenantCode(e.target.value)}
                placeholder="TEN-0001"
                className="h-10 xl:h-11 w-full rounded-lg border border-transparent bg-[#F3F4F6] px-3.5 text-sm font-mono uppercase text-[#1E293B] placeholder:text-[#64748B] focus:border-[#057B95] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#057B95]/20"
              />
            </div>

            <div>
              <label htmlFor="employeeId" className="mb-1 block text-[12.5px] font-semibold">
                Employee ID or Work Email
              </label>
              <input
                id="employeeId"
                name="employeeId"
                type="text"
                autoComplete="username"
                required
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                placeholder={activePortal.placeholder}
                className="h-10 xl:h-11 w-full rounded-lg border border-transparent bg-[#F3F4F6] px-3.5 text-sm font-medium text-[#1E293B] placeholder:text-[#64748B] focus:border-[#057B95] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#057B95]/20"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1 block text-[12.5px] font-semibold">
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="h-10 xl:h-11 w-full rounded-lg border border-transparent bg-[#F3F4F6] px-3.5 pr-11 text-sm font-medium text-[#1E293B] placeholder:text-[#64748B] focus:border-[#057B95] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#057B95]/20"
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
              className="h-10 xl:h-11 w-full rounded-lg bg-[#057B95] text-sm font-semibold text-white hover:bg-[#04667C] transition-colors disabled:opacity-60"
            >
              {submitting ? "Signing In..." : `Sign In to ${activePortal.label}`}
            </button>
          </form>

          <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-[11.5px] text-[#475569] space-y-1">
            <p className="font-semibold text-[#071F45]">Admin-Provisioned Access Only</p>
            <p>Employee accounts are issued by your Company HR or Super Admin. Contact your HR desk for access.</p>
          </div>

          <footer className="mt-4 text-center text-[11.5px] text-[#64748B]">
            <Link href="/reset-password" className="font-semibold text-[#057B95] hover:underline">
              Reset Temporary Password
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

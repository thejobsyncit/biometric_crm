"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React, { useState } from "react";
import { NotificationBell } from "@/components/ui/NotificationBell";
import { CUSTOMER_ROLE_LABELS, type CustomerSession } from "@/lib/types/saas";

interface NavLink {
  href: string;
  label: string;
}

const ROLE_LINKS: Record<CustomerSession["role"], NavLink[]> = {
  employee: [
    { href: "/employee", label: "Employee Workspace" },
    { href: "/employee/attendance", label: "Attendance History" },
    { href: "/employee/leaves", label: "Leaves & Balances" },
  ],
  manager: [
    { href: "/manager", label: "Department Dashboard" },
    { href: "/team/live-board", label: "Live Floor Board" },
    { href: "/team/approvals", label: "Leave & Approvals" },
    { href: "/manager/my-attendance", label: "My Attendance & Leaves" },
  ],
  hr_admin: [
    { href: "/hr", label: "HR Command Center" },
    { href: "/hr/employees", label: "Employees & Devices" },
    { href: "/hr/exits", label: "Exited Employees" },
    { href: "/hr/policies", label: "Shifts & Policies" },
    { href: "/hr/payroll", label: "Payroll & Payslips" },
    { href: "/hr/my-attendance", label: "My Attendance & Leaves" },
  ],
  super_admin: [
    { href: "/company-admin", label: "Company Super Admin" },
    { href: "/hr", label: "HR Operations" },
    { href: "/manager", label: "Department Monitor" },
  ],
};

export function CustomerPortalShell({
  session,
  children,
}: {
  session: CustomerSession;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const links = ROLE_LINKS[session.role] ?? [];

  async function handleLogout() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
      window.location.assign("/login");
    }
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] text-[#071F45]">
      <aside className="w-full lg:w-[272px] shrink-0 lg:sticky lg:top-0 lg:h-screen p-3">
        <div className="h-full rounded-[20px] bg-[linear-gradient(155deg,#071F45_0%,#054F6B_45%,#063D60_100%)] p-5 text-white flex flex-col justify-between shadow-sm">
          <div>
            <div className="pb-4 border-b border-white/15">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 shrink-0">
                  <img
                    src="/gjs-icon.ico"
                    alt="The JobSync"
                    className="h-7 w-7 shrink-0 rounded-lg object-contain"
                  />
                  <span className="text-[15px] font-bold tracking-tight whitespace-nowrap">The JobSync</span>
                </div>
                <span className="shrink-0 whitespace-nowrap rounded bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
                  CRM
                </span>
              </div>
              <p className="mt-2 text-[12px] font-semibold text-white/95 truncate">
                {session.companyName}
              </p>
              <p className="text-[11px] font-mono text-white/70">
                Tenant: {session.tenantCode}
              </p>
            </div>

            <div className="mt-4 mb-3">
              <span className="inline-flex rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold">
                {CUSTOMER_ROLE_LABELS[session.role]}
              </span>
            </div>

            <nav className="space-y-1">
              {links.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`block rounded-xl px-3.5 py-2.5 text-[13px] transition-colors ${
                      active
                        ? "bg-white text-[#071F45] font-bold shadow-xs"
                        : "text-white/90 font-medium hover:bg-white/15"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="mt-6 rounded-xl border border-white/20 bg-white/10 p-3.5 space-y-2.5">
            <div>
              <p className="text-[13px] font-bold leading-snug">{session.fullName}</p>
              <p className="text-[11px] text-white/75 font-mono">
                {session.employeeCode} · {session.department || "General"}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              className="w-full rounded-lg bg-[#071F45]/60 hover:bg-[#071F45] border border-white/15 py-2 text-[12px] font-semibold text-white transition-colors disabled:opacity-60"
            >
              {signingOut ? "Signing out..." : "Sign Out"}
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-[#E2E8F0] px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="font-bold text-[#071F45]">{session.companyName}</span>
            <span className="text-[#CBD5E1]">/</span>
            <span className="text-[#64748B] font-medium">
              {CUSTOMER_ROLE_LABELS[session.role]}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell scope="customer" />
            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              Tenant Isolated · {session.tenantCode}
            </span>
          </div>
        </header>

        <main className="p-6 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React, { useState } from "react";
import { NotificationBell } from "@/components/ui/NotificationBell";
import { PROVIDER_ROLE_LABELS, type ProviderRole, type ProviderSession } from "@/lib/types/saas";

const PROVIDER_NAV: Record<ProviderRole, { href: string; label: string }[]> = {
  platform_admin: [
    { href: "/provider/platform", label: "Platform & Companies" },
    { href: "/provider/operations", label: "Onboarding & Ops" },
    { href: "/provider/support", label: "Support & Health" },
    { href: "/provider/devices", label: "Biometric Devices" },
  ],
  project_manager: [
    { href: "/provider/operations", label: "Onboarding & Ops" },
    { href: "/provider/support", label: "Tickets & Escalations" },
  ],
  support_engineer: [
    { href: "/provider/support", label: "Support & Maintenance" },
  ],
  device_manager: [
    { href: "/provider/devices", label: "Device Management" },
  ],
};

export function ProviderPortalShell({
  session,
  children,
}: {
  session: ProviderSession;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const links = PROVIDER_NAV[session.role] ?? [];

  async function handleLogout() {
    setSigningOut(true);
    try {
      await fetch("/api/provider/auth/logout", { method: "POST" });
    } finally {
      router.push("/provider/login");
      router.refresh();
      window.location.assign("/provider/login");
    }
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] text-[#071F45]">
      <aside className="w-full lg:w-[272px] shrink-0 lg:sticky lg:top-0 lg:h-screen p-3">
        <div className="relative h-full rounded-[20px] bg-[radial-gradient(ellipse_70%_55%_at_76%_36%,rgba(5,123,149,0.55)_0%,rgba(5,94,123,0.3)_48%,transparent_78%),linear-gradient(155deg,#071F45_0%,#054F6B_34%,#056A84_52%,#063D60_76%,#071F45_100%)] p-5 text-white flex flex-col justify-between overflow-hidden shadow-sm">
          <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full border border-white/10" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -left-24 w-56 h-56 rounded-full border border-white/10" />

          <div className="relative z-10">
            <div className="pb-4 border-b border-white/15">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/25 bg-white/15">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M13.5 5.5H8.5A4 4 0 0 0 8.5 13.5h3M10.5 18.5h5a4 4 0 0 0 0-8h-3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                      <circle cx="15.5" cy="6.5" r="1.5" fill="currentColor" />
                      <circle cx="8.5" cy="17.5" r="1.5" fill="currentColor" />
                    </svg>
                  </div>
                  <span className="text-lg font-bold tracking-tight">GoJobSync</span>
                </div>
                <span className="rounded bg-white/15 border border-white/25 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
                  Provider
                </span>
              </div>
              <p className="mt-2 text-[11px] text-white/75">
                SaaS Multi-Tenant Control Plane
              </p>
            </div>

            <div className="mt-4 mb-3">
              <span className="inline-flex rounded-full border border-white/25 bg-[#071F45]/35 px-2.5 py-0.5 text-[11px] font-semibold">
                {PROVIDER_ROLE_LABELS[session.role]}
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

          <div className="relative z-10 mt-6 rounded-xl border border-white/20 bg-white/15 p-3.5 space-y-2.5">
            <div>
              <p className="text-[13px] font-bold leading-snug">{session.fullName}</p>
              <p className="text-[11px] font-mono text-white/80">
                {session.staffCode} · {session.email}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              className="w-full rounded-lg bg-[#071F45]/55 hover:bg-[#071F45]/80 border border-white/15 py-2 text-[12px] font-semibold text-white transition-colors disabled:opacity-60"
            >
              {signingOut ? "Signing out..." : "Sign Out"}
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-[#E2E8F0] px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="font-bold text-[#071F45]">Provider Admin Portal</span>
            <span className="text-[#CBD5E1]">/</span>
            <span className="text-[#057B95] font-semibold">
              {PROVIDER_ROLE_LABELS[session.role]}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell scope="provider" />
            <span className="rounded-full bg-[#057B95]/10 border border-[#057B95]/25 px-2.5 py-0.5 text-[11px] font-semibold text-[#057B95]">
              Software 2 · Isolated Provider Session
            </span>
          </div>
        </header>

        <main className="p-6 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}

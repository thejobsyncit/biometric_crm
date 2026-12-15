'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React from 'react';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  weight: ['400', '500', '600', '700'],
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta',
  weight: ['600', '700', '800'],
});

const NAV_ITEMS = [
  { href: '/employee', label: 'Live Dashboard' },
  { href: '/employee/attendance', label: 'Attendance & Breaks' },
  { href: '/employee/leaves', label: 'Leaves & Conflicts' },
  { href: '/employee/work-reports', label: 'Daily Work Report' },
];

const SHOWCASE_GRADIENT: React.CSSProperties = {
  backgroundColor: '#071F45',
  backgroundImage:
    'radial-gradient(ellipse 70% 55% at 76% 36%, rgba(5, 123, 149, 0.55) 0%, rgba(5, 94, 123, 0.30) 48%, transparent 78%), linear-gradient(155deg, #071F45 0%, #054F6B 34%, #056A84 52%, #063D60 76%, #071F45 100%)',
};

export default function EmployeeLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div
      className={`${inter.variable} ${plusJakarta.variable} min-h-screen flex flex-col lg:flex-row bg-white text-[#071F45] antialiased`}
      style={{ fontFamily: 'var(--font-inter), Inter, system-ui, sans-serif' }}
    >
      {/* Padded Showcase Gradient Sidebar */}
      <div className="w-full lg:w-[292px] lg:p-4 p-3 shrink-0 lg:sticky lg:top-0 lg:h-screen flex">
        <aside
          style={SHOWCASE_GRADIENT}
          className="relative w-full rounded-[20px] p-5 flex flex-col justify-between overflow-hidden text-white shadow-sm"
        >
          {/* Ambient geometric rings */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full border border-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-28 -left-24 w-64 h-64 rounded-full border border-white/10"
          />

          <div className="relative z-10">
            {/* Brand Header */}
            <Link href="/employee" className="flex items-center gap-3 pb-5 border-b border-white/15">
              <div className="w-9 h-9 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M13.5 5.5H8.5C6.29086 5.5 4.5 7.29086 4.5 9.5C4.5 11.7091 6.29086 13.5 8.5 13.5H11.5"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M10.5 18.5H15.5C17.7091 18.5 19.5 16.7091 19.5 14.5C19.5 12.2909 17.7091 10.5 15.5 10.5H12.5"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <circle cx="15.5" cy="6.5" r="1.5" fill="currentColor" />
                  <circle cx="8.5" cy="17.5" r="1.5" fill="currentColor" />
                </svg>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="font-bold text-[19px] leading-none tracking-tight text-white"
                  style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
                >
                  GoJobSync
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/25 text-[10px] font-semibold tracking-wider text-white uppercase">
                  CRM
                </span>
              </div>
            </Link>

            <div className="mt-5 mb-3">
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#071F45]/35 border border-white/25 text-[11px] font-semibold tracking-wide text-white">
                Employee Workspace
              </span>
            </div>

            <nav className="space-y-1.5 mt-2">
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`block px-3.5 py-2.5 rounded-xl text-[13px] transition-colors ${
                      active
                        ? 'bg-white text-[#071F45] font-bold shadow-sm'
                        : 'text-white/90 font-medium border border-transparent hover:bg-white/[0.14] hover:border-white/[0.22]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Bottom Frosted Profile Card */}
          <div className="relative z-10 mt-6 bg-white/[0.14] border border-white/[0.22] rounded-xl p-4 space-y-3">
            <div>
              <p className="text-[13px] font-bold text-white leading-snug">Rohit Sharma</p>
              <p className="text-[11px] text-white/80 font-medium mt-0.5 tabular-nums">
                EMP-0014 • Badge #114 • Line A
              </p>
            </div>
            <Link
              href="/hr"
              className="w-full inline-flex items-center justify-center px-3 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-[12px] font-semibold text-white transition-colors"
            >
              Switch to HR Admin View →
            </Link>
          </div>
        </aside>
      </div>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 bg-white">
        <header className="h-16 bg-white border-b border-[#E2E8F0] px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 text-[13px] min-w-0">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold shrink-0 tabular-nums">
              <span className="w-2 h-2 rounded-full bg-[#047857]" />
              Biometric Checked In: 08:56 AM (Face)
            </span>
            <span className="text-[#64748B] font-medium hidden sm:inline truncate">
              General Shift (09:00 – 18:00)
            </span>
          </div>
          <span className="px-3 py-1 rounded-lg bg-[#F3F4F6] text-[12px] font-semibold text-[#1E293B] tabular-nums shrink-0">
            ID: EMP-0014
          </span>
        </header>

        <main className="p-6 lg:p-8 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}

import React from 'react';
import { RoleSidebarShell } from '@/components/layout/RoleSidebarShell';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleSidebarShell
      role="super_admin"
      workspaceBadge="Super Admin Console"
      userName="Meera Iyer"
      userMeta="EMP-0021 • Super Admin (Plant-Wide)"
      switchLink={{ href: '/hr', label: 'Open HR Admin View →' }}
      headerContent={
        <>
          <span
            className="text-[14px] font-bold text-[#071F45] truncate"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            System &amp; Biometric Terminal Fleet Control
          </span>
          <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-[12px] font-semibold text-[#047857] shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#047857]" />
            All Systems Operational
          </span>
        </>
      }
    >
      {children}
    </RoleSidebarShell>
  );
}

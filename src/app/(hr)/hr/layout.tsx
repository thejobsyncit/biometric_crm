import React from 'react';
import { RoleSidebarShell } from '@/components/layout/RoleSidebarShell';

export default function HrLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleSidebarShell
      role="hr_admin"
      workspaceBadge="HR & Admin Console"
      userName="Ananya Nair"
      userMeta="EMP-0001 • HR Admin (ID Issuer)"
      switchLink={{ href: '/employee', label: 'Switch to Employee View →' }}
      headerContent={
        <>
          <span
            className="text-[14px] font-bold text-[#071F45] truncate"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            Plant Administration &amp; Biometric Sync Monitor
          </span>
          <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F3F4F6] border border-[#E2E8F0] text-[12px] font-semibold text-[#006D7D] shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#047857]" />
            2 Biometric Terminals Online
          </span>
        </>
      }
    >
      {children}
    </RoleSidebarShell>
  );
}

import React from 'react';
import { RoleSidebarShell } from '@/components/layout/RoleSidebarShell';

export default function EmployeeLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleSidebarShell
      role="employee"
      workspaceBadge="Employee Workspace"
      userName="Rohit Sharma"
      userMeta="EMP-0014 • Badge #114 • Line A"
      switchLink={{ href: '/hr', label: 'Switch to HR Admin View →' }}
      headerContent={
        <>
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
        </>
      }
    >
      {children}
    </RoleSidebarShell>
  );
}

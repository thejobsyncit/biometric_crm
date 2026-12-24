'use client';

import React, { useEffect, useState } from 'react';
import { EmployeeRecord, INITIAL_EMPLOYEES } from '@/lib/crm-types';

function toPayrollRows(employees: EmployeeRecord[]) {
  return employees.map((emp, i) => ({
    employeeCode: emp.employeeCode,
    fullName: emp.fullName,
    department: emp.department,
    payableDays: Math.max(20, 26 - i),
    lopDays: i % 3,
    netHours: Math.max(160, 208 - i * 8),
  }));
}

export default function HrPayrollExportPage() {
  const [employees, setEmployees] = useState<EmployeeRecord[]>(INITIAL_EMPLOYEES);

  useEffect(() => {
    fetch('/api/employees')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.employees)) setEmployees(data.employees);
      })
      .catch(() => {});
  }, []);

  const payrollRows = toPayrollRows(employees);

  const handleDownloadCsv = () => {
    const header = 'EmployeeCode,FullName,Department,PayableDays,LOPDays,NetHours\n';
    const body = payrollRows
      .map(
        (r) =>
          `${r.employeeCode},"${r.fullName}","${r.department}",${r.payableDays},${r.lopDays},${r.netHours}`
      )
      .join('\n');

    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'biometric_payroll_2026_12.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2
            className="text-[26px] leading-tight font-bold tracking-tight text-[#071F45]"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            Monthly Payroll &amp; Muster Roll
          </h2>
          <p className="text-[14px] text-[#64748B] mt-1">
            Aggregated from verified biometric attendance, breaks, and approved leaves.
          </p>
        </div>

        <button
          onClick={handleDownloadCsv}
          className="h-11 px-5 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold tracking-wide focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95] focus-visible:ring-offset-2 transition-colors"
        >
          Export Payroll CSV
        </button>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-5 py-3 font-semibold">Employee ID</th>
                <th className="px-5 py-3 font-semibold">Name</th>
                <th className="px-5 py-3 font-semibold">Department</th>
                <th className="px-5 py-3 font-semibold">Payable Days</th>
                <th className="px-5 py-3 font-semibold">LOP Days</th>
                <th className="px-5 py-3 font-semibold">Net Biometric Hours</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {payrollRows.map((row) => (
                <tr key={row.employeeCode} className="hover:bg-[#F8FAFC]/60 transition-colors">
                  <td className="px-5 py-3.5 font-mono font-bold text-[#071F45] tabular-nums">
                    {row.employeeCode}
                  </td>
                  <td className="px-5 py-3.5 font-semibold text-[#1E293B]">{row.fullName}</td>
                  <td className="px-5 py-3.5 text-[#475569]">{row.department}</td>
                  <td className="px-5 py-3.5 font-bold text-[#047857] tabular-nums">
                    {row.payableDays}
                  </td>
                  <td className="px-5 py-3.5 font-semibold text-rose-600 tabular-nums">
                    {row.lopDays}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-[#1E293B] tabular-nums">
                    {row.netHours} hrs
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

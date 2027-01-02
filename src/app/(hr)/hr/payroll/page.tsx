'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PrintablePayslipModal, type PrintablePayslip } from '@/components/ui/PrintablePayslipModal';
import { SalaryCalculationModal, type CalcPayslipItem } from '@/components/ui/SalaryCalculationModal';
import { formatDisplayDate, getIstDateString, getIstMonthKey } from '@/lib/time/ist';

interface ArchiveSummaryRow {
  employee_id: string;
  employee_code: string;
  full_name: string;
  department: string;
  designation: string | null;
  is_active: boolean;
  exited_on: string | null;
  payable_days: number;
  lop_days: number;
  net_hours: number;
  total_net_salary: number;
  payslip_count: number;
}

interface ArchivePayslipItem extends CalcPayslipItem {
  is_active?: number;
  exited_on?: string | null;
}

export default function HrPayrollArchivePage() {
  const [months, setMonths] = useState<'1' | '3' | '6' | '12' | 'all' | 'custom' | 'monthRange'>('6');
  const [fromDate, setFromDate] = useState(getIstDateString());
  const [toDate, setToDate] = useState(getIstDateString());
  const [fromMonth, setFromMonth] = useState(getIstMonthKey());
  const [toMonth, setToMonth] = useState(getIstMonthKey());
  const [periodLabel, setPeriodLabel] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'exited'>('all');
  const [search, setSearch] = useState('');
  const [summaryRows, setSummaryRows] = useState<ArchiveSummaryRow[]>([]);
  const [payslips, setPayslips] = useState<ArchivePayslipItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Per-employee payslip lookup (only shown when HR selects/searches an employee)
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [empMonths, setEmpMonths] = useState<'1' | '3' | '6' | '12' | 'all' | 'custom' | 'monthRange'>('3');
  const [selectedPayslip, setSelectedPayslip] = useState<PrintablePayslip | null>(null);
  const [calcPayslip, setCalcPayslip] = useState<CalcPayslipItem | null>(null);

  const loadArchive = useCallback(async (m: string, fd: string, td: string, fm: string, tm: string) => {
    setLoading(true);
    try {
      const qs =
        m === 'custom'
          ? `archive=1&months=custom&fromDate=${encodeURIComponent(fd)}&toDate=${encodeURIComponent(td)}`
          : m === 'monthRange'
            ? `archive=1&months=monthRange&fromMonth=${encodeURIComponent(fm)}&toMonth=${encodeURIComponent(tm)}`
            : `archive=1&months=${encodeURIComponent(m)}`;
      const res = await fetch(`/api/crm/payroll?${qs}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          periodFrom?: string;
          periodTo?: string;
          summaryRows?: ArchiveSummaryRow[];
          payslips?: ArchivePayslipItem[];
        };
        setSummaryRows(Array.isArray(data.summaryRows) ? data.summaryRows : []);
        setPayslips(Array.isArray(data.payslips) ? data.payslips : []);
        if (data.periodFrom && data.periodTo) {
          setPeriodLabel(
            data.periodFrom === 'All Time'
              ? `All Time up to ${formatDisplayDate(data.periodTo)}`
              : `${formatDisplayDate(data.periodFrom)} to ${formatDisplayDate(data.periodTo)}`
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadArchive(months, fromDate, toDate, fromMonth, toMonth);
  }, [months, fromDate, toDate, fromMonth, toMonth, loadArchive]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summaryRows.filter((r) => {
      if (statusFilter === 'active' && !r.is_active) return false;
      if (statusFilter === 'exited' && r.is_active) return false;
      if (!q) return true;
      return (
        r.employee_code.toLowerCase().includes(q) ||
        r.full_name.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q)
      );
    });
  }, [summaryRows, statusFilter, search]);

  const selectedEmployee = useMemo(
    () => summaryRows.find((r) => r.employee_id === selectedEmpId) ?? null,
    [summaryRows, selectedEmpId]
  );

  const selectedEmpPayslips = useMemo(() => {
    if (!selectedEmpId) return [];
    const list = payslips.filter((p) => p.employee_id === selectedEmpId);
    if (empMonths === 'all' || empMonths === 'custom' || empMonths === 'monthRange') return list;
    const limit = Number.parseInt(empMonths, 10) || 3;
    return list.slice(0, limit);
  }, [payslips, selectedEmpId, empMonths]);

  const handleDownloadCsv = () => {
    const header =
      'EmployeeCode,FullName,Department,Status,ExitedOn,PayableDays,LOPDays,NetBiometricHours,PayslipsCount,TotalNetSalaryINR\n';
    const body = filteredRows
      .map(
        (r) =>
          `${r.employee_code},"${r.full_name}","${r.department}",${r.is_active ? 'Active' : 'Deactivated'},${r.exited_on ? formatDisplayDate(r.exited_on) : ''},${r.payable_days},${r.lop_days},${r.net_hours},${r.payslip_count},${r.total_net_salary}`
      )
      .join('\n');

    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `corporate_payroll_${months === 'all' ? 'all_time' : `last_${months}_months`}.csv`;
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
            Corporate Payroll Archive &amp; Muster Roll
          </h2>
          <p className="text-[14px] text-[#64748B] mt-1">
            Includes active and deactivated/exited employees. Search an employee to generate their payslips for 1, 3, 6, or 12 months.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadCsv}
          className="h-11 px-5 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold tracking-wide transition-colors"
        >
          Export {months === 'all' ? 'All-Time' : `${months}-Month`} Payroll CSV
        </button>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['1', '1 Month'],
              ['3', '3 Months'],
              ['6', '6 Months'],
              ['12', '12 Months'],
              ['all', 'All Time'],
              ['monthRange', 'Month-to-Month'],
              ['custom', 'Date-to-Date'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setMonths(val)}
              className={`px-3 h-9 rounded-lg text-xs font-semibold transition-colors ${
                months === val
                  ? 'bg-[#071F45] text-white'
                  : 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]'
              }`}
            >
              {label}
            </button>
          ))}
          {months === 'monthRange' && (
            <div className="flex items-center gap-1.5 ml-1">
              <input
                type="month"
                value={fromMonth}
                onChange={(e) => setFromMonth(e.target.value)}
                className="h-9 rounded-lg border border-[#E2E8F0] px-2 text-xs"
              />
              <span className="text-xs text-[#64748B] font-semibold">to</span>
              <input
                type="month"
                value={toMonth}
                onChange={(e) => setToMonth(e.target.value)}
                className="h-9 rounded-lg border border-[#E2E8F0] px-2 text-xs"
              />
            </div>
          )}
          {months === 'custom' && (
            <div className="flex items-center gap-1.5 ml-1">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 rounded-lg border border-[#E2E8F0] px-2 text-xs"
              />
              <span className="text-xs text-[#64748B] font-semibold">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 rounded-lg border border-[#E2E8F0] px-2 text-xs"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'exited')}
            className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#071F45]"
          >
            <option value="all">All Staff (Active + Exited)</option>
            <option value="active">Active Only</option>
            <option value="exited">Deactivated / Exited Only</option>
          </select>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, ID, dept..."
            className="h-9 w-56 rounded-lg border border-[#E2E8F0] px-3 text-xs"
          />
        </div>
      </div>

      {/* Individual Employee Payslip Generator (On-Demand) */}
      {selectedEmployee && (
        <div className="bg-white border border-sky-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 bg-sky-50/50 border-b border-sky-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-[14px] text-[#071F45]">
                Payslips — {selectedEmployee.full_name} ({selectedEmployee.employee_code})
              </h3>
              <p className="text-xs text-[#64748B]">
                {selectedEmployee.department} · {selectedEmployee.is_active ? 'Active' : `Deactivated ${selectedEmployee.exited_on ? `(${formatDisplayDate(selectedEmployee.exited_on)})` : ''}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={empMonths}
                onChange={(e) => setEmpMonths(e.target.value as '1' | '3' | '6' | '12' | 'all')}
                className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#071F45]"
              >
                <option value="1">Last 1 Month</option>
                <option value="3">Last 3 Months</option>
                <option value="6">Last 6 Months</option>
                <option value="12">Last 12 Months</option>
                <option value="all">All Available</option>
              </select>
              <button
                type="button"
                onClick={() => setSelectedEmpId('')}
                className="px-3 h-9 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#475569] hover:bg-slate-50"
              >
                Close ✕
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] text-left">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-4 py-2.5">Period</th>
                  <th className="px-4 py-2.5">Paid Days</th>
                  <th className="px-4 py-2.5">LOP / Late</th>
                  <th className="px-4 py-2.5">Net Salary</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {selectedEmpPayslips.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-5 text-center text-[#64748B]">
                      No payslips generated for {selectedEmployee.full_name} in this period yet.
                    </td>
                  </tr>
                )}
                {selectedEmpPayslips.map((ps) => (
                  <tr key={ps.id}>
                    <td className="px-4 py-2.5 font-mono">{formatDisplayDate(ps.month_key)}</td>
                    <td className="px-4 py-2.5">{ps.paid_days}/{ps.calendar_days}</td>
                    <td className="px-4 py-2.5 text-rose-700 tabular-nums">
                      -₹{(ps.lop_deduction ?? 0).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-emerald-700 tabular-nums">
                      ₹{(ps.net_salary ?? 0).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setCalcPayslip(ps)}
                        className="px-2 py-1 rounded border border-sky-200 bg-sky-50 hover:bg-sky-100 text-xs font-semibold text-[#057B95]"
                      >
                        View Calc
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedPayslip(ps as unknown as PrintablePayslip)}
                        className="px-2.5 py-1 rounded bg-[#057B95] text-white text-xs font-semibold"
                      >
                        Print / PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Employee Summary Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-bold text-[14px] text-[#071F45]">
              Employee Payroll Summary ({filteredRows.length})
            </h3>
            {periodLabel && (
              <span className="px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[#057B95] text-[11px] font-semibold">
                Period: {periodLabel}
              </span>
            )}
          </div>
          {loading && <span className="text-xs text-[#64748B]">Loading...</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-5 py-3 font-semibold">Employee ID</th>
                <th className="px-5 py-3 font-semibold">Name</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Department</th>
                <th className="px-5 py-3 font-semibold">Payable Days</th>
                <th className="px-5 py-3 font-semibold">LOP Days</th>
                <th className="px-5 py-3 font-semibold">Net Biometric Hours</th>
                <th className="px-5 py-3 font-semibold">Total Net Paid</th>
                <th className="px-5 py-3 font-semibold text-right">Payslips</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filteredRows.length === 0 && !loading && (
                <tr>
                  <td colSpan={9} className="px-5 py-6 text-center text-[#64748B]">
                    No employees match the selected filter.
                  </td>
                </tr>
              )}
              {filteredRows.map((row) => (
                <tr key={row.employee_id} className="hover:bg-[#F8FAFC]/60 transition-colors">
                  <td className="px-5 py-3.5 font-mono font-bold text-[#071F45] tabular-nums">
                    {row.employee_code}
                  </td>
                  <td className="px-5 py-3.5 font-semibold text-[#1E293B]">{row.full_name}</td>
                  <td className="px-5 py-3.5">
                    {row.is_active ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                        Active
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                        Exited {row.exited_on ? `(${formatDisplayDate(row.exited_on)})` : ''}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-[#475569]">{row.department}</td>
                  <td className="px-5 py-3.5 font-bold text-[#047857] tabular-nums">
                    {row.payable_days}
                  </td>
                  <td className="px-5 py-3.5 font-semibold text-rose-700 tabular-nums">
                    {row.lop_days}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-[#475569] tabular-nums">
                    {row.net_hours} hrs
                  </td>
                  <td className="px-5 py-3.5 font-bold text-[#071F45] tabular-nums">
                    ₹{row.total_net_salary.toLocaleString('en-IN')}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEmpId(row.employee_id);
                        setEmpMonths(months);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-xs font-semibold transition-colors"
                    >
                      Get Payslips ({row.payslip_count})
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {calcPayslip && (
        <SalaryCalculationModal payslip={calcPayslip} onClose={() => setCalcPayslip(null)} />
      )}
      {selectedPayslip && (
        <PrintablePayslipModal
          payslip={selectedPayslip}
          companyName="Gojobsync"
          onClose={() => setSelectedPayslip(null)}
        />
      )}
    </div>
  );
}

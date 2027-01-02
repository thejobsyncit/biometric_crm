"use client";

import { useEffect, useState } from "react";
import { formatDisplayDate, formatIstTime } from "@/lib/time/ist";

export interface CalcPayslipItem {
  id: string;
  employee_id: string;
  employee_code?: string;
  full_name?: string;
  month_key: string;
  pay_type: "full_time" | "intern";
  prorata_enabled: number;
  calendar_days: number;
  working_days: number;
  paid_days: number;
  paid_sundays: number;
  present_days: number;
  half_days: number;
  paid_leave_days: number;
  lop_days: number;
  absent_days: number;
  monthly_ctc: number;
  basic_da: number;
  hra_amount: number;
  medical_travel_amount: number;
  special_allowance: number;
  gross_salary: number;
  employee_pf: number;
  employee_esi: number;
  employee_lwf: number;
  professional_tax: number;
  total_comp_b: number;
  employer_pf: number;
  employer_esi: number;
  employer_lwf: number;
  total_comp_c: number;
  chargeable_late_mins: number;
  late_deduction: number;
  lop_deduction: number;
  overtime_hours: number;
  overtime_pay: number;
  bonus: number;
  other_deductions: number;
  gross_with_earnings?: number;
  total_all_deductions?: number;
  net_salary: number;
}

interface DayBreakdown {
  shift_date: string;
  status: string;
  check_in_at: string | null;
  check_out_at: string | null;
  late_by_mins: number;
  total_break_mins: number;
  net_work_mins: number;
  shift_start: string | null;
}

const inr = (n: number | undefined | null) =>
  `₹${Number(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function SalaryCalculationModal({
  payslip,
  onEditRow,
  onClose,
}: {
  payslip: CalcPayslipItem;
  onEditRow?: () => void;
  onClose: () => void;
}) {
  const [days, setDays] = useState<DayBreakdown[]>([]);
  const [filterMode, setFilterMode] = useState<"deductions" | "all">("deductions");

  useEffect(() => {
    fetch(
      `/api/crm/payroll?breakdownEmployeeId=${encodeURIComponent(payslip.employee_id)}&monthKey=${encodeURIComponent(payslip.month_key)}`,
      { cache: "no-store", credentials: "include" }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { days?: DayBreakdown[] } | null) => {
        if (json?.days) setDays(json.days);
      })
      .catch(() => {});
  }, [payslip.employee_id, payslip.month_key]);

  const isRange = payslip.month_key.includes(" to ");
  const rangeMonthCalDays = isRange
    ? (() => {
        const [y, m] = payslip.month_key.slice(0, 7).split("-").map(Number);
        return y && m ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 30;
      })()
    : 0;
  const calDays = Math.max(1, isRange ? rangeMonthCalDays : payslip.calendar_days || 30);
  const isIntern = payslip.pay_type === "intern";
  const isProRata = Boolean(payslip.prorata_enabled);
  const baseMonthly = payslip.monthly_ctc || payslip.gross_salary;
  const dailyRate = baseMonthly / calDays;
  const hourlyRate = dailyRate / 8;
  const halfRate = dailyRate / 2;
  const perMinRate = hourlyRate / 60;

  const earnedGross = isProRata
    ? dailyRate * (payslip.paid_days || 0)
    : payslip.gross_salary;
  const totalDeductions =
    payslip.total_all_deductions ??
    (payslip.total_comp_b ?? 0) + (payslip.lop_deduction ?? 0) + (payslip.other_deductions ?? 0);

  const totalLate = days.reduce((s, d) => s + (d.late_by_mins ?? 0), 0);
  const totalExtraBreak = days.reduce((s, d) => s + Math.max(0, (d.total_break_mins ?? 0) - 60), 0);
  const totalUsedQuota = totalLate + totalExtraBreak;
  const remainingFree = Math.max(0, 60 - totalUsedQuota);
  const chargeableExcess = Math.max(0, totalUsedQuota - 60);

  const deductionDays = days.filter(
    (d) =>
      d.status === "absent" ||
      d.status === "half_day" ||
      d.late_by_mins > 0 ||
      d.total_break_mins > 60
  );
  const shownDays = filterMode === "deductions" ? deductionDays : days;

  const fullDayLopAmt = isProRata ? 0 : dailyRate * (payslip.absent_days ?? 0);
  const halfDayLopAmt = isProRata ? 0 : halfRate * (payslip.half_days ?? 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between border-b border-[#E2E8F0] pb-3">
          <div>
            <h3 className="text-lg font-bold text-[#071F45]">
              Salary Calculation — {payslip.full_name ?? "Employee"}
            </h3>
            <p className="text-xs text-[#64748B]">
              {formatDisplayDate(payslip.month_key)} · {calDays} Calendar Days ·{" "}
              {isIntern ? "Intern Stipend" : "Full-Time CTC"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[#64748B] hover:bg-slate-100"
          >
            ✕
          </button>
        </div>

        {/* Step-by-Step Salary Calculation */}
        <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#071F45] text-[13px]">
              Step-by-Step Salary Calculation
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
              Attendance Calc: {isProRata ? "ON (Pro-Rata)" : "Standard"}
            </span>
          </div>
          <p className="text-[#054F6B]">
            <span className="font-semibold">1. Base &amp; Daily Rate ({calDays}d):</span>{" "}
            {isIntern ? "Monthly Stipend" : "Monthly Gross"}{" "}
            <strong>{inr(baseMonthly)}</strong> ÷ {calDays} days ={" "}
            <strong>{inr(dailyRate)} / day</strong>
          </p>
          <p className="text-[#054F6B]">
            <span className="font-semibold">2. Attendance Earnings:</span> Paid Days ={" "}
            <strong>{payslip.paid_days}d / {calDays}d</strong> → Daily{" "}
            {inr(dailyRate)} × {payslip.paid_days}d ={" "}
            <strong className="text-emerald-700">{inr(earnedGross)} Earned</strong>
          </p>
          <div className="rounded-lg bg-white border border-sky-100 px-3 py-2 font-semibold text-[#071F45]">
            Gross {inr(earnedGross)} − Deductions {inr(totalDeductions)} + OT/Bonus{" "}
            {inr((payslip.overtime_pay ?? 0) + (payslip.bonus ?? 0))} ={" "}
            <span className="text-emerald-700">Net Pay {inr(payslip.net_salary)}</span>
          </div>
        </div>

        {/* Attendance Date & Time Breakdown */}
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#071F45] text-[13px]">
              Attendance Date &amp; Time Breakdown ({formatDisplayDate(payslip.month_key)})
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setFilterMode("deductions")}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  filterMode === "deductions"
                    ? "bg-amber-600 text-white"
                    : "bg-white border border-[#E2E8F0] text-[#475569]"
                }`}
              >
                Deductions ({deductionDays.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  filterMode === "all"
                    ? "bg-[#071F45] text-white"
                    : "bg-white border border-[#E2E8F0] text-[#475569]"
                }`}
              >
                All Days ({days.length})
              </button>
            </div>
          </div>

          <div className="rounded-lg bg-white border border-amber-100 px-3 py-2 text-[#475569] space-y-0.5">
            <p>
              Late: <strong>{totalLate}m</strong> + Extra Break (&gt;60m/d):{" "}
              <strong className="text-rose-700">{totalExtraBreak}m</strong> ={" "}
              <strong>{totalUsedQuota}m used</strong>
            </p>
            <p>
              Free Quota: <strong>60m</strong> → Remaining Free:{" "}
              <strong>{remainingFree}m</strong> · Chargeable Excess (&gt;60m):{" "}
              <strong className="text-rose-700">{chargeableExcess}m</strong>
            </p>
          </div>

          <div className="max-h-52 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white">
            <table className="w-full text-left text-[11.5px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Check-In → Out (IST)</th>
                  <th className="px-3 py-2">Late / Break</th>
                  <th className="px-3 py-2">Deduction Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {shownDays.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-[#64748B]">
                      No attendance exceptions recorded for this view.
                    </td>
                  </tr>
                ) : (
                  shownDays.map((d) => {
                    const extraBrk = Math.max(0, (d.total_break_mins ?? 0) - 60);
                    return (
                      <tr key={d.shift_date}>
                        <td className="px-3 py-2 font-mono font-semibold">{formatDisplayDate(d.shift_date)}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              d.status === "absent"
                                ? "bg-rose-100 text-rose-700"
                                : d.status === "half_day"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {d.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {d.check_in_at
                            ? `${formatIstTime(d.check_in_at)} → ${formatIstTime(d.check_out_at, "Active")} (Shift ${d.shift_start ?? "09:30"})`
                            : "No Check-In"}
                        </td>
                        <td className="px-3 py-2">
                          {d.late_by_mins > 0 && <span className="text-amber-700 font-semibold">Late {d.late_by_mins}m </span>}
                          {extraBrk > 0 && <span className="text-rose-700 font-semibold">Brk +{extraBrk}m</span>}
                          {d.late_by_mins === 0 && extraBrk === 0 && "—"}
                        </td>
                        <td className="px-3 py-2">
                          {d.status === "absent"
                            ? "Absent (LOP)"
                            : d.status === "half_day"
                              ? "Half-Day (0.5d)"
                              : extraBrk > 0
                                ? `Break Over (+${extraBrk}m)`
                                : d.late_by_mins > 0
                                  ? `Late (+${d.late_by_mins}m)`
                                  : "None"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detailed Deduction Breakdown */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2.5 text-xs">
          <div>
            <h4 className="font-bold text-[13px] text-[#071F45]">Detailed Deduction Breakdown</h4>
            <p className="text-[#64748B]">
              Daily: <strong>{inr(dailyRate)}</strong> | Hourly: <strong>{inr(hourlyRate)}</strong> |
              Half: <strong>{inr(halfRate)}</strong> | Min: <strong>{inr(perMinRate)}</strong>
            </p>
          </div>
          <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-lg">
            <Row
              label="Full-Day Absent LOP"
              calc={
                isProRata
                  ? `${payslip.absent_days ?? 0}d excluded in Pro-Rata`
                  : `${payslip.absent_days ?? 0}d × ${inr(dailyRate)}/day`
              }
              amt={`-${inr(fullDayLopAmt)}`}
            />
            <Row
              label="Half-Day LOP"
              calc={
                isProRata
                  ? `${payslip.half_days ?? 0} × 0.5d excluded in Pro-Rata`
                  : `${payslip.half_days ?? 0} × ${inr(halfRate)}/half-day`
              }
              amt={`-${inr(halfDayLopAmt)}`}
            />
            <Row label="Hourly LOP" calc={`0h × ${inr(hourlyRate)}/hr`} amt="-₹0.00" />
            <Row label="Late & Extra Break Excess" calc={`${payslip.chargeable_late_mins ?? 0}m chargeable × ${inr(perMinRate)}/min`} amt={`-${inr(payslip.late_deduction)}`} />
            <Row label="Employee PF (Provident Fund)" calc={isIntern ? "N/A for Intern" : "Statutory Comp B"} amt={`-${inr(payslip.employee_pf)}`} />
            <Row label="Employee ESI (State Insurance)" calc={isIntern ? "N/A for Intern" : "Statutory Comp B"} amt={`-${inr(payslip.employee_esi)}`} />
            <Row label="Employee LWF (Labour Welfare Fund)" calc={isIntern ? "N/A for Intern" : "Statutory Comp B"} amt={`-${inr(payslip.employee_lwf)}`} />
            <Row label="Professional Tax (PT)" calc={isIntern ? "N/A for Intern" : "Statutory Comp B"} amt={`-${inr(payslip.professional_tax)}`} />
            <Row label="Other Deductions (TDS / Advance / Manual)" calc="Manual override" amt={`-${inr(payslip.other_deductions)}`} />
          </div>

          <div className="space-y-1 pt-2 border-t border-[#E2E8F0] text-[12.5px]">
            <div className="flex justify-between">
              <span className="text-[#475569]">Gross Salary (Comp A) / Employer Comp C:</span>
              <span className="font-semibold">
                {inr(payslip.gross_salary)}{" "}
                <span className="text-xs text-[#64748B]">(Comp C: {inr(payslip.total_comp_c)})</span>
              </span>
            </div>
            <div className="flex justify-between text-rose-700">
              <span>Total All Deductions Reduced (Attendance + Comp B + Other):</span>
              <span className="font-semibold">-{inr(totalDeductions)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>OT + Bonus:</span>
              <span className="font-semibold">+{inr((payslip.overtime_pay ?? 0) + (payslip.bonus ?? 0))}</span>
            </div>
            <div className="flex justify-between text-base font-bold text-[#071F45] pt-1 border-t border-[#E2E8F0]">
              <span>Calculated Net Pay:</span>
              <span className="text-emerald-700">{inr(payslip.net_salary)}</span>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          {onEditRow && (
            <button
              type="button"
              onClick={onEditRow}
              className="px-4 h-9 rounded-lg border border-[#E2E8F0] hover:bg-slate-50 text-xs font-semibold text-[#071F45]"
            >
              Edit Row
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-5 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({ label, calc, amt }: { label: string; calc: string; amt: string }) {
  return (
    <div className="grid grid-cols-12 gap-2 px-3 py-2 items-center">
      <span className="col-span-5 font-semibold text-[#071F45]">{label}</span>
      <span className="col-span-5 text-[#64748B]">{calc}</span>
      <span className="col-span-2 text-right font-mono font-semibold text-rose-700">{amt}</span>
    </div>
  );
}

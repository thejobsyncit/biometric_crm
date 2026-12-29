"use client";

import { buildPayslipPdfBlob } from "@/lib/pdf/payslip-pdf";

export interface PrintablePayslip {
  id?: string;
  month_key: string;
  employee_code?: string;
  full_name?: string;
  department?: string | null;
  designation?: string | null;
  pay_type?: string | null;
  prorata_enabled?: number;
  calendar_days?: number;
  paid_days?: number;
  paid_sundays?: number;
  present_days?: number;
  half_days?: number;
  paid_leave_days?: number;
  lop_days?: number;
  monthly_ctc?: number;
  basic_da?: number;
  hra_amount?: number;
  medical_travel_amount?: number;
  special_allowance?: number;
  gross_salary: number;
  employee_pf?: number;
  employee_esi?: number;
  employee_lwf?: number;
  professional_tax?: number;
  total_comp_b?: number;
  employer_pf?: number;
  employer_esi?: number;
  employer_lwf?: number;
  total_comp_c?: number;
  effective_late_mins?: number;
  chargeable_late_mins?: number;
  full_day_lop?: number;
  half_day_lop?: number;
  hourly_lop?: number;
  late_deduction?: number;
  lop_deduction: number;
  overtime_hours?: number;
  overtime_pay?: number;
  bonus?: number;
  other_deductions?: number;
  gross_with_earnings?: number;
  total_all_deductions?: number;
  net_salary: number;
}

const fmt = (n: number | undefined | null) =>
  `₹${Number(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function numberToIndianWords(amount: number): string {
  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const twoDigits = (n: number): string =>
    n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? " " + ones[n % 10] : ""}`;

  const threeDigits = (n: number): string => {
    if (n === 0) return "";
    if (n < 100) return twoDigits(n);
    return `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? " " + twoDigits(n % 100) : ""}`;
  };

  const intPart = Math.floor(Math.max(0, amount));
  const paise = Math.round((Math.max(0, amount) - intPart) * 100);
  if (intPart === 0 && paise === 0) return "Rupees Zero Only";

  const crore = Math.floor(intPart / 10000000);
  const lakh = Math.floor((intPart % 10000000) / 100000);
  const thousand = Math.floor((intPart % 100000) / 1000);
  const rest = intPart % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));

  const rupeeText = parts.length ? `Rupees ${parts.join(" ")}` : "Rupees Zero";
  return paise > 0 ? `${rupeeText} and ${twoDigits(paise)} Paise Only` : `${rupeeText} Only`;
}

export function PrintablePayslipModal({
  payslip,
  companyName = "The JobSync Biometric CRM",
  onClose,
}: {
  payslip: PrintablePayslip;
  companyName?: string;
  onClose: () => void;
}) {
  const isIntern = payslip.pay_type === "intern";
  const grossWithEarnings =
    payslip.gross_with_earnings ??
    payslip.gross_salary + (payslip.overtime_pay ?? 0) + (payslip.bonus ?? 0);
  const totalAllDeductions =
    payslip.total_all_deductions ??
    (payslip.total_comp_b ?? 0) + payslip.lop_deduction + (payslip.other_deductions ?? 0);

  const earningsRows = isIntern
    ? [
        { label: "Monthly Stipend (Earned)", amount: payslip.basic_da ?? payslip.gross_salary },
        { label: "Overtime Pay", amount: payslip.overtime_pay ?? 0 },
        { label: "Bonus / Incentive", amount: payslip.bonus ?? 0 },
      ]
    : [
        { label: "Basic + DA", amount: payslip.basic_da ?? payslip.gross_salary },
        { label: "House Rent Allowance (HRA)", amount: payslip.hra_amount ?? 0 },
        { label: "Medical & Travel Allowance", amount: payslip.medical_travel_amount ?? 0 },
        { label: "Special Allowance", amount: payslip.special_allowance ?? 0 },
        { label: "Overtime Pay", amount: payslip.overtime_pay ?? 0 },
        { label: "Bonus / Incentive", amount: payslip.bonus ?? 0 },
      ];

  const deductionRows = [
    { label: "Employee PF (12%)", amount: payslip.employee_pf ?? 0 },
    { label: "Employee ESI (0.75%)", amount: payslip.employee_esi ?? 0 },
    { label: "Employee LWF", amount: payslip.employee_lwf ?? 0 },
    { label: "Professional Tax (PT)", amount: payslip.professional_tax ?? 0 },
    { label: "Attendance LOP & Late/Break", amount: payslip.lop_deduction ?? 0 },
    { label: "Other Deductions (TDS / Adv)", amount: payslip.other_deductions ?? 0 },
  ];

  const rowCount = Math.max(earningsRows.length, deductionRows.length);

  function handleDownloadPdf() {
    const blob = buildPayslipPdfBlob(
      payslip,
      companyName,
      formatMonthLabel(payslip.month_key),
      numberToIndianWords(payslip.net_salary)
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Payslip_${payslip.employee_code ?? "EMP"}_${payslip.month_key}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 overflow-y-auto print:bg-white print:p-0">
      <div
        id="printable-payslip"
        className="w-full max-w-3xl rounded-2xl border border-[#CBD5E1] bg-white p-7 shadow-2xl space-y-5 max-h-[94vh] overflow-y-auto print:max-h-none print:overflow-visible"
      >
        {/* Top Company Header */}
        <div className="flex items-start justify-between border-b-2 border-[#071F45] pb-4 gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/gjs-icon.ico"
              alt="The JobSync"
              className="h-11 w-11 rounded-xl border border-[#E2E8F0] object-contain shrink-0"
            />
            <div>
              <h2 className="text-xl font-bold text-[#071F45] leading-tight">{companyName}</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Salary Payslip for <strong className="text-[#071F45]">{formatMonthLabel(payslip.month_key)}</strong> ({payslip.month_key})
              </p>
            </div>
          </div>
          <div className="text-right space-y-1">
            <span className="inline-block rounded-md bg-[#071F45] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
              {isIntern ? "Intern Stipend" : "Full-Time Payroll"} · {payslip.prorata_enabled ? "Pro-Rata" : "Standard"}
            </span>
            <div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-semibold text-[#475569] print:hidden"
              >
                Close
              </button>
            </div>
          </div>
        </div>

        {/* Employee & Attendance Summary Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
          <Meta label="Employee Name" value={payslip.full_name ?? "Employee"} />
          <Meta label="Employee ID" value={payslip.employee_code ?? "—"} mono />
          <Meta label="Department" value={payslip.department ?? "—"} />
          <Meta label="Designation" value={payslip.designation ?? (isIntern ? "Intern" : "Staff")} />
          <Meta label={isIntern ? "Monthly Stipend" : "Monthly CTC"} value={fmt(payslip.monthly_ctc ?? payslip.gross_salary)} />
          <Meta label="Paid Days" value={`${payslip.paid_days ?? payslip.present_days ?? 0} / ${payslip.calendar_days ?? 30}`} />
          <Meta label="Chargeable Late" value={`${payslip.chargeable_late_mins ?? 0} mins`} />
          <Meta label="LOP / Half-Days" value={`${payslip.lop_days ?? 0}d / ${payslip.half_days ?? 0} half`} />
        </div>

        {/* Aligned Earnings & Deductions Table */}
        <div className="overflow-hidden rounded-xl border border-[#CBD5E1]">
          <table className="w-full text-[12.5px] border-collapse">
            <thead>
              <tr className="bg-[#071F45] text-white text-left text-[11px] uppercase tracking-wider">
                <th className="px-4 py-2.5 w-[33%]">Earnings (Comp A)</th>
                <th className="px-4 py-2.5 text-right w-[17%] border-r border-white/20">Amount</th>
                <th className="px-4 py-2.5 w-[33%]">Deductions (Comp B &amp; LOP)</th>
                <th className="px-4 py-2.5 text-right w-[17%]">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {Array.from({ length: rowCount }).map((_, idx) => {
                const earn = earningsRows[idx];
                const ded = deductionRows[idx];
                return (
                  <tr key={idx} className="bg-white">
                    <td className="px-4 py-2 text-[#334155]">{earn?.label ?? ""}</td>
                    <td className="px-4 py-2 text-right font-mono font-semibold text-[#0F172A] tabular-nums border-r border-[#E2E8F0]">
                      {earn ? fmt(earn.amount) : ""}
                    </td>
                    <td className="px-4 py-2 text-[#334155]">{ded?.label ?? ""}</td>
                    <td className="px-4 py-2 text-right font-mono font-semibold text-rose-700 tabular-nums">
                      {ded ? fmt(ded.amount) : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#F8FAFC] border-t-2 border-[#CBD5E1] font-bold text-[12.5px]">
                <td className="px-4 py-2.5 text-[#071F45]">Total Gross Earnings</td>
                <td className="px-4 py-2.5 text-right font-mono text-[#071F45] tabular-nums border-r border-[#CBD5E1]">
                  {fmt(grossWithEarnings)}
                </td>
                <td className="px-4 py-2.5 text-rose-700">Total Deductions</td>
                <td className="px-4 py-2.5 text-right font-mono text-rose-700 tabular-nums">
                  -{fmt(totalAllDeductions)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Component C — Employer Contributions */}
        {!isIntern && (
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-4 py-2.5 text-[11px] flex flex-wrap justify-between gap-2 text-[#475569]">
            <span className="font-bold text-[#071F45]">Employer Contributions (Comp C):</span>
            <span>PF: <strong>{fmt(payslip.employer_pf)}</strong></span>
            <span>ESI: <strong>{fmt(payslip.employer_esi)}</strong></span>
            <span>LWF: <strong>{fmt(payslip.employer_lwf)}</strong></span>
            <span>Total Comp C: <strong className="text-[#071F45]">{fmt(payslip.total_comp_c)}</strong></span>
          </div>
        )}

        {/* Net Payable Box + Amount in Words */}
        <div className="rounded-xl bg-[#071F45] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-sky-200">
              Net Payable Salary (In-Hand)
            </p>
            <p className="text-xs text-slate-200 mt-0.5 italic">
              {numberToIndianWords(payslip.net_salary)}
            </p>
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums">
            {fmt(payslip.net_salary)}
          </span>
        </div>

        {/* Footer & Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#E2E8F0] text-[11px] text-[#64748B]">
          <span>
            This is a system-generated payslip from {companyName} and does not require a physical signature.
          </span>
          <div className="flex gap-2 print:hidden">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="rounded-lg bg-[#057B95] hover:bg-[#04667C] px-4 py-2 text-xs font-semibold text-white"
            >
              Download PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Meta({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">{label}</p>
      <p className={`mt-0.5 font-semibold text-[#071F45] ${mono ? "font-mono" : ""}`}>{value}</p>
    </div>
  );
}

"use client";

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto print:bg-white print:p-0">
      <div className="w-full max-w-2xl rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xl print:shadow-none print:border-0">
        <div className="flex items-start justify-between border-b border-[#E2E8F0] pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#057B95]">
              The JobSync Salary Payslip · {payslip.month_key} ·{" "}
              {isIntern ? "Intern Stipend" : "Full-Time CTC"} (
              {payslip.prorata_enabled ? "Pro-Rata" : "Standard"})
            </p>
            <h3 className="text-xl font-bold text-[#071F45] mt-0.5">{companyName}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-semibold text-[#475569] print:hidden"
          >
            Close
          </button>
        </div>

        {/* Employee & Attendance Summary */}
        <div className="grid grid-cols-3 gap-2 py-3 text-xs border-b border-[#F1F5F9]">
          <p><span className="text-[#64748B]">Employee:</span> <strong>{payslip.full_name ?? "Employee"}</strong></p>
          <p><span className="text-[#64748B]">Code:</span> <strong className="font-mono">{payslip.employee_code ?? "—"}</strong></p>
          <p><span className="text-[#64748B]">Monthly CTC:</span> <strong>{fmt(payslip.monthly_ctc ?? payslip.gross_salary)}</strong></p>
          <p><span className="text-[#64748B]">Paid Days:</span> <strong>{payslip.paid_days ?? payslip.present_days ?? 0} / {payslip.calendar_days ?? 30}</strong></p>
          <p><span className="text-[#64748B]">Paid Sundays:</span> <strong>{payslip.paid_sundays ?? 0}</strong></p>
          <p><span className="text-[#64748B]">Absent / LOP Days:</span> <strong>{payslip.lop_days ?? 0}</strong></p>
          <p><span className="text-[#64748B]">Half Days:</span> <strong>{payslip.half_days ?? 0}</strong></p>
          <p><span className="text-[#64748B]">Chargeable Late:</span> <strong>{payslip.chargeable_late_mins ?? 0}m</strong></p>
          <p><span className="text-[#64748B]">OT Hours:</span> <strong>{payslip.overtime_hours ?? 0}h</strong></p>
        </div>

        {/* Component A & Component B Side by Side */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 text-[12px]">
          <div className="rounded-xl border border-[#E2E8F0] p-3 space-y-1.5">
            <p className="font-bold text-[#071F45] border-b border-[#F1F5F9] pb-1">
              Component A — Earnings
            </p>
            <Row label={isIntern ? "Monthly Stipend" : "Basic + DA"} value={fmt(payslip.basic_da ?? payslip.gross_salary)} />
            {!isIntern && (
              <>
                <Row label="HRA" value={fmt(payslip.hra_amount)} />
                <Row label="Medical / Travel" value={fmt(payslip.medical_travel_amount)} />
                <Row label="Special Allowance" value={fmt(payslip.special_allowance)} />
              </>
            )}
            <Row label="Overtime Pay" value={fmt(payslip.overtime_pay)} accent="text-emerald-700" />
            <Row label="Bonus / Incentive" value={fmt(payslip.bonus)} accent="text-emerald-700" />
            <div className="flex justify-between border-t border-[#E2E8F0] pt-1.5 font-bold text-[#071F45]">
              <span>Gross With Earnings</span>
              <span>{fmt(grossWithEarnings)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] p-3 space-y-1.5">
            <p className="font-bold text-[#071F45] border-b border-[#F1F5F9] pb-1">
              Component B &amp; Attendance Deductions
            </p>
            <Row label="Employee PF (12%)" value={fmt(payslip.employee_pf)} accent="text-rose-700" />
            <Row label="Employee ESI (0.75%)" value={fmt(payslip.employee_esi)} accent="text-rose-700" />
            <Row label="Employee LWF" value={fmt(payslip.employee_lwf)} accent="text-rose-700" />
            <Row label="Professional Tax (PT)" value={fmt(payslip.professional_tax)} accent="text-rose-700" />
            <Row label="Attendance LOP & Late" value={fmt(payslip.lop_deduction)} accent="text-rose-700" />
            <Row label="Other Deductions" value={fmt(payslip.other_deductions)} accent="text-rose-700" />
            <div className="flex justify-between border-t border-[#E2E8F0] pt-1.5 font-bold text-rose-700">
              <span>Total Deductions</span>
              <span>-{fmt(totalAllDeductions)}</span>
            </div>
          </div>
        </div>

        {/* Component C — Employer Contributions */}
        {!isIntern && (
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[11px] flex flex-wrap justify-between gap-2 text-[#475569]">
            <span><strong>Component C (Employer):</strong></span>
            <span>Employer PF: <strong>{fmt(payslip.employer_pf)}</strong></span>
            <span>Employer ESI: <strong>{fmt(payslip.employer_esi)}</strong></span>
            <span>Employer LWF: <strong>{fmt(payslip.employer_lwf)}</strong></span>
            <span>Total Comp C: <strong className="text-[#071F45]">{fmt(payslip.total_comp_c)}</strong></span>
          </div>
        )}

        {/* Net Payable */}
        <div className="mt-4 flex items-center justify-between rounded-xl bg-[#071F45] text-white px-4 py-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-sky-200">Net Payable Salary (In-Hand)</p>
            <p className="text-[11px] text-slate-300">Gross With Earnings − Total Statutory &amp; Attendance Deductions</p>
          </div>
          <span className="text-xl font-bold tabular-nums">{fmt(payslip.net_salary)}</span>
        </div>

        <div className="mt-4 flex justify-end gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg bg-[#057B95] hover:bg-[#04667C] px-4 py-2 text-xs font-semibold text-white"
          >
            Print / Save as PDF
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, accent = "text-[#0F172A]" }: { label: string; value: string; accent?: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-[#475569]">{label}</span>
      <span className={`font-semibold tabular-nums ${accent}`}>{value}</span>
    </div>
  );
}

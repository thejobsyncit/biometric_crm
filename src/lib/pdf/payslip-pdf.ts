import type { PrintablePayslip } from "@/components/ui/PrintablePayslipModal";

function pdfEscape(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, " ");
}

function fmtRs(n: number | undefined | null): string {
  return `Rs. ${Number(n ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function buildPayslipPdfBlob(
  payslip: PrintablePayslip,
  companyName: string,
  monthLabel: string,
  netWords: string
): Blob {
  const isIntern = payslip.pay_type === "intern";
  const grossWithEarnings =
    payslip.gross_with_earnings ??
    payslip.gross_salary + (payslip.overtime_pay ?? 0) + (payslip.bonus ?? 0);
  const totalAllDeductions =
    payslip.total_all_deductions ??
    (payslip.total_comp_b ?? 0) + payslip.lop_deduction + (payslip.other_deductions ?? 0);

  const ops: string[] = [];
  const text = (x: number, y: number, str: string, size = 10, bold = false, rgb = "0.06 0.09 0.16") => {
    ops.push(
      `BT /${bold ? "F2" : "F1"} ${size} Tf ${rgb} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${pdfEscape(str)}) Tj ET`
    );
  };
  const rightText = (rightX: number, y: number, str: string, size = 10, bold = false, rgb = "0.06 0.09 0.16") => {
    // Approximate width for Helvetica/Courier-like alignment in WinAnsi
    const approxWidth = str.length * size * (bold ? 0.54 : 0.50);
    text(Math.max(40, rightX - approxWidth), y, str, size, bold, rgb);
  };
  const rectFill = (x: number, y: number, w: number, h: number, rgb: string) => {
    ops.push(`${rgb} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  };
  const rectStroke = (x: number, y: number, w: number, h: number, rgb = "0.80 0.84 0.88") => {
    ops.push(`${rgb} RG 0.8 w ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S`);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, rgb = "0.85 0.88 0.91") => {
    ops.push(`${rgb} RG 0.6 w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
  };

  // Page border & header banner (A4: 595 x 842 pt)
  rectFill(36, 738, 523, 68, "0.027 0.122 0.271"); // #071F45
  text(52, 782, companyName, 16, true, "1 1 1");
  text(
    52,
    760,
    `Salary Payslip - ${monthLabel} (${payslip.month_key})`,
    10,
    false,
    "0.75 0.87 0.95"
  );
  rightText(
    543,
    782,
    isIntern ? "INTERN STIPEND" : "FULL-TIME PAYROLL",
    10,
    true,
    "0.55 0.88 0.95"
  );
  rightText(
    543,
    760,
    payslip.prorata_enabled ? "Mode: Pro-Rata" : "Mode: Standard",
    9.5,
    false,
    "0.85 0.90 0.95"
  );

  // Employee & Attendance Summary box
  rectFill(36, 636, 523, 88, "0.973 0.980 0.988");
  rectStroke(36, 636, 523, 88);
  text(50, 706, "Employee Name:", 9, false, "0.39 0.45 0.55");
  text(135, 706, payslip.full_name ?? "Employee", 9.5, true);
  text(310, 706, "Employee ID:", 9, false, "0.39 0.45 0.55");
  text(395, 706, payslip.employee_code ?? "-", 9.5, true);

  text(50, 688, "Department:", 9, false, "0.39 0.45 0.55");
  text(135, 688, payslip.department ?? "-", 9.5, true);
  text(310, 688, "Designation:", 9, false, "0.39 0.45 0.55");
  text(395, 688, payslip.designation ?? (isIntern ? "Intern" : "Staff"), 9.5, true);

  text(50, 670, isIntern ? "Monthly Stipend:" : "Monthly CTC:", 9, false, "0.39 0.45 0.55");
  text(135, 670, fmtRs(payslip.monthly_ctc ?? payslip.gross_salary), 9.5, true);
  text(310, 670, "Paid Days:", 9, false, "0.39 0.45 0.55");
  text(395, 670, `${payslip.paid_days ?? payslip.present_days ?? 0} / ${payslip.calendar_days ?? 30}`, 9.5, true);

  text(50, 652, "Chargeable Late:", 9, false, "0.39 0.45 0.55");
  text(135, 652, `${payslip.chargeable_late_mins ?? 0} mins`, 9.5, true);
  text(310, 652, "LOP / Half-Days:", 9, false, "0.39 0.45 0.55");
  text(395, 652, `${payslip.lop_days ?? 0}d / ${payslip.half_days ?? 0} half`, 9.5, true);

  // Earnings & Deductions Table Header
  const tblTop = 616;
  rectFill(36, tblTop - 24, 523, 24, "0.027 0.122 0.271");
  text(48, tblTop - 16, "EARNINGS (COMP A)", 9, true, "1 1 1");
  rightText(288, tblTop - 16, "AMOUNT", 9, true, "1 1 1");
  text(308, tblTop - 16, "DEDUCTIONS (COMP B & LOP)", 9, true, "1 1 1");
  rightText(546, tblTop - 16, "AMOUNT", 9, true, "1 1 1");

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
    { label: "Other Deductions (TDS/Adv)", amount: payslip.other_deductions ?? 0 },
  ];

  const rowCount = Math.max(earningsRows.length, deductionRows.length);
  const rowH = 24;
  let curY = tblTop - 24;
  for (let i = 0; i < rowCount; i++) {
    curY -= rowH;
    const e = earningsRows[i];
    const d = deductionRows[i];
    if (e) {
      text(48, curY + 8, e.label, 9.5, false, "0.20 0.25 0.33");
      rightText(288, curY + 8, fmtRs(e.amount), 9.5, true, "0.06 0.09 0.16");
    }
    if (d) {
      text(308, curY + 8, d.label, 9.5, false, "0.20 0.25 0.33");
      rightText(546, curY + 8, fmtRs(d.amount), 9.5, true, "0.75 0.07 0.24");
    }
    line(36, curY, 559, curY);
  }

  // Totals row
  curY -= 26;
  rectFill(36, curY, 523, 26, "0.973 0.980 0.988");
  text(48, curY + 9, "Total Gross Earnings", 9.5, true, "0.027 0.122 0.271");
  rightText(288, curY + 9, fmtRs(grossWithEarnings), 9.5, true, "0.027 0.122 0.271");
  text(308, curY + 9, "Total Deductions", 9.5, true, "0.75 0.07 0.24");
  rightText(546, curY + 9, `-${fmtRs(totalAllDeductions)}`, 9.5, true, "0.75 0.07 0.24");
  rectStroke(36, curY, 523, tblTop - curY);
  line(298, tblTop, 298, curY, "0.80 0.84 0.88");

  // Employer Comp C bar (for Full-Time)
  let nextY = curY - 18;
  if (!isIntern) {
    nextY -= 26;
    rectFill(36, nextY, 523, 26, "0.973 0.980 0.988");
    rectStroke(36, nextY, 523, 26);
    text(
      48,
      nextY + 9,
      `Employer Contributions (Comp C): PF ${fmtRs(payslip.employer_pf)} | ESI ${fmtRs(payslip.employer_esi)} | LWF ${fmtRs(payslip.employer_lwf)} | Total: ${fmtRs(payslip.total_comp_c)}`,
      8.5,
      false,
      "0.28 0.33 0.41"
    );
    nextY -= 16;
  }

  // Net Payable Box
  nextY -= 54;
  rectFill(36, nextY, 523, 54, "0.027 0.122 0.271");
  text(52, nextY + 33, "NET PAYABLE SALARY (IN-HAND)", 9, true, "0.73 0.90 0.99");
  text(52, nextY + 15, netWords, 9.5, false, "0.92 0.95 0.98");
  rightText(543, nextY + 22, fmtRs(payslip.net_salary), 16, true, "1 1 1");

  // Footer
  text(
    36,
    nextY - 24,
    `This is a system-generated payslip from ${companyName} and does not require a physical signature.`,
    8.5,
    false,
    "0.45 0.50 0.58"
  );

  const streamContent = ops.join("\n");
  const objs: string[] = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    "6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
}

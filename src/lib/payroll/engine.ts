/**
 * GoJobSync Payroll Engine
 *
 * Implements exact CTC breakdown (Component A/B/C), calendar-day attendance rates,
 * Paid Sundays eligibility, Standard vs Pro-Rata payroll modes, 60-min/month free
 * late/permission/extra-break quota, LOP & OT calculation, manual Comp B/C overrides,
 * and Target Net Pay solver.
 */

export type PayType = "full_time" | "intern";

export const MONTHLY_PERMISSION_QUOTA_MINUTES = 60;
export const ESI_GROSS_CEILING = 21000;
export const EMPLOYER_ESI_RATE = 0.0325;
export const EMPLOYEE_ESI_RATE = 0.0075;
export const DEFAULT_SHIFT_START = "09:30";
export const DEFAULT_SHIFT_END = "18:30";
export const DEFAULT_GRACE_MINS = 15;

export interface SalaryStructureInput {
  payType: PayType;
  monthlyCtc: number;
  monthlyStipend: number;
  basicPct: number; // 0-100 (default 50)
  hraPct: number; // 0-100 (default 50 of Basic)
  medicalTravel: number; // default 1750
  pfPct: number; // 0-100 (default 12)
  enablePf: boolean; // default true
  enableEsi: boolean; // default true
  employeeLwf: number; // default 20
  employerLwf: number; // default 40
  professionalTax: number; // default 208
  workingHoursPerDay: number; // default 8
  defaultOtRate?: number | null;
}

export interface CtcBreakdown {
  payType: PayType;
  monthlyCtc: number;
  grossBase: number;
  esiApplies: boolean;
  // Component A — Earnings (Gross Salary)
  grossSalary: number;
  basicDa: number;
  hra: number;
  medicalTravel: number;
  specialAllowance: number;
  // Component B — Employee Statutory Deductions
  employeePf: number;
  employeeEsi: number;
  employeeLwf: number;
  professionalTax: number;
  totalCompB: number;
  // Component C — Employer Contributions
  employerPf: number;
  employerEsi: number;
  employerLwf: number;
  totalCompC: number;
  // Summary
  baseInHand: number;
  annualCtc: number;
  annualGross: number;
  annualInHand: number;
}

export interface AttendanceRates {
  calendarDays: number;
  workingHoursPerDay: number;
  dailyRate: number;
  halfDayRate: number;
  hourlyRate: number;
  perMinuteRate: number;
}

export interface DailyAttendancePoint {
  date: string; // YYYY-MM-DD
  status: string; // present | late | half_day | absent | on_leave | leave_conflict | incomplete_punch | weekly_off | holiday
  lateByMins?: number;
  totalBreakMins?: number;
}

export interface PayrollLineInput {
  structure: SalaryStructureInput;
  calendarDays: number;
  prorataEnabled: boolean;
  presentDays: number;
  halfDays: number;
  absentDays: number;
  paidSundays: number;
  lopHours?: number;
  autoLateMins?: number;
  hrRecordedLateMins?: number;
  approvedPermissionMins?: number;
  extraBreakMins?: number;
  approvedOtHours?: number;
  manualOtRate?: number | null;
  bonus?: number;
  otherDeductions?: number;
  // Optional manual statutory overrides
  manualCompB?: Partial<{
    employeePf: number;
    employeeEsi: number;
    employeeLwf: number;
    professionalTax: number;
  }>;
  manualCompC?: Partial<{
    employerPf: number;
    employerEsi: number;
    employerLwf: number;
  }>;
}

export interface PayrollLineResult {
  payType: PayType;
  prorataEnabled: boolean;
  calendarDays: number;
  paidDays: number;
  paidSundays: number;
  presentDays: number;
  halfDays: number;
  absentDays: number;
  // Monthly CTC & Component A (scaled if Pro-Rata)
  monthlyCtc: number;
  grossSalary: number;
  basicDa: number;
  hra: number;
  medicalTravel: number;
  specialAllowance: number;
  // Component B
  employeePf: number;
  employeeEsi: number;
  employeeLwf: number;
  professionalTax: number;
  totalCompB: number;
  // Component C
  employerPf: number;
  employerEsi: number;
  employerLwf: number;
  totalCompC: number;
  // Attendance rates & late quota
  dailyRate: number;
  hourlyRate: number;
  perMinuteRate: number;
  effectiveLateMins: number;
  approvedPermissionMins: number;
  extraBreakMins: number;
  totalAccountedMins: number;
  chargeableLateMins: number;
  // Attendance deductions
  fullDayLop: number;
  halfDayLop: number;
  hourlyLop: number;
  lateDeduction: number;
  totalAttendanceDeduction: number;
  // Earnings & Final Totals
  otHours: number;
  otRate: number;
  otAmount: number;
  bonus: number;
  otherDeductions: number;
  grossWithEarnings: number;
  totalAllDeductions: number;
  netPay: number;
}

export function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function getCalendarDaysInMonth(monthStr: string): number {
  const [yStr, mStr] = monthStr.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return 30;
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Auto-assigns default salary structure based on role/designation.
 * - If role or designation contains "intern" → Intern Stipend ₹7,000, ₹0 statutory deductions.
 * - Otherwise → Full-Time ₹25,000 Monthly CTC with GoJobSync defaults.
 */
export function createDefaultStructure(
  role?: string | null,
  designation?: string | null
): SalaryStructureInput {
  const r = String(role || "").toLowerCase();
  const d = String(designation || "").toLowerCase();
  const isIntern = r.includes("intern") || d.includes("intern");

  if (isIntern) {
    return {
      payType: "intern",
      monthlyCtc: 7000,
      monthlyStipend: 7000,
      basicPct: 100,
      hraPct: 0,
      medicalTravel: 0,
      pfPct: 0,
      enablePf: false,
      enableEsi: false,
      employeeLwf: 0,
      employerLwf: 0,
      professionalTax: 0,
      workingHoursPerDay: 8,
      defaultOtRate: null,
    };
  }

  return {
    payType: "full_time",
    monthlyCtc: 25000,
    monthlyStipend: 0,
    basicPct: 50,
    hraPct: 50,
    medicalTravel: 1750,
    pfPct: 12,
    enablePf: true,
    enableEsi: true,
    employeeLwf: 20,
    employerLwf: 40,
    professionalTax: 208,
    workingHoursPerDay: 8,
    defaultOtRate: null,
  };
}

/**
 * Exact CTC Breakdown (`computeCtcBreakdown`).
 * Solves Gross so that `Monthly CTC = Gross (Comp A) + Employer Contributions (Comp C)`.
 */
export function computeCtcBreakdown(
  input: SalaryStructureInput,
  manualCompB?: PayrollLineInput["manualCompB"],
  manualCompC?: PayrollLineInput["manualCompC"]
): CtcBreakdown {
  if (input.payType === "intern") {
    const stipend = round2(Math.max(0, Number(input.monthlyStipend || input.monthlyCtc || 0)));
    const empPf = round2(manualCompB?.employeePf ?? 0);
    const empEsi = round2(manualCompB?.employeeEsi ?? 0);
    const empLwf = round2(manualCompB?.employeeLwf ?? 0);
    const pt = round2(manualCompB?.professionalTax ?? 0);
    const totalCompB = round2(empPf + empEsi + empLwf + pt);
    const baseInHand = round2(Math.max(0, stipend - totalCompB));

    return {
      payType: "intern",
      monthlyCtc: stipend,
      grossBase: stipend,
      esiApplies: false,
      grossSalary: stipend,
      basicDa: stipend,
      hra: 0,
      medicalTravel: 0,
      specialAllowance: 0,
      employeePf: empPf,
      employeeEsi: empEsi,
      employeeLwf: empLwf,
      professionalTax: pt,
      totalCompB,
      employerPf: 0,
      employerEsi: 0,
      employerLwf: 0,
      totalCompC: 0,
      baseInHand,
      annualCtc: round2(stipend * 12),
      annualGross: round2(stipend * 12),
      annualInHand: round2(baseInHand * 12),
    };
  }

  const monthlyCtc = round2(Math.max(0, Number(input.monthlyCtc || 0)));
  const basicRatio = Math.max(0, Math.min(100, Number(input.basicPct ?? 50))) / 100;
  const hraRatio = Math.max(0, Math.min(100, Number(input.hraPct ?? 50))) / 100;
  const pfRatio = input.enablePf ? Math.max(0, Number(input.pfPct ?? 12)) / 100 : 0;
  const pfFactor = basicRatio * pfRatio;
  const cfgEmployerLwf = round2(Math.max(0, Number(input.employerLwf ?? 40)));
  const cfgEmployeeLwf = round2(Math.max(0, Number(input.employeeLwf ?? 20)));
  const cfgPt = round2(Math.max(0, Number(input.professionalTax ?? 208)));
  const cfgMedTravel = round2(Math.max(0, Number(input.medicalTravel ?? 1750)));

  // Step 1: Solve Base Gross before ESI check
  let grossBase = (monthlyCtc - cfgEmployerLwf) / (1 + pfFactor);
  if (grossBase < 0) grossBase = 0;

  // Step 2: Statutory ESI check (applies if enableEsi && 0 < grossBase <= 21,000)
  const esiApplies = Boolean(input.enableEsi) && grossBase > 0 && grossBase <= ESI_GROSS_CEILING;
  if (esiApplies) {
    grossBase = (monthlyCtc - cfgEmployerLwf) / (1 + pfFactor + EMPLOYER_ESI_RATE);
    if (grossBase < 0) grossBase = 0;
  }

  // Step 3: Component C — Employer Contributions (supports manual override)
  const employerPf =
    manualCompC?.employerPf !== undefined
      ? round2(Math.max(0, manualCompC.employerPf))
      : round2(grossBase * pfFactor);
  const employerEsi =
    manualCompC?.employerEsi !== undefined
      ? round2(Math.max(0, manualCompC.employerEsi))
      : esiApplies
        ? round2(grossBase * EMPLOYER_ESI_RATE)
        : 0;
  const employerLwf =
    manualCompC?.employerLwf !== undefined
      ? round2(Math.max(0, manualCompC.employerLwf))
      : cfgEmployerLwf;
  const totalCompC = round2(employerPf + employerEsi + employerLwf);

  // Step 4: Component A — Earnings (Gross = CTC - Total Comp C; auto-rebalances on Comp C edit)
  const grossSalary = round2(Math.max(0, monthlyCtc - totalCompC));
  const basicBaseForAllowances =
    manualCompC && Object.keys(manualCompC).length > 0 ? grossSalary : grossBase;
  const basicDa = round2(basicBaseForAllowances * basicRatio);
  const hra = round2(basicDa * hraRatio);
  const remainingAfterHra = Math.max(0, round2(grossSalary - basicDa - hra));
  const medicalTravel = round2(Math.min(cfgMedTravel, remainingAfterHra));
  const specialAllowance = round2(Math.max(0, grossSalary - basicDa - hra - medicalTravel));

  // Step 5: Component B — Employee Statutory Deductions (supports manual override)
  const employeePf =
    manualCompB?.employeePf !== undefined
      ? round2(Math.max(0, manualCompB.employeePf))
      : round2(grossBase * pfFactor);
  const employeeEsi =
    manualCompB?.employeeEsi !== undefined
      ? round2(Math.max(0, manualCompB.employeeEsi))
      : esiApplies
        ? round2(grossBase * EMPLOYEE_ESI_RATE)
        : 0;
  const employeeLwf =
    manualCompB?.employeeLwf !== undefined
      ? round2(Math.max(0, manualCompB.employeeLwf))
      : cfgEmployeeLwf;
  const professionalTax =
    manualCompB?.professionalTax !== undefined
      ? round2(Math.max(0, manualCompB.professionalTax))
      : cfgPt;
  const totalCompB = round2(employeePf + employeeEsi + employeeLwf + professionalTax);

  // Step 6: Base Monthly In-Hand
  const baseInHand = round2(Math.max(0, grossSalary - totalCompB));

  return {
    payType: "full_time",
    monthlyCtc,
    grossBase: round2(grossBase),
    esiApplies,
    grossSalary,
    basicDa,
    hra,
    medicalTravel,
    specialAllowance,
    employeePf,
    employeeEsi,
    employeeLwf,
    professionalTax,
    totalCompB,
    employerPf,
    employerEsi,
    employerLwf,
    totalCompC,
    baseInHand,
    annualCtc: round2(monthlyCtc * 12),
    annualGross: round2(grossSalary * 12),
    annualInHand: round2(baseInHand * 12),
  };
}

/**
 * Calendar-day based attendance rates (`computeAttendanceRates`).
 */
export function computeAttendanceRates(
  grossOrStipend: number,
  calendarDays: number,
  workingHoursPerDay = 8
): AttendanceRates {
  const d = Math.max(1, calendarDays);
  const h = Math.max(1, workingHoursPerDay || 8);
  const dailyRate = grossOrStipend / d;
  const halfDayRate = dailyRate / 2;
  const hourlyRate = dailyRate / h;
  const perMinuteRate = dailyRate / (h * 60);
  return {
    calendarDays: d,
    workingHoursPerDay: h,
    dailyRate,
    halfDayRate,
    hourlyRate,
    perMinuteRate,
  };
}

const ATTENDED_STATUSES = new Set(["present", "late", "half_day", "leave_conflict"]);

/**
 * Paid Sundays (`countEligiblePaidSundays`):
 * A Sunday (up to `todayStr` in current month) is counted as paid if the employee worked
 * at least 1 day (present/late/half_day) in that week (Mon–Sat before that Sunday, or the
 * first week if Sunday is the 1st) and wasn't already logged as attended or explicit `absent`.
 */
export function countEligiblePaidSundays(
  monthStr: string,
  records: DailyAttendancePoint[],
  todayStr?: string,
  joinedOnStr?: string | null
): number {
  const [yStr, mStr] = monthStr.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month) return 0;

  const calendarDays = getCalendarDaysInMonth(monthStr);
  const byDate = new Map<string, DailyAttendancePoint>();
  for (const r of records) {
    byDate.set(r.date, r);
  }

  let paidSundays = 0;

  for (let day = 1; day <= calendarDays; day++) {
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCDay() !== 0) continue; // Only Sundays (0)

    const sunStr = `${yStr}-${mStr.padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (todayStr && sunStr > todayStr) continue;
    if (joinedOnStr && sunStr < joinedOnStr) continue;

    const sunRec = byDate.get(sunStr);
    // Already logged as attended or explicitly marked absent -> do not double count as paid Sunday
    if (sunRec && (ATTENDED_STATUSES.has(sunRec.status) || sunRec.status === "absent")) {
      continue;
    }

    // Check Mon-Sat before this Sunday (up to 6 days prior within this month)
    // If Sunday is the 1st of the month, check the first week (days 2..7)
    let workedInWeek = false;
    if (day === 1) {
      for (let d = 2; d <= Math.min(7, calendarDays); d++) {
        const key = `${yStr}-${mStr.padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const rec = byDate.get(key);
        if (rec && ATTENDED_STATUSES.has(rec.status)) {
          workedInWeek = true;
          break;
        }
      }
    } else {
      for (let offset = 1; offset <= 6; offset++) {
        const prevDay = day - offset;
        if (prevDay < 1) break;
        const key = `${yStr}-${mStr.padStart(2, "0")}-${String(prevDay).padStart(2, "0")}`;
        const rec = byDate.get(key);
        if (rec && ATTENDED_STATUSES.has(rec.status)) {
          workedInWeek = true;
          break;
        }
      }
    }

    if (workedInWeek) {
      paidSundays += 1;
    }
  }

  return paidSundays;
}

/**
 * Counts missed Mon-Sat working days (past dates strictly before `todayStr`, on or after `joinedOnStr`)
 * that have neither an attendance record nor an approved leave date nor a company holiday.
 * Skipped completely when `isAttendanceExempt = true`.
 */
export function countMissedWorkingDays(
  monthStr: string,
  records: DailyAttendancePoint[],
  approvedLeaveDates: Set<string>,
  holidayDates: Set<string>,
  todayStr: string,
  joinedOnStr?: string | null,
  isAttendanceExempt = false
): number {
  if (isAttendanceExempt) return 0;

  const [yStr, mStr] = monthStr.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month) return 0;

  const calendarDays = getCalendarDaysInMonth(monthStr);
  const byDate = new Set(records.map((r) => r.date));
  let missed = 0;

  for (let day = 1; day <= calendarDays; day++) {
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCDay() === 0) continue; // Sunday

    const dateStr = `${yStr}-${mStr.padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    // Skip today and future dates
    if (dateStr >= todayStr) continue;
    // Skip dates before employee joined
    if (joinedOnStr && dateStr < joinedOnStr) continue;

    if (!byDate.has(dateStr) && !approvedLeaveDates.has(dateStr) && !holidayDates.has(dateStr)) {
      missed += 1;
    }
  }

  return missed;
}

/**
 * 60-minute/month free quota calculation (`MONTHLY_PERMISSION_QUOTA_MINUTES = 60`).
 */
export function computeChargeableLateMins(params: {
  autoLateMins?: number;
  hrRecordedLateMins?: number;
  approvedPermissionMins?: number;
  extraBreakMins?: number;
}): {
  effectiveLateMins: number;
  totalAccountedMins: number;
  chargeableLateMins: number;
} {
  const autoLate = Math.max(0, Number(params.autoLateMins ?? 0));
  const hrLate = Math.max(0, Number(params.hrRecordedLateMins ?? 0));
  const effectiveLateMins = Math.max(autoLate, hrLate);
  const approvedPermission = Math.max(0, Number(params.approvedPermissionMins ?? 0));
  const extraBreak = Math.max(0, Number(params.extraBreakMins ?? 0));
  const totalAccountedMins = approvedPermission + effectiveLateMins + extraBreak;
  const chargeableLateMins = Math.max(0, totalAccountedMins - MONTHLY_PERMISSION_QUOTA_MINUTES);

  return {
    effectiveLateMins,
    totalAccountedMins,
    chargeableLateMins,
  };
}

/**
 * Full monthly payroll line calculation (`computePayrollLine`).
 */
export function computePayrollLine(input: PayrollLineInput): PayrollLineResult {
  const breakdown = computeCtcBreakdown(input.structure, input.manualCompB, input.manualCompC);
  const calendarDays = Math.max(1, input.calendarDays);
  const workingHours = Math.max(1, input.structure.workingHoursPerDay || 8);

  const rates = computeAttendanceRates(breakdown.grossSalary, calendarDays, workingHours);

  const presentDays = Math.max(0, Number(input.presentDays || 0));
  const halfDays = Math.max(0, Number(input.halfDays || 0));
  const absentDays = Math.max(0, Number(input.absentDays || 0));
  const paidSundays = Math.max(0, Number(input.paidSundays || 0));
  const lopHours = Math.max(0, Number(input.lopHours || 0));

  let paidDays: number;
  let grossSalary = breakdown.grossSalary;
  let basicDa = breakdown.basicDa;
  let hra = breakdown.hra;
  let medicalTravel = breakdown.medicalTravel;
  let specialAllowance = breakdown.specialAllowance;

  if (input.prorataEnabled) {
    paidDays = Math.min(calendarDays, presentDays + 0.5 * halfDays + paidSundays);
    const ratio = paidDays / calendarDays;
    grossSalary = round2(rates.dailyRate * paidDays);
    basicDa = round2(breakdown.basicDa * ratio);
    hra = round2(breakdown.hra * ratio);
    medicalTravel = round2(breakdown.medicalTravel * ratio);
    specialAllowance = round2(Math.max(0, grossSalary - basicDa - hra - medicalTravel));
  } else {
    paidDays = Math.max(0, calendarDays - absentDays - 0.5 * halfDays);
  }

  // Late / Permission / Extra Break 60-min free quota
  const lateCalc = computeChargeableLateMins({
    autoLateMins: input.autoLateMins,
    hrRecordedLateMins: input.hrRecordedLateMins,
    approvedPermissionMins: input.approvedPermissionMins,
    extraBreakMins: input.extraBreakMins,
  });

  // Attendance Deductions (Full-Day & Half-Day LOP are 0 when Pro-Rata is ON)
  const fullDayLop = input.prorataEnabled ? 0 : round2(rates.dailyRate * absentDays);
  const halfDayLop = input.prorataEnabled ? 0 : round2(rates.halfDayRate * halfDays);
  const hourlyLop = round2(rates.hourlyRate * lopHours);
  const lateDeduction = round2(rates.perMinuteRate * lateCalc.chargeableLateMins);
  const totalAttendanceDeduction = round2(fullDayLop + halfDayLop + hourlyLop + lateDeduction);

  // Overtime
  const otHours = Math.max(0, Number(input.approvedOtHours || 0));
  const otRate =
    input.manualOtRate && input.manualOtRate > 0
      ? Number(input.manualOtRate)
      : input.structure.defaultOtRate && input.structure.defaultOtRate > 0
        ? Number(input.structure.defaultOtRate)
        : rates.hourlyRate;
  const otAmount = round2(otHours * otRate);

  const bonus = round2(Math.max(0, Number(input.bonus || 0)));
  const otherDeductions = round2(Math.max(0, Number(input.otherDeductions || 0)));

  // Final Totals
  const grossWithEarnings = round2(grossSalary + otAmount + bonus);
  const totalAllDeductions = round2(
    breakdown.totalCompB + totalAttendanceDeduction + otherDeductions
  );
  const netPay = round2(Math.max(0, grossWithEarnings - totalAllDeductions));

  return {
    payType: breakdown.payType,
    prorataEnabled: input.prorataEnabled,
    calendarDays,
    paidDays: round2(paidDays),
    paidSundays,
    presentDays,
    halfDays,
    absentDays,
    monthlyCtc: breakdown.monthlyCtc,
    grossSalary,
    basicDa,
    hra,
    medicalTravel,
    specialAllowance,
    employeePf: breakdown.employeePf,
    employeeEsi: breakdown.employeeEsi,
    employeeLwf: breakdown.employeeLwf,
    professionalTax: breakdown.professionalTax,
    totalCompB: breakdown.totalCompB,
    employerPf: breakdown.employerPf,
    employerEsi: breakdown.employerEsi,
    employerLwf: breakdown.employerLwf,
    totalCompC: breakdown.totalCompC,
    dailyRate: round2(rates.dailyRate),
    hourlyRate: round2(rates.hourlyRate),
    perMinuteRate: round2(rates.perMinuteRate),
    effectiveLateMins: lateCalc.effectiveLateMins,
    approvedPermissionMins: Math.max(0, Number(input.approvedPermissionMins || 0)),
    extraBreakMins: Math.max(0, Number(input.extraBreakMins || 0)),
    totalAccountedMins: lateCalc.totalAccountedMins,
    chargeableLateMins: lateCalc.chargeableLateMins,
    fullDayLop,
    halfDayLop,
    hourlyLop,
    lateDeduction,
    totalAttendanceDeduction,
    otHours,
    otRate: round2(otRate),
    otAmount,
    bonus,
    otherDeductions,
    grossWithEarnings,
    totalAllDeductions,
    netPay,
  };
}

/**
 * Target Net Pay solver (`solveBonusAndOtherForTargetNetPay`):
 * If an admin edits Net Pay directly, places the difference into `bonus` (if target > baseNet)
 * or `otherDeductions` (if target < baseNet).
 */
export function solveBonusAndOtherForTargetNetPay(params: {
  grossSalary: number;
  otAmount: number;
  totalCompB: number;
  totalAttendanceDeduction: number;
  targetNetPay: number;
}): { bonus: number; otherDeductions: number; resultingNetPay: number } {
  const target = round2(Math.max(0, Number(params.targetNetPay || 0)));
  const baseNetBeforeAdj = round2(
    params.grossSalary + params.otAmount - params.totalCompB - params.totalAttendanceDeduction
  );
  const diff = round2(target - baseNetBeforeAdj);

  if (diff >= 0) {
    return {
      bonus: diff,
      otherDeductions: 0,
      resultingNetPay: target,
    };
  }
  return {
    bonus: 0,
    otherDeductions: round2(Math.abs(diff)),
    resultingNetPay: target,
  };
}

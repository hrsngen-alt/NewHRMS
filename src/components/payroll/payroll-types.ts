export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_UPPER = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export type PayAction = "process" | "hold" | "void";

export interface PayrollRowState {
  employee: any;
  workingDays: number;
  presentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  leaveDays: number;
  sundays: number;
  holidayCredit: number;
  /** Dates within the month with no punch, no approved leave, not Sunday/holiday */
  noAttendanceDates: string[];
  /** Subset of noAttendanceDates waived / converted to paid by HR in Step 1 -> No Attendance */
  waivedAbsentDates: string[];
  baseLopDays: number;
  lopReversalDays: number;
  manualPaidDaysOverride: number | null;
  bonus: number;
  overtimePay: number;
  arrears: number;
  reimbursement: number;
  otherDeduction: number;
  pfOverride: number | null;
  esicOverride: number | null;
  ptOverride: number | null;
  tdsOverride: number | null;
  payAction: PayAction;
  isNewJoinee: boolean;
  isExit: boolean;
  exitStatus?: string;
}

export interface ComputedRowSalary {
  basic: number;
  hra: number;
  conveyance: number;
  medical: number;
  specialAllowance: number;
  bonus: number;
  overtimePay: number;
  arrears: number;
  pf: number;
  esic: number;
  gratuity: number;
  pt: number;
  tds: number;
  leaveDeduction: number;
  gross: number;
  totalDed: number;
  netPay: number;
  employerContrib: number;
  effectiveLop: number;
  paidDays: number;
}

export function computeEffectiveLopAndPaidDays(
  row: PayrollRowState,
  linkAttendanceLop: boolean
): { effectiveLop: number; paidDays: number } {
  const workingDays = Math.max(1, row.workingDays);

  if (row.payAction === "void") {
    return { effectiveLop: workingDays, paidDays: 0 };
  }

  if (row.manualPaidDaysOverride !== null) {
    const paid = Math.max(0, Math.min(workingDays, row.manualPaidDaysOverride));
    return { effectiveLop: Math.max(0, workingDays - paid), paidDays: paid };
  }

  if (!linkAttendanceLop) {
    const rawUnpaid = Math.max(0, row.unpaidLeaveDays - row.lopReversalDays);
    const paid = Math.max(0, workingDays - rawUnpaid);
    return { effectiveLop: rawUnpaid, paidDays: paid };
  }

  const waived = row.waivedAbsentDates.length;
  const effectiveLop = Math.max(0, row.baseLopDays - waived - row.lopReversalDays);
  const paidDays = Math.max(0, Math.min(workingDays, workingDays - effectiveLop));
  return { effectiveLop, paidDays };
}

export function computePayrollRowSalary(
  row: PayrollRowState,
  linkAttendanceLop: boolean
): ComputedRowSalary {
  const e = row.employee;
  const workingDays = Math.max(1, row.workingDays);
  const { effectiveLop, paidDays } = computeEffectiveLopAndPaidDays(row, linkAttendanceLop);
  const factor = paidDays / workingDays;

  if (row.payAction === "void") {
    return {
      basic: 0,
      hra: 0,
      conveyance: 0,
      medical: 0,
      specialAllowance: 0,
      bonus: 0,
      overtimePay: 0,
      arrears: 0,
      pf: 0,
      esic: 0,
      gratuity: 0,
      pt: 0,
      tds: 0,
      leaveDeduction: 0,
      gross: 0,
      totalDed: 0,
      netPay: 0,
      employerContrib: 0,
      effectiveLop,
      paidDays: 0,
    };
  }

  const basic = Math.round(Number(e.basic_salary || 0) * factor);
  const hra = Math.round(Number(e.hra || 0) * factor);
  const conveyance = Math.round(Number(e.conveyance || 0) * factor);
  const medical = Math.round(Number(e.medical || 0) * factor);
  const extraEarnings =
    Math.round(row.reimbursement || 0) +
    Math.round(row.overtimePay || 0) +
    Math.round(row.arrears || 0);
  const specialAllowance = Math.round(Number(e.special_allowance || 0) * factor) + extraEarnings;
  const bonus = Math.round(row.bonus || 0);

  const gross = basic + hra + conveyance + medical + specialAllowance + bonus;

  const defaultPf = Math.round(Number(e.pf_amount ?? 0));
  const defaultEsic = Number(e.basic_salary || 0) <= 21000 ? Math.round(Number(e.esic_amount ?? 0)) : 0;
  const gratuity = Math.round(Number(e.gratuity_amount ?? 0));
  const defaultPt = gross > 15000 ? 200 : 0;
  const defaultTds = gross > 50000 ? Math.round(gross * 0.05) : 0;

  const pf = row.pfOverride !== null ? Math.round(row.pfOverride) : defaultPf;
  const esic = row.esicOverride !== null ? Math.round(row.esicOverride) : defaultEsic;
  const pt = row.ptOverride !== null ? Math.round(row.ptOverride) : defaultPt;
  const tds = row.tdsOverride !== null ? Math.round(row.tdsOverride) : defaultTds;
  const leaveDeduction = Math.round(row.otherDeduction || 0);

  const totalDed = pf + esic + pt + tds + leaveDeduction;
  const netPay = Math.max(0, gross - totalDed);
  const employerContrib = pf + esic + gratuity;

  return {
    basic,
    hra,
    conveyance,
    medical,
    specialAllowance,
    bonus,
    overtimePay: Math.round(row.overtimePay || 0),
    arrears: Math.round(row.arrears || 0),
    pf,
    esic,
    gratuity,
    pt,
    tds,
    leaveDeduction,
    gross,
    totalDed,
    netPay,
    employerContrib,
    effectiveLop,
    paidDays,
  };
}

export function countSundaysInMonth(year: number, month: number): number {
  const days = new Date(year, month, 0).getDate();
  let sundays = 0;
  for (let d = 1; d <= days; d++) {
    if (new Date(year, month - 1, d).getDay() === 0) sundays++;
  }
  return sundays;
}

export function getFinancialYearStart(year: number, month: number): number {
  return month >= 4 ? year : year - 1;
}

export function getFinancialYearMonths(fyStartYear: number) {
  const result: { month: number; year: number; label: string; rangeLabel: string }[] = [];
  for (let i = 0; i < 12; i++) {
    const m = ((3 + i) % 12) + 1;
    const y = m >= 4 ? fyStartYear : fyStartYear + 1;
    const totalDays = new Date(y, m, 0).getDate();
    result.push({
      month: m,
      year: y,
      label: `${MONTHS_SHORT[m - 1]} ${y}`,
      rangeLabel: `01 ${MONTHS_UPPER[m - 1]} - ${totalDays} ${MONTHS_UPPER[m - 1]}`,
    });
  }
  return result;
}

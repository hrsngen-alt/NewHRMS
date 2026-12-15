import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useState, useMemo, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  Lock,
  Play,
  FileDown,
  FileSpreadsheet,
  Wallet,
  AlertTriangle,
  Clock,
  CheckCircle2,
  CalendarDays,
  UserPlus,
  Coins,
  Receipt,
  Hourglass,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Check,
  Building2,
  Eye,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { generatePayslipPDF } from "@/lib/payslip";
import { cn } from "../lib/utils";
import * as XLSX from "xlsx";
import { enumerateLeaveDates, parseLocalYmd } from "@/lib/leave-utils";
import {
  MONTHS_SHORT,
  MONTHS_UPPER,
  PayrollRowState,
  computePayrollRowSalary,
  computeEffectiveLopAndPaidDays,
  countSundaysInMonth,
  getFinancialYearStart,
  getFinancialYearMonths,
} from "@/components/payroll/payroll-types";
import { LeaveAttendanceStepDialog } from "@/components/payroll/LeaveAttendanceStepDialog";
import { PayrollStepModals, StepModalId } from "@/components/payroll/PayrollStepModals";

export const Route = createFileRoute("/payroll")({
  component: () => (
    <AppShell>
      <PayrollPage />
    </AppShell>
  ),
});

interface ActivityEntry {
  id: string;
  label: string;
  time: string;
}

function PayrollPage() {
  const qc = useQueryClient();
  const { user, role, loading } = useAuth();

  if (loading && !role) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center gap-4 bg-card border rounded-2xl p-8 max-w-md mx-auto shadow-elegant">
        <Clock className="size-10 text-primary animate-spin" />
        <h2 className="text-xl font-bold tracking-tight text-foreground">Loading payroll...</h2>
      </div>
    );
  }

  if (role !== "admin") {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center gap-4 bg-card border rounded-2xl p-8 max-w-md mx-auto shadow-elegant">
        <AlertTriangle className="size-12 text-destructive animate-pulse" />
        <h2 className="text-2xl font-black tracking-tight text-foreground">Access Denied</h2>
        <p className="text-sm text-muted-foreground font-medium">
          This page is restricted to Admin users. If you believe this is an error, please contact support.
        </p>
      </div>
    );
  }

  const now = new Date();
  const currentCalMonth = now.getMonth() + 1;
  const currentCalYear = now.getFullYear();

  const [topTab, setTopTab] = useState<"run" | "analytics" | "history">("run");
  const [month, setMonth] = useState(currentCalMonth);
  const [year, setYear] = useState(currentCalYear);
  const [fyStartYear, setFyStartYear] = useState(() =>
    getFinancialYearStart(currentCalYear, currentCalMonth)
  );
  const [linkAttendanceLop, setLinkAttendanceLop] = useState(true);
  const [includeApprovedExpenses, setIncludeApprovedExpenses] = useState(true);

  const [rows, setRows] = useState<PayrollRowState[]>([]);
  const [monthLeaves, setMonthLeaves] = useState<any[]>([]);
  const [isLoadingCycle, setIsLoadingCycle] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);

  const [completedSteps, setCompletedSteps] = useState<Set<string>>(new Set());
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [activeStepModal, setActiveStepModal] = useState<StepModalId>(null);
  const [activityLog, setActivityLog] = useState<ActivityEntry[]>([]);

  const pushActivity = useCallback((label: string) => {
    setActivityLog((prev) => [
      {
        id: `${Date.now()}-${Math.random()}`,
        label,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      },
      ...prev.slice(0, 14),
    ]);
  }, []);

  const { data: runs = [] } = useQuery({
    queryKey: ["payroll-runs"],
    queryFn: async () =>
      (
        await supabase
          .from("payroll_runs")
          .select("*")
          .order("period_year", { ascending: false })
          .order("period_month", { ascending: false })
      ).data ?? [],
  });

  const { data: settings } = useQuery({
    queryKey: ["company-settings"],
    queryFn: async () =>
      (await (supabase.from("company_settings" as any).select("company_name").maybeSingle() as any)).data,
  });

  const companyName = (settings as any)?.company_name || "SN Gene HR";

  const activeRun = useMemo(
    () => runs.find((r: any) => r.period_month === month && r.period_year === year) || null,
    [runs, month, year]
  );
  const isLocked = activeRun?.status === "locked";

  const { data: savedSlips = [] } = useQuery({
    queryKey: ["cycle-payslips", activeRun?.id, month, year],
    enabled: !!activeRun?.id,
    queryFn: async () => {
      const { data } = await supabase
        .from("payslips")
        .select("*, employees(department, full_name, employee_code, gratuity_amount)")
        .eq("payroll_run_id", activeRun!.id);
      return (data as any[]) ?? [];
    },
  });

  const loadCycleData = useCallback(async (preserveEdits = false) => {
    setIsLoadingCycle(true);
    try {
      const daysInMonth = new Date(year, month, 0).getDate();
      const sundays = countSundaysInMonth(year, month);
      const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
      const monthEnd = `${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

      // Fetch all active employees plus any exited in this month (or recently exited)
      const { data: allEmps, error: empErr } = await supabase
        .from("employees")
        .select("*")
        .order("full_name");
      if (empErr) throw empErr;

      // Paginated attendance fetch for this month
      const attendanceRows: any[] = [];
      let attPage = 0;
      const pageSize = 1000;
      while (true) {
        const from = attPage * pageSize;
        const to = from + pageSize - 1;
        const { data: attData, error: attErr } = await supabase
          .from("attendance")
          .select("employee_id, date, status")
          .gte("date", monthStart)
          .lte("date", monthEnd)
          .range(from, to);
        if (attErr) throw attErr;
        if (!attData || attData.length === 0) break;
        attendanceRows.push(...attData);
        if (attData.length < pageSize) break;
        attPage++;
      }

      const presentDatesByEmp: Record<string, Set<string>> = {};
      attendanceRows.forEach((a) => {
        if ((a.status || "").toLowerCase() === "present" && a.date) {
          if (!presentDatesByEmp[a.employee_id]) presentDatesByEmp[a.employee_id] = new Set();
          presentDatesByEmp[a.employee_id].add(a.date);
        }
      });

      const [
        { data: holidaysData },
        { data: leaveTypesData },
        { data: overlappingLeaves },
        { data: expData },
        { data: terminationsData },
        { data: resignationsData },
      ] = await Promise.all([
        supabase.from("holidays" as any).select("date").gte("date", monthStart).lte("date", monthEnd),
        supabase.from("leave_types" as any).select("code, is_paid"),
        supabase
          .from("leaves")
          .select("*, employees:employees!leaves_employee_id_fkey(full_name, employee_code, department)")
          .lte("start_date", monthEnd)
          .gte("end_date", monthStart)
          .order("start_date", { ascending: false }),
        includeApprovedExpenses
          ? (supabase as any)
              .from("expense_claims")
              .select("employee_id, amount, created_at, status")
              .eq("status", "approved")
              .gte("created_at", `${monthStart}T00:00:00`)
              .lte("created_at", `${monthEnd}T23:59:59`)
          : Promise.resolve({ data: [] }),
        supabase
          .from("terminations" as any)
          .select("employee_id, last_working_date, termination_date")
          .gte("last_working_date", monthStart)
          .lte("last_working_date", monthEnd),
        supabase
          .from("resignations" as any)
          .select("employee_id, last_working_day, status")
          .eq("status", "approved")
          .gte("last_working_day", monthStart)
          .lte("last_working_day", monthEnd),
      ]);

      setMonthLeaves((overlappingLeaves as any[]) || []);

      const holidaySet = new Set<string>(
        ((holidaysData as any[]) || []).map((h: any) => String(h.date).slice(0, 10))
      );
      const nonSundayHolidayDates = Array.from(holidaySet).filter(
        (d) => parseLocalYmd(d).getDay() !== 0
      );

      const leaveTypePaidMap: Record<string, boolean> = { LWP: false };
      ((leaveTypesData as any[]) || []).forEach((lt: any) => {
        if (lt?.code) leaveTypePaidMap[String(lt.code).trim().toUpperCase()] = lt.is_paid !== false;
      });

      const paidLeaveDatesByEmp: Record<string, Set<string>> = {};
      const unpaidLeaveDatesByEmp: Record<string, Set<string>> = {};

      ((overlappingLeaves as any[]) || [])
        .filter((l: any) => (l.status || "").toLowerCase() === "approved")
        .forEach((l: any) => {
          if (!l.employee_id || !l.start_date || !l.end_date) return;
          const code = String(l.leave_type || "").trim().toUpperCase();
          const isPaid = leaveTypePaidMap[code] !== false;
          const dates = enumerateLeaveDates(l.start_date, l.end_date, {
            excludeSundays: true,
            holidayDates: holidaySet,
            minDate: monthStart,
            maxDate: monthEnd,
          });
          dates.forEach((dStr) => {
            if (presentDatesByEmp[l.employee_id]?.has(dStr)) return;
            if (isPaid) {
              if (!paidLeaveDatesByEmp[l.employee_id]) paidLeaveDatesByEmp[l.employee_id] = new Set();
              paidLeaveDatesByEmp[l.employee_id].add(dStr);
              unpaidLeaveDatesByEmp[l.employee_id]?.delete(dStr);
            } else {
              if (paidLeaveDatesByEmp[l.employee_id]?.has(dStr)) return;
              if (!unpaidLeaveDatesByEmp[l.employee_id]) unpaidLeaveDatesByEmp[l.employee_id] = new Set();
              unpaidLeaveDatesByEmp[l.employee_id].add(dStr);
            }
          });
        });

      const expenseMap: Record<string, number> = {};
      ((expData as any[]) || []).forEach((c: any) => {
        if (c.employee_id) {
          expenseMap[c.employee_id] = (expenseMap[c.employee_id] || 0) + Number(c.amount || 0);
        }
      });

      const exitedInMonthIds = new Set<string>([
        ...(((terminationsData as any[]) || []).map((t: any) => t.employee_id).filter(Boolean)),
        ...(((resignationsData as any[]) || []).map((r: any) => r.employee_id).filter(Boolean)),
      ]);

      // All working dates (Mon-Sat excluding holidays) in this month up to today (if current month) or monthEnd
      const isCurrentCal = year === currentCalYear && month === currentCalMonth;
      const maxAbsentDay = isCurrentCal ? Math.min(now.getDate(), daysInMonth) : daysInMonth;
      const workingDatesForAbsentCheck: string[] = [];
      for (let d = 1; d <= maxAbsentDay; d++) {
        const ymd = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const dObj = new Date(year, month - 1, d);
        if (dObj.getDay() !== 0 && !holidaySet.has(ymd)) {
          workingDatesForAbsentCheck.push(ymd);
        }
      }

      const eligibleEmployees = ((allEmps as any[]) || []).filter((emp: any) => {
        const statusLower = (emp.status || "").toLowerCase();
        if (statusLower === "active") return true;
        return exitedInMonthIds.has(emp.id);
      });

      const { data: existingRunRow } = await supabase
        .from("payroll_runs")
        .select("id")
        .eq("period_month", month)
        .eq("period_year", year)
        .maybeSingle();

      const savedSlipByEmpId: Record<string, any> = {};
      if (existingRunRow?.id) {
        const { data: runSlips } = await supabase
          .from("payslips")
          .select("*")
          .eq("payroll_run_id", existingRunRow.id);
        ((runSlips as any[]) || []).forEach((s: any) => {
          if (s.employee_id) savedSlipByEmpId[s.employee_id] = s;
        });
      }

      const computedRows: PayrollRowState[] = eligibleEmployees.map((emp: any) => {
        const statusLower = (emp.status || "").toLowerCase();
        const isExit = statusLower === "resigned" || statusLower === "terminated" || exitedInMonthIds.has(emp.id);
        const joiningStr = emp.joining_date ? String(emp.joining_date).slice(0, 10) : "";
        const isNewJoinee = !!(joiningStr && joiningStr >= monthStart && joiningStr <= monthEnd);

        const presentSet = presentDatesByEmp[emp.id];
        const presentDays = presentSet?.size ?? 0;
        const paidSet = paidLeaveDatesByEmp[emp.id];
        const unpaidSet = unpaidLeaveDatesByEmp[emp.id];
        const paidLeaveDays = paidSet?.size ?? 0;
        const unpaidLeaveDays = unpaidSet?.size ?? 0;
        const leaveDays = Math.min(daysInMonth, paidLeaveDays + unpaidLeaveDays);
        const holidayCredit = nonSundayHolidayDates.filter((d) => !presentSet?.has(d)).length;

        const noAttendanceDates = workingDatesForAbsentCheck.filter(
          (d) => !presentSet?.has(d) && !paidSet?.has(d) && !unpaidSet?.has(d)
        );

        const baseLopDays = Math.max(0, daysInMonth - presentDays - paidLeaveDays - sundays - holidayCredit);
        const saved = savedSlipByEmpId[emp.id];

        return {
          employee: emp,
          workingDays: daysInMonth,
          presentDays,
          paidLeaveDays,
          unpaidLeaveDays,
          leaveDays,
          sundays,
          holidayCredit,
          noAttendanceDates,
          waivedAbsentDates: [],
          baseLopDays,
          lopReversalDays: 0,
          manualPaidDaysOverride: saved ? Number(saved.paid_days ?? null) : null,
          bonus: saved ? Number(saved.bonus ?? 0) : Number(emp.bonus ?? 0),
          overtimePay: 0,
          arrears: 0,
          reimbursement: Math.round(expenseMap[emp.id] || 0),
          otherDeduction: saved ? Number(saved.leave_deduction ?? 0) : 0,
          pfOverride: saved ? Number(saved.pf ?? null) : null,
          esicOverride: saved ? Number(saved.esic ?? null) : null,
          ptOverride: saved ? Number(saved.pt ?? null) : null,
          tdsOverride: saved ? Number(saved.tds ?? null) : null,
          payAction: "process",
          isNewJoinee,
          isExit,
          exitStatus: emp.status,
        };
      });

      if (preserveEdits) {
        setRows((prev) => {
          const prevById: Record<string, PayrollRowState> = {};
          prev.forEach((p) => {
            prevById[p.employee.id] = p;
          });
          return computedRows.map((nextRow) => {
            const old = prevById[nextRow.employee.id];
            if (!old) return nextRow;
            return {
              ...nextRow,
              waivedAbsentDates: old.waivedAbsentDates,
              lopReversalDays: old.lopReversalDays,
              manualPaidDaysOverride: old.manualPaidDaysOverride,
              bonus: old.bonus,
              overtimePay: old.overtimePay,
              arrears: old.arrears,
              reimbursement: old.reimbursement,
              otherDeduction: old.otherDeduction,
              pfOverride: old.pfOverride,
              esicOverride: old.esicOverride,
              ptOverride: old.ptOverride,
              tdsOverride: old.tdsOverride,
              payAction: old.payAction,
            };
          });
        });
      } else {
        setRows(computedRows);
        setHasUnsavedEdits(false);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to load payroll cycle data");
    } finally {
      setIsLoadingCycle(false);
    }
  }, [month, year, includeApprovedExpenses, currentCalYear, currentCalMonth]);

  useEffect(() => {
    setCompletedSteps(new Set());
    loadCycleData(false);
  }, [loadCycleData]);

  const updateRow = useCallback((empId: string, patch: Partial<PayrollRowState>) => {
    setRows((prev) => prev.map((r) => (r.employee.id === empId ? { ...r, ...patch } : r)));
    setHasUnsavedEdits(true);
  }, []);

  const markStepDone = useCallback(
    (stepKey: string, label?: string) => {
      setCompletedSteps((prev) => {
        const next = new Set(prev);
        next.add(stepKey);
        return next;
      });
      if (label) pushActivity(label);
    },
    [pushActivity]
  );

  // Cycle summary equation totals (uses savedSlips if run exists & no unsaved edits, otherwise live calculation)
  const cycleMetrics = useMemo(() => {
    const newJoineeCount = rows.filter((r) => r.isNewJoinee).length;
    const exitCount = rows.filter((r) => r.isExit).length;

    if (activeRun && savedSlips.length > 0 && !hasUnsavedEdits) {
      const empDeposit = savedSlips.reduce((s, p: any) => s + Number(p.net_pay || 0), 0);
      const totalDed = savedSlips.reduce((s, p: any) => s + Number(p.total_deductions || 0), 0);
      const totalContrib = savedSlips.reduce(
        (s, p: any) => s + Number(p.pf || 0) + Number(p.esic || 0) + Number(p.gratuity || 0),
        0
      );
      return {
        totalEmployees: rows.length,
        processedCount: savedSlips.length,
        newJoineeCount,
        exitCount,
        empDeposit,
        totalDed,
        totalContrib,
        totalCost: empDeposit + totalDed + totalContrib,
      };
    }

    const preview = rows.reduce(
      (acc, r) => {
        if (r.payAction === "void" || r.payAction === "hold") return acc;
        const c = computePayrollRowSalary(r, linkAttendanceLop);
        return {
          deposit: acc.deposit + c.netPay,
          ded: acc.ded + c.totalDed,
          contrib: acc.contrib + c.employerContrib,
        };
      },
      { deposit: 0, ded: 0, contrib: 0 }
    );

    return {
      totalEmployees: rows.length,
      processedCount: savedSlips.length,
      newJoineeCount,
      exitCount,
      empDeposit: preview.deposit,
      totalDed: preview.ded,
      totalContrib: preview.contrib,
      totalCost: preview.deposit + preview.ded + preview.contrib,
    };
  }, [rows, activeRun, savedSlips, hasUnsavedEdits, linkAttendanceLop]);

  const deptSummary = useMemo(() => {
    const summary: Record<string, { gross: number; deductions: number; net: number; contrib: number; count: number }> = {};
    if (savedSlips.length > 0 && !hasUnsavedEdits) {
      savedSlips.forEach((s: any) => {
        const d = s.employees?.department || "Unassigned";
        if (!summary[d]) summary[d] = { gross: 0, deductions: 0, net: 0, contrib: 0, count: 0 };
        summary[d].gross += Number(s.gross || 0);
        summary[d].deductions += Number(s.total_deductions || 0);
        summary[d].net += Number(s.net_pay || 0);
        summary[d].contrib += Number(s.pf || 0) + Number(s.esic || 0) + Number(s.gratuity || 0);
        summary[d].count += 1;
      });
    } else {
      rows.forEach((r) => {
        if (r.payAction !== "process") return;
        const c = computePayrollRowSalary(r, linkAttendanceLop);
        const d = r.employee.department || "Unassigned";
        if (!summary[d]) summary[d] = { gross: 0, deductions: 0, net: 0, contrib: 0, count: 0 };
        summary[d].gross += c.gross;
        summary[d].deductions += c.totalDed;
        summary[d].net += c.netPay;
        summary[d].contrib += c.employerContrib;
        summary[d].count += 1;
      });
    }
    return Object.entries(summary).map(([name, data]) => ({ name, ...data }));
  }, [savedSlips, rows, hasUnsavedEdits, linkAttendanceLop]);

  const pendingLeavesInCycle = useMemo(
    () => monthLeaves.filter((l: any) => (l.status || "").toLowerCase() === "pending"),
    [monthLeaves]
  );

  const totalNoAttendanceEntries = useMemo(
    () => rows.reduce((sum, r) => sum + Math.max(0, r.noAttendanceDates.length - r.waivedAbsentDates.length), 0),
    [rows]
  );

  const processPayroll = async () => {
    if (isLocked) {
      toast.error("This payroll cycle is already locked.");
      return;
    }
    const payableRows = rows.filter((r) => r.payAction === "process");
    if (payableRows.length === 0) {
      toast.error("No employees selected with Pay Action = Process.");
      return;
    }

    setIsProcessing(true);
    try {
      const { data: run, error: runErr } = await supabase
        .from("payroll_runs")
        .upsert(
          { period_month: month, period_year: year, status: "processed", processed_at: new Date().toISOString() },
          { onConflict: "period_month,period_year" }
        )
        .select()
        .single();
      if (runErr || !run) {
        toast.error(runErr?.message ?? "Failed to create payroll run");
        return;
      }

      // Remove stale payslips for employees marked on hold / void in this run
      const payableEmpIds = new Set(payableRows.map((r) => r.employee.id));
      const { data: existingSlips } = await supabase
        .from("payslips")
        .select("id, employee_id")
        .eq("payroll_run_id", run.id);
      const toRemove = (existingSlips || []).filter((s: any) => !payableEmpIds.has(s.employee_id)).map((s: any) => s.id);
      if (toRemove.length > 0) {
        await supabase.from("payslips").delete().in("id", toRemove);
      }

      const slips = payableRows.map((row) => {
        const calc = computePayrollRowSalary(row, linkAttendanceLop);
        return {
          payroll_run_id: run.id,
          employee_id: row.employee.id,
          working_days: row.workingDays,
          paid_days: calc.paidDays,
          basic: calc.basic,
          hra: calc.hra,
          conveyance: calc.conveyance,
          medical: calc.medical,
          special_allowance: calc.specialAllowance,
          bonus: calc.bonus,
          pf: calc.pf,
          esic: calc.esic,
          pt: calc.pt,
          tds: calc.tds,
          leave_deduction: calc.leaveDeduction,
          gratuity: calc.gratuity,
          gross: calc.gross,
          total_deductions: calc.totalDed,
          net_pay: calc.netPay,
        };
      });

      const { error: insErr } = await supabase
        .from("payslips")
        .upsert(slips, { onConflict: "payroll_run_id,employee_id" });
      if (insErr) {
        toast.error(insErr.message);
        return;
      }

      const totalNet = slips.reduce((s, p) => s + p.net_pay, 0);
      await supabase.from("payroll_runs").update({ total_net: totalNet }).eq("id", run.id);

      setHasUnsavedEdits(false);
      toast.success(`Processed payroll for ${slips.length} employees (${MONTHS_UPPER[month - 1]}-${year})`);
      pushActivity(`Processed ${slips.length} payslips for ${MONTHS_UPPER[month - 1]}-${year}`);
      qc.invalidateQueries({ queryKey: ["payroll-runs"] });
      qc.invalidateQueries({ queryKey: ["cycle-payslips"] });
    } finally {
      setIsProcessing(false);
    }
  };

  const lockRun = async (id: string) => {
    const { error } = await supabase.from("payroll_runs").update({ status: "locked" }).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Payroll locked & finalized");
    pushActivity(`Locked payroll for ${MONTHS_UPPER[month - 1]}-${year}`);
    qc.invalidateQueries({ queryKey: ["payroll-runs"] });
  };

  const rollbackRun = async (r: any) => {
    if (r.status === "locked") {
      toast.error("Locked payroll runs cannot be rolled back.");
      return;
    }
    const label = `${MONTHS_SHORT[r.period_month - 1]} ${r.period_year}`;
    if (!window.confirm(`Roll back ${label} payroll? This will delete all generated payslips for ${label}.`)) {
      return;
    }
    const { error: slipErr } = await supabase.from("payslips").delete().eq("payroll_run_id", r.id);
    if (slipErr) {
      toast.error(slipErr.message);
      return;
    }
    const { error: runErr } = await supabase.from("payroll_runs").delete().eq("id", r.id);
    if (runErr) {
      toast.error(runErr.message);
      return;
    }
    toast.success(`Rolled back ${label} payroll`);
    pushActivity(`Rolled back ${label} payroll run`);
    qc.invalidateQueries({ queryKey: ["payroll-runs"] });
    qc.invalidateQueries({ queryKey: ["cycle-payslips"] });
  };

  const downloadAll = async (runId: string) => {
    const { data } = await supabase
      .from("payslips")
      .select("*, payroll_runs(period_month, period_year), employees(*)")
      .eq("payroll_run_id", runId);
    (data ?? []).forEach((p) => generatePayslipPDF(p as never, companyName));
    toast.success(`Generated ${data?.length ?? 0} payslips`);
  };

  const exportCurrentExcel = () => {
    if (rows.length === 0) return;
    const sheetRows = rows.map((r) => {
      const c = computePayrollRowSalary(r, linkAttendanceLop);
      const { effectiveLop } = computeEffectiveLopAndPaidDays(r, linkAttendanceLop);
      return {
        "Employee Code": r.employee.employee_code || "—",
        "Employee Name": r.employee.full_name || "—",
        "Department": r.employee.department || "—",
        "Pay Action": r.payAction.toUpperCase(),
        "Working Days": r.workingDays,
        "Present Days": r.presentDays,
        "Leave Days": r.leaveDays,
        "LOP Days": effectiveLop,
        "Paid Days": c.paidDays,
        "Basic (₹)": c.basic,
        "HRA (₹)": c.hra,
        "Conveyance (₹)": c.conveyance,
        "Medical (₹)": c.medical,
        "Special Allow / Reimburse / OT / Arrears (₹)": c.specialAllowance,
        "Bonus (₹)": c.bonus,
        "Gross (₹)": c.gross,
        "PF (₹)": c.pf,
        "ESIC (₹)": c.esic,
        "PT (₹)": c.pt,
        "TDS (₹)": c.tds,
        "Other Deductions (₹)": c.leaveDeduction,
        "Total Deductions (₹)": c.totalDed,
        "Net Pay (₹)": c.netPay,
      };
    });
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Payroll Sheet");
    XLSX.writeFile(wb, `Payroll_${MONTHS_SHORT[month - 1]}_${year}.xlsx`);
    toast.success("Payroll Excel downloaded!");
  };

  const exportSavedRunExcel = async (run: any) => {
    const { data } = await supabase
      .from("payslips")
      .select("*, employees(employee_code, full_name, department)")
      .eq("payroll_run_id", run.id);
    if (!data || data.length === 0) {
      toast.error("No payslips found for this payroll run.");
      return;
    }
    const sheetRows = (data as any[]).map((p: any) => ({
      "Employee Code": p.employees?.employee_code || "—",
      "Employee Name": p.employees?.full_name || "—",
      "Department": p.employees?.department || "—",
      "Working Days": p.working_days ?? 0,
      "Paid Days": p.paid_days ?? 0,
      "LOP / Unpaid Days": Math.max(0, (p.working_days ?? 0) - (p.paid_days ?? 0)),
      "Gross (₹)": p.gross ?? 0,
      "Total Deductions (₹)": p.total_deductions ?? 0,
      "Net Pay (₹)": p.net_pay ?? 0,
    }));
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Payroll");
    XLSX.writeFile(wb, `Payroll_${MONTHS_SHORT[(run.period_month || 1) - 1]}_${run.period_year}.xlsx`);
    toast.success("Payroll Excel downloaded!");
  };

  const fyMonths = useMemo(() => getFinancialYearMonths(fyStartYear), [fyStartYear]);
  const daysInSelectedMonth = new Date(year, month, 0).getDate();
  const cycleStartStr = `${MONTHS_UPPER[month - 1]} 01`;
  const cycleEndStr = `${MONTHS_UPPER[month - 1]} ${daysInSelectedMonth}`;

  const stepsDoneCount = completedSteps.size;
  const progressPct = Math.round((stepsDoneCount / 6) * 100);

  const stepCards = [
    {
      key: "leave_attendance",
      title: "Leave, Attendance & Payable Units",
      icon: CalendarDays,
      iconBg: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400",
      subtitle:
        pendingLeavesInCycle.length > 0
          ? `${pendingLeavesInCycle.length} pending leave${pendingLeavesInCycle.length > 1 ? "s" : ""} • ${totalNoAttendanceEntries} no-attendance entries`
          : `${totalNoAttendanceEntries} no-attendance entries reviewed`,
      onClick: () => setIsLeaveModalOpen(true),
    },
    {
      key: "joinees_exits",
      title: "New Joinees & Exits",
      icon: UserPlus,
      iconBg: "bg-pink-50 text-pink-600 dark:bg-pink-950/50 dark:text-pink-400",
      subtitle: `${cycleMetrics.newJoineeCount} new joinee${cycleMetrics.newJoineeCount !== 1 ? "s" : ""} • ${cycleMetrics.exitCount} exit${cycleMetrics.exitCount !== 1 ? "s" : ""}`,
      onClick: () => setActiveStepModal("joinees_exits"),
    },
    {
      key: "bonus_overtime",
      title: "Bonus, Salary Revisions & Overtime",
      icon: Coins,
      iconBg: "bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-400",
      subtitle: `${rows.filter((r) => r.bonus > 0 || r.overtimePay > 0).length} employees with bonus/OT`,
      onClick: () => setActiveStepModal("bonus_overtime"),
    },
    {
      key: "reimburse_adhoc",
      title: "Reimbursement, Adhoc Payment, Deduction",
      icon: Receipt,
      iconBg: "bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400",
      subtitle: `${rows.filter((r) => r.reimbursement > 0 || r.otherDeduction > 0).length} reimbursements/deductions`,
      onClick: () => setActiveStepModal("reimburse_adhoc"),
    },
    {
      key: "hold_arrears",
      title: "Salaries on Hold & Arrears",
      icon: Hourglass,
      iconBg: "bg-lime-50 text-lime-700 dark:bg-lime-950/50 dark:text-lime-400",
      subtitle: `${rows.filter((r) => r.payAction === "hold").length} on hold • ${rows.filter((r) => r.arrears > 0).length} arrears`,
      onClick: () => setActiveStepModal("hold_arrears"),
    },
    {
      key: "override_taxes",
      title: "Override (PT, ESI, TDS, LWF)",
      icon: SlidersHorizontal,
      iconBg: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400",
      subtitle: "Review or override statutory deductions",
      onClick: () => setActiveStepModal("override_taxes"),
    },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-16">
      {/* Top Keka-style Payroll Sub-navigation + Company Pill */}
      <div className="bg-white dark:bg-slate-900 border rounded-2xl px-4 md:px-6 py-2.5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-1 md:gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTopTab("run")}
            className={cn(
              "px-4 py-2 text-xs font-black tracking-wider uppercase rounded-lg transition-all whitespace-nowrap border-b-2",
              topTab === "run"
                ? "text-indigo-600 dark:text-indigo-400 border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40"
                : "text-muted-foreground border-transparent hover:text-foreground"
            )}
          >
            Run Payroll
          </button>
          <button
            type="button"
            onClick={() => setTopTab("analytics")}
            className={cn(
              "px-4 py-2 text-xs font-black tracking-wider uppercase rounded-lg transition-all whitespace-nowrap border-b-2",
              topTab === "analytics"
                ? "text-indigo-600 dark:text-indigo-400 border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40"
                : "text-muted-foreground border-transparent hover:text-foreground"
            )}
          >
            Payroll Analytics
          </button>
          <button
            type="button"
            onClick={() => setTopTab("history")}
            className={cn(
              "px-4 py-2 text-xs font-black tracking-wider uppercase rounded-lg transition-all whitespace-nowrap border-b-2",
              topTab === "history"
                ? "text-indigo-600 dark:text-indigo-400 border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40"
                : "text-muted-foreground border-transparent hover:text-foreground"
            )}
          >
            Payroll History &amp; Reports
          </button>
        </div>

        <div className="flex items-center gap-4 flex-wrap text-xs">
          <label className="flex items-center gap-2 cursor-pointer font-semibold text-muted-foreground">
            <Switch checked={linkAttendanceLop} onCheckedChange={setLinkAttendanceLop} />
            <span>Link Attendance LOP</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer font-semibold text-muted-foreground">
            <Switch checked={includeApprovedExpenses} onCheckedChange={setIncludeApprovedExpenses} />
            <span>Approved Expenses</span>
          </label>
          <div className="hidden sm:flex items-center gap-2.5 pl-3 border-l">
            <div className="size-8 rounded-lg bg-sky-50 dark:bg-sky-950 text-sky-600 flex items-center justify-center">
              <Building2 className="size-4" />
            </div>
            <div>
              <p className="text-[11px] font-black text-foreground leading-tight">
                INR {cycleMetrics.totalCost.toLocaleString("en-IN")}
              </p>
              <p className="text-[10px] text-muted-foreground">{companyName}</p>
            </div>
          </div>
        </div>
      </div>

      {/* FY Header + Month Ribbon */}
      {topTab !== "history" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                Default Pay Group
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-muted-foreground">
                  FY {fyStartYear}-{String(fyStartYear + 1).slice(-2)}
                </span>
              </h1>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 rounded-lg"
                onClick={() => setFyStartYear((y) => y - 1)}
                title="Previous Financial Year"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs font-bold"
                onClick={() => {
                  setMonth(currentCalMonth);
                  setYear(currentCalYear);
                  setFyStartYear(getFinancialYearStart(currentCalYear, currentCalMonth));
                }}
              >
                Current Month
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 rounded-lg"
                onClick={() => setFyStartYear((y) => y + 1)}
                title="Next Financial Year"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>

          {/* Horizontal 12-Month Strip (Apr - Mar) */}
          <div className="bg-white dark:bg-slate-900 border rounded-2xl p-2 shadow-sm overflow-x-auto">
            <div className="grid grid-cols-6 md:grid-cols-12 gap-1.5 min-w-[780px]">
              {fyMonths.map((item) => {
                const isSelected = item.month === month && item.year === year;
                const run = runs.find(
                  (r: any) => r.period_month === item.month && r.period_year === item.year
                );
                const isCurrent = item.month === currentCalMonth && item.year === currentCalYear;
                const isPast =
                  item.year < currentCalYear ||
                  (item.year === currentCalYear && item.month < currentCalMonth);

                let badgeText = "UPCOMING";
                let badgeClass = "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400";
                if (run?.status === "locked") {
                  badgeText = "LOCKED";
                  badgeClass = "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300";
                } else if (run?.status === "processed") {
                  badgeText = "PROCESSED";
                  badgeClass = "bg-emerald-500 text-white";
                } else if (isCurrent) {
                  badgeText = "CURRENT";
                  badgeClass = "bg-sky-500 text-white";
                } else if (isPast) {
                  badgeText = "PENDING";
                  badgeClass = "bg-amber-400 text-amber-950";
                }

                return (
                  <button
                    key={`${item.year}-${item.month}`}
                    type="button"
                    onClick={() => {
                      setMonth(item.month);
                      setYear(item.year);
                    }}
                    className={cn(
                      "rounded-xl border p-2 text-center transition-all flex flex-col items-center justify-between gap-1.5",
                      isSelected
                        ? "border-amber-400 bg-amber-50/70 dark:bg-amber-950/20 ring-2 ring-amber-400/50 shadow-sm"
                        : "border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 bg-white dark:bg-slate-950"
                    )}
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                        {item.label}
                      </p>
                      <p className="text-[9px] text-muted-foreground font-semibold mt-0.5">
                        {item.rangeLabel}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "w-full py-0.5 rounded text-[9px] font-black uppercase tracking-wider",
                        badgeClass
                      )}
                    >
                      {badgeText}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: RUN PAYROLL */}
      {topTab === "run" && (
        <div className="space-y-5">
          {/* Selected Month Overview Card */}
          <div className="bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-black tracking-tight">
                  {MONTHS_UPPER[month - 1]}-{year}
                </h2>
                <span className="text-xs text-muted-foreground font-medium">
                  ({cycleStartStr} - {cycleEndStr}, {daysInSelectedMonth} days)
                </span>
                {activeRun && (
                  <Badge
                    className={cn(
                      "uppercase text-[10px] font-black",
                      isLocked
                        ? "bg-slate-200 text-slate-800 hover:bg-slate-200"
                        : "bg-emerald-100 text-emerald-700 hover:bg-emerald-100"
                    )}
                  >
                    {activeRun.status}
                  </Badge>
                )}
              </div>
              {isLoadingCycle && (
                <span className="text-xs font-semibold text-indigo-600 animate-pulse">
                  Syncing cycle data...
                </span>
              )}
            </div>

            <div className="grid lg:grid-cols-12 gap-6 items-center">
              {/* Left KPI Box */}
              <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-950 border rounded-xl p-4 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Total Employees
                  </p>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-xl font-black">{cycleMetrics.totalEmployees}</span>
                    {cycleMetrics.newJoineeCount > 0 && (
                      <span className="text-[10px] font-bold text-emerald-600">
                        +{cycleMetrics.newJoineeCount} new
                      </span>
                    )}
                    {cycleMetrics.exitCount > 0 && (
                      <span className="text-[10px] font-bold text-rose-600">
                        -{cycleMetrics.exitCount} exit
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Calendar Days
                  </p>
                  <p className="text-xl font-black mt-1">{daysInSelectedMonth}</p>
                </div>
                <div className="col-span-2 pt-2 border-t">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Payroll Processed
                  </p>
                  <p className="text-base font-black mt-0.5">
                    {cycleMetrics.processedCount}/{cycleMetrics.totalEmployees}{" "}
                    <span className="text-xs font-medium text-muted-foreground">EMPLOYEES</span>
                  </p>
                </div>
              </div>

              {/* Right Equation */}
              <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-4 items-center">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Total Payroll Cost</p>
                  <p className="text-lg font-black text-foreground mt-1">
                    ₹{cycleMetrics.totalCost.toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="border-l pl-3">
                  <p className="text-xs text-muted-foreground font-medium">= Employee Deposit</p>
                  <p className="text-base font-bold text-emerald-600 mt-1">
                    ₹{cycleMetrics.empDeposit.toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="border-l pl-3">
                  <p className="text-xs text-muted-foreground font-medium">+ Total Deductions</p>
                  <p className="text-base font-bold text-indigo-600 mt-1">
                    ₹{cycleMetrics.totalDed.toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="border-l pl-3">
                  <p className="text-xs text-muted-foreground font-medium">+ Contributions</p>
                  <p className="text-base font-bold text-sky-600 mt-1">
                    ₹{cycleMetrics.totalContrib.toLocaleString("en-IN")}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Pending / Unsaved Warnings */}
          {pendingLeavesInCycle.length > 0 && !isLocked && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/90 dark:bg-amber-950/30 dark:border-amber-800 px-4 py-3 flex items-center justify-between gap-4 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2.5 font-medium">
                <AlertTriangle className="size-4 text-amber-600 shrink-0" />
                <span>
                  {pendingLeavesInCycle.length} leave application{pendingLeavesInCycle.length > 1 ? "s are" : " is"} pending approval in {MONTHS_UPPER[month - 1]}-{year}. Review them before locking payroll.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsLeaveModalOpen(true)}
                className="font-bold text-indigo-600 hover:underline shrink-0"
              >
                Review leaves &gt;
              </button>
            </div>
          )}

          {activeRun && !isLocked && hasUnsavedEdits && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/90 dark:bg-amber-950/30 dark:border-amber-800 px-4 py-3 flex items-center justify-between gap-4 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2.5 font-medium">
                <AlertTriangle className="size-4 text-amber-600 shrink-0" />
                <span>
                  There are unsaved changes in payroll inputs after the last run. Click &quot;Process Payroll&quot; to apply changes before locking.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveStepModal("review_all")}
                className="font-bold text-indigo-600 hover:underline shrink-0"
              >
                Review changes &gt;
              </button>
            </div>
          )}

          {/* Main 6-Step Grid + Activity Sidebar */}
          <div className="grid lg:grid-cols-12 gap-5 items-start">
            {/* Left 8-9 cols: Run Payroll Steps */}
            <div className="lg:col-span-9 bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 flex-1 min-w-[240px]">
                  <h3 className="font-bold text-base shrink-0">Run Payroll</h3>
                  <div className="flex-1 max-w-xs h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-muted-foreground">
                    {stepsDoneCount} of 6 steps completed
                  </span>
                </div>
              </div>

              {/* 6 Step Tiles */}
              <div className="grid md:grid-cols-2 gap-3.5">
                {stepCards.map((card) => {
                  const Icon = card.icon;
                  const isDone = completedSteps.has(card.key);
                  return (
                    <button
                      key={card.key}
                      type="button"
                      onClick={card.onClick}
                      className={cn(
                        "group text-left rounded-xl border p-4 transition-all flex items-center gap-3.5 hover:shadow-sm",
                        isDone
                          ? "border-emerald-300 bg-emerald-50/30 dark:bg-emerald-950/10"
                          : "border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-950"
                      )}
                    >
                      <div className={cn("size-10 rounded-full flex items-center justify-center shrink-0", card.iconBg)}>
                        <Icon className="size-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-indigo-600 dark:text-indigo-400 group-hover:underline truncate">
                          {card.title}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          {isDone ? `Completed • ${card.subtitle}` : card.subtitle}
                        </p>
                      </div>
                      {isDone && (
                        <span className="size-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                          <Check className="size-3" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Footer Action Buttons */}
              <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {activeRun && !isLocked && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => rollbackRun(activeRun)}
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 font-bold gap-1.5"
                    >
                      <RotateCcw className="size-3.5" /> Rollback Run
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 ml-auto">
                  <Button
                    variant="outline"
                    disabled={isProcessing || isLocked || isLoadingCycle}
                    onClick={processPayroll}
                    className="border-indigo-300 text-indigo-600 hover:bg-indigo-50 font-bold gap-1.5"
                  >
                    <Play className="size-3.5" />
                    {isProcessing ? "Processing..." : activeRun ? "Re-Process Payroll" : "Process Payroll"}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={isLoadingCycle}
                    onClick={() => setActiveStepModal("review_all")}
                    className="border-indigo-300 text-indigo-600 hover:bg-indigo-50 font-bold gap-1.5"
                  >
                    <Eye className="size-3.5" /> Review all employees
                  </Button>
                  <Button
                    disabled={!activeRun || isLocked}
                    onClick={() => activeRun && lockRun(activeRun.id)}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-1.5"
                  >
                    <Lock className="size-3.5" />
                    {isLocked ? "Payroll Locked" : "Lock Payroll"}
                  </Button>
                </div>
              </div>
            </div>

            {/* Right 3 cols: Activity Panel */}
            <div className="lg:col-span-3 bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-sm space-y-4">
              <h3 className="font-bold text-base border-b pb-3">Activity</h3>
              {activityLog.length === 0 && !activeRun ? (
                <p className="text-sm text-muted-foreground py-4">No Activity</p>
              ) : (
                <div className="space-y-3 text-xs">
                  {activeRun && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-foreground">
                          {MONTHS_SHORT[month - 1]} {year} Run
                        </span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {activeRun.status}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Net: ₹{Number(activeRun.total_net || 0).toLocaleString("en-IN")}
                      </p>
                      <div className="flex flex-col gap-1.5 pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => downloadAll(activeRun.id)}
                          className="w-full h-8 text-xs font-bold gap-1.5"
                        >
                          <FileDown className="size-3.5" /> Download Payslips PDF
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => exportSavedRunExcel(activeRun)}
                          className="w-full h-8 text-xs font-bold gap-1.5 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                        >
                          <FileSpreadsheet className="size-3.5" /> Export Run Excel
                        </Button>
                      </div>
                    </div>
                  )}

                  {activityLog.map((item) => (
                    <div key={item.id} className="flex items-start gap-2 border-l-2 border-indigo-400 pl-2.5 py-0.5">
                      <div>
                        <p className="font-semibold text-foreground leading-snug">{item.label}</p>
                        <p className="text-[10px] text-muted-foreground">{item.time}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PAYROLL ANALYTICS */}
      {topTab === "analytics" && (
        <div className="space-y-6">
          <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
            <div className="bg-muted/20 px-6 py-4 border-b flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-base">
                  Department-wise Payroll Analytics ({MONTHS_SHORT[month - 1]} {year})
                </h3>
                <p className="text-xs text-muted-foreground">
                  {savedSlips.length > 0 && !hasUnsavedEdits
                    ? "Showing finalized payslips for this cycle."
                    : "Showing live draft calculations for this cycle."}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={exportCurrentExcel}
                className="gap-1.5 border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-bold"
              >
                <FileSpreadsheet className="size-4" /> Export Excel
              </Button>
            </div>
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="pl-6">Department</TableHead>
                  <TableHead className="text-center">Employees</TableHead>
                  <TableHead className="text-right">Total Gross</TableHead>
                  <TableHead className="text-right">Total Ded.</TableHead>
                  <TableHead className="text-right">Employer Contrib.</TableHead>
                  <TableHead className="text-right pr-6">Net Payout</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deptSummary.map((d) => (
                  <TableRow key={d.name}>
                    <TableCell className="font-semibold pl-6">{d.name}</TableCell>
                    <TableCell className="text-center font-medium">{d.count}</TableCell>
                    <TableCell className="text-right">₹{d.gross.toLocaleString("en-IN")}</TableCell>
                    <TableCell className="text-right text-destructive">₹{d.deductions.toLocaleString("en-IN")}</TableCell>
                    <TableCell className="text-right text-sky-600">₹{d.contrib.toLocaleString("en-IN")}</TableCell>
                    <TableCell className="text-right font-bold pr-6">₹{d.net.toLocaleString("en-IN")}</TableCell>
                  </TableRow>
                ))}
                {deptSummary.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                      No payroll data for {MONTHS_SHORT[month - 1]} {year}.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* TAB 3: PAYROLL HISTORY & REPORTS */}
      {topTab === "history" && (
        <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
          <div className="bg-muted/20 px-6 py-4 border-b flex items-center justify-between">
            <h3 className="font-bold text-base">Payroll Run History &amp; Reports</h3>
          </div>
          <Table>
            <TableHeader className="bg-muted/30">
              <TableRow>
                <TableHead className="font-bold text-foreground pl-6">Payroll Period</TableHead>
                <TableHead className="font-bold text-foreground">Status</TableHead>
                <TableHead className="text-right font-bold text-foreground">Total Net Payout</TableHead>
                <TableHead className="text-right font-bold text-foreground pr-6">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((r: any) => (
                <TableRow key={r.id} className="hover:bg-muted/10 transition-colors">
                  <TableCell className="font-semibold pl-6">
                    {MONTHS_SHORT[r.period_month - 1]} {r.period_year}
                  </TableCell>
                  <TableCell>
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize",
                        r.status === "locked" ? "bg-slate-100 text-slate-700" : "bg-green-100 text-green-700"
                      )}
                    >
                      {r.status}
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono font-bold">
                    ₹{Number(r.total_net).toLocaleString("en-IN")}
                  </TableCell>
                  <TableCell className="text-right pr-6">
                    <div className="flex items-center justify-end gap-2 flex-wrap">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => exportSavedRunExcel(r)}
                        className="gap-1.5 border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                      >
                        <FileSpreadsheet className="size-3.5" /> Export Excel
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => downloadAll(r.id)}
                        className="gap-1.5 border-primary/20 text-primary hover:bg-primary/5"
                      >
                        <FileDown className="size-3.5" /> Download Slips
                      </Button>
                      {r.status !== "locked" && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => lockRun(r.id)}
                            className="gap-1.5 text-muted-foreground hover:text-foreground"
                          >
                            <Lock className="size-3.5" /> Finalize
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => rollbackRun(r)}
                            className="gap-1.5 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <RotateCcw className="size-3.5" /> Rollback
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {runs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="py-20 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Wallet className="size-10 text-muted-foreground/30" />
                      <p className="text-muted-foreground font-medium">No payroll runs processed yet.</p>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Step 1: 5-Stage Leave, Attendance & Payable Units Wizard Modal */}
      <LeaveAttendanceStepDialog
        open={isLeaveModalOpen}
        onOpenChange={setIsLeaveModalOpen}
        month={month}
        year={year}
        rows={rows}
        monthLeaves={monthLeaves}
        linkAttendanceLop={linkAttendanceLop}
        approverUserId={user?.id || null}
        onUpdateRow={updateRow}
        onLeavesMutated={() => loadCycleData(true)}
        onCompleteStep={() =>
          markStepDone("leave_attendance", `Completed Leave & Attendance review (${MONTHS_UPPER[month - 1]}-${year})`)
        }
      />

      {/* Steps 2-6 & Review All Employees Modals */}
      <PayrollStepModals
        activeModal={activeStepModal}
        onClose={() => setActiveStepModal(null)}
        month={month}
        year={year}
        rows={rows}
        linkAttendanceLop={linkAttendanceLop}
        isLocked={isLocked}
        isProcessing={isProcessing}
        onUpdateRow={updateRow}
        onCompleteStep={(key) => markStepDone(key, `Completed payroll step (${key.replace("_", " ")})`)}
        onExportExcel={exportCurrentExcel}
        onProcessPayroll={processPayroll}
      />
    </div>
  );
}

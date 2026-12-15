import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Lock, Play, FileDown, FileSpreadsheet, Wallet, AlertTriangle, Clock, Eye, CheckCircle2, X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { generatePayslipPDF } from "@/lib/payslip";
import { cn } from "../lib/utils";
import * as XLSX from "xlsx";
import { enumerateLeaveDates, parseLocalYmd } from "@/lib/leave-utils";

export const Route = createFileRoute("/payroll")({ component: () => <AppShell><PayrollPage /></AppShell> });

const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

interface PayrollPreviewRow {
  employee: any;
  workingDays: number;
  presentDays: number;
  leaveDays: number;
  sundays: number;
  lopDays: number;
  paidDays: number;
  bonus: number;
  reimbursement: number;
  otherDeduction: number;
}

function computeRowSalary(row: PayrollPreviewRow) {
  const e = row.employee;
  const workingDays = Math.max(1, row.workingDays);
  const paidDays = Math.max(0, Math.min(workingDays, row.paidDays));
  const factor = paidDays / workingDays;

  const basic = Math.round(Number(e.basic_salary || 0) * factor);
  const hra = Math.round(Number(e.hra || 0) * factor);
  const conveyance = Math.round(Number(e.conveyance || 0) * factor);
  const medical = Math.round(Number(e.medical || 0) * factor);
  const specialAllowance = Math.round(Number(e.special_allowance || 0) * factor) + Math.round(row.reimbursement || 0);
  const bonus = Math.round(row.bonus || 0);

  const gross = basic + hra + conveyance + medical + specialAllowance + bonus;
  const pf = Math.round(Number(e.pf_amount ?? 0));
  const esic = Number(e.basic_salary || 0) <= 21000 ? Math.round(Number(e.esic_amount ?? 0)) : 0;
  const gratuity = Math.round(Number(e.gratuity_amount ?? 0));
  const pt = gross > 15000 ? 200 : 0;
  const tds = gross > 50000 ? Math.round(gross * 0.05) : 0;
  const leaveDeduction = Math.round(row.otherDeduction || 0);
  const totalDed = pf + esic + pt + tds + leaveDeduction;
  const netPay = Math.max(0, gross - totalDed);

  return {
    basic,
    hra,
    conveyance,
    medical,
    specialAllowance,
    bonus,
    pf,
    esic,
    gratuity,
    pt,
    tds,
    leaveDeduction,
    gross,
    totalDed,
    netPay,
    paidDays,
  };
}

function countSundaysInMonth(year: number, month: number): number {
  const days = new Date(year, month, 0).getDate();
  let sundays = 0;
  for (let d = 1; d <= days; d++) {
    if (new Date(year, month - 1, d).getDay() === 0) sundays++;
  }
  return sundays;
}

function PayrollPage() {
  const qc = useQueryClient();
  const { role, loading } = useAuth();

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
        <p className="text-sm text-muted-foreground font-medium">This page is restricted to Admin users. If you believe this is an error, please contact support.</p>
      </div>
    );
  }

  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [selDept, setSelDept] = useState<string>("all");
  const [linkAttendanceLop, setLinkAttendanceLop] = useState(true);
  const [includeApprovedExpenses, setIncludeApprovedExpenses] = useState(true);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewRows, setPreviewRows] = useState<PayrollPreviewRow[] | null>(null);
  const [previewSearch, setPreviewSearch] = useState("");

  const { data: runs = [] } = useQuery({
    queryKey: ["payroll-runs"],
    queryFn: async () => (await supabase.from("payroll_runs").select("*").order("period_year", { ascending: false }).order("period_month", { ascending: false })).data ?? [],
  });

  const { data: departments = [] } = useQuery({
    queryKey: ["departments"],
    queryFn: async () => {
      const { data } = await supabase.from("employees").select("department");
      return Array.from(new Set((data ?? []).map(e => e.department).filter(Boolean))) as string[];
    },
  });

  const { data: settings } = useQuery({
    queryKey: ["company-settings"],
    queryFn: async () => (await (supabase.from("company_settings" as any).select("company_name").maybeSingle() as any)).data,
  });

  const companyName = (settings as any)?.company_name || "SN Gene HR";

  const { data: latestSlips = [] } = useQuery({
    queryKey: ["latest-payslips", month, year],
    queryFn: async () => {
      const { data: run } = await supabase
        .from("payroll_runs")
        .select("id")
        .eq("period_month", month)
        .eq("period_year", year)
        .maybeSingle();
      if (!run?.id) return [];
      const { data } = await supabase
        .from("payslips")
        .select("*, employees(department)")
        .eq("payroll_run_id", run.id);
      return data ?? [];
    },
  });

  const deptSummary = useMemo(() => {
    const summary: Record<string, { gross: number; deductions: number; net: number; count: number }> = {};
    latestSlips.forEach((s: any) => {
      const d = s.employees?.department || "Unassigned";
      if (!summary[d]) summary[d] = { gross: 0, deductions: 0, net: 0, count: 0 };
      summary[d].gross += Number(s.gross);
      summary[d].deductions += Number(s.total_deductions);
      summary[d].net += Number(s.net_pay);
      summary[d].count += 1;
    });
    return Object.entries(summary).map(([name, data]) => ({ name, ...data }));
  }, [latestSlips]);

  const buildPreviewData = async (): Promise<PayrollPreviewRow[] | null> => {
    let q = supabase.from("employees").select("*").ilike("status", "active").order("full_name");
    if (selDept !== "all") q = q.eq("department", selDept);

    const { data: employees, error: empErr } = await q;
    if (empErr) {
      toast.error(empErr.message);
      return null;
    }
    if (!employees || employees.length === 0) {
      toast.error("No active employees found for selection");
      return null;
    }

    const daysInMonth = new Date(year, month, 0).getDate();
    const sundays = countSundaysInMonth(year, month);
    const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
    const monthEnd = `${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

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

    // Fetch holidays and leave types in this month
    const [{ data: holidaysData }, { data: leaveTypesData }, { data: leaves }] = await Promise.all([
      supabase.from("holidays" as any).select("date").gte("date", monthStart).lte("date", monthEnd),
      supabase.from("leave_types" as any).select("code, is_paid"),
      supabase
        .from("leaves")
        .select("employee_id, days, start_date, end_date, leave_type, status")
        .ilike("status", "approved")
        .lte("start_date", monthEnd)
        .gte("end_date", monthStart),
    ]);

    const holidaySet = new Set<string>(
      ((holidaysData as any[]) || []).map((h: any) => String(h.date).slice(0, 10))
    );
    const nonSundayHolidayDates = Array.from(holidaySet).filter((d) => parseLocalYmd(d).getDay() !== 0);

    const leaveTypePaidMap: Record<string, boolean> = { LWP: false };
    ((leaveTypesData as any[]) || []).forEach((lt: any) => {
      if (lt?.code) leaveTypePaidMap[String(lt.code).trim().toUpperCase()] = lt.is_paid !== false;
    });

    const paidLeaveDatesByEmp: Record<string, Set<string>> = {};
    const unpaidLeaveDatesByEmp: Record<string, Set<string>> = {};
    (leaves ?? []).forEach((l: any) => {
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
        // Don't double-count a date where the employee also punched in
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

    // Approved expense claims created in this month
    const expenseMap: Record<string, number> = {};
    if (includeApprovedExpenses) {
      const { data: expData } = await (supabase as any)
        .from("expense_claims")
        .select("employee_id, amount, created_at, status")
        .eq("status", "approved")
        .gte("created_at", `${monthStart}T00:00:00`)
        .lte("created_at", `${monthEnd}T23:59:59`);

      (expData || []).forEach((c: any) => {
        if (c.employee_id) {
          expenseMap[c.employee_id] = (expenseMap[c.employee_id] || 0) + Number(c.amount || 0);
        }
      });
    }

    return employees.map((emp: any) => {
      const presentSet = presentDatesByEmp[emp.id];
      const presentDays = presentSet?.size ?? 0;
      const paidLeaveDays = paidLeaveDatesByEmp[emp.id]?.size ?? 0;
      const unpaidLeaveDays = unpaidLeaveDatesByEmp[emp.id]?.size ?? 0;
      const leaveDays = Math.min(daysInMonth, paidLeaveDays + unpaidLeaveDays);
      const holidayCredit = nonSundayHolidayDates.filter((d) => !presentSet?.has(d)).length;
      const lopDays = linkAttendanceLop
        ? Math.max(0, daysInMonth - presentDays - paidLeaveDays - sundays - holidayCredit)
        : unpaidLeaveDays;
      const paidDays = linkAttendanceLop
        ? Math.max(0, daysInMonth - lopDays)
        : Math.max(0, daysInMonth - unpaidLeaveDays);

      return {
        employee: emp,
        workingDays: daysInMonth,
        presentDays,
        leaveDays,
        sundays,
        lopDays,
        paidDays,
        bonus: Number(emp.bonus ?? 0),
        reimbursement: Math.round(expenseMap[emp.id] || 0),
        otherDeduction: 0,
      };
    });
  };

  const handleLoadPreview = async () => {
    setIsLoadingPreview(true);
    try {
      const rows = await buildPreviewData();
      if (rows) {
        setPreviewRows(rows);
        toast.success(`Loaded preview for ${rows.length} active employees`);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to load payroll preview");
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const commitPayrollRows = async (rowsToCommit: PayrollPreviewRow[]) => {
    if (!rowsToCommit || rowsToCommit.length === 0) return;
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

      const slips = rowsToCommit.map((row) => {
        const calc = computeRowSalary(row);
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

      const { error: insErr } = await supabase.from("payslips").upsert(slips, { onConflict: "payroll_run_id,employee_id" });
      if (insErr) {
        toast.error(insErr.message);
        return;
      }

      const totalNet = slips.reduce((s, p) => s + p.net_pay, 0);
      await supabase.from("payroll_runs").update({ total_net: totalNet }).eq("id", run.id);
      toast.success(`Processed ${slips.length} payslips`);
      setPreviewRows(null);
      qc.invalidateQueries({ queryKey: ["payroll-runs"] });
      qc.invalidateQueries({ queryKey: ["latest-payslips"] });
    } finally {
      setIsProcessing(false);
    }
  };

  const processPayrollDirect = async () => {
    if (previewRows) {
      await commitPayrollRows(previewRows);
      return;
    }
    setIsLoadingPreview(true);
    try {
      const rows = await buildPreviewData();
      if (rows) {
        await commitPayrollRows(rows);
      }
    } catch (err: any) {
      toast.error(err.message || "Payroll processing failed");
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const updatePreviewRow = (empId: string, patch: Partial<PayrollPreviewRow>) => {
    setPreviewRows((prev) =>
      prev ? prev.map((r) => (r.employee.id === empId ? { ...r, ...patch } : r)) : prev
    );
  };

  const filteredPreviewRows = useMemo(() => {
    if (!previewRows) return [];
    const q = previewSearch.trim().toLowerCase();
    if (!q) return previewRows;
    return previewRows.filter((r) =>
      `${r.employee.full_name} ${r.employee.employee_code || ""} ${r.employee.department || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [previewRows, previewSearch]);

  const previewTotals = useMemo(() => {
    if (!previewRows) return { gross: 0, ded: 0, net: 0 };
    return previewRows.reduce(
      (acc, r) => {
        const c = computeRowSalary(r);
        return { gross: acc.gross + c.gross, ded: acc.ded + c.totalDed, net: acc.net + c.netPay };
      },
      { gross: 0, ded: 0, net: 0 }
    );
  }, [previewRows]);

  const lockRun = async (id: string) => {
    await supabase.from("payroll_runs").update({ status: "locked" }).eq("id", id);
    toast.success("Payroll locked");
    qc.invalidateQueries({ queryKey: ["payroll-runs"] });
  };

  const downloadAll = async (runId: string) => {
    const { data } = await supabase.from("payslips").select("*, payroll_runs(period_month, period_year), employees(*)").eq("payroll_run_id", runId);
    (data ?? []).forEach((p) => generatePayslipPDF(p as never, companyName));
    toast.success(`Generated ${data?.length ?? 0} slips`);
  };

  const exportPreviewExcel = () => {
    if (!previewRows || previewRows.length === 0) return;
    const rows = previewRows.map((r) => {
      const c = computeRowSalary(r);
      return {
        "Employee Code": r.employee.employee_code || "—",
        "Employee Name": r.employee.full_name || "—",
        "Department": r.employee.department || "—",
        "Working Days": r.workingDays,
        "Present Days": r.presentDays,
        "Leave Days": r.leaveDays,
        "LOP Days": r.lopDays,
        "Paid Days": c.paidDays,
        "Basic (₹)": c.basic,
        "HRA (₹)": c.hra,
        "Conveyance (₹)": c.conveyance,
        "Medical (₹)": c.medical,
        "Special Allowance / Reimburse (₹)": c.specialAllowance,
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
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Payroll Sheet");
    XLSX.writeFile(wb, `Payroll_${months[month - 1]}_${year}.xlsx`);
    toast.success("Payroll Excel downloaded!");
  };

  const exportRunExcel = async (run: any) => {
    const { data } = await supabase
      .from("payslips")
      .select("*, employees(employee_code, full_name, department)")
      .eq("payroll_run_id", run.id);
    if (!data || data.length === 0) {
      toast.error("No payslips found for this payroll run.");
      return;
    }
    const rows = (data as any[]).map((p: any) => ({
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
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Payroll");
    XLSX.writeFile(wb, `Payroll_${months[(run.period_month || 1) - 1]}_${run.period_year}.xlsx`);
    toast.success("Payroll Excel downloaded!");
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-black tracking-tight text-slate-900 dark:text-white">Payroll</h1>
          <p className="text-sm font-medium text-muted-foreground/60 mt-1">Execute attendance-linked payroll processing, review & edit before finalizing, and distribute payslips.</p>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-6 shadow-sm border-l-4 border-l-primary space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <Play className="size-5 text-primary" />
            <h3 className="font-semibold text-lg">Run Payroll</h3>
          </div>
          <div className="flex items-center gap-6 flex-wrap text-xs">
            <label className="flex items-center gap-2 cursor-pointer font-semibold">
              <Switch checked={linkAttendanceLop} onCheckedChange={setLinkAttendanceLop} />
              <span>Link LOP to Monthly Attendance</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-semibold">
              <Switch checked={includeApprovedExpenses} onCheckedChange={setIncludeApprovedExpenses} />
              <span>Include Approved Reimbursements</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Select Month</Label>
            <Select value={String(month)} onValueChange={(v) => { setMonth(Number(v)); setPreviewRows(null); }}>
              <SelectTrigger className="w-40 bg-muted/30"><SelectValue /></SelectTrigger>
              <SelectContent>{months.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Select Year</Label>
            <Select value={String(year)} onValueChange={(v) => { setYear(Number(v)); setPreviewRows(null); }}>
              <SelectTrigger className="w-32 bg-muted/30"><SelectValue /></SelectTrigger>
              <SelectContent>{[year - 1, year, year + 1].map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Department</Label>
            <Select value={selDept} onValueChange={(v) => { setSelDept(v); setPreviewRows(null); }}>
              <SelectTrigger className="w-48 bg-muted/30"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Departments</SelectItem>
                {departments.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button
            variant="outline"
            onClick={handleLoadPreview}
            disabled={isLoadingPreview || isProcessing}
            className="gap-2 px-5 border-primary/30 text-primary hover:bg-primary/5"
          >
            <Eye className="size-4" /> {isLoadingPreview ? "Loading..." : "Preview & Edit"}
          </Button>
          <Button
            onClick={processPayrollDirect}
            disabled={isLoadingPreview || isProcessing}
            className="gap-2 px-6 bg-primary hover:bg-primary-glow shadow-sm"
          >
            <Play className="size-4 fill-current" /> {isProcessing ? "Processing..." : "Execute Run"}
          </Button>
        </div>
      </div>

      {/* Pre-Run Editable Preview Table */}
      {previewRows && (
        <div className="rounded-xl border-2 border-primary/20 bg-card shadow-md overflow-hidden animate-in fade-in duration-300">
          <div className="bg-primary/5 px-6 py-4 border-b flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-base flex items-center gap-2">
                <CheckCircle2 className="size-4 text-primary" />
                Pre-Run Payroll Preview — {months[month - 1]} {year} ({previewRows.length} Employees)
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Adjust Paid Days, Bonus, Reimbursements, or Deductions before generating payslips.
              </p>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <Input
                value={previewSearch}
                onChange={(e) => setPreviewSearch(e.target.value)}
                placeholder="Search employee..."
                className="h-9 w-48 text-xs"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={exportPreviewExcel}
                className="gap-1.5 border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-bold"
              >
                <FileSpreadsheet className="size-4" /> Export Excel
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPreviewRows(null)}
                className="gap-1 text-muted-foreground"
              >
                <X className="size-4" /> Close
              </Button>
              <Button
                size="sm"
                disabled={isProcessing}
                onClick={() => commitPayrollRows(previewRows)}
                className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                <CheckCircle2 className="size-4" />
                {isProcessing ? "Generating..." : "Confirm & Generate Payslips"}
              </Button>
            </div>
          </div>

          <div className="px-6 py-3 bg-muted/30 border-b flex flex-wrap items-center gap-6 text-xs">
            <span>Total Gross: <strong className="text-foreground">₹{previewTotals.gross.toLocaleString("en-IN")}</strong></span>
            <span>Total Deductions: <strong className="text-rose-600">₹{previewTotals.ded.toLocaleString("en-IN")}</strong></span>
            <span>Total Net Payout: <strong className="text-emerald-600 text-sm">₹{previewTotals.net.toLocaleString("en-IN")}</strong></span>
          </div>

          <div className="overflow-x-auto max-h-[460px]">
            <Table>
              <TableHeader className="bg-muted/40 sticky top-0 z-10">
                <TableRow>
                  <TableHead className="pl-6">Employee</TableHead>
                  <TableHead className="text-center">Present / LOP</TableHead>
                  <TableHead className="text-center w-24">Paid Days</TableHead>
                  <TableHead className="text-right w-28">Bonus (₹)</TableHead>
                  <TableHead className="text-right w-32">Reimburse (₹)</TableHead>
                  <TableHead className="text-right w-28">Other Ded. (₹)</TableHead>
                  <TableHead className="text-right">Gross (₹)</TableHead>
                  <TableHead className="text-right">Ded. (₹)</TableHead>
                  <TableHead className="text-right pr-6">Net Pay (₹)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPreviewRows.map((row) => {
                  const calc = computeRowSalary(row);
                  return (
                    <TableRow key={row.employee.id}>
                      <TableCell className="pl-6">
                        <p className="font-bold text-xs">{row.employee.full_name}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {row.employee.employee_code} • {row.employee.department || "General"}
                        </p>
                      </TableCell>
                      <TableCell className="text-center text-xs">
                        <span className="font-semibold text-emerald-600">{row.presentDays}P</span>
                        {" / "}
                        <span className="font-semibold text-amber-600">{row.leaveDays}L</span>
                        {" / "}
                        <span className={cn("font-semibold", row.lopDays > 0 ? "text-rose-600" : "text-muted-foreground")}>
                          {row.lopDays} LOP
                        </span>
                      </TableCell>
                      <TableCell className="text-center">
                        <Input
                          type="number"
                          min={0}
                          max={row.workingDays}
                          value={row.paidDays}
                          onChange={(e) => updatePreviewRow(row.employee.id, { paidDays: Number(e.target.value) || 0 })}
                          className="h-8 w-16 mx-auto text-center text-xs font-bold"
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Input
                          type="number"
                          min={0}
                          value={row.bonus}
                          onChange={(e) => updatePreviewRow(row.employee.id, { bonus: Number(e.target.value) || 0 })}
                          className="h-8 w-24 ml-auto text-right text-xs font-bold"
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Input
                          type="number"
                          min={0}
                          value={row.reimbursement}
                          onChange={(e) => updatePreviewRow(row.employee.id, { reimbursement: Number(e.target.value) || 0 })}
                          className="h-8 w-24 ml-auto text-right text-xs font-bold"
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Input
                          type="number"
                          min={0}
                          value={row.otherDeduction}
                          onChange={(e) => updatePreviewRow(row.employee.id, { otherDeduction: Number(e.target.value) || 0 })}
                          className="h-8 w-24 ml-auto text-right text-xs font-bold"
                        />
                      </TableCell>
                      <TableCell className="text-right text-xs font-semibold">₹{calc.gross.toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-right text-xs text-rose-600 font-semibold">₹{calc.totalDed.toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-right pr-6 text-xs font-black text-emerald-600">₹{calc.netPay.toLocaleString("en-IN")}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {deptSummary.length > 0 && (
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
          <div className="bg-muted/20 px-6 py-4 border-b flex items-center justify-between">
            <h3 className="font-semibold">Department-wise Summary ({months[month-1]} {year})</h3>
            <span className="text-xs font-medium text-muted-foreground bg-muted px-2 py-1 rounded">{deptSummary.length} Departments</span>
          </div>
          <Table>
            <TableHeader className="bg-muted/30">
              <TableRow>
                <TableHead className="pl-6">Department</TableHead>
                <TableHead className="text-center">Employees</TableHead>
                <TableHead className="text-right">Total Gross</TableHead>
                <TableHead className="text-right">Total Ded.</TableHead>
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
                  <TableCell className="text-right font-bold pr-6">₹{d.net.toLocaleString("en-IN")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
        <div className="bg-muted/20 px-6 py-4 border-b">
          <h3 className="font-semibold">Recent Payroll History</h3>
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
            {runs.map((r) => (
              <TableRow key={r.id} className="hover:bg-muted/10 transition-colors">
                <TableCell className="font-semibold pl-6">{months[r.period_month - 1]} {r.period_year}</TableCell>
                <TableCell>
                  <span className={cn(
                    "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize",
                    r.status === "locked" ? "bg-slate-100 text-slate-700" : "bg-green-100 text-green-700"
                  )}>
                    {r.status}
                  </span>
                </TableCell>
                <TableCell className="text-right font-mono font-bold">₹{Number(r.total_net).toLocaleString("en-IN")}</TableCell>
                <TableCell className="text-right pr-6">
                  <div className="flex items-center justify-end gap-2">
                    <Button size="sm" variant="outline" onClick={() => exportRunExcel(r)} className="gap-2 border-emerald-200 text-emerald-700 hover:bg-emerald-50">
                      <FileSpreadsheet className="size-3.5" /> Export Excel
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => downloadAll(r.id)} className="gap-2 border-primary/20 text-primary hover:bg-primary/5">
                      <FileDown className="size-3.5" /> Download Slips
                    </Button>
                    {r.status !== "locked" && (
                      <Button size="sm" variant="ghost" onClick={() => lockRun(r.id)} className="gap-2 text-muted-foreground hover:text-foreground">
                        <Lock className="size-3.5" /> Finalize
                      </Button>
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
                    <p className="text-muted-foreground font-medium">No payroll runs found for the selected criteria.</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

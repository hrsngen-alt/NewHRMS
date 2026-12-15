import { useState, useMemo } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Check, X, Search, MoreHorizontal, ArrowLeft, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  PayrollRowState,
  MONTHS_UPPER,
  computeEffectiveLopAndPaidDays,
} from "./payroll-types";

interface LeaveAttendanceStepDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  month: number;
  year: number;
  rows: PayrollRowState[];
  monthLeaves: any[];
  linkAttendanceLop: boolean;
  approverUserId?: string | null;
  onUpdateRow: (empId: string, patch: Partial<PayrollRowState>) => void;
  onLeavesMutated: () => Promise<void>;
  onCompleteStep: () => void;
}

const SUB_STEPS = [
  { id: 1, label: "LEAVE APPLIED" },
  { id: 2, label: "NO ATTENDANCE" },
  { id: 3, label: "LOP SUMMARY" },
  { id: 4, label: "LOP REVERSAL" },
  { id: 5, label: "PAYABLE UNITS" },
] as const;

export function LeaveAttendanceStepDialog({
  open,
  onOpenChange,
  month,
  year,
  rows,
  monthLeaves,
  linkAttendanceLop,
  approverUserId,
  onUpdateRow,
  onLeavesMutated,
  onCompleteStep,
}: LeaveAttendanceStepDialogProps) {
  const [subStep, setSubStep] = useState<number>(1);
  const [search, setSearch] = useState("");
  const [selectedLeaveIds, setSelectedLeaveIds] = useState<Set<string>>(new Set());
  const [busyLeaveAction, setBusyLeaveAction] = useState(false);

  const cycleLabel = `${MONTHS_UPPER[month - 1]}-${year}`;
  const q = search.trim().toLowerCase();

  const filteredLeaves = useMemo(() => {
    return monthLeaves.filter((l: any) => {
      if (!q) return true;
      const empName = l.employees?.full_name || "";
      const empCode = l.employees?.employee_code || "";
      return `${empName} ${empCode} ${l.leave_type || ""} ${l.status || ""}`.toLowerCase().includes(q);
    });
  }, [monthLeaves, q]);

  const noAttendanceItems = useMemo(() => {
    const items: { empId: string; emp: any; dateStr: string; isWaived: boolean }[] = [];
    rows.forEach((r) => {
      const empName = (r.employee.full_name || "").toLowerCase();
      const empCode = (r.employee.employee_code || "").toLowerCase();
      if (q && !empName.includes(q) && !empCode.includes(q)) return;
      const waivedSet = new Set(r.waivedAbsentDates);
      r.noAttendanceDates.forEach((dateStr) => {
        items.push({
          empId: r.employee.id,
          emp: r.employee,
          dateStr,
          isWaived: waivedSet.has(dateStr),
        });
      });
    });
    return items.sort((a, b) => a.dateStr.localeCompare(b.dateStr));
  }, [rows, q]);

  const filteredRows = useMemo(() => {
    if (!q) return rows;
    return rows.filter((r) =>
      `${r.employee.full_name} ${r.employee.employee_code || ""} ${r.employee.department || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [rows, q]);

  const handleLeaveDecision = async (ids: string[], decision: "approved" | "rejected") => {
    if (ids.length === 0) return;
    setBusyLeaveAction(true);
    try {
      const { error } = await (supabase.from("leaves" as any) as any)
        .update({
          status: decision,
          hr_status: decision,
          approved_by: approverUserId || null,
        })
        .in("id", ids);
      if (error) throw error;
      toast.success(`${ids.length} leave request${ids.length > 1 ? "s" : ""} ${decision}`);
      setSelectedLeaveIds(new Set());
      await onLeavesMutated();
    } catch (err: any) {
      toast.error(err.message || "Failed to update leave status");
    } finally {
      setBusyLeaveAction(false);
    }
  };

  const toggleAbsentDateWaive = (empId: string, dateStr: string, waive: boolean) => {
    const target = rows.find((r) => r.employee.id === empId);
    if (!target) return;
    const next = new Set(target.waivedAbsentDates);
    if (waive) next.add(dateStr);
    else next.delete(dateStr);
    onUpdateRow(empId, { waivedAbsentDates: Array.from(next), manualPaidDaysOverride: null });
  };

  const toggleSelectAllLeaves = (checked: boolean) => {
    if (!checked) {
      setSelectedLeaveIds(new Set());
      return;
    }
    setSelectedLeaveIds(new Set(filteredLeaves.map((l: any) => l.id)));
  };

  const handleNext = () => {
    if (subStep < 5) {
      setSubStep(subStep + 1);
      setSearch("");
    } else {
      onCompleteStep();
      onOpenChange(false);
      setSubStep(1);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setSubStep(1);
          setSearch("");
        }
      }}
    >
      <DialogContent className="max-w-6xl w-[95vw] h-[88vh] p-0 flex flex-col overflow-hidden rounded-2xl">
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b bg-white dark:bg-slate-950 flex items-center justify-between gap-4 shrink-0">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Leave, Attendance &amp; Payable Units: {cycleLabel}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onOpenChange(false)}
            className="rounded-full"
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* 5-Step Horizontal Bar */}
        <div className="px-6 py-3.5 border-b bg-slate-50/70 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center flex-wrap gap-2 md:gap-4">
            {SUB_STEPS.map((step, idx) => {
              const isActive = subStep === step.id;
              const isDone = subStep > step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    setSubStep(step.id);
                    setSearch("");
                  }}
                  className={cn(
                    "flex items-center gap-2 text-xs font-bold tracking-wide transition-colors",
                    isActive
                      ? "text-indigo-600 dark:text-indigo-400"
                      : isDone
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-400 hover:text-slate-600"
                  )}
                >
                  <span
                    className={cn(
                      "size-6 rounded-full flex items-center justify-center text-[11px] font-black border",
                      isActive
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : isDone
                        ? "bg-emerald-100 text-emerald-700 border-emerald-300"
                        : "bg-white dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-700"
                    )}
                  >
                    {isDone ? <Check className="size-3.5" /> : step.id}
                  </span>
                  <span className="hidden sm:inline">{step.label}</span>
                  {idx < SUB_STEPS.length - 1 && (
                    <span className="hidden lg:inline-block w-6 h-px bg-slate-300 dark:bg-slate-700 ml-2" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {subStep > 1 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSubStep(subStep - 1);
                  setSearch("");
                }}
                className="gap-1.5 font-semibold"
              >
                <ArrowLeft className="size-3.5" /> Back
              </Button>
            )}
            <Button
              size="sm"
              onClick={handleNext}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5"
            >
              {subStep === 5 ? "Save & Finish" : "Save & Continue"}
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-white dark:bg-slate-950">
          {subStep === 1 && (
            <>
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <h3 className="text-base font-bold">Leave Applied</h3>
              </div>
              <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800 px-4 py-2.5 text-xs font-medium text-sky-900 dark:text-sky-200">
                All leave requests (approved or pending) falling under {cycleLabel} are shown here. Review and approve/reject pending requests before finalizing payroll.
              </div>

              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    disabled={busyLeaveAction || selectedLeaveIds.size === 0}
                    onClick={() => handleLeaveDecision(Array.from(selectedLeaveIds), "approved")}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                  >
                    Approve ({selectedLeaveIds.size})
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyLeaveAction || selectedLeaveIds.size === 0}
                    onClick={() => handleLeaveDecision(Array.from(selectedLeaveIds), "rejected")}
                    className="font-bold"
                  >
                    Reject
                  </Button>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search employee or status..."
                    className="pl-9 h-9 text-xs"
                  />
                </div>
              </div>

              <div className="rounded-xl border overflow-hidden">
                <Table>
                  <TableHeader className="bg-slate-50 dark:bg-slate-900">
                    <TableRow>
                      <TableHead className="w-10 pl-4">
                        <Checkbox
                          checked={
                            filteredLeaves.length > 0 &&
                            selectedLeaveIds.size === filteredLeaves.length
                          }
                          onCheckedChange={(c) => toggleSelectAllLeaves(c === true)}
                        />
                      </TableHead>
                      <TableHead>Employee</TableHead>
                      <TableHead>Dates</TableHead>
                      <TableHead>Total Days</TableHead>
                      <TableHead>Leave Type</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right pr-6">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredLeaves.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground italic">
                          No leave requests fall under {cycleLabel}.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredLeaves.map((l: any) => {
                        const statusLower = (l.status || "pending").toLowerCase();
                        return (
                          <TableRow key={l.id}>
                            <TableCell className="pl-4">
                              <Checkbox
                                checked={selectedLeaveIds.has(l.id)}
                                onCheckedChange={(c) => {
                                  const next = new Set(selectedLeaveIds);
                                  if (c === true) next.add(l.id);
                                  else next.delete(l.id);
                                  setSelectedLeaveIds(next);
                                }}
                              />
                            </TableCell>
                            <TableCell>
                              <p className="font-bold text-xs text-indigo-600 dark:text-indigo-400">
                                {l.employees?.full_name || "Employee"}
                              </p>
                              <p className="text-[10px] text-muted-foreground">
                                {l.employees?.employee_code || ""}
                              </p>
                            </TableCell>
                            <TableCell className="text-xs">
                              <span className="font-medium">
                                {l.start_date} {l.end_date !== l.start_date ? `to ${l.end_date}` : ""}
                              </span>
                            </TableCell>
                            <TableCell className="text-xs font-bold">{l.days} day{l.days > 1 ? "s" : ""}</TableCell>
                            <TableCell className="text-xs">{l.leave_type}</TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "capitalize text-[10px] font-bold",
                                  statusLower === "approved"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : statusLower === "rejected"
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : "bg-amber-50 text-amber-700 border-amber-200"
                                )}
                              >
                                {statusLower}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right pr-6">
                              {statusLower === "pending" ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <Button
                                    size="icon"
                                    variant="outline"
                                    disabled={busyLeaveAction}
                                    onClick={() => handleLeaveDecision([l.id], "approved")}
                                    className="size-7 rounded-full border-emerald-300 text-emerald-600 hover:bg-emerald-50"
                                    title="Approve Leave"
                                  >
                                    <Check className="size-3.5" />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="outline"
                                    disabled={busyLeaveAction}
                                    onClick={() => handleLeaveDecision([l.id], "rejected")}
                                    className="size-7 rounded-full border-rose-300 text-rose-600 hover:bg-rose-50"
                                    title="Reject Leave"
                                  >
                                    <X className="size-3.5" />
                                  </Button>
                                </div>
                              ) : (
                                <span className="text-[11px] text-muted-foreground">—</span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </>
          )}

          {subStep === 2 && (
            <>
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <h3 className="text-base font-bold">No Attendance</h3>
                <div className="relative w-full sm:w-64">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search employee..."
                    className="pl-9 h-9 text-xs"
                  />
                </div>
              </div>
              <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800 px-4 py-2.5 text-xs font-medium text-sky-900 dark:text-sky-200">
                Employees with &apos;No Attendance&apos; (no check-in, no approved leave, non-Sunday/holiday) on working days in {cycleLabel} are listed below ({noAttendanceItems.length} day-entries). You can waive LOP / convert to Paid Leave if applicable.
              </div>

              <div className="rounded-xl border overflow-hidden">
                <Table>
                  <TableHeader className="bg-slate-50 dark:bg-slate-900">
                    <TableRow>
                      <TableHead className="pl-6">Employee</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Leave / Action</TableHead>
                      <TableHead className="text-right pr-6">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {noAttendanceItems.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground italic">
                          No unpunched absent working days found for {cycleLabel}.
                        </TableCell>
                      </TableRow>
                    ) : (
                      noAttendanceItems.slice(0, 150).map((item) => (
                        <TableRow key={`${item.empId}-${item.dateStr}`}>
                          <TableCell className="pl-6">
                            <p className="font-bold text-xs">{item.emp.full_name}</p>
                            <p className="text-[10px] text-muted-foreground">{item.emp.employee_code}</p>
                          </TableCell>
                          <TableCell className="text-xs font-medium">
                            {new Date(item.dateStr + "T00:00:00").toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </TableCell>
                          <TableCell className="text-xs">
                            {item.isWaived ? (
                              <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 text-[10px]">
                                Paid Leave / Waived
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">No action taken (LOP)</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {item.isWaived ? "Paid Adjustment" : "Deduct as LOP"}
                          </TableCell>
                          <TableCell className="text-right pr-6">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8">
                                  <MoreHorizontal className="size-4 text-indigo-600" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() => toggleAbsentDateWaive(item.empId, item.dateStr, true)}
                                >
                                  Deduct Leave / Mark Paid
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => toggleAbsentDateWaive(item.empId, item.dateStr, false)}
                                >
                                  Keep as No Attendance (LOP)
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
                {noAttendanceItems.length > 150 && (
                  <div className="p-3 text-center text-xs text-muted-foreground bg-slate-50 border-t">
                    Showing first 150 entries of {noAttendanceItems.length}. Search by employee name above to filter.
                  </div>
                )}
              </div>
            </>
          )}

          {subStep === 3 && (
            <>
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <h3 className="text-base font-bold">LOP Summary</h3>
                <div className="relative w-full sm:w-64">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search employee..."
                    className="pl-9 h-9 text-xs"
                  />
                </div>
              </div>

              <div className="rounded-xl border overflow-hidden">
                <Table>
                  <TableHeader className="bg-slate-50 dark:bg-slate-900">
                    <TableRow>
                      <TableHead className="pl-6">Employee</TableHead>
                      <TableHead className="text-center">Calendar Days</TableHead>
                      <TableHead className="text-center">Present</TableHead>
                      <TableHead className="text-center">Paid Leave</TableHead>
                      <TableHead className="text-center">Unpaid Leave (LWP)</TableHead>
                      <TableHead className="text-center">Waived Absent</TableHead>
                      <TableHead className="text-center pr-6">Calculated LOP Days</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRows.map((r) => {
                      const { effectiveLop } = computeEffectiveLopAndPaidDays(r, linkAttendanceLop);
                      return (
                        <TableRow key={r.employee.id}>
                          <TableCell className="pl-6">
                            <p className="font-bold text-xs">{r.employee.full_name}</p>
                            <p className="text-[10px] text-muted-foreground">
                              {r.employee.employee_code} • {r.employee.department || "General"}
                            </p>
                          </TableCell>
                          <TableCell className="text-center text-xs">{r.workingDays}</TableCell>
                          <TableCell className="text-center text-xs font-semibold text-emerald-600">{r.presentDays}</TableCell>
                          <TableCell className="text-center text-xs font-semibold text-indigo-600">{r.paidLeaveDays}</TableCell>
                          <TableCell className="text-center text-xs font-semibold text-amber-600">{r.unpaidLeaveDays}</TableCell>
                          <TableCell className="text-center text-xs">{r.waivedAbsentDates.length}</TableCell>
                          <TableCell className="text-center pr-6">
                            <Badge variant={effectiveLop > 0 ? "destructive" : "secondary"} className="font-bold">
                              {effectiveLop}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}

          {subStep === 4 && (
            <>
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <h3 className="text-base font-bold">LOP Reversal</h3>
                <div className="relative w-full sm:w-64">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search employee..."
                    className="pl-9 h-9 text-xs"
                  />
                </div>
              </div>
              <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800 px-4 py-2.5 text-xs font-medium text-sky-900 dark:text-sky-200">
                Reverse or waive LOP days for any employee before computing final payable days.
              </div>

              <div className="rounded-xl border overflow-hidden">
                <Table>
                  <TableHeader className="bg-slate-50 dark:bg-slate-900">
                    <TableRow>
                      <TableHead className="pl-6">Employee</TableHead>
                      <TableHead className="text-center">Raw LOP Days</TableHead>
                      <TableHead className="text-center w-40">LOP Reversal Days</TableHead>
                      <TableHead className="text-center pr-6">Final LOP Days</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRows.map((r) => {
                      const rawLop = Math.max(0, r.baseLopDays - r.waivedAbsentDates.length);
                      const { effectiveLop } = computeEffectiveLopAndPaidDays(r, linkAttendanceLop);
                      return (
                        <TableRow key={r.employee.id}>
                          <TableCell className="pl-6">
                            <p className="font-bold text-xs">{r.employee.full_name}</p>
                            <p className="text-[10px] text-muted-foreground">{r.employee.employee_code}</p>
                          </TableCell>
                          <TableCell className="text-center text-xs font-semibold">{rawLop}</TableCell>
                          <TableCell className="text-center">
                            <Input
                              type="number"
                              min={0}
                              max={r.workingDays}
                              value={r.lopReversalDays}
                              onChange={(e) =>
                                onUpdateRow(r.employee.id, {
                                  lopReversalDays: Math.max(0, Number(e.target.value) || 0),
                                  manualPaidDaysOverride: null,
                                })
                              }
                              className="h-8 w-24 mx-auto text-center text-xs font-bold"
                            />
                          </TableCell>
                          <TableCell className="text-center pr-6 text-xs font-bold">
                            {effectiveLop}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}

          {subStep === 5 && (
            <>
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <h3 className="text-base font-bold">Payable Units</h3>
                <div className="relative w-full sm:w-64">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search employee..."
                    className="pl-9 h-9 text-xs"
                  />
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="size-4 shrink-0" />
                Review or override final Payable Days per employee, then click &quot;Save &amp; Finish&quot; to complete Step 1.
              </div>

              <div className="rounded-xl border overflow-hidden">
                <Table>
                  <TableHeader className="bg-slate-50 dark:bg-slate-900">
                    <TableRow>
                      <TableHead className="pl-6">Employee</TableHead>
                      <TableHead className="text-center">Calendar Days</TableHead>
                      <TableHead className="text-center">Final LOP</TableHead>
                      <TableHead className="text-center w-40 pr-6">Payable Days</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRows.map((r) => {
                      const { effectiveLop, paidDays } = computeEffectiveLopAndPaidDays(r, linkAttendanceLop);
                      return (
                        <TableRow key={r.employee.id}>
                          <TableCell className="pl-6">
                            <p className="font-bold text-xs">{r.employee.full_name}</p>
                            <p className="text-[10px] text-muted-foreground">
                              {r.employee.employee_code} • {r.employee.department || "General"}
                            </p>
                          </TableCell>
                          <TableCell className="text-center text-xs">{r.workingDays}</TableCell>
                          <TableCell className="text-center text-xs font-semibold text-rose-600">{effectiveLop}</TableCell>
                          <TableCell className="text-center pr-6">
                            <Input
                              type="number"
                              min={0}
                              max={r.workingDays}
                              value={paidDays}
                              onChange={(e) =>
                                onUpdateRow(r.employee.id, {
                                  manualPaidDaysOverride: Math.max(
                                    0,
                                    Math.min(r.workingDays, Number(e.target.value) || 0)
                                  ),
                                })
                              }
                              className="h-8 w-24 mx-auto text-center text-xs font-bold"
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

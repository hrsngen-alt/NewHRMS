import { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CalendarDays,
  Clock,
  Receipt,
  Check,
  X,
  ArrowUpRight,
  Umbrella,
  Loader2,
} from "lucide-react";
import { calculateLeaveWorkingDays, parseLocalYmd } from "@/lib/leave-utils";

export function QuickLeaveDrawer({
  open,
  onOpenChange,
  myEmployee,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  myEmployee: any;
}) {
  const qc = useQueryClient();
  const [leaveType, setLeaveType] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { data: leaveTypes = [] } = useQuery({
    queryKey: ["leave-types-active"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("leave_types" as any).select("*").order("name");
      if (error) return [];
      return (data as any[]) || [];
    },
  });

  const { data: balances = [] } = useQuery({
    queryKey: ["quick-leave-balances", myEmployee?.id],
    enabled: open && !!myEmployee?.id,
    queryFn: async () => {
      const { data, error } = await (supabase.from("leave_balances" as any) as any)
        .select("*")
        .eq("employee_id", myEmployee.id)
        .eq("year", new Date().getFullYear());
      if (error) return [];
      return (data as any[]) || [];
    },
  });

  const { data: holidays = [] } = useQuery({
    queryKey: ["holidays-all"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("holidays" as any).select("date");
      if (error) return [];
      return (data as any[]) || [];
    },
  });

  const holidaySet = useMemo(() => {
    const s = new Set<string>();
    holidays.forEach((h: any) => {
      if (h?.date) s.add(String(h.date).slice(0, 10));
    });
    return s;
  }, [holidays]);

  const breakdown = useMemo(
    () => calculateLeaveWorkingDays(startDate, endDate, holidaySet),
    [startDate, endDate, holidaySet]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myEmployee?.id) return toast.error("No employee profile linked.");
    if (!leaveType || !startDate || !endDate) return toast.error("Please fill all required fields.");
    if (parseLocalYmd(endDate) < parseLocalYmd(startDate)) {
      return toast.error("End date cannot be earlier than start date.");
    }

    setSubmitting(true);
    try {
      const statusLower = (myEmployee.status || "").toLowerCase();
      if (statusLower === "terminated" || statusLower === "resigned") {
        return toast.error("Exited employees cannot apply for leaves.");
      }

      const { data: overlapping } = await supabase
        .from("leaves")
        .select("id, start_date, end_date, status")
        .eq("employee_id", myEmployee.id)
        .in("status", ["pending", "approved"])
        .lte("start_date", endDate)
        .gte("end_date", startDate);

      if (overlapping && overlapping.length > 0) {
        return toast.error(
          `An overlapping ${overlapping[0].status} leave (${overlapping[0].start_date} to ${overlapping[0].end_date}) already exists.`
        );
      }

      const days = Math.max(1, breakdown.calendarDays);
      const { error } = await supabase.from("leaves").insert({
        employee_id: myEmployee.id,
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        days,
        reason: reason.trim(),
        status: "pending",
        manager_status: "pending",
        hr_status: "pending",
      } as any);

      if (error) throw error;

      toast.success(`Leave requested (${days} day${days !== 1 ? "s" : ""})`);
      setLeaveType("");
      setStartDate("");
      setEndDate("");
      setReason("");
      onOpenChange(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["my-leaves"] }),
        qc.invalidateQueries({ queryKey: ["team-leaves"] }),
        qc.invalidateQueries({ queryKey: ["nav-pending-counts"] }),
        qc.invalidateQueries({ queryKey: ["dashboard-stats"] }),
      ]);
    } catch (err: any) {
      toast.error(err.message || "Failed to request leave");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-[480px] p-0 flex flex-col overflow-hidden">
        <SheetHeader className="px-6 pt-6 pb-4 border-b bg-gradient-to-r from-indigo-50/70 to-white dark:from-indigo-950/30 dark:to-slate-950 shrink-0 text-left">
          <SheetTitle className="flex items-center gap-2 text-lg font-black">
            <Umbrella className="size-5 text-indigo-600" /> Quick Leave Apply
          </SheetTitle>
          <SheetDescription className="text-xs">
            Submit time off without leaving your dashboard.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {balances.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {balances.slice(0, 3).map((b: any) => (
                <div key={b.id} className="rounded-xl border bg-slate-50/80 dark:bg-slate-900 p-2.5 text-center">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground truncate">
                    {b.leave_type_code || "Leave"}
                  </p>
                  <p className="text-base font-black text-indigo-600 dark:text-indigo-400">
                    {Number(b.balance ?? 0)}d
                  </p>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Leave Type
              </Label>
              <Select value={leaveType} onValueChange={setLeaveType}>
                <SelectTrigger>
                  <SelectValue placeholder="Select leave type..." />
                </SelectTrigger>
                <SelectContent>
                  {leaveTypes.length > 0 ? (
                    leaveTypes.map((lt: any) => (
                      <SelectItem key={lt.id} value={lt.code || lt.name}>
                        {lt.name}
                      </SelectItem>
                    ))
                  ) : (
                    <>
                      <SelectItem value="CL">Casual Leave (CL)</SelectItem>
                      <SelectItem value="SL">Sick Leave (SL)</SelectItem>
                      <SelectItem value="PL">Privilege Leave (PL)</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Start Date
                </Label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (!endDate || e.target.value > endDate) setEndDate(e.target.value);
                  }}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  End Date
                </Label>
                <Input
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                />
              </div>
            </div>

            {startDate && endDate && (
              <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900 p-3 flex items-center justify-between text-xs">
                <span className="font-semibold text-indigo-900 dark:text-indigo-200">
                  Duration Summary
                </span>
                <span className="font-black text-indigo-700 dark:text-indigo-300">
                  {breakdown.calendarDays} calendar day{breakdown.calendarDays !== 1 ? "s" : ""} • {breakdown.workingDays} working
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Reason
              </Label>
              <Textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Briefly describe the reason for leave..."
                required
              />
            </div>

            <div className="pt-2 flex items-center justify-between gap-3">
              <Link
                to="/leaves"
                onClick={() => onOpenChange(false)}
                className="text-xs font-bold text-indigo-600 hover:underline inline-flex items-center gap-1"
              >
                Full Leave Portal <ArrowUpRight className="size-3.5" />
              </Link>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5"
              >
                {submitting ? <Loader2 className="size-4 animate-spin mr-1.5" /> : null}
                Submit Leave
              </Button>
            </div>
          </form>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function QuickApprovalsDrawer({
  open,
  onOpenChange,
  initialTab = "leaves",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: "leaves" | "attendance" | "expenses";
}) {
  const { user, role } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"leaves" | "attendance" | "expenses">(initialTab);
  const [actingId, setActingId] = useState<string | null>(null);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const { data, isLoading } = useQuery({
    queryKey: ["quick-approvals-drawer", open],
    enabled: open && (role === "admin" || role === "manager" || role === "hr"),
    queryFn: async () => {
      const [leavesRes, attRes, expRes] = await Promise.all([
        (supabase.from("leaves") as any)
          .select("id, leave_type, start_date, end_date, days, reason, employees(full_name, department)")
          .eq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(20),
        (supabase.from("manual_attendance_requests" as any) as any)
          .select("id, request_date, check_in_time, check_out_time, reason, employees(full_name, department)")
          .ilike("status", "pending")
          .order("created_at", { ascending: false })
          .limit(20),
        (supabase.from("expense_claims" as any) as any)
          .select("id, title, total_amount, amount, status, created_at, employees(full_name, department)")
          .ilike("status", "pending")
          .order("created_at", { ascending: false })
          .limit(20),
      ]);

      return {
        leaves: (leavesRes.data as any[]) || [],
        attendance: (attRes.data as any[]) || [],
        expenses: (expRes.data as any[]) || [],
      };
    },
  });

  const handleLeaveAction = async (id: string, action: "approve" | "reject") => {
    setActingId(id);
    try {
      const updatePayload: any =
        role === "admin"
          ? {
              hr_status: action === "approve" ? "approved" : "rejected",
              status: action === "approve" ? "approved" : "rejected",
              approved_by: user?.id || null,
            }
          : {
              manager_status: action === "approve" ? "approved" : "rejected",
              status: action === "approve" ? "approved" : "rejected",
              approved_by: user?.id || null,
            };
      const { error } = await (supabase.from("leaves") as any).update(updatePayload).eq("id", id);
      if (error) throw error;
      toast.success(`Leave ${action}d`);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["quick-approvals-drawer"] }),
        qc.invalidateQueries({ queryKey: ["nav-pending-counts"] }),
        qc.invalidateQueries({ queryKey: ["team-leaves"] }),
        qc.invalidateQueries({ queryKey: ["dashboard-stats"] }),
      ]);
    } catch (err: any) {
      toast.error(err.message || "Action failed");
    } finally {
      setActingId(null);
    }
  };

  const handleAttAction = async (id: string, action: "approve" | "reject") => {
    setActingId(id);
    try {
      if (action === "approve") {
        const { error } = await (supabase as any).rpc("approve_manual_attendance", {
          request_id: id,
          approver_id: user?.id,
        });
        if (error) throw error;
      } else {
        const { error } = await (supabase.from("manual_attendance_requests" as any) as any)
          .update({ status: "Rejected", updated_at: new Date().toISOString(), approved_by: user?.id })
          .eq("id", id);
        if (error) throw error;
      }
      toast.success(`Attendance request ${action}d`);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["quick-approvals-drawer"] }),
        qc.invalidateQueries({ queryKey: ["nav-pending-counts"] }),
        qc.invalidateQueries({ queryKey: ["manual-attendance-approvals"] }),
        qc.invalidateQueries({ queryKey: ["dashboard-stats"] }),
      ]);
    } catch (err: any) {
      toast.error(err.message || "Action failed");
    } finally {
      setActingId(null);
    }
  };

  const leaves = data?.leaves || [];
  const attendance = data?.attendance || [];
  const expenses = data?.expenses || [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-[540px] p-0 flex flex-col overflow-hidden">
        <SheetHeader className="px-6 pt-6 pb-4 border-b bg-gradient-to-r from-indigo-50/70 to-white dark:from-indigo-950/30 dark:to-slate-950 shrink-0 text-left">
          <SheetTitle className="text-lg font-black">Pending Approvals Review</SheetTitle>
          <SheetDescription className="text-xs">
            Quickly approve or reject team requests without leaving Dashboard.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          <Tabs value={tab} onValueChange={(v) => setTab(v as any)} className="space-y-4">
            <TabsList className="grid grid-cols-3 w-full">
              <TabsTrigger value="leaves" className="text-xs font-bold gap-1.5">
                <CalendarDays className="size-3.5 text-rose-500" />
                Leaves ({leaves.length})
              </TabsTrigger>
              <TabsTrigger value="attendance" className="text-xs font-bold gap-1.5">
                <Clock className="size-3.5 text-amber-500" />
                Punches ({attendance.length})
              </TabsTrigger>
              <TabsTrigger value="expenses" className="text-xs font-bold gap-1.5">
                <Receipt className="size-3.5 text-emerald-500" />
                Expenses ({expenses.length})
              </TabsTrigger>
            </TabsList>

            {isLoading ? (
              <div className="space-y-3 py-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-20 rounded-xl bg-muted/40 animate-pulse" />
                ))}
              </div>
            ) : (
              <>
                <TabsContent value="leaves" className="space-y-3 mt-0">
                  {leaves.length === 0 ? (
                    <div className="py-10 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                      All leave requests are caught up.
                    </div>
                  ) : (
                    leaves.map((l: any) => (
                      <div key={l.id} className="rounded-xl border bg-card p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold">{l.employees?.full_name || "Employee"}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {l.employees?.department || "Team"} • <span className="font-semibold text-indigo-600">{l.leave_type}</span> ({l.days || 1}d)
                            </p>
                          </div>
                          <span className="text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                            {l.start_date} → {l.end_date}
                          </span>
                        </div>
                        {l.reason && <p className="text-xs text-muted-foreground line-clamp-2">{l.reason}</p>}
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={actingId === l.id}
                            onClick={() => handleLeaveAction(l.id, "reject")}
                            className="h-7 text-xs text-rose-600 border-rose-200 hover:bg-rose-50 gap-1"
                          >
                            <X className="size-3" /> Reject
                          </Button>
                          <Button
                            size="sm"
                            disabled={actingId === l.id}
                            onClick={() => handleLeaveAction(l.id, "approve")}
                            className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                          >
                            <Check className="size-3" /> Approve
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </TabsContent>

                <TabsContent value="attendance" className="space-y-3 mt-0">
                  {attendance.length === 0 ? (
                    <div className="py-10 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                      No pending manual attendance requests.
                    </div>
                  ) : (
                    attendance.map((a: any) => (
                      <div key={a.id} className="rounded-xl border bg-card p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold">{a.employees?.full_name || "Employee"}</p>
                            <p className="text-[11px] text-muted-foreground">{a.employees?.department || "Team"}</p>
                          </div>
                          <span className="text-[11px] font-semibold bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 px-2 py-0.5 rounded-md">
                            {a.request_date}
                          </span>
                        </div>
                        {a.reason && <p className="text-xs text-muted-foreground line-clamp-2">{a.reason}</p>}
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={actingId === a.id}
                            onClick={() => handleAttAction(a.id, "reject")}
                            className="h-7 text-xs text-rose-600 border-rose-200 hover:bg-rose-50 gap-1"
                          >
                            <X className="size-3" /> Reject
                          </Button>
                          <Button
                            size="sm"
                            disabled={actingId === a.id}
                            onClick={() => handleAttAction(a.id, "approve")}
                            className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                          >
                            <Check className="size-3" /> Approve
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </TabsContent>

                <TabsContent value="expenses" className="space-y-3 mt-0">
                  {expenses.length === 0 ? (
                    <div className="py-10 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                      No pending expense claims.
                    </div>
                  ) : (
                    expenses.map((ex: any) => (
                      <div key={ex.id} className="rounded-xl border bg-card p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{ex.employees?.full_name || "Employee"}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {ex.title || "Expense Claim"} • ₹{Number(ex.total_amount ?? ex.amount ?? 0).toLocaleString("en-IN")}
                          </p>
                        </div>
                        <Link
                          to="/expenses"
                          onClick={() => onOpenChange(false)}
                          className="text-xs font-bold text-indigo-600 hover:underline shrink-0 inline-flex items-center gap-1"
                        >
                          Open <ArrowUpRight className="size-3.5" />
                        </Link>
                      </div>
                    ))
                  )}
                </TabsContent>
              </>
            )}
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}

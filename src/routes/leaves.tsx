import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useMyEmployee } from "@/hooks/useMyEmployee";
import { Plus, Umbrella, Clock, CheckCircle2, CalendarDays } from "lucide-react";

import { MyLeavesTab } from "@/components/leaves/MyLeavesTab";
import { TeamApprovalsTab } from "@/components/leaves/TeamApprovalsTab";
import { LeaveConfigTab } from "@/components/leaves/LeaveConfigTab";
import { calculateLeaveWorkingDays, parseLocalYmd } from "@/lib/leave-utils";

export const Route = createFileRoute("/leaves")({ component: () => <AppShell><LeavesPage /></AppShell> });

function LeavesPage() {
  const qc = useQueryClient();
  const { user, role } = useAuth();
  const isAdmin = role === "admin";
  const isManager = role === "manager";
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const { myEmployee } = useMyEmployee();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("apply") === "1") {
      setOpen(true);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    const handleApplyLeave = () => setOpen(true);
    window.addEventListener("hrms:apply-leave", handleApplyLeave);
    return () => window.removeEventListener("hrms:apply-leave", handleApplyLeave);
  }, []);

  const { data: holidays = [] } = useQuery({
    queryKey: ["holidays-all"],
    queryFn: async () => {
      const { data, error } = await supabase.from("holidays" as any).select("date");
      if (error) return [];
      return (data as any[]) || [];
    }
  });

  const holidaySet = useMemo(() => {
    const s = new Set<string>();
    holidays.forEach((h: any) => {
      if (h?.date) s.add(String(h.date).slice(0, 10));
    });
    return s;
  }, [holidays]);

  const leaveBreakdown = useMemo(
    () => calculateLeaveWorkingDays(startDate, endDate, holidaySet),
    [startDate, endDate, holidaySet]
  );
  const workingDays = leaveBreakdown.workingDays;

  const { data: allEmployees = [] } = useQuery({
    queryKey: ["all-employees"],
    enabled: role === "admin",
    queryFn: async () => (await supabase.from("employees").select("id, full_name").eq("status", "active").order("full_name")).data || [],
  });

  const { data: myLeaves = [] } = useQuery({
    queryKey: ["my-leaves", myEmployee?.id],
    enabled: !!myEmployee?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("leaves" as any)
        .select("*")
        .eq("employee_id", myEmployee!.id)
        .order("created_at", { ascending: false });
      if (error) return [];
      return (data as any[]) || [];
    },
  });

  const { data: myBalances = [] } = useQuery({
    queryKey: ["my-leave-balances", myEmployee?.id],
    enabled: !!myEmployee?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("leave_balances" as any)
        .select("*, leave_types!inner(name, is_paid)")
        .eq("employee_id", myEmployee!.id)
        .eq("year", new Date().getFullYear());
      if (error) return [];
      return (data as any[]) || [];
    },
  });

  const pendingLeaveCount = useMemo(
    () => myLeaves.filter((l: any) => (l.status || "").toLowerCase() === "pending").length,
    [myLeaves]
  );

  const { data: leaveTypes = [] } = useQuery({
    queryKey: ["leave-types-active"],
    queryFn: async () => {
      const { data, error } = await supabase.from("leave_types" as any).select("*").order("name");
      if (error) {
        if (error.code === '42P01') return [];
        throw error;
      }
      return data || [];
    }
  });

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const fd = new FormData(e.currentTarget);
      const targetEmployeeId = role === "admin" ? String(fd.get("employee_id") || myEmployee?.id) : myEmployee?.id;
      if (!targetEmployeeId || targetEmployeeId === "undefined" || targetEmployeeId === "null") {
        toast.error("No employee profile linked/selected.");
        return;
      }

      const { data: targetEmp } = await supabase.from("employees").select("status").eq("id", targetEmployeeId).maybeSingle();
      if (targetEmp?.status === "Terminated") {
        toast.error("Terminated employees cannot apply for leaves.");
        return;
      }
      if (targetEmp?.status === "Resigned") {
        toast.error("Resigned employees cannot apply for leaves.");
        return;
      }

      const start = String(fd.get("start_date"));
      const end = String(fd.get("end_date"));
      if (parseLocalYmd(end) < parseLocalYmd(start)) {
        toast.error("End date cannot be earlier than start date.");
        return;
      }

      // Check for overlapping non-rejected leave to avoid duplicate requests
      const { data: overlapping } = await supabase
        .from("leaves")
        .select("id, start_date, end_date, status")
        .eq("employee_id", targetEmployeeId)
        .in("status", ["pending", "approved"])
        .lte("start_date", end)
        .gte("end_date", start);

      if (overlapping && overlapping.length > 0) {
        toast.error(`An overlapping ${overlapping[0].status} leave (${overlapping[0].start_date} to ${overlapping[0].end_date}) already exists.`);
        return;
      }

      const breakdown = calculateLeaveWorkingDays(start, end, holidaySet);
      const days = Math.max(1, breakdown.calendarDays);

      const { error } = await supabase.from("leaves").insert({
        employee_id: targetEmployeeId, 
        leave_type: String(fd.get("leave_type")),
        start_date: start, 
        end_date: end, 
        days, 
        reason: String(fd.get("reason") || ""),
        status: "pending",
        manager_status: "pending",
        hr_status: "pending"
      } as any);

      if (error) {
        if (error.code === '42P01') {
          toast.error("Please run the Leave Module SQL script first!");
          return;
        }
        toast.error(error.message);
        return;
      }

      toast.success(`Leave requested (${days} day${days !== 1 ? "s" : ""})`);
      setOpen(false);
      setStartDate("");
      setEndDate("");
      qc.invalidateQueries({ queryKey: ["my-leaves"] });
      qc.invalidateQueries({ queryKey: ["team-leaves"] });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      {/* Style 1: Dark Indigo Hero Command Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 md:p-7 shadow-xl border border-indigo-900/40">
        <div className="absolute -right-24 -top-24 size-72 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-24 size-64 rounded-full bg-sky-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold uppercase tracking-wider text-indigo-200">
              <Umbrella className="size-3.5 text-indigo-300" /> Leave &amp; Time Off
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
              Leave Management
            </h1>
            <p className="text-sm font-medium text-indigo-200/80">
              Track live leave balances, submit requests, and manage team approvals.
            </p>
          </div>

          {myEmployee && (
            <Dialog
              open={open}
              onOpenChange={(next) => {
                setOpen(next);
                if (!next) {
                  setStartDate("");
                  setEndDate("");
                }
              }}
            >
              <DialogTrigger asChild>
                <Button className="shrink-0 h-11 rounded-xl gap-2 font-black px-5 bg-indigo-500 hover:bg-indigo-400 text-white shadow-lg shadow-indigo-500/30 transition-all hover:scale-[1.02] active:scale-[0.98]">
                  <Plus className="size-4" /> Request Leave
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[500px] rounded-2xl">
                <DialogHeader><DialogTitle className="text-xl font-black">Request Time Off</DialogTitle></DialogHeader>
                <form onSubmit={submit} className="space-y-5 mt-4">
                  {role === "admin" && (
                    <div className="space-y-2">
                      <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Apply On Behalf Of</Label>
                      <Select name="employee_id" defaultValue={myEmployee.id}>
                        <SelectTrigger className="bg-muted/30"><SelectValue placeholder="Select Employee" /></SelectTrigger>
                        <SelectContent>
                          {allEmployees.map(emp => (
                            <SelectItem key={emp.id} value={emp.id}>{emp.full_name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Leave Type</Label>
                    <Select name="leave_type" required>
                      <SelectTrigger className="bg-muted/30"><SelectValue placeholder="Select type..." /></SelectTrigger>
                      <SelectContent>
                        {leaveTypes.map((lt: any) => (
                          <SelectItem key={lt.id} value={lt.code}>{lt.name} ({lt.code})</SelectItem>
                        ))}
                        {leaveTypes.length === 0 && (
                          <SelectItem value="CL">Casual Leave (Default)</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="start_date" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Start Date</Label>
                      <Input id="start_date" name="start_date" type="date" required className="bg-muted/30" value={startDate} onChange={e => setStartDate(e.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="end_date" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">End Date</Label>
                      <Input id="end_date" name="end_date" type="date" required className="bg-muted/30" value={endDate} onChange={e => setEndDate(e.target.value)} />
                    </div>
                  </div>

                  {leaveBreakdown.calendarDays > 0 && (
                    <div className="bg-indigo-50 dark:bg-indigo-900/20 p-3 rounded-xl border border-indigo-100 dark:border-indigo-800 flex flex-col gap-1 text-sm font-bold text-indigo-700 dark:text-indigo-400">
                      <div className="flex justify-between items-center">
                        <span>Total Leave Days:</span>
                        <span className="text-lg">
                          {leaveBreakdown.calendarDays} day{leaveBreakdown.calendarDays !== 1 ? 's' : ''}
                        </span>
                      </div>
                      {(leaveBreakdown.excludedSundays > 0 || leaveBreakdown.excludedHolidays > 0) && (
                        <p className="text-[11px] font-medium text-indigo-600/80 dark:text-indigo-300/80">
                          Includes {workingDays} working day{workingDays !== 1 ? "s" : ""}{leaveBreakdown.excludedSundays > 0 ? ` + ${leaveBreakdown.excludedSundays} Sunday${leaveBreakdown.excludedSundays > 1 ? "s" : ""}` : ""}{leaveBreakdown.excludedHolidays > 0 ? ` + ${leaveBreakdown.excludedHolidays} holiday${leaveBreakdown.excludedHolidays > 1 ? "s" : ""}` : ""}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="reason" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Reason for Leave</Label>
                    <Textarea id="reason" name="reason" required placeholder="Briefly describe the reason for your time-off request..." className="bg-muted/30 min-h-[100px]" />
                  </div>

                  <DialogFooter className="pt-4 border-t">
                    <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={isSubmitting}>Cancel</Button>
                    <Button type="submit" disabled={isSubmitting} className="bg-indigo-600 hover:bg-indigo-700">
                      {isSubmitting ? "Submitting..." : "Submit Request"}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          )}
        </div>

        {/* 4 Glass KPI Badges (Live Leave Balances & Requests) */}
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-6 pt-5 border-t border-white/10">
          {myBalances.slice(0, 3).map((b: any) => (
            <div key={b.id} className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-200">
                  {b.leave_types?.name || b.leave_type_code}
                </span>
                <CalendarDays className="size-4 text-indigo-300" />
              </div>
              <p className="text-2xl font-black tracking-tight text-white mt-1.5 tabular-nums">
                {b.balance} <span className="text-xs font-semibold text-indigo-200">left</span>
              </p>
              <p className="text-[11px] font-medium text-indigo-200/75 mt-0.5">
                {b.used} used of {b.total_allocated} allocated
              </p>
            </div>
          ))}
          {myBalances.length === 0 && (
            <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-200">Leave Year</span>
                <CalendarDays className="size-4 text-indigo-300" />
              </div>
              <p className="text-2xl font-black tracking-tight text-white mt-1.5 tabular-nums">{new Date().getFullYear()}</p>
              <p className="text-[11px] font-medium text-indigo-200/75 mt-0.5">No allocations yet</p>
            </div>
          )}
          <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-amber-200">My Requests</span>
              <Clock className="size-4 text-amber-300" />
            </div>
            <p className="text-2xl font-black tracking-tight text-white mt-1.5 tabular-nums">{pendingLeaveCount} <span className="text-xs font-semibold text-indigo-200">pending</span></p>
            <p className="text-[11px] font-medium text-indigo-200/75 mt-0.5">{myLeaves.length} total submitted</p>
          </div>
          {myBalances.length < 2 && (
            <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-200">Approved Leaves</span>
                <CheckCircle2 className="size-4 text-emerald-300" />
              </div>
              <p className="text-2xl font-black tracking-tight text-white mt-1.5 tabular-nums">
                {myLeaves.filter((l: any) => (l.status || "").toLowerCase() === "approved").length}
              </p>
              <p className="text-[11px] font-medium text-indigo-200/75 mt-0.5">Approved this year</p>
            </div>
          )}
        </div>
      </div>

      {/* ── Tabs ── */}
      <Tabs defaultValue="my-leaves" className="w-full space-y-6">
        <TabsList className="bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 rounded-xl h-auto w-full md:w-auto flex flex-wrap md:inline-flex justify-start gap-1">
          <TabsTrigger
            value="my-leaves"
            className="rounded-lg h-9 px-4 md:px-6 text-sm font-bold text-slate-600 dark:text-slate-400 data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm flex-1 md:flex-none transition-all"
          >
            My Leaves
          </TabsTrigger>
          {(isManager || isAdmin) && (
            <TabsTrigger
              value="team-approvals"
              className="rounded-lg h-9 px-4 md:px-6 text-sm font-bold text-slate-600 dark:text-slate-400 data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm flex-1 md:flex-none transition-all"
            >
              Team Approvals
            </TabsTrigger>
          )}
          {isAdmin && (
            <TabsTrigger
              value="admin-config"
              className="rounded-lg h-9 px-4 md:px-6 text-sm font-bold text-slate-600 dark:text-slate-400 data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm flex-1 md:flex-none transition-all"
            >
              Leave Config
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="my-leaves" className="m-0 focus-visible:outline-none">
          <MyLeavesTab employeeId={myEmployee?.id} />
        </TabsContent>

        {(isManager || isAdmin) && (
          <TabsContent value="team-approvals" className="m-0 focus-visible:outline-none">
            <TeamApprovalsTab 
              role={role!} 
              myEmployeeId={myEmployee?.id} 
              myUserId={user?.id}
              myName={myEmployee?.full_name || user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0]} 
            />
          </TabsContent>
        )}

        {isAdmin && (
          <TabsContent value="admin-config" className="m-0 focus-visible:outline-none">
            <LeaveConfigTab />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { normalizeDepartment } from "@/lib/departments";
import {
  Users,
  CheckCircle2,
  Clock,
  CalendarOff,
  AlertCircle,
  MapPin,
  Search,
  BellRing,
  RefreshCw,
  LogOut,
} from "lucide-react";

type RollCallStatus = "checked_in" | "in_field" | "checked_out" | "on_leave" | "not_punched";

interface TeamRollCallCardProps {
  isAdmin: boolean;
  role: string | null;
  myEmployee: any;
  today: string;
}

export function TeamRollCallCard({ isAdmin, role, myEmployee, today }: TeamRollCallCardProps) {
  const [filterStatus, setFilterStatus] = useState<"all" | RollCallStatus>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [remindingId, setRemindingId] = useState<string | null>(null);
  const [remindedIds, setRemindedIds] = useState<Set<string>>(new Set());

  const { data: rollCallData, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["live-team-roll-call", today, isAdmin, role, myEmployee?.id],
    staleTime: 30_000,
    enabled: Boolean(isAdmin || role === "manager" || myEmployee?.id),
    queryFn: async () => {
      const [empRes, attRes, lvRes, dvRes] = await Promise.all([
        supabase
          .from("employees")
          .select("id, user_id, full_name, employee_code, department, designation, reporting_manager, photo_url, status")
          .order("full_name"),
        supabase
          .from("attendance")
          .select("id, employee_id, check_in, check_out, status, metadata")
          .eq("date", today)
          .order("check_in", { ascending: false }),
        supabase
          .from("leaves")
          .select("employee_id, leave_type")
          .eq("status", "approved")
          .lte("start_date", today)
          .gte("end_date", today),
        (supabase as any)
          .from("doctor_visits")
          .select("employee_id, doctor_name, hospital_name, status")
          .eq("visit_date", today)
          .eq("status", "Checked In"),
      ]);

      return {
        employees: (empRes.data || []) as any[],
        attendance: (attRes.data || []) as any[],
        leaves: (lvRes.data || []) as any[],
        activeVisits: (dvRes.data || []) as any[],
      };
    },
  });

  const scopedEmployees = useMemo(() => {
    const all = (rollCallData?.employees || []).filter(
      (e) => (e.status || "").toLowerCase() === "active"
    );
    if (isAdmin) return all;
    if (!myEmployee) return [];

    const mName = myEmployee.full_name?.trim().toLowerCase();
    const mId = myEmployee.id?.trim().toLowerCase();
    const mCode = myEmployee.employee_code?.trim().toLowerCase();
    const mEmail = myEmployee.email?.trim().toLowerCase();

    return all.filter((e) => {
      if (e.id === myEmployee.id) return false;
      const rm = e.reporting_manager ? String(e.reporting_manager).trim().toLowerCase() : "";
      if (!rm) return false;
      return (
        (mName && rm === mName) ||
        (mId && rm === mId) ||
        (mCode && rm === mCode) ||
        (mEmail && rm === mEmail)
      );
    });
  }, [rollCallData?.employees, isAdmin, myEmployee]);

  const isVisible = isAdmin || role === "manager" || scopedEmployees.length > 0;

  const entries = useMemo(() => {
    const attByEmp = new Map<string, any>();
    (rollCallData?.attendance || []).forEach((a) => {
      if (!attByEmp.has(a.employee_id)) attByEmp.set(a.employee_id, a);
    });

    const leaveByEmp = new Map<string, string>();
    (rollCallData?.leaves || []).forEach((l) => {
      if (!leaveByEmp.has(l.employee_id)) leaveByEmp.set(l.employee_id, l.leave_type || "Leave");
    });

    const visitByEmp = new Map<string, any>();
    (rollCallData?.activeVisits || []).forEach((v) => {
      if (!visitByEmp.has(v.employee_id)) visitByEmp.set(v.employee_id, v);
    });

    return scopedEmployees.map((emp) => {
      const att = attByEmp.get(emp.id);
      const leaveType = leaveByEmp.get(emp.id);
      const activeVisit = visitByEmp.get(emp.id);

      let rollStatus: RollCallStatus = "not_punched";
      if (leaveType && !att) {
        rollStatus = "on_leave";
      } else if (att && !att.check_out) {
        rollStatus = activeVisit ? "in_field" : "checked_in";
      } else if (att && att.check_out) {
        rollStatus = "checked_out";
      }

      return {
        emp,
        att,
        leaveType,
        activeVisit,
        rollStatus,
      };
    });
  }, [scopedEmployees, rollCallData]);

  const counts = useMemo(() => {
    const c = {
      all: entries.length,
      checked_in: 0,
      in_field: 0,
      checked_out: 0,
      on_leave: 0,
      not_punched: 0,
    };
    entries.forEach((item) => {
      c[item.rollStatus]++;
    });
    return c;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return entries.filter((item) => {
      if (filterStatus !== "all") {
        if (filterStatus === "checked_in") {
          if (item.rollStatus !== "checked_in" && item.rollStatus !== "in_field") return false;
        } else if (item.rollStatus !== filterStatus) {
          return false;
        }
      }
      if (q) {
        const hay = `${item.emp.full_name || ""} ${item.emp.employee_code || ""} ${item.emp.department || ""} ${item.emp.designation || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, filterStatus, searchTerm]);

  const handleSendReminder = async (emp: any) => {
    if (!emp.user_id) {
      toast.info(`${emp.full_name} does not have an active portal account yet.`);
      return;
    }
    setRemindingId(emp.id);
    try {
      const { error } = await (supabase.from("notifications" as any) as any).insert({
        user_id: emp.user_id,
        title: "Attendance Punch Reminder",
        message: "Hi! Please remember to check in for today's shift in SN Gene HRMS.",
        type: "warning",
      });
      if (error) throw error;
      setRemindedIds((prev) => new Set(prev).add(emp.id));
      toast.success(`Reminder sent to ${emp.full_name}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to send reminder");
    } finally {
      setRemindingId(null);
    }
  };

  if (!isVisible) return null;

  const statusTabs: { key: "all" | RollCallStatus; label: string; count: number; color: string }[] = [
    { key: "all", label: "All Active", count: counts.all, color: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200" },
    { key: "checked_in", label: "Checked In", count: counts.checked_in + counts.in_field, color: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" },
    { key: "in_field", label: "In Field Visit", count: counts.in_field, color: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300" },
    { key: "checked_out", label: "Checked Out", count: counts.checked_out, color: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300" },
    { key: "on_leave", label: "On Leave", count: counts.on_leave, color: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300" },
    { key: "not_punched", label: "Not Punched", count: counts.not_punched, color: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300" },
  ];

  return (
    <div className="rounded-3xl border bg-card p-6 shadow-card space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-bold text-xl tracking-tight flex items-center gap-2.5">
            <Users className="size-5 text-primary" />
            Live Daily Team Roll-Call
          </h3>
          <p className="text-xs text-muted-foreground font-medium mt-1">
            {isAdmin ? "Company-wide real-time check-in status for today" : "Your direct team's real-time attendance & field status today"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter name or dept..."
              className="pl-8 h-9 rounded-xl text-xs"
            />
          </div>
          <Button
            variant="outline"
            size="icon"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-9 w-9 rounded-xl shrink-0"
            title="Refresh live status"
          >
            <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
          </Button>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex items-center gap-2 flex-wrap">
        {statusTabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilterStatus(t.key)}
            className={cn(
              "px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 border transition-all cursor-pointer",
              filterStatus === t.key
                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                : "border-border/70 bg-muted/30 text-foreground hover:bg-muted/60"
            )}
          >
            <span>{t.label}</span>
            <span
              className={cn(
                "px-1.5 py-0.2 rounded-md text-[10px] font-black",
                filterStatus === t.key ? "bg-white/20 text-white" : t.color
              )}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {/* Scrollable Team List */}
      {isLoading ? (
        <div className="py-10 text-center text-xs font-bold text-muted-foreground animate-pulse">
          Loading today's live team status...
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="py-10 text-center text-xs font-medium text-muted-foreground border border-dashed rounded-2xl">
          No employees match this filter for today.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[340px] overflow-y-auto pr-1 custom-scrollbar">
          {filteredEntries.map(({ emp, att, leaveType, activeVisit, rollStatus }) => {
            const initials = (emp.full_name || "EM")
              .split(" ")
              .map((n: string) => n[0])
              .slice(0, 2)
              .join("")
              .toUpperCase();

            return (
              <div
                key={emp.id}
                className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-border/70 bg-muted/20 hover:bg-muted/40 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {emp.photo_url ? (
                    <img src={emp.photo_url} alt={emp.full_name} className="size-10 rounded-xl object-cover shrink-0 border" />
                  ) : (
                    <div className="size-10 rounded-xl bg-primary/10 text-primary font-black text-xs flex items-center justify-center shrink-0">
                      {initials}
                    </div>
                  )}
                  <div className="min-w-0">
                    <Link
                      to="/employee-360"
                      search={{ id: emp.id } as any}
                      className="text-xs font-black text-foreground hover:text-primary hover:underline truncate block"
                    >
                      {emp.full_name}
                    </Link>
                    <p className="text-[10px] text-muted-foreground font-medium truncate">
                      {normalizeDepartment(emp.department) || "General"}
                    </p>
                    <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                      {rollStatus === "in_field" && (
                        <span className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                          <MapPin className="size-2.5" /> Visiting {activeVisit?.doctor_name}
                        </span>
                      )}
                      {rollStatus === "checked_in" && (
                        <span className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <CheckCircle2 className="size-2.5" />
                          In {att?.check_in ? new Date(att.check_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                          {att?.metadata?.punchSource === "QR" ? " (QR)" : ""}
                        </span>
                      )}
                      {rollStatus === "checked_out" && (
                        <span className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                          <LogOut className="size-2.5" />
                          Out {att?.check_out ? new Date(att.check_out).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                        </span>
                      )}
                      {(rollStatus === "on_leave" || Boolean(leaveType)) && (
                        <span className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          <CalendarOff className="size-2.5" /> {leaveType}{att ? " (Punched In)" : ""}
                        </span>
                      )}
                      {rollStatus === "not_punched" && (
                        <span className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                          <AlertCircle className="size-2.5" /> Not Punched
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {rollStatus === "not_punched" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={remindingId === emp.id || remindedIds.has(emp.id)}
                    onClick={() => handleSendReminder(emp)}
                    className="h-7 px-2.5 rounded-lg text-[10px] font-bold gap-1 shrink-0"
                    title="Send punch-in reminder notification"
                  >
                    <BellRing className="size-3" />
                    {remindedIds.has(emp.id) ? "Sent" : "Remind"}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

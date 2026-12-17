import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useEffect, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useMyEmployee } from "@/hooks/useMyEmployee";
import {
  Briefcase, Mail, Phone, CalendarDays, Wallet, Clock,
  User, Award, Activity, FileText, Share2, Printer, Pencil, Plus, Trash2, Check, ChevronsUpDown,
  Laptop, FileCheck, Network, Cpu, TrendingUp, AlertTriangle, ChevronRight, XCircle, CheckCircle2, Sparkles, UserX, MapPin, FileDown
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { InitiateExitDialog } from "@/components/InitiateExitDialog";
import { EmployeeDocumentsVault } from "@/components/EmployeeDocumentsVault";
import { enumerateLeaveDates } from "@/lib/leave-utils";
import { generatePayslipPDF } from "@/lib/payslip";

type Employee360Search = {
  id?: string;
}

export const Route = createFileRoute("/employee-360")({
  validateSearch: (search: Record<string, unknown>): Employee360Search => {
    return {
      id: search.id as string | undefined,
    }
  },
  component: () => <AppShell><Employee360Page /></AppShell>
});

function Employee360Page() {
  const queryClient = useQueryClient();
  const search = Route.useSearch();
  const { role, user } = useAuth();
  const { myEmployee } = useMyEmployee();
  const isAdmin = role === "admin" || role === "manager";
  const [selectedEmpId, setSelectedEmpId] = useState<string>(search.id || "");
  const [isEmpComboboxOpen, setIsEmpComboboxOpen] = useState(false);
  const [isAssetDialogOpen, setIsAssetDialogOpen] = useState(false);
  const [isExitDialogOpen, setIsExitDialogOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [selectedPayslip, setSelectedPayslip] = useState<any | null>(null);

  useEffect(() => {
    if (search.id && search.id !== selectedEmpId) {
      setSelectedEmpId(search.id);
    } else if (!selectedEmpId && myEmployee?.id) {
      setSelectedEmpId(myEmployee.id);
    }
  }, [search.id, myEmployee, selectedEmpId]);

  const handleRefreshInsights = async () => {
    if (!selectedEmpId) return;
    setIsRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["employee-360-leaves", selectedEmpId] }),
        queryClient.invalidateQueries({ queryKey: ["employee-360-attendance", selectedEmpId] }),
        queryClient.invalidateQueries({ queryKey: ["employee-360-performance", selectedEmpId] })
      ]);
      toast.success("AI Insights refreshed successfully!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to refresh insights");
    } finally {
      setIsRefreshing(false);
    }
  };

  const { data: employees = [] } = useQuery({
    queryKey: ["employees-360-list", role, myEmployee?.id, myEmployee?.full_name],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees" as any)
        .select("id, full_name, employee_code, department, designation, reporting_manager, status")
        .order("full_name");
      if (error) throw error;
      let list = (data as any[]) || [];
      if (role === "manager" && myEmployee?.full_name) {
        list = list.filter((e: any) => e.reporting_manager === myEmployee.full_name || e.id === myEmployee.id);
      }
      return list;
    }
  });

  const myEmpId = selectedEmpId; // If not admin, they'd see their own, but let's assume this page is for admin/hr mostly.

  const { data: employee, isLoading } = useQuery({
    queryKey: ["employee-360-details", selectedEmpId],
    enabled: !!selectedEmpId,
    queryFn: async () => {
      const { data, error } = await supabase.from("employees" as any).select("*").eq("id", selectedEmpId).single();
      if (error) throw error;
      return data as any;
    }
  });

  const { data: leaves = [] } = useQuery({
    queryKey: ["employee-360-leaves", selectedEmpId],
    enabled: !!selectedEmpId,
    queryFn: async () => {
      const { data, error } = await supabase.from("leaves" as any).select("*").eq("employee_id", selectedEmpId).order("created_at", { ascending: false });
      if (error) throw error;
      return (data as any[]) || [];
    }
  });

  const { data: attendance = [] } = useQuery({
    queryKey: ["employee-360-attendance", selectedEmpId],
    enabled: !!selectedEmpId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance" as any)
        .select("*")
        .eq("employee_id", selectedEmpId)
        .order("date", { ascending: false })
        .order("check_in", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data as any[]) || [];
    }
  });

  const { data: performance = [] } = useQuery({
    queryKey: ["employee-360-performance", selectedEmpId],
    enabled: !!selectedEmpId,
    queryFn: async () => {
      const { data, error } = await supabase.from("performance_reviews" as any).select("*").eq("employee_id", selectedEmpId).order("created_at", { ascending: false });
      if (error) throw error;
      return (data as any[]) || [];
    }
  });

  const { data: exitDetails } = useQuery({
    queryKey: ["employee-360-exit", selectedEmpId],
    enabled: !!selectedEmpId,
    queryFn: async () => {
      const [termRes, resigRes, accessRes] = await Promise.all([
        supabase
          .from("terminations" as any)
          .select("*")
          .eq("employee_id", selectedEmpId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("resignations" as any)
          .select("*")
          .eq("employee_id", selectedEmpId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("employee_access_logs" as any)
          .select("*")
          .eq("employee_id", selectedEmpId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      return {
        termination: termRes.data as any,
        resignation: resigRes.data as any,
        accessLog: accessRes.data as any,
      };
    },
  });

  const { data: payslips = [] } = useQuery({
    queryKey: ["employee-360-payslips", selectedEmpId],
    enabled: !!selectedEmpId,
    queryFn: async () => {
      const { data, error } = await supabase.from("payslips" as any).select("*, payroll_runs(period_month, period_year)").eq("employee_id", selectedEmpId).order("created_at", { ascending: false }).limit(6);
      if (error) throw error;
      return (data as any[]) || [];
    }
  });

  const { data: documents = [] } = useQuery({
    queryKey: ["employee-360-documents", selectedEmpId],
    enabled: !!selectedEmpId,
    queryFn: async () => {
      const { data, error } = await supabase.from("employee_documents" as any).select("*").eq("employee_id", selectedEmpId);
      if (error) return []; // Might not exist
      return (data as any[]) || [];
    }
  });

  const { data: assets = [], refetch: refetchAssets } = useQuery({
    queryKey: ["employee-360-assets", selectedEmpId],
    enabled: !!selectedEmpId,
    queryFn: async () => {
      const { data, error } = await supabase.from("employee_assets" as any).select("*").eq("employee_id", selectedEmpId);
      if (error) return []; // Might not exist
      return (data as any[]) || [];
    }
  });

  // Calculate quick stats
  const approvedLeaves = leaves.filter((l: any) => l.status === "approved").reduce((acc: number, curr: any) => acc + Number(curr.days || 0), 0);
  const monthlyGross = employee
    ? Number(employee.basic_salary || 0) +
      Number(employee.hra || 0) +
      Number(employee.special_allowance || 0) +
      Number(employee.conveyance || 0) +
      Number(employee.medical || 0) +
      Number(employee.bonus || 0)
    : 0;
  const totalCTC = monthlyGross * 12;
  const companyExpYears = employee?.joining_date
    ? Math.max(0, Math.floor((new Date().getTime() - new Date(employee.joining_date).getTime()) / (1000 * 3600 * 24 * 365.25)))
    : 0;
  const hasKycComplete = Boolean(employee?.pan_number && employee?.aadhaar_number && employee?.bank_account);
  const recentRating = performance.length > 0 ? performance[0].rating : "N/A";

  const getMonthName = (m: number) => {
    const d = new Date();
    d.setMonth(m - 1);
    return d.toLocaleString('default', { month: 'short' });
  };

  const combinedAttendanceLogs = useMemo(() => {
    const punchedDates = new Set<string>(
      attendance.map((a: any) => a.date).filter(Boolean)
    );
    const leaveRows: any[] = [];
    const seenLeaveDates = new Set<string>();

    (leaves || [])
      .filter((l: any) => (l.status || "").toLowerCase() === "approved")
      .forEach((l: any) => {
        const dates = enumerateLeaveDates(l.start_date, l.end_date, { excludeSundays: true });
        dates.forEach((dateStr) => {
          if (punchedDates.has(dateStr) || seenLeaveDates.has(dateStr)) return;
          seenLeaveDates.add(dateStr);
          leaveRows.push({
            id: `leave-${l.id}-${dateStr}`,
            date: dateStr,
            status: "leave",
            leave_type: l.leave_type,
            reason: l.reason,
            isLeaveEntry: true,
          });
        });
      });

    return [...attendance, ...leaveRows].sort((a: any, b: any) => {
      const dateCmp = String(b.date || "").localeCompare(String(a.date || ""));
      if (dateCmp !== 0) return dateCmp;
      return String(b.check_in || "").localeCompare(String(a.check_in || ""));
    });
  }, [attendance, leaves]);

  const renderAttendanceItem = (a: any) => {
    if (a.isLeaveEntry) {
      return (
        <div key={a.id} className="p-3.5 px-6 flex items-start justify-between gap-4 bg-rose-50/30 dark:bg-rose-950/10 hover:bg-rose-50/60 dark:hover:bg-rose-950/20 transition-colors">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-bold text-sm text-foreground">
                {a.date ? new Date(a.date + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "--"}
              </p>
              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800">
                {a.leave_type || "Leave"}
              </span>
            </div>
            <p className="text-xs font-medium text-muted-foreground truncate max-w-md" title={a.reason || ""}>
              Approved Leave{a.reason ? ` • ${a.reason}` : ""}
            </p>
          </div>
          <Badge className="shrink-0 text-[10px] font-black uppercase bg-rose-100 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300">
            LEAVE
          </Badge>
        </div>
      );
    }

    const checkInStr = a.check_in
      ? new Date(a.check_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "--";
    const checkOutStr = a.check_out
      ? new Date(a.check_out).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "Active";
    const sourceLabel = a.metadata?.kiosk
      ? "Kiosk QR"
      : a.metadata?.punchSource === "QR"
        ? "Office QR"
        : a.metadata?.mode === "field"
          ? "Field"
          : a.check_out_type === "Automatic"
            ? "Auto-Out"
            : null;

    return (
      <div key={a.id} className="p-3.5 px-6 flex items-start justify-between gap-4 hover:bg-slate-50/60 dark:hover:bg-slate-900/40 transition-colors">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-bold text-sm text-foreground">
              {a.date ? new Date(a.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "--"}
            </p>
            {sourceLabel && (
              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800">
                {sourceLabel}
              </span>
            )}
          </div>
          <p className="text-xs font-medium text-muted-foreground">
            <span className="text-emerald-600 dark:text-emerald-400 font-bold">In: {checkInStr}</span>
            {" • "}
            <span className={a.check_out ? "font-bold text-foreground" : "font-bold text-amber-600"}>
              Out: {checkOutStr}
            </span>
            {a.hours_worked ? ` (${a.hours_worked} hrs)` : ""}
          </p>
          {a.check_in_address && (
            <p className="text-[10px] text-muted-foreground/80 flex items-center gap-1 truncate max-w-md" title={a.check_in_address}>
              <MapPin className="size-3 shrink-0" /> {a.check_in_address}
            </p>
          )}
        </div>
        <Badge
          className={cn(
            "shrink-0 text-[10px] font-black uppercase",
            a.status === "present"
              ? "bg-green-100 text-green-700 hover:bg-green-100 dark:bg-green-950/60 dark:text-green-300"
              : a.status === "absent"
                ? "bg-rose-100 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300"
                : "bg-amber-100 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300"
          )}
        >
          {(a.status || "present").toUpperCase()}
        </Badge>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      {/* Style 1: Unified Dark Indigo Hero Profile Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 md:p-7 shadow-xl border border-indigo-900/40 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 size-72 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-24 size-64 rounded-full bg-sky-500/10 blur-3xl pointer-events-none" />

        {/* Top Bar: Eyebrow + Search & Action Controls */}
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold uppercase tracking-wider text-indigo-200">
              <Activity className="size-3.5 text-indigo-300" /> Employee 360° Workspace
            </span>
            {employee && (
              <span className={cn(
                "px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border",
                (employee.status || "").toLowerCase() === "terminated"
                  ? "bg-rose-500/25 text-rose-200 border-rose-400/40"
                  : (employee.status || "").toLowerCase() === "resigned"
                    ? "bg-amber-500/25 text-amber-200 border-amber-400/40"
                    : "bg-emerald-500/25 text-emerald-200 border-emerald-400/40"
              )}>
                {employee.status || "Active"}
              </span>
            )}
            {employee && ["terminated", "resigned"].includes((employee.status || "").toLowerCase()) && (
              <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/20 text-rose-200 border border-rose-400/30">
                {(employee as any).login_enabled === false ? "Login Disabled" : "Exit Active"}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            {isAdmin && (
              <Popover open={isEmpComboboxOpen} onOpenChange={setIsEmpComboboxOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={isEmpComboboxOpen}
                    className="w-full sm:w-[270px] h-10 rounded-xl justify-between border-white/20 bg-white/10 hover:bg-white/20 text-white hover:text-white font-semibold"
                  >
                    <span className="truncate">
                      {selectedEmpId
                        ? employees.find((emp: any) => emp.id === selectedEmpId)?.full_name || employee?.full_name || "Search employee..."
                        : "Search employee..."}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-70" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[300px] p-0" side="bottom" align="end" avoidCollisions={true}>
                  <Command>
                    <CommandInput placeholder="Search by name or emp code..." />
                    <CommandList>
                      <CommandEmpty>No employee found.</CommandEmpty>
                      <CommandGroup>
                        {employees.map((emp: any) => (
                          <CommandItem
                            key={emp.id}
                            value={`${emp.full_name} ${emp.employee_code}`}
                            onSelect={() => {
                              setSelectedEmpId(emp.id === selectedEmpId ? "" : emp.id)
                              setIsEmpComboboxOpen(false)
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                selectedEmpId === emp.id ? "opacity-100" : "opacity-0"
                              )}
                            />
                            <span className="truncate">{emp.full_name}</span>
                            <span className="text-muted-foreground text-xs ml-2">({emp.employee_code})</span>
                            {["terminated", "resigned"].includes((emp.status || "").toLowerCase()) && (
                              <span className="ml-auto text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                {emp.status}
                              </span>
                            )}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            )}

            {isAdmin && selectedEmpId && (
              <Button variant="outline" className="h-10 rounded-xl gap-2 font-bold bg-white/10 hover:bg-white/20 text-white border-white/20 hover:text-white" asChild>
                <a href={`/employees?edit=${selectedEmpId}`}>
                  <Pencil className="size-4" /> Edit Profile
                </a>
              </Button>
            )}

            {role === "admin" && employee && !["terminated", "resigned"].includes((employee.status || "").toLowerCase()) && (
              <>
                <Button
                  variant="destructive"
                  className="h-10 rounded-xl gap-2 font-bold bg-rose-600 hover:bg-rose-700"
                  onClick={() => setIsExitDialogOpen(true)}
                >
                  <UserX className="size-4" /> Initiate Exit
                </Button>
                <InitiateExitDialog
                  employee={employee}
                  open={isExitDialogOpen}
                  onOpenChange={setIsExitDialogOpen}
                />
              </>
            )}

            <Button onClick={() => window.print()} variant="outline" size="icon" className="h-10 w-10 rounded-xl shrink-0 bg-white/10 hover:bg-white/20 text-white border-white/20 hover:text-white" title="Print Profile" disabled={!selectedEmpId}>
              <Printer className="size-4" />
            </Button>
            <Button
              onClick={() => {
                if (navigator.share) {
                  navigator.share({
                    title: `Employee 360: ${employee?.full_name || 'Profile'}`,
                    url: window.location.href
                  }).catch(console.error);
                } else {
                  navigator.clipboard.writeText(window.location.href);
                  toast.success("Profile URL copied to clipboard!");
                }
              }}
              variant="default"
              size="icon"
              className="h-10 w-10 rounded-xl shrink-0 bg-indigo-500 hover:bg-indigo-400 text-white"
              title="Share"
              disabled={!selectedEmpId}
            >
              <Share2 className="size-4" />
            </Button>
          </div>
        </div>

        {/* Unified Employee Identity & Contact Section inside Hero */}
        {employee ? (
          <>
            <div className="relative z-10 flex flex-col md:flex-row items-center md:items-start gap-5 mt-6">
              <div className="relative shrink-0">
                {employee.photo_url ? (
                  <img src={employee.photo_url} alt={employee.full_name} className="size-20 md:size-24 rounded-2xl object-cover shadow-xl border-2 border-white/25" />
                ) : (
                  <div className="size-20 md:size-24 rounded-2xl bg-white/10 border-2 border-white/20 flex items-center justify-center text-white font-black text-3xl shadow-xl">
                    {employee.full_name?.charAt(0)}
                  </div>
                )}
                <span
                  className={cn(
                    "absolute -bottom-1 -right-1 size-4 rounded-full border-2 border-slate-900",
                    ["terminated", "resigned"].includes((employee.status || "").toLowerCase()) ? "bg-rose-500" : "bg-emerald-400"
                  )}
                />
              </div>

              <div className="flex-1 text-center md:text-left min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-black tracking-tight text-white truncate">
                  {employee.full_name}
                </h1>
                <p className="text-indigo-200 font-semibold text-sm sm:text-base flex flex-wrap items-center justify-center md:justify-start gap-2 mt-1">
                  <Briefcase className="size-4 text-indigo-300" />
                  <span>{employee.designation || "Team Member"}</span>
                  <span className="text-white/30">•</span>
                  <span className="text-indigo-100">{employee.department || "General"}</span>
                </p>

                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 mt-3 text-xs font-semibold text-indigo-100">
                  <span className="inline-flex items-center gap-1.5 bg-white/10 border border-white/15 px-3 py-1 rounded-full">
                    <User className="size-3.5 text-indigo-300" /> {employee.employee_code}
                  </span>
                  {employee.email && (
                    <a href={`mailto:${employee.email}`} className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-1 rounded-full transition-colors">
                      <Mail className="size-3.5 text-indigo-300" /> {employee.email}
                    </a>
                  )}
                  {employee.phone && (
                    <a href={`tel:${employee.phone}`} className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-1 rounded-full transition-colors">
                      <Phone className="size-3.5 text-indigo-300" /> {employee.phone}
                    </a>
                  )}
                  {employee.joining_date && (
                    <span className="inline-flex items-center gap-1.5 bg-white/10 border border-white/15 px-3 py-1 rounded-full">
                      <CalendarDays className="size-3.5 text-indigo-300" /> Joined {new Date(employee.joining_date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* 4 Frosted-Glass KPI Badges */}
            <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-6 pt-5 border-t border-white/10">
              <button
                type="button"
                onClick={() => setActiveTab("attendance")}
                className="text-left rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-200">Attendance &amp; Tenure</span>
                  <Clock className="size-4 text-indigo-300" />
                </div>
                <p className="text-xl sm:text-2xl font-black text-white mt-1.5 tabular-nums">
                  {combinedAttendanceLogs.length} <span className="text-xs font-semibold text-indigo-200">logs</span>
                </p>
                <p className="text-[11px] text-indigo-200/75 mt-0.5">
                  {companyExpYears} yrs tenure · {employee.total_experience ? `${employee.total_experience} yrs total` : "Tap to view log"}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("compensation")}
                className="text-left rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-200">Monthly Gross / CTC</span>
                  <Wallet className="size-4 text-emerald-300" />
                </div>
                <p className="text-xl sm:text-2xl font-black text-white mt-1.5 tabular-nums">
                  ₹{monthlyGross.toLocaleString("en-IN")}
                </p>
                <p className="text-[11px] text-indigo-200/75 mt-0.5">
                  ₹{(totalCTC / 100000).toFixed(2)}L Annual · {payslips.length} payslips
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("performance")}
                className="text-left rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-amber-200">Leaves &amp; Appraisal</span>
                  <Award className="size-4 text-amber-300" />
                </div>
                <p className="text-xl sm:text-2xl font-black text-white mt-1.5 tabular-nums">
                  {approvedLeaves}d <span className="text-xs font-semibold text-indigo-200">taken</span>
                </p>
                <p className="text-[11px] text-indigo-200/75 mt-0.5">
                  Last rating: {recentRating}{recentRating !== "N/A" ? "/5" : ""}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("documents")}
                className="text-left rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-sky-200">KYC, Assets &amp; Docs</span>
                  <FileCheck className="size-4 text-sky-300" />
                </div>
                <p className="text-xl sm:text-2xl font-black text-white mt-1.5 tabular-nums">
                  {hasKycComplete ? "100% Verified" : "Incomplete"}
                </p>
                <p className="text-[11px] text-indigo-200/75 mt-0.5">
                  {assets.length} assigned asset{assets.length !== 1 ? "s" : ""} · {documents.length} doc{documents.length !== 1 ? "s" : ""}
                </p>
              </button>
            </div>
          </>
        ) : (
          <div className="relative z-10 mt-4">
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">Employee 360° Profile</h1>
            <p className="text-sm text-indigo-200/80 mt-1">Select an employee above to view lifecycle, attendance, compensation, and documents.</p>
          </div>
        )}
      </div>

      {!selectedEmpId ? (
        <div className="bg-slate-50 dark:bg-slate-900/50 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-3xl p-16 text-center">
          <User className="size-16 text-indigo-200 dark:text-indigo-900 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-slate-700 dark:text-slate-300">Select an Employee</h2>
          <p className="text-muted-foreground mt-2 max-w-sm mx-auto">Choose an employee from the dropdown above to view their complete 360° profile, including attendance, performance, and compensation history.</p>
        </div>
      ) : isLoading ? (
        <div className="h-96 flex items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
        </div>
      ) : employee ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* LEFT COLUMN - TABS (Spans 8 cols) */}
          <div className="xl:col-span-8 space-y-6">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <TabsList className="bg-slate-100 dark:bg-slate-900 h-auto p-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 w-full flex flex-wrap justify-start gap-1">
                <TabsTrigger value="overview" className="rounded-xl px-5 py-2 font-bold text-xs sm:text-sm data-[state=active]:bg-white dark:data-[state=active]:bg-slate-800 data-[state=active]:text-indigo-600 dark:data-[state=active]:text-white data-[state=active]:shadow-sm">Overview</TabsTrigger>
                <TabsTrigger value="attendance" className="rounded-xl px-5 py-2 font-bold text-xs sm:text-sm data-[state=active]:bg-white dark:data-[state=active]:bg-slate-800 data-[state=active]:text-indigo-600 dark:data-[state=active]:text-white data-[state=active]:shadow-sm">Attendance &amp; Leaves</TabsTrigger>
                <TabsTrigger value="compensation" className="rounded-xl px-5 py-2 font-bold text-xs sm:text-sm data-[state=active]:bg-white dark:data-[state=active]:bg-slate-800 data-[state=active]:text-indigo-600 dark:data-[state=active]:text-white data-[state=active]:shadow-sm">Compensation &amp; Slips</TabsTrigger>
                <TabsTrigger value="performance" className="rounded-xl px-5 py-2 font-bold text-xs sm:text-sm data-[state=active]:bg-white dark:data-[state=active]:bg-slate-800 data-[state=active]:text-indigo-600 dark:data-[state=active]:text-white data-[state=active]:shadow-sm">Performance</TabsTrigger>
                <TabsTrigger value="documents" className="rounded-xl px-5 py-2 font-bold text-xs sm:text-sm data-[state=active]:bg-white dark:data-[state=active]:bg-slate-800 data-[state=active]:text-indigo-600 dark:data-[state=active]:text-white data-[state=active]:shadow-sm gap-1.5">
                  Documents
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    {documents.length}
                  </span>
                </TabsTrigger>
              </TabsList>

              {/* OVERVIEW TAB */}
              <TabsContent value="overview" className="mt-6 space-y-6">
                {["terminated", "resigned"].includes((employee.status || "").toLowerCase()) && (
                  <Card className="rounded-3xl shadow-sm border-2 border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 overflow-hidden">
                    <CardHeader className="bg-rose-100/60 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900/50 pb-4 flex flex-row items-center justify-between">
                      <CardTitle className="text-lg font-black flex items-center gap-2 text-rose-700 dark:text-rose-300">
                        <UserX className="size-5" /> Employment Exit Details ({employee.status})
                      </CardTitle>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] font-black uppercase",
                          (employee as any).login_enabled === false
                            ? "border-rose-300 bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200"
                            : "border-amber-300 bg-amber-100 text-amber-800"
                        )}
                      >
                        {(employee as any).login_enabled === false ? "Portal Access Disabled" : "Portal Access Active"}
                      </Badge>
                    </CardHeader>
                    <CardContent className="p-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Exit Status</p>
                        <p className="font-bold text-rose-700 dark:text-rose-300 mt-1">{employee.status}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Last Working Date</p>
                        <p className="font-bold text-foreground mt-1">
                          {exitDetails?.termination?.last_working_date
                            ? new Date(exitDetails.termination.last_working_date).toLocaleDateString("en-GB")
                            : exitDetails?.resignation?.last_working_day
                              ? new Date(exitDetails.resignation.last_working_day).toLocaleDateString("en-GB")
                              : exitDetails?.accessLog?.created_at
                                ? new Date(exitDetails.accessLog.created_at).toLocaleDateString("en-GB")
                                : "—"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Exit Type / Reason</p>
                        <p className="font-bold text-foreground mt-1">
                          {exitDetails?.termination?.termination_type || exitDetails?.accessLog?.reason || employee.status}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Recorded On</p>
                        <p className="font-bold text-foreground mt-1">
                          {exitDetails?.termination?.termination_date
                            ? new Date(exitDetails.termination.termination_date).toLocaleDateString("en-GB")
                            : exitDetails?.accessLog?.created_at
                              ? new Date(exitDetails.accessLog.created_at).toLocaleDateString("en-GB")
                              : "—"}
                        </p>
                      </div>
                      <div className="sm:col-span-2 lg:col-span-4 border-t border-rose-200/60 dark:border-rose-900/40 pt-3">
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Exit Remarks / Notes</p>
                        <p className="text-sm font-medium text-foreground mt-1 whitespace-pre-wrap">
                          {exitDetails?.termination?.termination_reason ||
                            exitDetails?.resignation?.reason ||
                            exitDetails?.accessLog?.notes ||
                            "No remarks recorded."}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                )}

                <div className="grid md:grid-cols-2 gap-6">
                  <Card className="rounded-3xl shadow-sm border-2 overflow-hidden">
                    <CardHeader className="bg-slate-50/50 dark:bg-slate-900/50 border-b pb-4">
                      <CardTitle className="text-lg font-black flex items-center gap-2"><User className="size-5 text-indigo-600" /> Personal Info</CardTitle>
                    </CardHeader>
                    <CardContent className="p-6 space-y-4 text-sm">
                      <div className="grid grid-cols-3 gap-2 border-b pb-3">
                        <span className="text-muted-foreground font-semibold">PAN</span>
                        <span className="col-span-2 font-bold text-slate-900 dark:text-white uppercase">{employee.pan_number || "Not Provided"}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 border-b pb-3">
                        <span className="text-muted-foreground font-semibold">Aadhaar</span>
                        <span className="col-span-2 font-bold text-slate-900 dark:text-white">{employee.aadhaar_number || "Not Provided"}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 border-b pb-3">
                        <span className="text-muted-foreground font-semibold">UAN</span>
                        <span className="col-span-2 font-bold text-slate-900 dark:text-white">{employee.uan_number || "Not Provided"}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 border-b pb-3">
                        <span className="text-muted-foreground font-semibold">Bank Name</span>
                        <span className="col-span-2 font-bold text-slate-900 dark:text-white">{employee.bank_name || "Not Provided"}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <span className="text-muted-foreground font-semibold">Account No</span>
                        <span className="col-span-2 font-bold text-slate-900 dark:text-white">{employee.bank_account || "Not Provided"}</span>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="rounded-3xl shadow-sm border-2 overflow-hidden">
                    <CardHeader className="bg-slate-50/50 dark:bg-slate-900/50 border-b pb-4">
                      <CardTitle className="text-lg font-black flex items-center gap-2"><Network className="size-5 text-indigo-600" /> Organization</CardTitle>
                    </CardHeader>
                    <CardContent className="p-6 space-y-6">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Reporting Manager</p>
                        <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border">
                          <div className="size-10 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-black">
                            <User className="size-5" />
                          </div>
                          <div>
                            <p className="font-bold text-sm">
                              {employee.reporting_manager || "Self / Top Level"}
                            </p>
                            <p className="text-xs text-muted-foreground font-medium">Manager</p>
                          </div>
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Direct Reports</p>
                        <div className="space-y-2">
                          {employees.filter((e: any) => e.id !== employee.id && employee.full_name === (e as any).reporting_manager).length > 0 ? (
                            employees.filter((e: any) => e.id !== employee.id && employee.full_name === (e as any).reporting_manager).map((dr: any) => (
                              <div key={dr.id} className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900 p-2 rounded-xl border">
                                <div className="size-8 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center">
                                  <User className="size-4 text-slate-500" />
                                </div>
                                <div>
                                  <p className="font-bold text-xs">{dr.full_name}</p>
                                  <p className="text-[10px] text-muted-foreground">{dr.designation}</p>
                                </div>
                              </div>
                            ))
                          ) : (
                            <p className="text-sm italic text-muted-foreground">No direct reports.</p>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </div>

                <Card className="rounded-3xl shadow-sm border-2 overflow-hidden">
                  <CardHeader className="bg-slate-50/50 dark:bg-slate-900/50 border-b pb-4 flex flex-row items-center justify-between">
                    <CardTitle className="text-lg font-black flex items-center gap-2"><Activity className="size-5 text-indigo-600" /> Activity Timeline</CardTitle>
                  </CardHeader>
                  <CardContent className="p-6">
                    <div className="relative border-l-2 border-slate-100 dark:border-slate-800 ml-3 space-y-6">

                      {/* Synthesize Timeline from data */}
                      <div className="relative pl-6">
                        <div className="absolute -left-[9px] top-1 size-4 bg-white dark:bg-slate-950 border-2 border-indigo-500 rounded-full"></div>
                        <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400 mb-1">{new Date().toLocaleDateString()}</p>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Profile Viewed</p>
                        <p className="text-xs text-muted-foreground mt-1">HR Admin viewed the 360 profile.</p>
                      </div>

                      {performance.length > 0 && (
                        <div className="relative pl-6">
                          <div className="absolute -left-[9px] top-1 size-4 bg-white dark:bg-slate-950 border-2 border-amber-500 rounded-full"></div>
                          <p className="text-xs font-bold text-amber-600 dark:text-amber-400 mb-1">{new Date(performance[0].created_at).toLocaleDateString()}</p>
                          <p className="text-sm font-bold text-slate-900 dark:text-white">Performance Review Completed</p>
                          <p className="text-xs text-muted-foreground mt-1">Received a rating of {performance[0].rating}/5 for period {performance[0].review_period}.</p>
                        </div>
                      )}

                      {leaves.length > 0 && (
                        <div className="relative pl-6">
                          <div className="absolute -left-[9px] top-1 size-4 bg-white dark:bg-slate-950 border-2 border-rose-500 rounded-full"></div>
                          <p className="text-xs font-bold text-rose-600 dark:text-rose-400 mb-1">{new Date(leaves[0].created_at).toLocaleDateString()}</p>
                          <p className="text-sm font-bold text-slate-900 dark:text-white">Leave Request</p>
                          <p className="text-xs text-muted-foreground mt-1">Requested {leaves[0].days} days of {leaves[0].leave_type} leave (Status: {leaves[0].status}).</p>
                        </div>
                      )}

                      <div className="relative pl-6">
                        <div className="absolute -left-[9px] top-1 size-4 bg-white dark:bg-slate-950 border-2 border-green-500 rounded-full"></div>
                        <p className="text-xs font-bold text-green-600 dark:text-green-400 mb-1">{new Date(employee.joining_date || "").toLocaleDateString()}</p>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Joined Company</p>
                        <p className="text-xs text-muted-foreground mt-1">Started as {employee.designation} in {employee.department} department.</p>
                      </div>

                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* COMPENSATION TAB */}
              <TabsContent value="compensation" className="mt-6 space-y-6">
                <Card className="rounded-3xl shadow-sm border-2 overflow-hidden">
                  <CardHeader className="bg-slate-50/50 dark:bg-slate-900/50 border-b pb-4">
                    <CardTitle className="text-lg font-black flex items-center gap-2"><Wallet className="size-5 text-indigo-600" /> Current Salary Structure</CardTitle>
                  </CardHeader>
                  <CardContent className="p-6">
                    <div className="grid md:grid-cols-2 gap-8">
                      <div className="space-y-4">
                        <h4 className="font-bold text-sm uppercase tracking-widest text-muted-foreground border-b pb-2">Earnings (Monthly)</h4>
                        <div className="flex justify-between items-center text-sm"><span className="font-medium text-slate-600 dark:text-slate-400">Basic Salary</span><span className="font-bold text-slate-900 dark:text-white">₹{Number(employee.basic_salary || 0).toLocaleString('en-IN')}</span></div>
                        <div className="flex justify-between items-center text-sm"><span className="font-medium text-slate-600 dark:text-slate-400">HRA</span><span className="font-bold text-slate-900 dark:text-white">₹{Number(employee.hra || 0).toLocaleString('en-IN')}</span></div>
                        <div className="flex justify-between items-center text-sm"><span className="font-medium text-slate-600 dark:text-slate-400">Special Allowance</span><span className="font-bold text-slate-900 dark:text-white">₹{Number(employee.special_allowance || 0).toLocaleString('en-IN')}</span></div>
                        <div className="flex justify-between items-center text-sm"><span className="font-medium text-slate-600 dark:text-slate-400">Conveyance</span><span className="font-bold text-slate-900 dark:text-white">₹{Number(employee.conveyance || 0).toLocaleString('en-IN')}</span></div>
                        <div className="flex justify-between items-center text-sm"><span className="font-medium text-slate-600 dark:text-slate-400">Medical Allowance</span><span className="font-bold text-slate-900 dark:text-white">₹{Number(employee.medical || 0).toLocaleString('en-IN')}</span></div>
                        <div className="flex justify-between items-center text-sm"><span className="font-medium text-slate-600 dark:text-slate-400">Monthly Bonus</span><span className="font-bold text-slate-900 dark:text-white">₹{Number(employee.bonus || 0).toLocaleString('en-IN')}</span></div>
                        <div className="flex justify-between items-center text-sm pt-2 border-t"><span className="font-black text-slate-900 dark:text-white">Total Gross</span><span className="font-black text-indigo-600 dark:text-indigo-400">₹{monthlyGross.toLocaleString('en-IN')}</span></div>
                      </div>
                      <div className="space-y-4">
                        <h4 className="font-bold text-sm uppercase tracking-widest text-muted-foreground border-b pb-2">Deductions (Monthly)</h4>
                        <div className="flex justify-between items-center text-sm"><span className="font-medium text-slate-600 dark:text-slate-400">PF Contribution</span><span className="font-bold text-slate-900 dark:text-white">₹{employee.pf_amount?.toLocaleString('en-IN') || 0}</span></div>
                        <div className="flex justify-between items-center text-sm"><span className="font-medium text-slate-600 dark:text-slate-400">ESIC</span><span className="font-bold text-slate-900 dark:text-white">₹{employee.esic_amount?.toLocaleString('en-IN') || 0}</span></div>
                        <div className="flex justify-between items-center text-sm"><span className="font-medium text-slate-600 dark:text-slate-400">Professional Tax</span><span className="font-bold text-slate-900 dark:text-white">₹200</span></div>
                        <div className="flex justify-between items-center text-sm pt-2 border-t mt-auto"><span className="font-black text-slate-900 dark:text-white">Total Deductions</span><span className="font-black text-rose-600 dark:text-rose-400">₹{((employee.pf_amount || 0) + (employee.esic_amount || 0) + 200).toLocaleString('en-IN')}</span></div>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="rounded-3xl shadow-sm border-2 overflow-hidden">
                  <CardHeader className="bg-slate-50/50 dark:bg-slate-900/50 border-b pb-4">
                    <CardTitle className="text-lg font-black flex items-center gap-2"><FileText className="size-5 text-indigo-600" /> Recent Payslips</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    {payslips.length > 0 ? (
                      <div className="divide-y">
                        {payslips.map((ps: any) => (
                          <div key={ps.id} className="p-4 px-6 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors">
                            <div className="flex items-center gap-4">
                              <div className="size-10 rounded-xl bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                                <Wallet className="size-5" />
                              </div>
                              <div>
                                <p className="font-bold text-sm">{getMonthName(ps.payroll_runs?.period_month)} {ps.payroll_runs?.period_year}</p>
                                <p className="text-xs text-muted-foreground">Net Pay: ₹{ps.net_pay.toLocaleString('en-IN')}</p>
                              </div>
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedPayslip(ps)}
                              className="rounded-xl font-bold gap-2"
                            >
                              View <ChevronRight className="size-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-8 text-center text-muted-foreground text-sm italic">No payslips generated yet.</div>
                    )}
                  </CardContent>
                </Card>

                <Dialog open={!!selectedPayslip} onOpenChange={(open) => !open && setSelectedPayslip(null)}>
                  <DialogContent className="sm:max-w-lg rounded-2xl">
                    <DialogHeader>
                      <DialogTitle className="text-xl font-black flex items-center gap-2">
                        <FileText className="size-5 text-indigo-600" />
                        Payslip — {selectedPayslip?.payroll_runs ? `${getMonthName(selectedPayslip.payroll_runs.period_month)} ${selectedPayslip.payroll_runs.period_year}` : "Details"}
                      </DialogTitle>
                    </DialogHeader>
                    {selectedPayslip && (
                      <div className="space-y-4 text-sm py-2">
                        <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border text-center">
                          <div>
                            <p className="text-[10px] font-bold uppercase text-muted-foreground">Working Days</p>
                            <p className="font-black text-base">{selectedPayslip.working_days ?? 0}</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-bold uppercase text-muted-foreground">Paid Days</p>
                            <p className="font-black text-base text-emerald-600">{selectedPayslip.paid_days ?? 0}</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-bold uppercase text-muted-foreground">Net Pay</p>
                            <p className="font-black text-base text-indigo-600">₹{Number(selectedPayslip.net_pay || 0).toLocaleString("en-IN")}</p>
                          </div>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-4">
                          <div className="space-y-2 p-3.5 rounded-xl border">
                            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground border-b pb-1.5">Earnings</p>
                            <div className="flex justify-between"><span>Basic</span><span className="font-bold">₹{Number(selectedPayslip.basic || 0).toLocaleString("en-IN")}</span></div>
                            <div className="flex justify-between"><span>HRA</span><span className="font-bold">₹{Number(selectedPayslip.hra || 0).toLocaleString("en-IN")}</span></div>
                            <div className="flex justify-between"><span>Conveyance</span><span className="font-bold">₹{Number(selectedPayslip.conveyance || 0).toLocaleString("en-IN")}</span></div>
                            <div className="flex justify-between"><span>Medical</span><span className="font-bold">₹{Number(selectedPayslip.medical || 0).toLocaleString("en-IN")}</span></div>
                            <div className="flex justify-between"><span>Special Allow.</span><span className="font-bold">₹{Number(selectedPayslip.special_allowance || 0).toLocaleString("en-IN")}</span></div>
                            <div className="flex justify-between"><span>Bonus</span><span className="font-bold">₹{Number(selectedPayslip.bonus || 0).toLocaleString("en-IN")}</span></div>
                            <div className="flex justify-between pt-1.5 border-t font-black"><span>Gross Pay</span><span className="text-indigo-600">₹{Number(selectedPayslip.gross || 0).toLocaleString("en-IN")}</span></div>
                          </div>

                          <div className="space-y-2 p-3.5 rounded-xl border">
                            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground border-b pb-1.5">Deductions</p>
                            <div className="flex justify-between"><span>PF</span><span className="font-bold">₹{Number(selectedPayslip.pf || 0).toLocaleString("en-IN")}</span></div>
                            <div className="flex justify-between"><span>ESIC</span><span className="font-bold">₹{Number(selectedPayslip.esic || 0).toLocaleString("en-IN")}</span></div>
                            <div className="flex justify-between"><span>PT</span><span className="font-bold">₹{Number(selectedPayslip.pt || 0).toLocaleString("en-IN")}</span></div>
                            <div className="flex justify-between"><span>TDS</span><span className="font-bold">₹{Number(selectedPayslip.tds || 0).toLocaleString("en-IN")}</span></div>
                            <div className="flex justify-between"><span>Other / LOP</span><span className="font-bold">₹{Number(selectedPayslip.leave_deduction || 0).toLocaleString("en-IN")}</span></div>
                            <div className="flex justify-between pt-1.5 border-t font-black"><span>Total Deductions</span><span className="text-rose-600">₹{Number(selectedPayslip.total_deductions || 0).toLocaleString("en-IN")}</span></div>
                          </div>
                        </div>
                      </div>
                    )}
                    <DialogFooter className="gap-2">
                      <Button variant="outline" onClick={() => setSelectedPayslip(null)}>Close</Button>
                      {selectedPayslip && employee && (
                        <Button
                          onClick={() => {
                            generatePayslipPDF({ ...selectedPayslip, employees: employee } as never);
                            toast.success("Payslip PDF downloaded");
                          }}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-2"
                        >
                          <FileDown className="size-4" /> Download PDF
                        </Button>
                      )}
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </TabsContent>

              {/* ATTENDANCE TAB */}
              <TabsContent value="attendance" className="mt-6 space-y-6">
                <div className="grid md:grid-cols-2 gap-6">
                  <Card className="rounded-3xl shadow-sm border-2 overflow-hidden">
                    <CardHeader className="bg-slate-50/50 dark:bg-slate-900/50 border-b pb-4">
                      <CardTitle className="text-lg font-black flex items-center gap-2"><Clock className="size-5 text-indigo-600" /> Time & Attendance Log (Last {combinedAttendanceLogs.length})</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0 max-h-[420px] overflow-y-auto custom-scrollbar">
                      {combinedAttendanceLogs.length > 0 ? (
                        <div className="divide-y">
                          {combinedAttendanceLogs.map((a: any) => renderAttendanceItem(a))}
                        </div>
                      ) : (
                        <div className="p-8 text-center text-muted-foreground text-sm italic">No attendance records found.</div>
                      )}
                    </CardContent>
                  </Card>

                  <Card className="rounded-3xl shadow-sm border-2 overflow-hidden">
                    <CardHeader className="bg-slate-50/50 dark:bg-slate-900/50 border-b pb-4">
                      <CardTitle className="text-lg font-black flex items-center gap-2"><CalendarDays className="size-5 text-indigo-600" /> Leave History</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0 max-h-[300px] overflow-y-auto custom-scrollbar">
                      {leaves.length > 0 ? (
                        <div className="divide-y">
                          {leaves.map((l: any) => (
                            <div key={l.id} className="p-3 px-6 flex items-center justify-between">
                              <div>
                                <p className="font-bold text-sm capitalize">{l.leave_type} Leave</p>
                                <p className="text-[10px] text-muted-foreground">{l.start_date} to {l.end_date} • {l.days} days</p>
                              </div>
                              <Badge className={
                                l.status === 'approved' ? "bg-green-100 text-green-700 hover:bg-green-100" :
                                  l.status === 'rejected' ? "bg-rose-100 text-rose-700 hover:bg-rose-100" :
                                    "bg-amber-100 text-amber-700 hover:bg-amber-100"
                              }>{l.status.toUpperCase()}</Badge>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-8 text-center text-muted-foreground text-sm italic">No leave records found.</div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              {/* PERFORMANCE TAB */}
              <TabsContent value="performance" className="mt-6 space-y-6">
                <Card className="rounded-3xl shadow-sm border-2 overflow-hidden">
                  <CardHeader className="bg-slate-50/50 dark:bg-slate-900/50 border-b pb-4">
                    <CardTitle className="text-lg font-black flex items-center gap-2"><Award className="size-5 text-indigo-600" /> Appraisal History</CardTitle>
                  </CardHeader>
                  <CardContent className="p-6">
                    {performance.length > 0 ? (
                      <div className="space-y-6">
                        {performance.map((p: any) => (
                          <div key={p.id} className="bg-slate-50 dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800">
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4 mb-4">
                              <div>
                                <h4 className="font-black text-lg text-slate-900 dark:text-white">{p.review_period} Review</h4>
                                <p className="text-xs text-muted-foreground mt-1">Submitted on {new Date(p.created_at).toLocaleDateString()}</p>
                              </div>
                              <div className="flex items-center gap-2 bg-white dark:bg-slate-950 px-4 py-2 rounded-xl border shadow-sm">
                                <span className="font-bold text-xs uppercase tracking-widest text-muted-foreground">Rating</span>
                                <span className="font-black text-xl text-amber-500 flex items-center gap-1">{p.rating}/5 <Award className="size-5" /></span>
                              </div>
                            </div>
                            <div className="space-y-4 text-sm">
                              <div>
                                <p className="font-bold text-xs uppercase tracking-widest text-muted-foreground mb-1">Feedback</p>
                                <p className="text-slate-700 dark:text-slate-300 italic">"{p.feedback}"</p>
                              </div>
                              {p.goals && (
                                <div>
                                  <p className="font-bold text-xs uppercase tracking-widest text-muted-foreground mb-1">Goals Set</p>
                                  <p className="text-slate-700 dark:text-slate-300">{p.goals}</p>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-8 text-center text-muted-foreground text-sm italic border-2 border-dashed rounded-2xl">No performance reviews available for this employee.</div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* DOCUMENTS TAB (Education, KYC, Employment & HR Docs) */}
              <TabsContent value="documents" className="mt-6">
                <EmployeeDocumentsVault
                  employeeId={employee.id}
                  employeeName={employee.full_name}
                  canManage={isAdmin || employee.id === myEmployee?.id}
                />
              </TabsContent>
            </Tabs>
          </div>

          {/* RIGHT COLUMN - INSIGHTS & ASSETS (Spans 4 cols) */}
          <div className="xl:col-span-4 space-y-6">

            {/* AI Insights Panel */}
            <Card className="rounded-3xl shadow-sm border-2 overflow-hidden border-indigo-100 dark:border-indigo-900/30 bg-gradient-to-b from-indigo-50/50 to-white dark:from-indigo-950/20 dark:to-slate-950">
              <CardHeader className="border-b border-indigo-100/50 dark:border-indigo-900/50 pb-4">
                <CardTitle className="text-lg font-black flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
                  <Cpu className="size-5" /> AI Insights Panel
                </CardTitle>
                <CardDescription className="text-[10px] font-bold uppercase tracking-widest text-indigo-600/60 dark:text-indigo-400/60">Generated Summary</CardDescription>
              </CardHeader>
              <CardContent className="p-6 space-y-4">
                <div className="space-y-3">
                  {performance.length > 0 ? (
                    <div className="flex gap-3">
                      <TrendingUp className="size-5 text-green-500 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Performance Overview</p>
                        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                          Latest review rating is {performance[0].rating}/5. {performance[0].rating >= 4 ? "Strong candidate showing excellent progress." : "Consistent performance recorded."}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-3">
                      <AlertTriangle className="size-5 text-amber-500 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">No Performance Data</p>
                        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">Employee has not received any performance reviews yet. Schedule a review to track progress.</p>
                      </div>
                    </div>
                  )}

                  <div className="flex gap-3">
                    <CheckCircle2 className="size-5 text-blue-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">Leave Utilization</p>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        Employee has taken {approvedLeaves} days of approved leave. Attendance tracking is {attendance.length > 0 ? "active" : "inactive or pending"}.
                      </p>
                    </div>
                  </div>
                </div>
                <Button
                  onClick={handleRefreshInsights}
                  disabled={isRefreshing}
                  className="w-full mt-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 gap-2 font-bold shadow-lg shadow-indigo-200 dark:shadow-none"
                >
                  <Sparkles className={cn("size-4", isRefreshing && "animate-spin")} />
                  {isRefreshing ? "Refreshing..." : "Refresh Insights"}
                </Button>
              </CardContent>
            </Card>

            {/* Assets */}
            <Card className="rounded-3xl shadow-sm border-2 overflow-hidden">
              <CardHeader className="bg-slate-50/50 dark:bg-slate-900/50 border-b pb-4 flex flex-row items-center justify-between">
                <CardTitle className="text-lg font-black flex items-center gap-2"><Laptop className="size-5 text-indigo-600" /> Assigned Assets</CardTitle>
                {isAdmin && selectedEmpId && (
                  <Dialog open={isAssetDialogOpen} onOpenChange={setIsAssetDialogOpen}>
                    <DialogTrigger asChild>
                      <Button size="sm" variant="outline" className="h-8 gap-1 rounded-lg">
                        <Plus className="size-3" /> Assign
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Assign Asset</DialogTitle>
                      </DialogHeader>
                      <form onSubmit={async (e) => {
                        e.preventDefault();
                        const fd = new FormData(e.currentTarget);
                        const obj = {
                          employee_id: selectedEmpId,
                          asset_name: fd.get("asset_name"),
                          asset_id: fd.get("asset_id"),
                          asset_type: fd.get("asset_type")
                        };
                        const { error } = await supabase.from("employee_assets" as any).insert(obj);
                        if (error) {
                          toast.error(error.message);
                        } else {
                          toast.success("Asset assigned successfully");
                          refetchAssets();
                          setIsAssetDialogOpen(false);
                        }
                      }} className="space-y-4 pt-4">
                        <div>
                          <Label>Asset Name</Label>
                          <Input name="asset_name" placeholder="e.g. MacBook Pro 16" required />
                        </div>
                        <div>
                          <Label>Asset ID / Serial No</Label>
                          <Input name="asset_id" placeholder="e.g. ASST-001" />
                        </div>
                        <div>
                          <Label>Asset Type</Label>
                          <Select name="asset_type" defaultValue="Laptop">
                            <SelectTrigger>
                              <SelectValue placeholder="Select type" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Laptop">Laptop</SelectItem>
                              <SelectItem value="Monitor">Monitor</SelectItem>
                              <SelectItem value="Mobile">Mobile Device</SelectItem>
                              <SelectItem value="Access Card">Access Card</SelectItem>
                              <SelectItem value="Other">Other</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <DialogFooter>
                          <Button type="submit" className="w-full">Assign Asset</Button>
                        </DialogFooter>
                      </form>
                    </DialogContent>
                  </Dialog>
                )}
              </CardHeader>
              <CardContent className="p-0">
                {assets.length > 0 ? (
                  <div className="divide-y">
                    {assets.map((asset: any) => (
                      <div key={asset.id} className="p-4 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-900/50">
                        <div className="flex items-center gap-3">
                          <div className="size-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                            <Laptop className="size-5 text-slate-500" />
                          </div>
                          <div>
                            <p className="font-bold text-sm text-slate-900 dark:text-white">{asset.asset_name}</p>
                            <p className="text-[10px] text-muted-foreground">{asset.asset_type} • ID: {asset.asset_id || 'N/A'}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {isAdmin ? (
                            <Select
                              defaultValue={asset.status}
                              onValueChange={async (val) => {
                                const { error } = await supabase.from("employee_assets" as any).update({ status: val }).eq("id", asset.id);
                                if (error) toast.error(error.message);
                                else { toast.success("Status updated"); refetchAssets(); }
                              }}
                            >
                              <SelectTrigger className="h-7 text-xs border-indigo-100 bg-indigo-50 text-indigo-700 w-28">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="assigned">Assigned</SelectItem>
                                <SelectItem value="returned">Returned</SelectItem>
                                <SelectItem value="lost">Lost</SelectItem>
                                <SelectItem value="damaged">Damaged</SelectItem>
                              </SelectContent>
                            </Select>
                          ) : (
                            <Badge variant="outline" className="bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30">
                              {asset.status}
                            </Badge>
                          )}

                          {isAdmin && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50"
                              onClick={async () => {
                                if (!confirm("Remove this asset from the employee?")) return;
                                const { error } = await supabase.from("employee_assets" as any).delete().eq("id", asset.id);
                                if (error) toast.error(error.message);
                                else { toast.success("Asset removed"); refetchAssets(); }
                              }}
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 text-center">
                    <Laptop className="size-8 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
                    <p className="text-sm font-bold">No Assets Assigned</p>
                    <p className="text-xs text-muted-foreground mt-1">There are currently no assets assigned to this employee.</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Documents */}
            <Card className="rounded-3xl shadow-sm border-2 overflow-hidden">
              <CardHeader className="bg-slate-50/50 dark:bg-slate-900/50 border-b pb-4 flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-lg font-black flex items-center gap-2"><FileText className="size-5 text-indigo-600" /> Documents</CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setActiveTab("documents")}
                  className="text-xs font-bold text-indigo-600 hover:bg-indigo-50 rounded-xl gap-1"
                >
                  Upload / Manage <ChevronRight className="size-3.5" />
                </Button>
              </CardHeader>
              <CardContent className="p-0 max-h-[300px] overflow-y-auto">
                {documents && documents.length > 0 ? (
                  <div className="divide-y">
                    {documents.map((doc: any) => (
                      <div key={doc.id} className="p-4 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <FileText className="size-5 text-slate-400" />
                          <p className="font-bold text-sm truncate max-w-[150px]" title={doc.document_name || "Document"}>{doc.document_name || "Document"}</p>
                        </div>
                        <Button variant="ghost" size="sm" className="rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50" asChild>
                          <a href={doc.document_url} target="_blank" rel="noreferrer">View</a>
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 text-center text-muted-foreground text-sm italic">No documents uploaded.</div>
                )}
              </CardContent>
            </Card>

          </div>
        </div>
      ) : null}
    </div>
  );
}

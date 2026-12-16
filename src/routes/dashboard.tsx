import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useMyEmployee } from "@/hooks/useMyEmployee";
import { Users, Clock, CalendarDays, Wallet, Play, Square, ArrowRight, Activity, TrendingUp, TrendingDown, MapPin, Award, Loader2, Plane, ShieldCheck, FileText, Download, LogOut, UserX, Scan, Zap, Megaphone, CheckSquare, Receipt, UserCog, Stethoscope, X } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, AreaChart, Area, CartesianGrid, Cell } from "recharts";
import { Button } from "@/components/ui/button";
import { useState, useEffect, Suspense, lazy, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Html5QrcodeScanner } from "html5-qrcode";
import { toast } from "sonner";
import { cn, fetchAddress, getDeviceInfo, calculateDistance } from "../lib/utils";
import Webcam from "react-webcam";
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { normalizeDepartment } from "@/lib/departments";
import { TeamRollCallCard } from "@/components/TeamRollCallCard";
import { DashboardCelebrations } from "@/components/DashboardCelebrations";
import { QuickLeaveDrawer, QuickApprovalsDrawer } from "@/components/DashboardQuickDrawers";
import { formatLocalYmd } from "@/lib/leave-utils";

export const Route = createFileRoute("/dashboard")({ component: () => <AppShell><Dashboard /></AppShell> });

function QuickActions({
  isAdmin,
  onOpenQuickLeave,
}: {
  isAdmin: boolean;
  onOpenQuickLeave?: () => void;
}) {
  const shortcuts = isAdmin
    ? [
        { to: "/payroll" as const, label: "Run Payroll", icon: Wallet, bg: "bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/40", iconBg: "bg-white dark:bg-indigo-900" },
        { to: "/monthly-attendance" as const, label: "Team Attendance", icon: Clock, bg: "bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/40", iconBg: "bg-white dark:bg-emerald-900" },
        { to: "/reports-doctor-visits" as const, label: "Doctor Visits", icon: Stethoscope, bg: "bg-sky-50 dark:bg-sky-900/20 text-sky-700 dark:text-sky-400 hover:bg-sky-100 dark:hover:bg-sky-900/40", iconBg: "bg-white dark:bg-sky-900" },
        { to: "/employee-360" as const, label: "Employee 360", icon: UserCog, bg: "bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/40", iconBg: "bg-white dark:bg-amber-900" },
      ]
    : [
        { to: "/leaves" as const, label: "Request Leave", icon: CalendarDays, bg: "bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40", iconBg: "bg-white dark:bg-rose-900", action: onOpenQuickLeave },
        { to: "/payslips" as const, label: "My Payslips", icon: FileText, bg: "bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/40", iconBg: "bg-white dark:bg-indigo-900" },
        { to: "/expenses" as const, label: "Expense Claim", icon: Receipt, bg: "bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/40", iconBg: "bg-white dark:bg-emerald-900" },
        { to: "/doctor-visits" as const, label: "Doctor Visit", icon: Stethoscope, bg: "bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/40", iconBg: "bg-white dark:bg-amber-900" },
      ];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border shadow-sm h-full flex flex-col justify-between">
      <div className="flex items-center gap-2 mb-3">
        <Zap className="size-4 text-amber-500" />
        <h3 className="font-bold text-sm uppercase tracking-wider text-muted-foreground">Quick Actions</h3>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 flex-1">
        {shortcuts.map((s: any) => {
          const Icon = s.icon;
          if (s.action) {
            return (
              <button
                key={s.to}
                type="button"
                onClick={s.action}
                className={cn("flex items-center gap-3 p-3 rounded-2xl transition-colors text-left", s.bg)}
              >
                <div className={cn("size-9 shadow-sm rounded-xl flex items-center justify-center shrink-0", s.iconBg)}>
                  <Icon className="size-4" />
                </div>
                <span className="font-bold text-xs">{s.label}</span>
              </button>
            );
          }
          return (
            <Link key={s.to} to={s.to} className={cn("flex items-center gap-3 p-3 rounded-2xl transition-colors", s.bg)}>
              <div className={cn("size-9 shadow-sm rounded-xl flex items-center justify-center shrink-0", s.iconBg)}>
                <Icon className="size-4" />
              </div>
              <span className="font-bold text-xs">{s.label}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, trend, trendValue, colorClass }: any) {
  return (
    <div className="relative overflow-hidden rounded-2xl border bg-card p-6 shadow-card transition-all hover:shadow-elegant group">
      <div className={cn("absolute -right-4 -top-4 size-24 rounded-full opacity-10 transition-transform group-hover:scale-110", colorClass)} />
      <div className="flex items-start justify-between">
        <div className={cn("inline-flex size-12 items-center justify-center rounded-xl", colorClass, "bg-opacity-10")}>
          <Icon className={cn("size-6", colorClass.replace('bg-', 'text-'))} />
        </div>
        {trend && (
          <div className={cn("flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider", trend === 'up' ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700")}>
            {trend === 'up' ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
            {trendValue}
          </div>
        )}
      </div>
      <div className="mt-4">
        <p className="text-sm font-medium text-muted-foreground uppercase tracking-tight">{label}</p>
        <p className="mt-1 font-display text-3xl font-bold tracking-tight text-foreground">{value}</p>
      </div>
    </div>
  );
}

function OfficeMap({ locations }: { locations: any[] }) {
  const [mounted, setMounted] = useState(false);
  const [instanceKey, setInstanceKey] = useState(0);

  useEffect(() => {
    // Small delay to ensure previous instances are cleaned up by React
    const timer = setTimeout(() => {
      setMounted(true);
      setInstanceKey(Date.now());
    }, 100);

    // Fix leaflet marker icon issue
    import('leaflet').then(L => {
      // @ts-ignore
      delete L.Icon.Default.prototype._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon-2x.png',
        iconUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon.png',
        shadowUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-shadow.png',
      });
    });

    return () => {
      clearTimeout(timer);
      setMounted(false);
    };
  }, []);

  if (!mounted) return (
    <div className="h-full w-full bg-slate-50 flex items-center justify-center animate-pulse rounded-xl">
      <Loader2 className="size-6 text-primary animate-spin" />
    </div>
  );

  const center: [number, number] = [22.3094, 72.1362];

  return (
    <div className="h-full w-full rounded-xl overflow-hidden border relative z-0">
      {!locations.length ? (
        <div className="h-full w-full bg-slate-50 flex flex-col items-center justify-center gap-2 p-4 text-center">
          <MapPin className="size-8 text-muted-foreground/30" />
          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">No branch locations found</p>
        </div>
      ) : (
        <MapContainer
          key={`office-map-${instanceKey}`}
          center={center}
          zoom={7}
          style={{ height: '100%', width: '100%' }}
          scrollWheelZoom={false}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {locations.map((loc) => (
            <Marker key={loc.id} position={[loc.lat, loc.lng]}>
              <Popup className="rounded-xl overflow-hidden">
                <div className="p-1">
                  <p className="font-black text-xs text-primary uppercase tracking-wider">{loc.name}</p>
                  <p className="text-[10px] font-bold text-muted-foreground mt-1">{loc.address}</p>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      )}
    </div>
  );
}

function LiveActivity({ isAdmin, today }: { isAdmin: boolean; today: string }) {
  const qc = useQueryClient();
  const [activities, setActivities] = useState<any[]>([]);

  useEffect(() => {
    // Initial fetch of recent activity
    const fetchRecent = async () => {
      const { data } = await supabase
        .from("attendance")
        .select("*, employees(full_name)")
        .eq("date", today)
        .order("check_in", { ascending: false })
        .limit(5);
      if (data) setActivities(data);
    };
    fetchRecent();

    // Subscribe to realtime changes
    const channel = supabase
      .channel('attendance_live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'attendance' }, async (payload) => {
        const { data: newRecord } = await supabase
          .from("attendance")
          .select("*, employees(full_name)")
          .eq("id", payload.new.id)
          .single();

        if (newRecord) {
          setActivities(prev => [newRecord, ...prev.slice(0, 4)]);
          qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
        }
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [today, qc]);

  if (!isAdmin) return null;

  return (
    <div className="rounded-2xl border bg-card p-6 shadow-card">
      <div className="flex items-center justify-between mb-6">
        <h3 className="font-bold text-lg tracking-tight flex items-center gap-2">
          <div className="size-2 rounded-full bg-green-500 animate-pulse" /> Live SN Gene
        </h3>
        <span className="text-[8px] font-black uppercase text-muted-foreground tracking-widest">Real-time Activity</span>
      </div>
      <div className="space-y-4">
        {activities.length === 0 ? (
          <p className="text-xs text-muted-foreground font-medium italic">Waiting for check-ins...</p>
        ) : (
          activities.map((act) => (
            <div key={act.id} className="flex items-center gap-3 animate-in slide-in-from-right-4 duration-500">
              <div className="size-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary font-black text-xs">
                {act.employees?.full_name?.charAt(0)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-bold truncate">
                  <span className="text-primary">{act.employees?.full_name || 'System User'}</span> checked in
                </p>
                <p className="text-[9px] text-muted-foreground font-medium">
                  {act.check_in ? new Date(act.check_in).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}
                </p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function Dashboard() {
  const qc = useQueryClient();
  const { user, role } = useAuth();
  const isAdmin = role === "admin";
  const today = new Date().toLocaleDateString('en-CA');
  const { myEmployee, isLoading: empLoading } = useMyEmployee();

  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isIOSDevice, setIsIOSDevice] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isPunching, setIsPunching] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isSelfieModalOpen, setIsSelfieModalOpen] = useState(false);
  const [selfieSrc, setSelfieSrc] = useState<string | null>(null);
  const [isPunchingWithSelfie, setIsPunchingWithSelfie] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<"overview" | "rollcall" | "celebrations" | "analytics">("overview");
  const [quickLeaveOpen, setQuickLeaveOpen] = useState(false);
  const [approvalsDrawer, setApprovalsDrawer] = useState<{ open: boolean; tab: "leaves" | "attendance" | "expenses" }>({ open: false, tab: "leaves" });
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  const webcamRef = useRef<Webcam>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("scan") === "1") {
      setIsScannerOpen(true);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    const handleOpenQr = () => setIsScannerOpen(true);
    window.addEventListener("hrms:open-qr-scanner", handleOpenQr);
    return () => window.removeEventListener("hrms:open-qr-scanner", handleOpenQr);
  }, []);

  useEffect(() => {
    if (isScannerOpen) {
      setTimeout(() => {
        scannerRef.current = new Html5QrcodeScanner(
          "dashboard-qr-reader",
          { fps: 10, qrbox: { width: 250, height: 250 }, rememberLastUsedCamera: true },
          false
        );
        scannerRef.current.render(onScanSuccess, onScanFailure);
      }, 100);
    } else {
      scannerRef.current?.clear().catch(console.error);
    }
    return () => { scannerRef.current?.clear().catch(console.error); };
  }, [isScannerOpen]);

  async function onScanSuccess(decodedText: string) {
    if (decodedText === "SNGENE_OFFICE_ENTRANCE") {
      setIsScannerOpen(false);
      await punch(isCheckedIn ? "out" : "in", "QR");
    } else if (decodedText.startsWith("SNGENE_ID:")) {
      toast.error("This is an employee ID QR code. Please scan the Office Entrance QR code.");
    } else {
      toast.error("Invalid QR Code.");
    }
  }

  function onScanFailure(error: any) { }

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone;
    setIsStandalone(!!standalone);

    const checkIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
    setIsIOSDevice(checkIOS);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallPWA = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        toast.success("Thank you for installing SN Gene HR!");
        setDeferredPrompt(null);
      }
    } else if (isIOSDevice) {
      toast.info(
        "To install: Tap the Share button at the bottom of Safari, then select 'Add to Home Screen'.",
        { duration: 6000 }
      );
    } else {
      toast.info(
        "To install SN Gene HR, look for the 'Install' icon in your browser's address bar (top right in Chrome) or select 'Add to Home screen' from your browser menu.",
        { duration: 8000 }
      );
    }
  };

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good Morning";
    if (hour < 18) return "Good Afternoon";
    return "Good Evening";
  };

  const isMarketing = myEmployee?.department?.toLowerCase() === "marketing";

  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats", user?.id, today, myEmployee?.id],
    staleTime: 1000 * 30,
    queryFn: async () => {
      const weekDates: { ymd: string; day: string }[] = [];
      const base = new Date();
      for (let i = 6; i >= 0; i--) {
        const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i);
        weekDates.push({
          ymd: formatLocalYmd(d),
          day: d.toLocaleDateString("en-US", { weekday: "short" }),
        });
      }
      const weekStartStr = weekDates[0].ymd;

      const [emp, attWeekRes, lv, pay, onLeaveRes, manAttRes, expRes, resigRes, holRes, annRes] = await Promise.all([
        supabase.from("employees").select("*"),
        supabase.from("attendance").select("employee_id, date, status").gte("date", weekStartStr).lte("date", today),
        supabase.from("leaves").select("id").eq("status", "pending"),
        supabase.from("payslips").select("net_pay"),
        supabase.from("leaves").select("employee_id").eq("status", "approved").lte("start_date", today).gte("end_date", today),
        supabase.from("manual_attendance_requests" as any).select("id").ilike("status", "pending"),
        supabase.from("expense_claims" as any).select("id").ilike("status", "pending"),
        supabase.from("resignations" as any).select("id").eq("status", "pending"),
        supabase.from("holidays" as any).select("*").gte("date", today).order("date", { ascending: true }).limit(4),
        supabase.from("announcements" as any).select("id, title, content, category, priority, created_at").order("created_at", { ascending: false }).limit(3),
      ]);
      // Locations table is optional — don't block on it
      const { data: locData } = await supabase.from("company_locations" as any).select("*");
      const loc = { data: locData || [] };

      const allEmps = emp.data ?? [];
      const activeCount = allEmps.filter(e => e.status?.toLowerCase() === 'active').length;
      const resignedCount = allEmps.filter(e => e.status?.toLowerCase() === 'resigned').length;
      const terminatedCount = allEmps.filter(e => e.status?.toLowerCase() === 'terminated').length;

      const weekRows = (attWeekRes.data ?? []) as any[];
      const todayAttRows = weekRows.filter((a) => a.date === today);
      const presentTodayIds = new Set(todayAttRows.map((a) => a.employee_id));
      const onLeaveTodayCount = new Set(
        (onLeaveRes.data || [])
          .filter((l: any) => !presentTodayIds.has(l.employee_id))
          .map((l: any) => l.employee_id)
      ).size;

      const deptMap: Record<string, number> = {};
      allEmps.forEach((e) => { const d = e.department || "Unassigned"; deptMap[d] = (deptMap[d] ?? 0) + 1; });
      const deptData = Object.entries(deptMap).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);

      const totalNet = (pay.data ?? []).reduce((s, p) => s + Number(p.net_pay), 0);
      const uniquePresent = new Set(todayAttRows.filter(a => a.status === "present").map(a => a.employee_id)).size;

      const denom = Math.max(1, activeCount);
      const attTrend = weekDates.map(({ ymd, day }) => {
        const presentOnDay = new Set(
          weekRows.filter((r) => r.date === ymd && (r.status || "").toLowerCase() === "present").map((r) => r.employee_id)
        ).size;
        return {
          day,
          value: Math.min(100, Math.round((presentOnDay / denom) * 100)),
        };
      });

      const monthStartStr = `${today.slice(0, 7)}-01`;
      const [myMonthAttRes, myBalRes, myPendingLvRes] =
        !isAdmin && myEmployee?.id
          ? await Promise.all([
              supabase
                .from("attendance")
                .select("date, status, hours_worked")
                .eq("employee_id", myEmployee.id)
                .gte("date", monthStartStr)
                .lte("date", today),
              (supabase.from("leave_balances" as any) as any)
                .select("balance")
                .eq("employee_id", myEmployee.id)
                .eq("year", new Date().getFullYear()),
              supabase
                .from("leaves")
                .select("id")
                .eq("employee_id", myEmployee.id)
                .eq("status", "pending"),
            ])
          : [{ data: [] }, { data: [] }, { data: [] }];

      const myMonthRows = (myMonthAttRes.data ?? []) as any[];
      const myMonthPresentDays = new Set(
        myMonthRows
          .filter((r) => (r.status || "").toLowerCase() === "present")
          .map((r) => r.date)
      ).size;
      const myMonthHours = myMonthRows
        .reduce((s, r) => s + Number(r.hours_worked || 0), 0)
        .toFixed(1);
      const myLeaveBalance = ((myBalRes.data ?? []) as any[]).reduce(
        (s, b) => s + Number(b.balance || 0),
        0
      );
      const myPendingLeaves = (myPendingLvRes.data ?? []).length;

      const pendingLeaves = lv.data?.length ?? 0;
      const pendingManualAtt = (manAttRes.data as any[])?.length ?? 0;
      const pendingExpenses = (expRes.data as any[])?.length ?? 0;
      const pendingResignations = (resigRes.data as any[])?.length ?? 0;

      return {
        totalEmployees: allEmps.length,
        activeCount,
        resignedCount,
        terminatedCount,
        onLeaveTodayCount,
        presentToday: uniquePresent,
        pendingLeaves,
        pendingManualAtt,
        pendingExpenses,
        pendingResignations,
        upcomingHolidays: (holRes.data as any[]) || [],
        announcements: (annRes.data as any[]) || [],
        totalPayroll: totalNet,
        myMonthPresentDays,
        myMonthHours,
        myLeaveBalance,
        myPendingLeaves,
        deptData,
        attTrend,
        locations: (loc as any).data || [],
        locationCount: (loc as any).data?.length ?? 0,
        employees: allEmps,
        recentHires: allEmps.slice(0, 3)
      };
    },
    enabled: !!user,
  });

  const { data: myAttendance } = useQuery({
    queryKey: ["my-attendance-today", myEmployee?.id],
    queryFn: async () => {
      const { data } = await supabase.from("attendance")
        .select("*")
        .eq("employee_id", myEmployee!.id)
        .eq("date", today)
        .order("check_in", { ascending: false });
      return data || [];
    },
    enabled: !!myEmployee,
  });

  const { data: birthdays = [] } = useQuery<any[]>({
    queryKey: ["todays-birthdays"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("get_todays_birthdays");
      if (error) return [];
      return data || [];
    }
  });

  const latestSession = myAttendance?.[0];
  const isCheckedIn = !!(latestSession && !latestSession.check_out);
  const [elapsed, setElapsed] = useState("00:00:00");

  useEffect(() => {
    let interval: any;
    if (isCheckedIn && latestSession?.check_in) {
      const update = () => {
        const start = new Date(latestSession.check_in!).getTime();
        const diff = Date.now() - start;
        const h = Math.floor(diff / 3600000);
        const m = Math.floor((diff % 3600000) / 60000);
        const s = Math.floor((diff % 60000) / 1000);
        setElapsed(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`);
      };
      update();
      interval = setInterval(update, 1000);
    }
    return () => clearInterval(interval);
  }, [isCheckedIn, latestSession?.check_in]);

  const punch = async (type: "in" | "out", source: "Manual" | "QR" = "Manual") => {
    if (!myEmployee) return toast.error("Employee profile not linked.");

    setIsPunching(true);
    let lat, lng;
    try {
      if (typeof navigator !== "undefined" && navigator.geolocation) {
        let pos: GeolocationPosition;
        try {
          // Strictly use High Accuracy and wait up to 20 seconds for a lock
          pos = await new Promise<GeolocationPosition>((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, {
            enableHighAccuracy: true,
            timeout: 20000,
            maximumAge: 0
          }));
        } catch (err: any) {
          if (err?.code === 1) throw err;
          throw new Error("Unable to fetch accurate GPS location. Please make sure location services are on, wait a few seconds, and try again.");
        }
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } else {
        throw new Error("Geolocation not supported");
      }
    } catch (e: any) {
      if (e?.code === 1) {
        // Hard block only on explicit permission denial
        if (type === "in") {
          setIsPunching(false);
          return toast.error("Location permission denied. Please allow it in your browser/device settings.");
        } else {
          toast.warning("Location permission denied. Proceeding without location.");
        }
      } else {
        if (type === "in") {
          setIsPunching(false);
          return toast.error(e?.message || "Unable to fetch accurate GPS location. Please try again.");
        } else {
          toast.warning("Unable to fetch accurate location. Proceeding without location.");
        }
      }
    }

    if (!lat || !lng) {
      setIsPunching(false);
      return toast.error("Location access is strictly required to check in or out. Please enable location permissions.");
    }

    if (source === "QR") {
      const { data } = await supabase.from("company_locations" as any).select("*");
      const locations = data as any[] | null;
      if (locations && locations.length > 0) {
        let isWithinRange = false;
        let closestDist = Infinity;
        let closestName = "";
        let allowedRadius = 200;
        for (const loc of locations) {
          if (loc.lat && loc.lng) {
            const dist = calculateDistance(lat, lng, loc.lat, loc.lng);
            const radius = loc.radius_meters || 200;
            if (dist < closestDist) {
              closestDist = dist;
              closestName = loc.name;
              allowedRadius = radius;
            }
            if (dist <= radius) {
              isWithinRange = true;
              break;
            }
          }
        }
        if (!isWithinRange) {
          setIsPunching(false);
          return toast.error(`You are ${Math.round(closestDist)} meters away from ${closestName || "an office location"}. You must be within ${allowedRadius} meters to scan the QR code.`);
        }
      } else {
        setIsPunching(false);
        return toast.error("No office locations configured. Cannot verify QR scan distance.");
      }
    }

    // Require Selfie Check if configured
    if ((type === "in" || type === "out") && myEmployee.require_selfie === true && !selfieSrc && source === "Manual") {
      setIsPunching(false);
      setIsSelfieModalOpen(true);
      return;
    }

    try {
      let address = "";
      if (lat && lng) {
        address = await fetchAddress(lat, lng);
      }
      const deviceInfo = getDeviceInfo();

      if (type === "in") {
        await (supabase.from("attendance") as any).insert({
          employee_id: myEmployee.id, date: today, check_in: new Date().toISOString(),
          status: "present", check_in_lat: lat || null, check_in_lng: lng || null,
          check_in_address: address || null,
          employee_name: myEmployee.full_name,
          department: myEmployee.department ? normalizeDepartment(myEmployee.department) : "Supporting Staff",
          check_out_type: source,
          metadata: { punchSource: source, deviceInfo, selfie: selfieSrc || null, ...(isMarketing ? { mode: 'field', zone: 'India-Wide' } : { mode: 'office' }) }
        });
        if (selfieSrc) {
          setSelfieSrc(null);
          setIsSelfieModalOpen(false);
        }
        await supabase.functions.invoke("attendance-cached", {
          method: "POST",
          body: { employee_id: myEmployee.id }
        });
        toast.success(isMarketing ? "Field Work Check-in Successful!" : "Checked in successfully!");
      } else {
        const hours = Math.max(0, (Date.now() - new Date(latestSession!.check_in!).getTime()) / 3600000);
        await (supabase.from("attendance") as any).update({
          check_out: new Date().toISOString(), hours_worked: Number(hours.toFixed(2)),
          check_out_lat: lat || null, check_out_lng: lng || null,
          check_out_address: address || null,
          check_out_type: source,
          metadata: {
            ...((latestSession?.metadata as Record<string, any>) || {}),
            ...(selfieSrc ? { selfie_out: selfieSrc } : {})
          }
        }).eq("id", latestSession!.id);

        if (selfieSrc) {
          setSelfieSrc(null);
          setIsSelfieModalOpen(false);
        }

        await supabase.functions.invoke("attendance-cached", {
          method: "POST",
          body: { employee_id: myEmployee.id }
        });
        toast.success("Checked out successfully!");
      }
      qc.invalidateQueries({ queryKey: ["my-attendance-today"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      qc.invalidateQueries({ queryKey: ["attendance"] });
    } catch (err: any) {
      toast.error("Failed to update attendance.");
    } finally {
      setIsPunching(false);
    }
  };

  const chartColors = ["#6366f1", "#8b5cf6", "#ec4899", "#f43f5e", "#f59e0b", "#10b981"];


  const pendingTotalCount =
    (stats?.pendingLeaves ?? 0) + (stats?.pendingManualAtt ?? 0) + (stats?.pendingExpenses ?? 0);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
      {/* STYLE 2 HERO COMMAND BANNER */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-4 sm:p-6 md:p-7 shadow-xl border border-indigo-900/40 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 size-72 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-24 size-64 rounded-full bg-violet-500/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left: Greeting + Live Timer + Check In & Scan QR */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl md:text-3xl font-black tracking-tight text-white">
                  {getGreeting()}, {isAdmin ? "Admin" : myEmployee?.full_name?.split(" ")[0] || "User"}
                </h1>
                <p className="text-xs md:text-sm text-indigo-200/80 font-medium mt-0.5">
                  {new Date().toLocaleDateString("en-US", {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </p>
              </div>
              {!isStandalone && (
                <Button
                  size="sm"
                  onClick={handleInstallPWA}
                  className="bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl gap-1.5 text-xs font-bold shrink-0"
                >
                  <Download className="size-3.5" /> Install
                </Button>
              )}
            </div>

            {myEmployee && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold border",
                      isCheckedIn
                        ? "bg-emerald-500/15 border-emerald-400/30 text-emerald-200"
                        : "bg-white/10 border-white/15 text-slate-200"
                    )}
                  >
                    <span
                      className={cn(
                        "size-2 rounded-full",
                        isCheckedIn ? "bg-emerald-400 animate-pulse" : "bg-slate-400"
                      )}
                    />
                    {isCheckedIn ? `${elapsed} • Active Session` : "Offline / Ready to Check In"}
                  </span>
                  {isMarketing && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-[11px] font-bold">
                      <Plane className="size-3" /> Field Mode
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {isCheckedIn ? (
                    <Button
                      onClick={() => punch("out")}
                      variant="destructive"
                      disabled={isPunching}
                      className="h-11 px-5 rounded-xl gap-2 text-sm font-black shadow-lg"
                    >
                      {isPunching ? (
                        <div className="size-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      ) : (
                        <Square className="size-4 fill-current" />
                      )}
                      {isPunching ? "Checking out..." : "End Session"}
                    </Button>
                  ) : (
                    <Button
                      onClick={() => punch("in")}
                      disabled={isPunching}
                      className="h-11 px-5 rounded-xl gap-2 text-sm font-black bg-white text-slate-900 hover:bg-slate-100 shadow-lg"
                    >
                      {isPunching ? (
                        <div className="size-4 rounded-full border-2 border-slate-400 border-t-slate-900 animate-spin" />
                      ) : (
                        <Play className="size-4 fill-current" />
                      )}
                      {isPunching ? "Checking in..." : "Check In"}
                    </Button>
                  )}

                  <Button
                    onClick={() => setIsScannerOpen(true)}
                    variant="outline"
                    className="h-11 px-4 rounded-xl gap-2 text-sm font-black border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  >
                    <Scan className="size-4" /> Scan QR
                  </Button>
                </div>
              </>
            )}
          </div>

          {/* Right: 4 Integrated Hero KPI Cards */}
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {isAdmin ? (
              <>
                <Link
                  to="/employees"
                  className="rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all flex flex-col justify-between"
                >
                  <p className="text-[11px] font-semibold text-indigo-200">Active Staff</p>
                  <p className="text-2xl font-black text-white mt-2">{stats?.activeCount ?? 0}</p>
                  <p className="text-[11px] text-indigo-200/75 mt-1">{stats?.totalEmployees ?? 0} total workforce</p>
                </Link>
                <Link
                  to="/monthly-attendance"
                  className="rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all flex flex-col justify-between"
                >
                  <p className="text-[11px] font-semibold text-indigo-200">Present Today</p>
                  <p className="text-2xl font-black text-white mt-2">
                    {stats?.presentToday ?? 0}
                    <span className="text-xs font-bold text-indigo-200/70">/{stats?.activeCount ?? 0}</span>
                  </p>
                  <p className="text-[11px] text-indigo-200/75 mt-1">{stats?.onLeaveTodayCount ?? 0} on leave</p>
                </Link>
                <Link
                  to="/resignation"
                  className="rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all flex flex-col justify-between"
                >
                  <p className="text-[11px] font-semibold text-indigo-200">Offboarding</p>
                  <p className="text-2xl font-black text-white mt-2">
                    {(stats?.resignedCount ?? 0) + (stats?.terminatedCount ?? 0)}
                  </p>
                  <p className="text-[11px] text-indigo-200/75 mt-1">
                    {stats?.resignedCount ?? 0} res • {stats?.terminatedCount ?? 0} term
                  </p>
                </Link>
                <Link
                  to="/payroll"
                  className="rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all flex flex-col justify-between"
                >
                  <p className="text-[11px] font-semibold text-indigo-200">Net Payroll YTD</p>
                  <p className="text-xl font-black text-white mt-2 truncate">
                    ₹{(stats?.totalPayroll ?? 0).toLocaleString("en-IN")}
                  </p>
                  <p className="text-[11px] text-indigo-200/75 mt-1">Open payroll</p>
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/leaves"
                  className="rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all flex flex-col justify-between"
                >
                  <p className="text-[11px] font-semibold text-indigo-200">Leave Balance</p>
                  <p className="text-2xl font-black text-white mt-2">{stats?.myLeaveBalance ?? 0}</p>
                  <p className="text-[11px] text-indigo-200/75 mt-1">Days available</p>
                </Link>
                <Link
                  to="/attendance"
                  className="rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all flex flex-col justify-between"
                >
                  <p className="text-[11px] font-semibold text-indigo-200">This Month</p>
                  <p className="text-2xl font-black text-white mt-2">{stats?.myMonthPresentDays ?? 0}d</p>
                  <p className="text-[11px] text-indigo-200/75 mt-1">Days present</p>
                </Link>
                <Link
                  to="/leaves"
                  className="rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all flex flex-col justify-between"
                >
                  <p className="text-[11px] font-semibold text-indigo-200">Pending Leaves</p>
                  <p className="text-2xl font-black text-white mt-2">{stats?.myPendingLeaves ?? 0}</p>
                  <p className="text-[11px] text-indigo-200/75 mt-1">My requests</p>
                </Link>
                <Link
                  to="/attendance"
                  className="rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md p-4 transition-all flex flex-col justify-between"
                >
                  <p className="text-[11px] font-semibold text-indigo-200">Worked Hours</p>
                  <p className="text-2xl font-black text-white mt-2">{stats?.myMonthHours ?? 0}h</p>
                  <p className="text-[11px] text-indigo-200/75 mt-1">This month</p>
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {/* CLEAN WORKSPACE TABS */}
      <Tabs
        value={workspaceTab}
        onValueChange={(v) => setWorkspaceTab(v as any)}
        className="space-y-6"
      >
        <div className="border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 overflow-x-auto">
          <TabsList className="bg-transparent h-auto p-0 gap-6 rounded-none">
            <TabsTrigger
              value="overview"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 py-3 text-sm font-bold text-muted-foreground data-[state=active]:text-indigo-600 dark:data-[state=active]:text-indigo-400"
            >
              Overview
            </TabsTrigger>
            <TabsTrigger
              value="rollcall"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 py-3 text-sm font-bold text-muted-foreground data-[state=active]:text-indigo-600 dark:data-[state=active]:text-indigo-400 gap-2"
            >
              {isAdmin || role === "manager" ? "Team Roll-Call" : "My Sessions & ID"}
              {(isAdmin || role === "manager") && (
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {stats?.presentToday ?? 0}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger
              value="celebrations"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 py-3 text-sm font-bold text-muted-foreground data-[state=active]:text-indigo-600 dark:data-[state=active]:text-indigo-400"
            >
              Celebrations &amp; Wishes
            </TabsTrigger>
            <TabsTrigger
              value="analytics"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 py-3 text-sm font-bold text-muted-foreground data-[state=active]:text-indigo-600 dark:data-[state=active]:text-indigo-400"
            >
              Analytics
            </TabsTrigger>
          </TabsList>
        </div>

        {/* TAB 1: OVERVIEW */}
        <TabsContent value="overview" className="space-y-6 mt-0">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* First Column (Shows first on Mobile PWA & Desktop): Birthdays, Work Anniversaries & New Joinees */}
            <div className="xl:col-span-6 order-1">
              <DashboardCelebrations
                employees={stats?.employees || []}
                senderName={isAdmin ? "Admin" : myEmployee?.full_name || "Colleague"}
                myEmployee={myEmployee}
              />
            </div>

            {/* Second Column: Quick Actions + Pending Approvals (or Sessions) + Announcements & Holidays */}
            <div className="xl:col-span-6 order-2 space-y-6">
              <QuickActions isAdmin={isAdmin} onOpenQuickLeave={() => setQuickLeaveOpen(true)} />

              {isAdmin || role === "manager" ? (
                <div className="rounded-2xl border bg-white dark:bg-slate-900/90 p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold flex items-center gap-2 text-slate-800 dark:text-slate-100">
                      <CheckSquare className="size-4 text-indigo-600" /> Pending Approvals
                    </h3>
                    <button
                      type="button"
                      onClick={() => setApprovalsDrawer({ open: true, tab: "leaves" })}
                      className="text-[11px] font-bold text-indigo-600 hover:underline"
                    >
                      Review ({pendingTotalCount})
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => setApprovalsDrawer({ open: true, tab: "leaves" })}
                      className="p-3.5 rounded-xl border bg-slate-50/70 dark:bg-slate-950/60 hover:border-indigo-300 transition-colors flex items-center justify-between text-left"
                    >
                      <div>
                        <p className="text-[10px] font-bold uppercase text-muted-foreground">Leave Requests</p>
                        <p className="text-xl font-black">{stats?.pendingLeaves ?? 0}</p>
                      </div>
                      <CalendarDays className="size-5 text-rose-500" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setApprovalsDrawer({ open: true, tab: "attendance" })}
                      className="p-3.5 rounded-xl border bg-slate-50/70 dark:bg-slate-950/60 hover:border-indigo-300 transition-colors flex items-center justify-between text-left"
                    >
                      <div>
                        <p className="text-[10px] font-bold uppercase text-muted-foreground">Manual Punches</p>
                        <p className="text-xl font-black">{stats?.pendingManualAtt ?? 0}</p>
                      </div>
                      <Clock className="size-5 text-amber-500" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setApprovalsDrawer({ open: true, tab: "expenses" })}
                      className="p-3.5 rounded-xl border bg-slate-50/70 dark:bg-slate-950/60 hover:border-indigo-300 transition-colors flex items-center justify-between text-left"
                    >
                      <div>
                        <p className="text-[10px] font-bold uppercase text-muted-foreground">Expense Claims</p>
                        <p className="text-xl font-black">{stats?.pendingExpenses ?? 0}</p>
                      </div>
                      <Receipt className="size-5 text-emerald-500" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border bg-card p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-sm flex items-center gap-2">
                      <Clock className="size-4 text-primary" /> Today&apos;s Session Logs
                    </h3>
                    <Link to="/attendance" className="text-xs font-bold text-indigo-600 hover:underline">
                      Full Log
                    </Link>
                  </div>
                  <div className="space-y-2 max-h-[180px] overflow-y-auto custom-scrollbar">
                    {!myAttendance || myAttendance.length === 0 ? (
                      <p className="text-xs text-muted-foreground italic py-4 text-center">No check-ins recorded today.</p>
                    ) : (
                      myAttendance.map((log: any) => (
                        <div key={log.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border text-xs">
                          <div>
                            <span className="font-bold">{log.check_out ? "Completed" : "In Progress"}</span>
                            <p className="text-[11px] text-muted-foreground">
                              In: {new Date(log.check_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                              {log.check_out ? ` • Out: ${new Date(log.check_out).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
                            </p>
                          </div>
                          <span className="font-bold">
                            {log.hours_worked ? `${log.hours_worked} hrs` : log.check_out ? "Calculated" : "Active"}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Announcements & Upcoming Holidays */}
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold flex items-center gap-2 text-slate-800 dark:text-slate-100">
                    <Megaphone className="size-4 text-indigo-500" /> Announcements &amp; Upcoming Holidays
                  </h3>
                  <Link to="/announcements" className="text-xs font-bold text-indigo-600 hover:underline">
                    See all
                  </Link>
                </div>
                <div className="space-y-2.5">
                  {(stats?.upcomingHolidays || []).slice(0, 2).map((h: any) => (
                    <div key={h.id} className="flex items-center justify-between p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/40 text-xs">
                      <div>
                        <p className="font-bold text-slate-800 dark:text-slate-100">{h.name}</p>
                        <p className="text-[10px] text-muted-foreground">Upcoming Company Holiday</p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        {new Date(h.date + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}
                      </span>
                    </div>
                  ))}
                  {(stats?.announcements || []).slice(0, 2).map((ann: any) => (
                    <Link key={ann.id} to="/announcements" className="block p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border hover:border-indigo-300 transition-colors text-xs">
                      <p className="font-bold text-slate-800 dark:text-slate-100 truncate">{ann.title}</p>
                      <p className="text-[11px] text-muted-foreground truncate mt-0.5">{ann.content}</p>
                    </Link>
                  ))}
                  {(!stats?.upcomingHolidays?.length && !stats?.announcements?.length) && (
                    <p className="text-xs text-muted-foreground italic text-center py-3">
                      No upcoming holidays or notices posted.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: TEAM ROLL-CALL */}
        <TabsContent value="rollcall" className="space-y-6 mt-0">
          <TeamRollCallCard isAdmin={isAdmin} role={role} myEmployee={myEmployee} today={today} />

          {!isAdmin && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="rounded-2xl border bg-card p-6 shadow-card flex flex-col justify-between min-h-[260px]">
                <div>
                  <h3 className="font-bold text-lg tracking-tight flex items-center gap-2.5">
                    <Clock className="size-5 text-primary" /> Today&apos;s Session Logs
                  </h3>
                  <p className="text-xs text-muted-foreground font-medium mt-1">Your check-in and check-out logs for today</p>
                </div>

                <div className="flex-1 mt-4 overflow-y-auto max-h-[160px] custom-scrollbar space-y-2.5 pr-1">
                  {!myAttendance || myAttendance.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-4 text-muted-foreground">
                      <Activity className="size-8 opacity-20 mb-2" />
                      <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground/50">No logs for today</p>
                    </div>
                  ) : (
                    myAttendance.map((log: any) => (
                      <div key={log.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border text-xs">
                        <div className="space-y-1">
                          <span className={cn(
                            "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider",
                            log.check_out
                              ? "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                              : "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                          )}>
                            {log.check_out ? "Completed" : "In Progress"}
                          </span>
                          <div className="flex items-center gap-2 text-muted-foreground font-medium mt-1">
                            <span>In: {new Date(log.check_in).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            {log.check_out && (
                              <>
                                <span>•</span>
                                <span>Out: {new Date(log.check_out).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-foreground">
                            {log.hours_worked ? `${log.hours_worked} hrs` : (log.check_out ? 'Calculated' : 'Active')}
                          </p>
                          <p className="text-[10px] text-muted-foreground font-medium capitalize mt-0.5">
                            {log.metadata?.mode || 'Office'}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <Link to="/profile" className="rounded-3xl border bg-gradient-to-br from-indigo-600 via-indigo-700 to-purple-800 p-6 shadow-elegant flex flex-col justify-between transition-all hover:scale-[1.01] group relative overflow-hidden">
                <div className="absolute top-0 right-0 size-48 bg-white/10 rounded-full blur-3xl -mr-16 -mt-16 pointer-events-none" />
                <div className="flex items-center justify-between text-white/80 relative z-10">
                  <Award className="size-7" />
                  <div className="px-3 py-1 rounded-full bg-white/20 text-[10px] font-black uppercase tracking-widest border border-white/10">
                    Digital ID
                  </div>
                </div>
                <div className="mt-8 relative z-10">
                  <p className="text-[10px] font-black text-white/60 uppercase tracking-widest">Identity Pass</p>
                  <p className="text-2xl font-black text-white tracking-tight mt-1">Show My SN Gene ID</p>
                  <div className="mt-4 flex items-center gap-2 text-xs font-bold text-white/80 group-hover:text-white">
                    Scan for Office Entry <ArrowRight className="size-4 group-hover:translate-x-1 transition-transform" />
                  </div>
                </div>
              </Link>
            </div>
          )}
        </TabsContent>

        {/* TAB 3: CELEBRATIONS & WISHES */}
        <TabsContent value="celebrations" className="space-y-6 mt-0">
          <DashboardCelebrations
            employees={stats?.employees || []}
            senderName={isAdmin ? "Admin" : myEmployee?.full_name || "Colleague"}
            myEmployee={myEmployee}
          />
        </TabsContent>

        {/* TAB 4: ANALYTICS */}
        <TabsContent value="analytics" className="space-y-6 mt-0">
          <div className="grid gap-6 lg:grid-cols-12">
            {isAdmin && (
              <>
                <div className="lg:col-span-4 rounded-2xl border bg-card p-5 shadow-card flex flex-col">
                  <div className="mb-4">
                    <h3 className="font-bold text-base tracking-tight">Weekly Attendance Trends</h3>
                    <p className="text-xs text-muted-foreground font-medium">Average Daily Presence %</p>
                  </div>
                  <div className="h-[230px] w-full flex-1">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={stats?.attTrend ?? []}>
                        <defs>
                          <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.15} />
                            <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.05)" />
                        <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8', fontWeight: 600 }} dy={8} />
                        <YAxis hide domain={[0, 100]} />
                        <Tooltip
                          contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: 'var(--shadow-elegant)', padding: '10px' }}
                          itemStyle={{ fontWeight: 800, color: 'var(--primary)' }}
                        />
                        <Area type="monotone" dataKey="value" stroke="var(--primary)" strokeWidth={2.5} fillOpacity={1} fill="url(#colorValue)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-4 rounded-2xl border bg-card p-5 shadow-card flex flex-col">
                  <div className="mb-4">
                    <h3 className="font-bold text-base tracking-tight">Workforce by Department</h3>
                    <p className="text-xs text-muted-foreground font-medium">Headcount distribution</p>
                  </div>
                  <div className="h-[230px] w-full flex-1">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stats?.deptData ?? []}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.05)" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94a3b8', fontWeight: 700 }} />
                        <YAxis hide />
                        <Tooltip
                          cursor={{ fill: 'rgba(0,0,0,0.02)' }}
                          contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: 'var(--shadow-elegant)' }}
                        />
                        <Bar dataKey="value" radius={[6, 6, 0, 0]} barSize={26}>
                          {(stats?.deptData ?? []).map((_, i) => (
                            <Cell key={i} fill={chartColors[i % chartColors.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </>
            )}

            <div className={cn("rounded-2xl border bg-card p-5 shadow-card relative overflow-hidden min-h-[290px] flex flex-col", isAdmin ? "lg:col-span-4" : "lg:col-span-12")}>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-bold text-base tracking-tight">Global Office Presence</h3>
                  <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest">{stats?.locationCount ?? 0} active branches</p>
                </div>
              </div>

              <div className="flex-1 rounded-xl overflow-hidden relative border shadow-inner min-h-[210px]">
                <OfficeMap locations={stats?.locations ?? []} />
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={isScannerOpen} onOpenChange={setIsScannerOpen}>
        <DialogContent
          hideCloseButton
          className="max-w-md rounded-3xl bg-[#020617] text-white border-slate-800 shadow-2xl p-5 sm:p-6"
        >
          <DialogHeader className="relative pr-10">
            <DialogTitle className="text-xl sm:text-2xl font-black text-center">Scan to Check In/Out</DialogTitle>
            <button
              type="button"
              onClick={() => setIsScannerOpen(false)}
              aria-label="Close scanner"
              className="absolute -top-1 right-0 size-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
            >
              <X className="size-5" />
            </button>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4">
            <p className="text-slate-400 text-center text-sm font-medium">Point your camera at the Office QR Code to record your attendance.</p>
            <div className="w-full rounded-[24px] overflow-hidden border-4 border-slate-800 bg-slate-900 shadow-inner">
              <div id="dashboard-qr-reader" className="w-full aspect-square" />
            </div>
            <Button onClick={() => setIsScannerOpen(false)} variant="outline" className="w-full border-slate-700 bg-slate-900 text-white hover:bg-slate-800 mt-1">
              Close Scanner
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isSelfieModalOpen} onOpenChange={(open) => {
        if (!open) setSelfieSrc(null);
        setIsSelfieModalOpen(open);
      }}>
        <DialogContent className="max-w-md rounded-[2rem] border-2 border-indigo-500/20 shadow-2xl p-0 overflow-hidden bg-slate-950 text-white">
          <div className="p-6 pb-2 text-center">
            <DialogTitle className="text-2xl font-black tracking-tight flex items-center justify-center gap-2">
              <Scan className="size-6 text-indigo-400" /> Identity Verification
            </DialogTitle>
            <p className="text-sm text-slate-400 font-medium mt-2">
              Your profile requires a live photo to punch in. Please face the camera.
            </p>
          </div>
          <div className="px-6 py-4 flex flex-col items-center">
            <div className="w-full aspect-square rounded-[2rem] overflow-hidden border-4 border-slate-800 bg-black relative">
              {!selfieSrc ? (
                <Webcam
                  audio={false}
                  ref={webcamRef}
                  screenshotFormat="image/jpeg"
                  videoConstraints={{ facingMode: "user" }}
                  className="w-full h-full object-cover"
                />
              ) : (
                <img src={selfieSrc} alt="Selfie Capture" className="w-full h-full object-cover" />
              )}
              {!selfieSrc && (
                <div className="absolute inset-0 border-[6px] border-indigo-500/30 rounded-[2rem] pointer-events-none" />
              )}
            </div>
          </div>
          <div className="p-6 pt-2 flex gap-3">
            {!selfieSrc ? (
              <Button
                onClick={() => {
                  const imageSrc = webcamRef.current?.getScreenshot();
                  if (imageSrc) setSelfieSrc(imageSrc);
                }}
                className="w-full h-14 rounded-xl font-black text-lg bg-indigo-500 hover:bg-indigo-600 shadow-lg shadow-indigo-500/20"
              >
                Capture Photo
              </Button>
            ) : (
              <>
                <Button
                  onClick={() => setSelfieSrc(null)}
                  variant="outline"
                  className="flex-1 h-14 rounded-xl font-black border-slate-700 bg-slate-800 hover:bg-slate-700 text-white"
                  disabled={isPunchingWithSelfie}
                >
                  Retake
                </Button>
                <Button
                  onClick={async () => {
                    setIsPunchingWithSelfie(true);
                    await punch(isCheckedIn ? "out" : "in");
                    setIsPunchingWithSelfie(false);
                  }}
                  className="flex-[2] h-14 rounded-xl font-black bg-green-500 hover:bg-green-600 shadow-lg shadow-green-500/20 text-white"
                  disabled={isPunchingWithSelfie}
                >
                  {isPunchingWithSelfie ? "Verifying..." : isCheckedIn ? "Confirm & End Shift" : "Confirm & Punch In"}
                </Button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <QuickLeaveDrawer
        open={quickLeaveOpen}
        onOpenChange={setQuickLeaveOpen}
        myEmployee={myEmployee}
      />
      <QuickApprovalsDrawer
        open={approvalsDrawer.open}
        onOpenChange={(open) => setApprovalsDrawer((prev) => ({ ...prev, open }))}
        initialTab={approvalsDrawer.tab}
      />
    </div>
  );
}

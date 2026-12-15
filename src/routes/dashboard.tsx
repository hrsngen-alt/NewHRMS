import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useMyEmployee } from "@/hooks/useMyEmployee";
import { Users, Clock, CalendarDays, Wallet, Play, Square, ArrowRight, Activity, TrendingUp, TrendingDown, MapPin, Award, Loader2, Plane, ShieldCheck, FileText, Download, LogOut, UserX, Scan, PartyPopper, Zap } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, AreaChart, Area, CartesianGrid, Cell } from "recharts";
import { Button } from "@/components/ui/button";
import { useState, useEffect, Suspense, lazy, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Html5QrcodeScanner } from "html5-qrcode";
import { toast } from "sonner";
import { cn, fetchAddress, getDeviceInfo, calculateDistance } from "../lib/utils";
import Webcam from "react-webcam";
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { normalizeDepartment } from "@/lib/departments";
import { TeamRollCallCard } from "@/components/TeamRollCallCard";
import { DashboardCelebrations } from "@/components/DashboardCelebrations";

export const Route = createFileRoute("/dashboard")({ component: () => <AppShell><Dashboard /></AppShell> });

function BirthdayWishesCard({ birthdays, myEmployeeId }: { birthdays: any[], myEmployeeId?: string }) {
  if (!birthdays || birthdays.length === 0) return null;
  const isMyBirthday = birthdays.some((b: any) => b.id === myEmployeeId);
  return (
    <div className="rounded-3xl border bg-gradient-to-r from-pink-500 via-rose-500 to-orange-500 p-8 shadow-card flex flex-col md:flex-row items-center gap-6 relative overflow-hidden group">
      <div className="absolute top-0 right-0 size-64 bg-white/20 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />
      <div className="size-16 rounded-full bg-white/20 flex items-center justify-center backdrop-blur-sm shrink-0 border border-white/30">
        <PartyPopper className="size-8 text-white animate-bounce" />
      </div>
      <div className="flex-1 text-white z-10">
        <h2 className="text-3xl font-black tracking-tight mb-1">Happy Birthday! 🎉</h2>
        {isMyBirthday ? (
          <p className="text-white/90 font-medium mb-5 text-sm md:text-base max-w-xl leading-relaxed">
            Wishing you a fantastic day filled with joy, laughter, and lots of cake! 🎂✨ Thank you for being such an amazing part of our team.
          </p>
        ) : (
          <p className="text-white/90 font-medium mb-5 text-sm md:text-base max-w-xl leading-relaxed">
            Join us in wishing a very Happy Birthday to our amazing team member{birthdays.length > 1 ? 's' : ''}! 🎂✨
          </p>
        )}
        <div className="flex flex-wrap gap-4">
          {birthdays.map(b => (
            <div key={b.id} className="flex items-center gap-3 bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-white/20 shadow-lg transition-transform hover:scale-105">
              {b.photo_url ? (
                <img src={b.photo_url} alt={b.full_name} className="size-12 rounded-full object-cover border-2 border-white/50" />
              ) : (
                <div className="size-12 rounded-full bg-white/20 flex items-center justify-center font-black text-lg border-2 border-white/50">
                  {b.full_name?.charAt(0)}
                </div>
              )}
              <div>
                <p className="font-bold text-base">{b.full_name}</p>
                <p className="text-[10px] text-white/80 font-black uppercase tracking-widest">{b.department || 'Team Member'}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function QuickActions() {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border shadow-sm h-full flex flex-col justify-between">
      <div className="flex items-center gap-2 mb-3">
        <Zap className="size-4 text-amber-500" />
        <h3 className="font-bold text-sm uppercase tracking-wider text-muted-foreground">Quick Actions</h3>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 flex-1">
        <Link to="/attendance" className="flex items-center gap-3 p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors">
          <div className="size-9 bg-white dark:bg-indigo-900 shadow-sm rounded-xl flex items-center justify-center shrink-0">
            <Clock className="size-4" />
          </div>
          <span className="font-bold text-xs">Attendance</span>
        </Link>
        <Link to="/leaves" className="flex items-center gap-3 p-3 rounded-2xl bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors">
          <div className="size-9 bg-white dark:bg-rose-900 shadow-sm rounded-xl flex items-center justify-center shrink-0">
            <CalendarDays className="size-4" />
          </div>
          <span className="font-bold text-xs">Request Leave</span>
        </Link>
        <Link to="/doctor-visits" className="flex items-center gap-3 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors">
          <div className="size-9 bg-white dark:bg-emerald-900 shadow-sm rounded-xl flex items-center justify-center shrink-0">
            <Activity className="size-4" />
          </div>
          <span className="font-bold text-xs">Doctor Visits</span>
        </Link>
        <Link to="/profile" className="flex items-center gap-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors">
          <div className="size-9 bg-white dark:bg-amber-900 shadow-sm rounded-xl flex items-center justify-center shrink-0">
            <Award className="size-4" />
          </div>
          <span className="font-bold text-xs">Digital ID</span>
        </Link>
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
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  const webcamRef = useRef<Webcam>(null);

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
    queryKey: ["dashboard-stats", user?.id],
    staleTime: 1000 * 30,
    queryFn: async () => {
      const [emp, att, lv, pay, onLeaveRes] = await Promise.all([
        supabase.from("employees").select("*"),
        supabase.from("attendance").select("*").eq("date", today),
        supabase.from("leaves").select("*").eq("status", "pending"),
        supabase.from("payslips").select("net_pay"),
        supabase.from("leaves").select("employee_id").eq("status", "approved").lte("start_date", today).gte("end_date", today)
      ]);
      // Locations table is optional — don't block on it
      const { data: locData } = await supabase.from("company_locations" as any).select("*");
      const loc = { data: locData || [] };

      const allEmps = emp.data ?? [];
      const activeCount = allEmps.filter(e => e.status?.toLowerCase() === 'active').length;
      const resignedCount = allEmps.filter(e => e.status?.toLowerCase() === 'resigned').length;
      const terminatedCount = allEmps.filter(e => e.status?.toLowerCase() === 'terminated').length;

      const presentTodayIds = new Set((att.data ?? []).map((a) => a.employee_id));
      const onLeaveTodayCount = new Set(
        (onLeaveRes.data || [])
          .filter((l: any) => !presentTodayIds.has(l.employee_id))
          .map((l: any) => l.employee_id)
      ).size;

      const deptMap: Record<string, number> = {};
      allEmps.forEach((e) => { const d = e.department || "Unassigned"; deptMap[d] = (deptMap[d] ?? 0) + 1; });
      const deptData = Object.entries(deptMap).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);

      const totalNet = (pay.data ?? []).reduce((s, p) => s + Number(p.net_pay), 0);
      const uniquePresent = new Set((att.data ?? []).filter(a => a.status === "present").map(a => a.employee_id)).size;

      const attTrend = Array.from({ length: 7 }).map((_, i) => ({
        day: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i],
        value: 85 + Math.floor(Math.random() * 15)
      }));

      const { data: myHoursData } = !isAdmin ? await supabase.from("attendance").select("hours_worked").eq("employee_id", myEmployee?.id) : { data: [] };
      const personalHours = (myHoursData ?? []).reduce((s, r) => s + Number(r.hours_worked || 0), 0).toFixed(1);

      return {
        totalEmployees: allEmps.length,
        activeCount,
        resignedCount,
        terminatedCount,
        onLeaveTodayCount,
        presentToday: uniquePresent,
        pendingLeaves: lv.data?.length ?? 0,
        totalPayroll: totalNet,
        personalHours,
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


  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-4xl font-black tracking-tight text-foreground">
            {getGreeting()}, <span className="text-primary">{isAdmin ? "Admin" : myEmployee?.full_name?.split(' ')[0] || 'User'}</span>
          </h1>
          <p className="text-muted-foreground font-medium">SN Gene HR Dashboard Overview • {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
        </div>

        {/* PWA Install Button with blink effect */}
        {!isStandalone && (
          <Button
            onClick={handleInstallPWA}
            className="animate-blink-glow bg-primary hover:bg-indigo-600 text-white font-black px-6 h-12 rounded-2xl shadow-lg border-2 border-primary/20 shrink-0 self-start md:self-auto gap-2 text-sm transition-all"
          >
            <Download className="size-4 animate-bounce" /> Install App
          </Button>
        )}
      </div>

      {/* Row 1: Attendance Check-In & Scan QR + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {myEmployee && (
          <div className={cn(
            "lg:col-span-7 rounded-3xl border p-6 transition-all relative overflow-hidden group shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-5",
            isCheckedIn
              ? "bg-gradient-to-br from-emerald-500/10 via-teal-500/5 to-transparent border-emerald-500/20"
              : "bg-gradient-to-br from-indigo-500/10 via-purple-500/5 to-transparent border-indigo-500/20"
          )}>
            <div className={cn(
              "absolute -right-16 -bottom-16 size-48 rounded-full opacity-20 blur-3xl pointer-events-none transition-transform group-hover:scale-110",
              isCheckedIn ? "bg-emerald-500" : "bg-indigo-500"
            )} />

            <div className="flex items-start gap-4 z-10">
              <div className={cn(
                "inline-flex size-12 items-center justify-center rounded-2xl shrink-0 shadow-sm",
                isCheckedIn
                  ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                  : "bg-indigo-500/20 text-indigo-600 dark:text-indigo-400"
              )}>
                {isCheckedIn ? (
                  <Clock className="size-6 animate-pulse text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Play className="size-6 text-indigo-600 dark:text-indigo-400" />
                )}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider",
                    isCheckedIn
                      ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                  )}>
                    <span className={cn("size-1.5 rounded-full", isCheckedIn ? "bg-emerald-500 animate-ping" : "bg-slate-400")} />
                    {isCheckedIn ? "Checked In" : "Offline / Checked Out"}
                  </span>
                  {isMarketing && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 text-[10px] font-black uppercase tracking-wider">
                      <Plane className="size-3" /> Field Mode
                    </span>
                  )}
                </div>
                <h2 className="font-display text-xl font-black tracking-tight text-foreground">
                  {isCheckedIn ? "Active Work Session" : "Ready to start your shift?"}
                </h2>
                <p className="text-xs text-muted-foreground font-medium max-w-md">
                  {isCheckedIn
                    ? `Checked in at ${latestSession?.check_in ? new Date(latestSession.check_in).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}`
                    : "Register attendance or scan Office QR to log hours."}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 z-10 shrink-0">
              {isCheckedIn && (
                <div className="flex flex-col items-center justify-center px-3.5 py-2 bg-card/70 backdrop-blur-md rounded-xl border text-center">
                  <span className="text-[9px] text-muted-foreground font-black uppercase tracking-widest leading-none">Timer</span>
                  <span className="text-xl font-black font-display text-primary tracking-tight tabular-nums mt-1 leading-none">
                    {elapsed}
                  </span>
                </div>
              )}

              {isCheckedIn ? (
                <Button
                  onClick={() => punch("out")}
                  variant="destructive"
                  disabled={isPunching}
                  className="h-12 px-5 rounded-xl gap-2 text-sm font-black shadow-md"
                >
                  {isPunching ? <div className="size-4 rounded-full border-2 border-white/30 border-t-white animate-spin" /> : <Square className="size-4 fill-current" />}
                  {isPunching ? "Checking out..." : "End Session"}
                </Button>
              ) : (
                <Button
                  onClick={() => punch("in")}
                  disabled={isPunching}
                  className="h-12 px-5 rounded-xl gap-2 text-sm font-black shadow-md"
                >
                  {isPunching ? <div className="size-4 rounded-full border-2 border-white/30 border-t-white animate-spin" /> : <Play className="size-4 fill-current" />}
                  {isPunching ? "Checking in..." : "Check In"}
                </Button>
              )}
              <Button
                onClick={() => setIsScannerOpen(true)}
                variant="outline"
                className="h-12 px-4 rounded-xl gap-2 text-sm font-black border-2 bg-white/70 dark:bg-slate-900/70 hover:bg-white dark:hover:bg-slate-800"
              >
                <Scan className="size-4" /> Scan QR
              </Button>
            </div>
          </div>
        )}

        <div className={myEmployee ? "lg:col-span-5" : "lg:col-span-12"}>
          <QuickActions />
        </div>
      </div>

      {/* Row 2: Unified KPI Strip */}
      {isAdmin ? (
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
          <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/50 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">Active Staff</p>
              <p className="text-2xl font-black text-slate-800 dark:text-slate-100 mt-0.5">{stats?.activeCount ?? 0}</p>
            </div>
            <div className="size-10 bg-indigo-100 dark:bg-indigo-900/50 rounded-xl flex items-center justify-center"><Users className="size-5 text-indigo-600 dark:text-indigo-400" /></div>
          </div>
          <div className="p-4 rounded-2xl bg-teal-50/70 dark:bg-teal-950/20 border border-teal-100 dark:border-teal-900/50 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-teal-600 dark:text-teal-400">On Leave Today</p>
              <p className="text-2xl font-black text-slate-800 dark:text-slate-100 mt-0.5">{stats?.onLeaveTodayCount ?? 0}</p>
            </div>
            <div className="size-10 bg-teal-100 dark:bg-teal-900/50 rounded-xl flex items-center justify-center"><CalendarDays className="size-5 text-teal-600 dark:text-teal-400" /></div>
          </div>
          <div className="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/50 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-rose-600 dark:text-rose-400">Pending Leaves</p>
              <p className="text-2xl font-black text-slate-800 dark:text-slate-100 mt-0.5">{stats?.pendingLeaves ?? 0}</p>
            </div>
            <div className="size-10 bg-rose-100 dark:bg-rose-900/50 rounded-xl flex items-center justify-center"><Clock className="size-5 text-rose-600 dark:text-rose-400" /></div>
          </div>
          <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/50 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">Resigned / Term.</p>
              <p className="text-2xl font-black text-slate-800 dark:text-slate-100 mt-0.5">{(stats?.resignedCount ?? 0) + (stats?.terminatedCount ?? 0)}</p>
              <p className="text-[10px] text-muted-foreground font-semibold">{stats?.resignedCount ?? 0} res • {stats?.terminatedCount ?? 0} term</p>
            </div>
            <div className="size-10 bg-amber-100 dark:bg-amber-900/50 rounded-xl flex items-center justify-center"><UserX className="size-5 text-amber-600 dark:text-amber-400" /></div>
          </div>
          <div className="col-span-2 sm:col-span-1 p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/50 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">Net Payroll YTD</p>
              <p className="text-2xl font-black text-slate-800 dark:text-slate-100 mt-0.5">₹{(stats?.totalPayroll ?? 0).toLocaleString("en-IN")}</p>
            </div>
            <div className="size-10 bg-emerald-100 dark:bg-emerald-900/50 rounded-xl flex items-center justify-center"><Wallet className="size-5 text-emerald-600 dark:text-emerald-400" /></div>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard icon={Users} label="Total Workforce" value={stats?.totalEmployees ?? 0} colorClass="bg-indigo-500" />
          <StatCard icon={Clock} label="Attendance Rate" value={`${stats?.attTrend?.[6]?.value ?? 96}%`} colorClass="bg-teal-500" />
          <StatCard icon={CalendarDays} label="Pending Leaves" value={stats?.pendingLeaves ?? 0} colorClass="bg-rose-500" />
          <StatCard icon={Activity} label="Total Worked Hours" value={`${stats?.personalHours ?? 0}h`} colorClass="bg-amber-500" />
        </div>
      )}

      {/* Row 3: Main 2-Column Workspace (Team Roll-Call / Sessions on Left + Celebrations on Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-6">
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
        </div>

        <div className="xl:col-span-5">
          <DashboardCelebrations
            employees={stats?.employees || []}
            senderName={isAdmin ? "Admin" : myEmployee?.full_name || "Colleague"}
          />
        </div>
      </div>

      {/* Row 4: Analytics Charts & Branch Map */}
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

      <Dialog open={isScannerOpen} onOpenChange={setIsScannerOpen}>
        <DialogContent className="max-w-md rounded-3xl bg-[#020617] text-white border-slate-800 shadow-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-2xl font-black text-center mb-2">Scan to Check In/Out</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4">
            <p className="text-slate-400 text-center text-sm font-medium">Point your camera at the Office QR Code to record your attendance.</p>
            <div className="w-full rounded-[32px] overflow-hidden border-4 border-slate-800 bg-slate-900 shadow-inner">
              <div id="dashboard-qr-reader" className="w-full aspect-square" />
            </div>
            <Button onClick={() => setIsScannerOpen(false)} variant="ghost" className="text-slate-400 hover:text-white mt-2">
              Cancel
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
    </div>
  );
}

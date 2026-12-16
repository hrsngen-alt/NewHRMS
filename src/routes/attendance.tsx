import { useState, useEffect, useMemo, useRef } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { useMyEmployee } from "@/hooks/useMyEmployee";
import { toast } from "sonner";
import { 
  Clock, Play, Square, Search, Users, Calendar, Activity, 
  CheckCircle2, MapPin, ExternalLink, TrendingUp, ShieldCheck, 
  Plane, Sparkles, Timer, Coffee, CheckCircle, XCircle, AlertCircle, X, Scan
} from "lucide-react";
import { cn, getDeviceInfo, fetchAddress, calculateDistance } from "../lib/utils";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Html5QrcodeScanner } from "html5-qrcode";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import Webcam from "react-webcam";
import { normalizeDepartment } from "@/lib/departments";

const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];

export const Route = createFileRoute("/attendance")({ component: () => <AppShell><AttendancePage /></AppShell> });

function AttendancePage() {
  const qc = useQueryClient();
  const { user, role } = useAuth();
  const isAdmin = role === "admin";
  const [q, setQ] = useState("");
  const { myEmployee } = useMyEmployee();
  const [selMonth, setSelMonth] = useState<string>(String(new Date().getMonth() + 1));
  const [selYear, setSelYear] = useState<string>(String(new Date().getFullYear()));
  const [selectedTimelineDate, setSelectedTimelineDate] = useState<string | null>(null);
  const [isPunching, setIsPunching] = useState(false);
  const [isTimelineOpen, setIsTimelineOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isManualPunchOpen, setIsManualPunchOpen] = useState(false);
  const [isSelfieModalOpen, setIsSelfieModalOpen] = useState(false);
  const [selfieSrc, setSelfieSrc] = useState<string | null>(null);
  const [isPunchingWithSelfie, setIsPunchingWithSelfie] = useState(false);
  const [logView, setLogView] = useState<"list" | "calendar">("list");
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  const webcamRef = useRef<Webcam>(null);

  useEffect(() => {
    if (isScannerOpen) {
      setTimeout(() => {
        scannerRef.current = new Html5QrcodeScanner(
          "employee-qr-reader",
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

  function onScanFailure(error: any) {}

  const { data: records = [], isLoading } = useQuery({
    queryKey: ["attendance", role, myEmployee?.id],
    queryFn: async () => {
      const { data: res, error } = await supabase.functions.invoke(
        `attendance-cached?role=${role || "employee"}&employee_id=${myEmployee?.id || ""}`,
        { method: "GET" }
      );
      if (error) throw error;
      if (!res) return [];
      const finalData = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
      return (finalData as any[]) || [];
    },
    enabled: !!user && (isAdmin || !!myEmployee),
  });

  const { data: manualRequests = [], isLoading: isLoadingManual } = useQuery({
    queryKey: ["manual-attendance-requests", myEmployee?.id, selMonth, selYear],
    queryFn: async () => {
      if (!myEmployee) return [];
      
      const { data, error } = await (supabase as any)
        .from("manual_attendance_requests")
        .select("*")
        .eq("employee_id", myEmployee.id);
        
      if (error) return [];
      
      // Filter manually to the selected month/year
      return data.filter((req: any) => {
        const d = new Date(req.request_date);
        const currentMonth = Number(selMonth === "all" ? new Date().getMonth() + 1 : selMonth);
        const currentYear = Number(selYear === "all" ? new Date().getFullYear() : selYear);
        return (d.getMonth() + 1) === currentMonth && d.getFullYear() === currentYear;
      });
    },
    enabled: !!myEmployee?.id,
  });

  const manualRequestCount = manualRequests.length;
  const canRequestManual = manualRequestCount < 2;

  const handleManualPunchSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!myEmployee) return;
    setIsPunching(true);
    const fd = new FormData(e.currentTarget);
    const date = String(fd.get("date"));
    const inTime = String(fd.get("checkIn"));
    const outTime = String(fd.get("checkOut"));
    const reason = String(fd.get("reason"));
    
    try {
      const parseTime = (timeStr: string, dateStr: string) => {
        if (!timeStr || timeStr === "null") return null;
        const match = timeStr.match(/(\d+):(\d+)\s*(AM|PM)?/i);
        if (match) {
          let hours = parseInt(match[1], 10);
          const mins = match[2];
          const ampm = match[3]?.toUpperCase();
          if (ampm === 'PM' && hours < 12) hours += 12;
          if (ampm === 'AM' && hours === 12) hours = 0;
          return new Date(`${dateStr}T${hours.toString().padStart(2, '0')}:${mins}:00`).toISOString();
        }
        return new Date(`${dateStr}T${timeStr}`).toISOString();
      };

      const checkInDateTime = parseTime(inTime, date);
      const checkOutDateTime = parseTime(outTime, date);

      const { error } = await (supabase as any).from("manual_attendance_requests").insert({
        employee_id: myEmployee.id,
        request_date: date,
        check_in_time: checkInDateTime,
        check_out_time: checkOutDateTime,
        reason: reason
      });

      if (error) throw error;
      
      toast.success("Manual attendance request submitted. Pending approval.");
      setIsManualPunchOpen(false);
      qc.invalidateQueries({ queryKey: ["manual-attendance-requests"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to submit request.");
    } finally {
      setIsPunching(false);
    }
  };

  const { data: dbHolidays = [] } = useQuery({
    queryKey: ["holidays-all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("holidays" as any)
        .select("*");
      if (error) return [];
      return data || [];
    }
  });

  const { data: dbLeaves = [] } = useQuery({
    queryKey: ["leaves-all", myEmployee?.id],
    enabled: !!myEmployee?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leaves")
        .select("*")
        .eq("employee_id", myEmployee.id);
      if (error) return [];
      return (data || []).filter((l: any) => l.status?.toLowerCase() === "approved");
    }
  });

  useEffect(() => {
    const channel = supabase
      .channel('attendance_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, () => {
        qc.invalidateQueries({ queryKey: ["attendance"] });
        qc.invalidateQueries({ queryKey: ["attendance-today-live"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [qc]);

  // Direct live query for today's status (not cached, always fresh)
  const todayStr = new Date().toLocaleDateString('en-CA');
  const { data: todayRecordsDirect = [] } = useQuery({
    queryKey: ["attendance-today-live", myEmployee?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("attendance")
        .select("*")
        .eq("employee_id", myEmployee!.id)
        .eq("date", todayStr)
        .order("check_in", { ascending: false });
      return (data || []) as any[];
    },
    enabled: !!myEmployee?.id,
    staleTime: 0,  // Always re-fetch on mount (page refresh)
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });

  const myTodayRecords = useMemo(() => {
    // Prefer the direct live DB query for accuracy, fallback to cached records
    const source = todayRecordsDirect.length > 0
      ? todayRecordsDirect
      : records.filter((r: any) => r.date === todayStr && r.employee_id === myEmployee?.id);
    // Always sort descending by check_in so [0] is always the latest session
    return [...source].sort((a: any, b: any) => new Date(b.check_in).getTime() - new Date(a.check_in).getTime());
  }, [todayRecordsDirect, records, todayStr, myEmployee?.id]);
  
  // Latest session is the most recent check-in today
  const latestRecord = myTodayRecords.length > 0 ? myTodayRecords[0] : null;
  // Checked in = latest session exists AND has no check_out yet
  const isCheckedIn = !!(latestRecord && !latestRecord.check_out);

  const [elapsed, setElapsed] = useState<string>("00:00:00");
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  useEffect(() => {
    let interval: any;
    if (isCheckedIn && latestRecord?.check_in) {
      const updateElapsed = () => {
        const start = new Date(latestRecord.check_in!).getTime();
        const diff = Date.now() - start;
        setElapsedSeconds(Math.floor(diff / 1000));
        const h = Math.floor(diff / 3600000);
        const m = Math.floor((diff % 3600000) / 60000);
        const s = Math.floor((diff % 60000) / 1000);
        setElapsed(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`);
      };
      updateElapsed();
      interval = setInterval(updateElapsed, 1000);
    } else {
      setElapsed("00:00:00");
      setElapsedSeconds(0);
    }
    return () => clearInterval(interval);
  }, [isCheckedIn, latestRecord?.check_in]);

  const monthlyMetrics = useMemo(() => {
    if (!myEmployee) return null;
    const currentMonth = Number(selMonth === "all" ? new Date().getMonth() + 1 : selMonth);
    const currentYear = Number(selYear === "all" ? new Date().getFullYear() : selYear);

    const monthRecords = records.filter((r: any) => {
      const d = new Date(r.date);
      return d.getMonth() + 1 === currentMonth && d.getFullYear() === currentYear && r.employee_id === myEmployee.id;
    });

    const totalProdHours = monthRecords.reduce((acc: number, r: any) => {
      let hrs = Number(r.hours_worked) || 0;
      if (!hrs && r.check_in && r.check_out) {
        hrs = (new Date(r.check_out).getTime() - new Date(r.check_in).getTime()) / 3600000;
      } else if (!r.check_out && r.check_in) {
        hrs = (new Date().getTime() - new Date(r.check_in).getTime()) / 3600000;
      }
      return acc + Math.max(0, hrs);
    }, 0);
    const workingDays = new Set(monthRecords.map((r: any) => r.date)).size;
    
    const punctuality = monthRecords.length > 0 
      ? (monthRecords.filter((r: any) => {
          const checkIn = new Date(r.check_in);
          return checkIn.getHours() < 9 || (checkIn.getHours() === 9 && checkIn.getMinutes() <= 45);
        }).length / monthRecords.length) * 100
      : 100;

    const dailyGroups = monthRecords.reduce((acc: any, r: any) => {
      if (!acc[r.date]) acc[r.date] = [];
      acc[r.date].push(r);
      return acc;
    }, {});

    let lateArrivals = 0;
    let earlyDepartures = 0;
    let missedPunches = 0;
    const todayStr = new Date().toLocaleDateString('en-CA');

    const dailyStats = Object.entries(dailyGroups).map(([date, sessions]: [string, any]) => {
      const sorted = [...sessions].sort((a, b) => new Date(a.check_in).getTime() - new Date(b.check_in).getTime());
      const firstIn = new Date(sorted[0].check_in);
      
      if (firstIn.getHours() > 9 || (firstIn.getHours() === 9 && firstIn.getMinutes() > 45)) {
        lateArrivals++;
      }

      const hasMissedPunch = sessions.some((s: any) => !s.check_out && s.date !== todayStr);
      if (hasMissedPunch) {
        missedPunches++;
      }

      const lastOut = sorted[sorted.length - 1].check_out ? new Date(sorted[sorted.length - 1].check_out) : new Date();
      const availability = (lastOut.getTime() - firstIn.getTime()) / 3600000;
      const production = sessions.reduce((s: number, r: any) => {
        let hrs = Number(r.hours_worked) || 0;
        if (!hrs && r.check_in && r.check_out) {
          hrs = (new Date(r.check_out).getTime() - new Date(r.check_in).getTime()) / 3600000;
        } else if (!r.check_out && r.check_in) {
          hrs = (new Date().getTime() - new Date(r.check_in).getTime()) / 3600000;
        }
        return s + Math.max(0, hrs);
      }, 0);

      if (date !== todayStr && !hasMissedPunch && production < 8.5) {
        earlyDepartures++;
      }

      return { availability, production };
    });

    const totalAvailHours = dailyStats.reduce((acc, s) => acc + s.availability, 0);
    const totalBreakHours = Math.max(0, totalAvailHours - totalProdHours);
    const breakPercentage = totalAvailHours > 0 ? (totalBreakHours / totalAvailHours) * 100 : 0;
    console.log("METRICS DEBUG:", { totalAvailHours, totalProdHours, totalBreakHours, breakPercentage, monthRecords });

    return { totalProdHours, workingDays, punctuality, totalBreakHours, breakPercentage, totalAvailHours, dailyGroups, lateArrivals, earlyDepartures, missedPunches };
  }, [records, myEmployee, selMonth, selYear]);

  // Generate all days for the selected month/year and determine status
  const dayStatuses = useMemo(() => {
    if (!myEmployee?.id) return [];
    
    const isAllMonths = selMonth === "all";
    const isAllYears = selYear === "all";
    
    if (isAllMonths || isAllYears) {
      // Fallback: only list dates that actually have records
      const dailyGroups = monthlyMetrics?.dailyGroups || {};
      const dates = Object.keys(dailyGroups).sort((a, b) => b.localeCompare(a));
      return dates.map((dateStr) => {
        const sessions = dailyGroups[dateStr];
        return {
          dateStr,
          type: "present" as const,
          details: "",
          sessions
        };
      });
    }
    
    const currentMonth = Number(selMonth);
    const currentYear = Number(selYear);
    
    const today = new Date();
    const isCurrentMonthYear = today.getMonth() + 1 === currentMonth && today.getFullYear() === currentYear;
    
    const totalDaysInMonth = new Date(currentYear, currentMonth, 0).getDate();
    const daysList: { dateStr: string; d: number; isFuture: boolean }[] = [];
    for (let d = 1; d <= totalDaysInMonth; d++) {
      const dateStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isFuture = isCurrentMonthYear && d > today.getDate();
      if (!isFuture) {
        daysList.push({ dateStr, d, isFuture: false });
      } else {
        const dObj = new Date(currentYear, currentMonth - 1, d);
        const isSunday = dObj.getDay() === 0;
        const isHoliday = dbHolidays.some((h: any) => h.date === dateStr);
        const hasLeave = dbLeaves.some((l: any) => dateStr >= l.start_date && dateStr <= l.end_date);
        const hasPunch = !!monthlyMetrics?.dailyGroups[dateStr];
        if (hasPunch || (!isSunday && !isHoliday && hasLeave)) {
          daysList.push({ dateStr, d, isFuture: true });
        }
      }
    }
    
    daysList.sort((a, b) => b.dateStr.localeCompare(a.dateStr));
    
    return daysList.map(({ dateStr, d }) => {
      const sessions = monthlyMetrics?.dailyGroups[dateStr];
      const hasPunch = !!sessions;
      
      const holiday = dbHolidays.find((h: any) => h.date === dateStr) as any;
      
      const dObj = new Date(currentYear, currentMonth - 1, d);
      const dayOfWeek = dObj.getDay();
      const isWeekend = dayOfWeek === 0; // Only Sunday
      
      const leave = dbLeaves.find((l: any) => {
        const start = l.start_date;
        const end = l.end_date;
        return dateStr >= start && dateStr <= end;
      });
      
      let type: "present" | "holiday" | "weekend" | "leave" | "absent" = "absent";
      let details = "";
      
      if (hasPunch) {
        type = "present";
      } else if (holiday) {
        type = "holiday";
        details = holiday.name || "Public Holiday";
      } else if (isWeekend) {
        type = "weekend";
        details = "Sunday";
      } else if (leave) {
        type = "leave";
        details = `Approved Leave (${leave.leave_type || "General"})`;
      } else {
        type = "absent";
        details = "Leave to be Considered";
      }
      
      return {
        dateStr,
        type,
        details,
        sessions
      };
    });
  }, [myEmployee?.id, selMonth, selYear, monthlyMetrics, dbHolidays, dbLeaves]);

  const summaryStats = useMemo(() => {
    let workingDays = 0;
    let leaveDays = 0;
    let leaveToConsider = 0;
    let totalHolidays = 0;
    
    dayStatuses.forEach((day) => {
      if (day.type === "present") {
        workingDays++;
      } else if (day.type === "leave") {
        leaveDays++;
      } else if (day.type === "absent") {
        leaveToConsider++;
      } else if (day.type === "holiday") {
        totalHolidays++;
      }
    });
    
    const expectedWorkingDays = workingDays + leaveDays + leaveToConsider;
    
    return {
      workingDays,
      leaveDays,
      leaveToConsider,
      totalHolidays,
      expectedWorkingDays
    };
  }, [dayStatuses]);

  const availableYears = Array.from(new Set(records.map((r: any) => new Date(r.date).getFullYear()))).sort((a: any, b: any) => b - a);
  const isMarketing = myEmployee?.department?.toLowerCase() === "marketing";

  const punch = async (type: "in" | "out", source: "Manual" | "QR" = "Manual") => {
    if (!myEmployee) return toast.error("No employee profile linked.");
    if (myEmployee.status === "Terminated") {
      return toast.error("Terminated employees cannot perform attendance actions.");
    }
    if (myEmployee.status === "Resigned") {
      return toast.error("Resigned employees cannot perform attendance actions.");
    }
    
    setIsPunching(true);
    let lat, lng;
    try {
      if (typeof navigator !== "undefined" && navigator.geolocation) {
        let pos: GeolocationPosition;
        try {
          pos = await new Promise<GeolocationPosition>((res, rej) => {
            navigator.geolocation.getCurrentPosition(res, rej, { 
              enableHighAccuracy: true,
              timeout: 20000,
              maximumAge: 0
            });
          });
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
      // code 1 = Permission Denied (user explicitly blocked)
      // code 2 = Position Unavailable (hardware/GPS can't fix - kCLErrorLocationUnknown)
      // code 3 = Timeout
      if (e?.code === 1) {
        // Hard block only on explicit permission denial
        if (type === "in") {
          setIsPunching(false);
          return toast.error("Location access is required. Please allow location permission in your browser/device settings.");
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
      // 1. Fetch policies to resolve the rules
      const { data: policies } = await supabase
        .from("attendance_policies")
        .select("*");
      
      const policiesList = (policies as any[]) || [];
      const resolvedPolicy = policiesList.find((p: any) => p.id === myEmployee.attendance_policy_id)
        || policiesList.find((p: any) => p.name?.toLowerCase() === myEmployee.department?.toLowerCase())
        || policiesList.find((p: any) => p.name?.toLowerCase() === "inhouse");
      
      const isAutoCheckout = resolvedPolicy?.auto_checkout_enabled ?? false;
      const policyMinutes = resolvedPolicy?.auto_checkout_after_minutes ?? 120;

      // 2. Fetch address and device info
      let address = "";
      if (lat && lng) {
        address = await fetchAddress(lat, lng);
      }
      const deviceInfo = getDeviceInfo();

      if (type === "in") {


        // Insert check-in record
        await (supabase.from("attendance") as any).insert({ 
          employee_id: myEmployee?.id, 
          date: todayStr, 
          check_in: new Date().toISOString(), 
          status: "present", 
          check_in_lat: lat || null, 
          check_in_lng: lng || null,
          check_in_address: address || null,
          employee_name: myEmployee.full_name,
          department: myEmployee.department ? normalizeDepartment(myEmployee.department) : "Supporting Staff",
          check_out_type: source,
          metadata: { 
            mode: isMarketing ? 'field' : 'office', 
            deviceInfo, 
            punchSource: source,
            selfie: selfieSrc || null
          }
        });

        // Reset selfie state after successful punch
        if (selfieSrc) {
          setSelfieSrc(null);
          setIsSelfieModalOpen(false);
        }

        await supabase.functions.invoke("attendance-cached", {
          method: "POST",
          body: { employee_id: myEmployee?.id }
        });
        toast.success("Shift started!");
      } else {
        const start = new Date(latestRecord!.check_in!);
        const diffMs = Date.now() - start.getTime();
        const diffMins = diffMs / 60000;

        if (isAutoCheckout && diffMins >= policyMinutes) {
          // Closed automatically at duration limit
          const hours = policyMinutes / 60.0;
          await (supabase.from("attendance") as any).update({ 
            check_out: new Date(start.getTime() + policyMinutes * 60000).toISOString(), 
            hours_worked: Number(hours.toFixed(2)),
            check_out_lat: lat || null, 
            check_out_lng: lng || null,
            check_out_address: address || null,
            check_out_type: "Automatic"
          }).eq("id", latestRecord!.id);
          toast.success("Shift closed automatically after 2 hours limit.");
        } else {
          // Normal manual check-out
          const hours = Math.max(0, diffMs / 3_600_000);
          await (supabase.from("attendance") as any).update({ 
            check_out: new Date().toISOString(), 
            hours_worked: Number(hours.toFixed(2)),
            check_out_lat: lat || null, 
            check_out_lng: lng || null,
            check_out_address: address || null,
            check_out_type: source,
            metadata: { 
              ...(latestRecord?.metadata || {}), 
              ...(selfieSrc ? { selfie_out: selfieSrc } : {}) 
            }
          }).eq("id", latestRecord!.id);
          toast.success("Shift ended!");
        }

        // Reset selfie state after successful punch
        if (selfieSrc) {
          setSelfieSrc(null);
          setIsSelfieModalOpen(false);
        }

        await supabase.functions.invoke("attendance-cached", {
          method: "POST",
          body: { employee_id: myEmployee?.id }
        });
      }
      qc.invalidateQueries({ queryKey: ["my-attendance-today"] });
      qc.invalidateQueries({ queryKey: ["attendance"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    } catch (err: any) {
      toast.error("Failed to update attendance.");
    } finally {
      setIsPunching(false);
    }
  };

  return (
    <div className="max-w-[1400px] mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
      {/* Style 1: Dark Indigo Hero Command Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 md:p-8 shadow-xl border border-indigo-900/40 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 size-72 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-24 size-64 rounded-full bg-sky-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className={cn(
                "inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border",
                isCheckedIn
                  ? "bg-emerald-500/20 border-emerald-400/30 text-emerald-300"
                  : "bg-white/10 border-white/15 text-indigo-200"
              )}>
                <span className={cn("size-2 rounded-full", isCheckedIn ? "bg-emerald-400 animate-pulse" : "bg-slate-400")} />
                {isCheckedIn ? "Currently Clocked In" : "Ready for Shift"}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-white/10 border border-white/15 text-indigo-100">
                <Clock className="size-3.5 text-indigo-300" /> Shift: 09:30 AM – 07:00 PM
              </span>
              {isMarketing && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-[11px] font-bold uppercase tracking-wider border border-amber-400/30">
                  <Plane className="size-3.5" /> Field Mode
                </span>
              )}
            </div>

            <div>
              <h1 className="font-display text-3xl md:text-4xl font-black tracking-tight text-white">
                My Attendance
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="text-indigo-200/80 font-medium">
                  Today&apos;s Production:{" "}
                  <span className="text-emerald-400 font-black tabular-nums text-base">
                    {isCheckedIn ? elapsed : "00:00:00"} hrs
                  </span>
                </span>
                <span className="hidden sm:inline text-white/20">|</span>
                <span className="text-indigo-200/70 text-xs font-medium">
                  Capture your check-in via GPS or office QR scanner
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            {isCheckedIn ? (
              <Button
                onClick={() => punch("out")}
                size="lg"
                variant="destructive"
                disabled={isPunching}
                className="h-12 px-5 rounded-xl text-sm font-black gap-2.5 shadow-lg shadow-rose-500/30 bg-rose-600 hover:bg-rose-700 flex-1 sm:flex-initial"
              >
                {isPunching ? <div className="size-4 rounded-full border-2 border-white/30 border-t-white animate-spin" /> : <Square className="size-4 fill-current" />}
                {isPunching ? "Checking out..." : "End Shift"}
              </Button>
            ) : (
              <Button
                onClick={() => punch("in")}
                size="lg"
                disabled={isPunching}
                className="h-12 px-5 rounded-xl text-sm font-black gap-2.5 shadow-lg shadow-indigo-500/30 bg-indigo-500 hover:bg-indigo-400 text-white flex-1 sm:flex-initial"
              >
                {isPunching ? <div className="size-4 rounded-full border-2 border-white/30 border-t-white animate-spin" /> : <Play className="size-4 fill-current" />}
                {isPunching ? "Checking in..." : "Check In"}
              </Button>
            )}
            <Button
              onClick={() => setIsScannerOpen(true)}
              size="lg"
              variant="outline"
              className="h-12 px-4 rounded-xl text-sm font-bold gap-2 bg-white/10 hover:bg-white/20 text-white border-white/20 hover:text-white flex-1 sm:flex-initial"
            >
              <Scan className="size-4" /> Scan Office QR
            </Button>
            {canRequestManual && (
              <Button
                onClick={() => setIsManualPunchOpen(true)}
                size="lg"
                variant="secondary"
                className="h-12 px-4 rounded-xl text-sm font-bold gap-2 bg-white/15 hover:bg-white/25 text-white border border-white/15 flex-1 sm:flex-initial"
              >
                <Timer className="size-4" /> Manual Punch
              </Button>
            )}
          </div>
        </div>

        {/* 4 Glass KPI Badges */}
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-6 pt-5 border-t border-white/10">
          <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-200">Prod. Hours</span>
              <TrendingUp className="size-4 text-indigo-300" />
            </div>
            <div>
              <p className="text-2xl md:text-3xl font-black tracking-tight tabular-nums text-white">
                {monthlyMetrics?.totalProdHours.toFixed(0) || 0} <span className="text-sm font-bold text-indigo-200">hrs</span>
              </p>
              <p className="text-[11px] font-medium text-indigo-200/80 mt-0.5">
                {monthlyMetrics?.workingDays || 0} working days
              </p>
            </div>
            <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
              <div className="h-full bg-indigo-400 rounded-full transition-all duration-700" style={{ width: `${Math.min(100, ((monthlyMetrics?.totalProdHours || 0) / 160) * 100)}%` }} />
            </div>
          </div>

          <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-200">Punctuality</span>
              <CheckCircle2 className="size-4 text-emerald-300" />
            </div>
            <div>
              <p className="text-2xl md:text-3xl font-black tracking-tight tabular-nums text-white">
                {monthlyMetrics?.punctuality.toFixed(0) || 100}%
              </p>
              <p className="text-[11px] font-medium text-indigo-200/80 mt-0.5">
                {monthlyMetrics?.lateArrivals || 0} late · {monthlyMetrics?.earlyDepartures || 0} early
              </p>
            </div>
            <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-400 rounded-full transition-all duration-700" style={{ width: `${Math.min(100, monthlyMetrics?.punctuality || 100)}%` }} />
            </div>
          </div>

          <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-amber-200">Break Time</span>
              <Coffee className="size-4 text-amber-300" />
            </div>
            <div>
              <p className="text-2xl md:text-3xl font-black tracking-tight tabular-nums text-white">
                {monthlyMetrics?.breakPercentage.toFixed(1) || 0}%
              </p>
              <p className="text-[11px] font-medium text-indigo-200/80 mt-0.5">
                {monthlyMetrics?.totalBreakHours.toFixed(1) || 0}h total breaks
              </p>
            </div>
            <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
              <div className="h-full bg-amber-400 rounded-full transition-all duration-700" style={{ width: `${Math.min(100, monthlyMetrics?.breakPercentage || 0)}%` }} />
            </div>
          </div>

          <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-sky-200">Attendance</span>
              <Calendar className="size-4 text-sky-300" />
            </div>
            <div>
              <p className="text-2xl md:text-3xl font-black tracking-tight tabular-nums text-white">
                {!(selMonth === "all" || selYear === "all")
                  ? `${summaryStats.workingDays}/${Math.max(0, summaryStats.expectedWorkingDays - summaryStats.leaveDays)}`
                  : `${monthlyMetrics?.workingDays || 0}d`}
              </p>
              <p className="text-[11px] font-medium text-indigo-200/80 mt-0.5">
                {summaryStats.leaveDays} leave · {monthlyMetrics?.missedPunches || 0} missed punch
              </p>
            </div>
            <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-400 rounded-full transition-all duration-700"
                style={{
                  width: `${
                    !(selMonth === "all" || selYear === "all") && summaryStats.expectedWorkingDays - summaryStats.leaveDays > 0
                      ? Math.min(100, (summaryStats.workingDays / (summaryStats.expectedWorkingDays - summaryStats.leaveDays)) * 100)
                      : 100
                  }%`,
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Dialogs for Manual Punch & Identity Verification */}
      <Dialog open={isManualPunchOpen} onOpenChange={setIsManualPunchOpen}>
        <DialogContent className="max-w-md rounded-[2rem] border-2 border-primary/5 shadow-2xl p-0 overflow-hidden">
          <div className="p-8 pb-4">
            <DialogHeader>
              <DialogTitle className="text-2xl font-black tracking-tight">Request Manual Punch</DialogTitle>
            </DialogHeader>
            <p className="text-xs text-muted-foreground font-medium mt-2">
              You have used {manualRequestCount} of 2 manual punches this month.
            </p>
          </div>
          <form onSubmit={handleManualPunchSubmit} className="flex flex-col flex-1">
            <div className="px-8 pb-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Date</label>
                <Input name="date" type="date" required className="h-12 rounded-xl border-2" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Check-in Time</label>
                  <Input name="checkIn" type="text" placeholder="e.g. 09:30 AM" className="h-12 rounded-xl border-2" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Check-out Time</label>
                  <Input name="checkOut" type="text" placeholder="e.g. 06:30 PM" className="h-12 rounded-xl border-2" />
                </div>
              </div>
              <p className="text-[9px] text-muted-foreground font-semibold">Note: Leave time blank if not applicable (e.g. forgot check-out only).</p>
              <div className="space-y-1.5 pt-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Reason</label>
                <Textarea name="reason" required placeholder="Reason for missing regular punch..." className="rounded-xl border-2 min-h-[80px]" />
              </div>
            </div>
            <div className="px-8 py-5 border-t bg-muted/10">
              <Button type="submit" disabled={isPunching} className="w-full h-12 rounded-xl font-black">
                {isPunching ? "Submitting..." : "Submit Request"}
              </Button>
            </div>
          </form>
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

      {/* Clean Filter Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Select value={selMonth} onValueChange={setSelMonth}>
            <SelectTrigger className="w-[140px] h-10 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Months</SelectItem>
              {months.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={selYear} onValueChange={setSelYear}>
            <SelectTrigger className="w-[110px] h-10 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Years</SelectItem>
              {(availableYears as number[]).map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="relative w-full sm:w-[280px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <input
            placeholder="Search date, status, or remarks..."
            className="pl-10 pr-4 h-10 w-full bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl font-medium outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-all text-sm"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>

      {/* Monthly Summary Card */}
      {!(selMonth === "all" || selYear === "all") && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div className="bg-slate-50/80 dark:bg-slate-800/50 px-6 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-[11px] font-black uppercase tracking-[0.18em] text-slate-600 dark:text-slate-300">
              Summary of {months[Number(selMonth) - 1]} {selYear}
            </h3>
            <span className="text-[11px] font-semibold text-muted-foreground">
              {summaryStats.workingDays} active of {Math.max(0, summaryStats.expectedWorkingDays - summaryStats.leaveDays)} expected days
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-y md:divide-y-0 border-b border-slate-100 dark:border-slate-800 dark:divide-slate-800">
            <SummaryItem
              label="Worked / Working Days"
              value={`${summaryStats.workingDays} / ${summaryStats.expectedWorkingDays - summaryStats.leaveDays}`}
            />
            <SummaryItem label="Leave Days" value={String(summaryStats.leaveDays)} />
            <SummaryItem label="Leave to Consider" value={String(summaryStats.leaveToConsider)} color="text-rose-600 dark:text-rose-400" />
            <SummaryItem
              label="Actual / Expected Hours"
              value={`${monthlyMetrics?.totalProdHours.toFixed(1) || 0}h / ${((summaryStats.expectedWorkingDays - summaryStats.leaveDays) * 9).toFixed(1)}h`}
            />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-y md:divide-y-0 dark:divide-slate-800">
            <SummaryItem label="Total Holidays" value={String(summaryStats.totalHolidays)} />
            <SummaryItem label="Late Arrivals" value={String(monthlyMetrics?.lateArrivals || 0)} color="text-amber-600 dark:text-amber-400" />
            <SummaryItem label="Early Departures" value={String(monthlyMetrics?.earlyDepartures || 0)} color="text-orange-600 dark:text-orange-400" />
            <SummaryItem label="Missed Punches" value={String(monthlyMetrics?.missedPunches || 0)} color="text-rose-600 dark:text-rose-400" />
          </div>
        </div>
      )}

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
              <div id="employee-qr-reader" className="w-full aspect-square" />
            </div>
            <Button onClick={() => setIsScannerOpen(false)} variant="outline" className="w-full border-slate-700 bg-slate-900 text-white hover:bg-slate-800 mt-1">
              Close Scanner
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Time Log */}
      <div className="space-y-4">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-black tracking-tight text-foreground flex items-center gap-2.5">
              <Timer className="size-6 text-indigo-500" />
              <span>Time</span>
              <span className="text-indigo-600 dark:text-indigo-400">Log</span>
            </h2>
            <div className="inline-flex rounded-xl border bg-muted/40 p-1">
              <button
                type="button"
                onClick={() => setLogView("list")}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold transition-colors",
                  logView === "list" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"
                )}
              >
                Time Log
              </button>
              <button
                type="button"
                onClick={() => setLogView("calendar")}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold transition-colors",
                  logView === "calendar" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"
                )}
              >
                Calendar Grid
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            <span className="flex items-center gap-1.5"><div className="size-2 rounded-full bg-green-500" /> Working Day</span>
            <span className="flex items-center gap-1.5"><div className="size-2 rounded-full bg-amber-500" /> Holiday</span>
            <span className="flex items-center gap-1.5"><div className="size-2 rounded-full bg-slate-400" /> Weekend</span>
            <span className="flex items-center gap-1.5"><div className="size-2 rounded-full bg-rose-500" /> Leave</span>
            <span className="flex items-center gap-1.5"><div className="size-2 rounded-full bg-red-500 animate-pulse" /> Leave to be Considered</span>
          </div>
        </div>

        {logView === "calendar" && (() => {
          const yearNum = Number(selYear);
          const monthIdx = Number(selMonth) - 1;
          const firstDayOfWeek = new Date(yearNum, monthIdx, 1).getDay();
          const daysInMonth = new Date(yearNum, monthIdx + 1, 0).getDate();
          const dayMap = new Map<string, any>(dayStatuses.map((d: any) => [d.dateStr, d]));
          const cells: (number | null)[] = [
            ...Array.from({ length: firstDayOfWeek }, () => null),
            ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
          ];

          return (
            <div className="rounded-3xl border bg-card p-4 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base sm:text-lg">
                  {months[monthIdx]} {yearNum} • Attendance Calendar
                </h3>
                <span className="text-xs text-muted-foreground font-semibold">Tap any present day for punch timeline</span>
              </div>
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                  <div key={d} className="py-1">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                {cells.map((dayNum, idx) => {
                  if (!dayNum) return <div key={`empty-${idx}`} className="h-14 sm:h-20 rounded-xl bg-muted/15" />;
                  const dateStr = `${yearNum}-${String(monthIdx + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                  const info = dayMap.get(dateStr);
                  const t = info?.type;
                  const prodHours = (info?.sessions || []).reduce((s: number, r: any) => s + (Number(r.hours_worked) || 0), 0);

                  const cellStyle =
                    t === "present"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:border-emerald-400 cursor-pointer dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200"
                      : t === "holiday"
                      ? "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200"
                      : t === "leave"
                      ? "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200"
                      : t === "weekend"
                      ? "bg-slate-100/70 border-slate-200 text-slate-500 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-400"
                      : info
                      ? "bg-red-50/70 border-red-200 text-red-700 dark:bg-red-950/30 dark:border-red-900 dark:text-red-300"
                      : "bg-background border-border/60 text-muted-foreground";

                  return (
                    <button
                      key={dateStr}
                      type="button"
                      disabled={t !== "present"}
                      onClick={() => {
                        if (t === "present") {
                          setSelectedTimelineDate(dateStr);
                          setIsTimelineOpen(true);
                        }
                      }}
                      className={cn(
                        "h-14 sm:h-20 rounded-xl border p-1.5 sm:p-2 flex flex-col items-start justify-between text-left transition-all",
                        cellStyle
                      )}
                    >
                      <span className="text-xs font-black">{dayNum}</span>
                      {info && (
                        <span className="text-[9px] sm:text-[10px] font-bold truncate w-full">
                          {t === "present"
                            ? `${prodHours.toFixed(1)}h`
                            : t === "holiday"
                            ? "Holiday"
                            : t === "weekend"
                            ? "W/O"
                            : t === "leave"
                            ? "Leave"
                            : "Absent"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {logView === "list" && (
          <>

        {/* Desktop View */}
        <div className="hidden md:block rounded-3xl border-2 border-slate-50 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl shadow-slate-200/50 dark:shadow-none overflow-hidden">
          <Table>
            <TableHeader className="bg-slate-50/50 dark:bg-slate-800/50">
              <TableRow className="hover:bg-transparent border-b-2">
                <TableHead className="pl-8 py-5 text-[10px] font-black uppercase tracking-widest">In-Out Time</TableHead>
                <TableHead className="text-[10px] font-black uppercase tracking-widest text-center">Breaks</TableHead>
                <TableHead className="text-[10px] font-black uppercase tracking-widest text-center">Availability</TableHead>
                <TableHead className="text-[10px] font-black uppercase tracking-widest text-center">Production</TableHead>
                <TableHead className="pr-8 text-[10px] font-black uppercase tracking-widest text-right">Shift Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dayStatuses.map((day) => {
                const { dateStr, type, details, sessions } = day;
                
                if (type === "present" && sessions) {
                  const sorted = [...sessions].sort((a, b) => new Date(a.check_in).getTime() - new Date(b.check_in).getTime());
                  const firstIn = new Date(sorted[0].check_in);
                  const lastOut = sorted[sorted.length - 1].check_out ? new Date(sorted[sorted.length - 1].check_out) : null;
                  
                  const availHours = lastOut ? (lastOut.getTime() - firstIn.getTime()) / 3600000 : 0;
                  const prodHours = sessions.reduce((s: number, r: any) => s + (Number(r.hours_worked) || 0), 0);
                  const breakHours = Math.max(0, availHours - prodHours);
                  
                  const isShiftComplete = prodHours >= 8;

                  return (
                    <TableRow 
                      key={dateStr} 
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-all border-b dark:border-slate-800 last:border-0 group cursor-pointer"
                      onClick={() => {
                        setSelectedTimelineDate(dateStr);
                        setIsTimelineOpen(true);
                      }}
                    >
                      <TableCell className="pl-8 py-6">
                        <div className="flex flex-col gap-1">
                          <span className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                            {new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                            <span className="size-2 rounded-full bg-green-500 shrink-0" />
                          </span>
                          <span className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">
                            {firstIn.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })} — {lastOut ? lastOut.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : "ACTIVE"}
                          </span>
                          {sorted[0]?.check_in_address ? (
                            <span className="text-[9px] font-semibold text-muted-foreground/70 truncate max-w-[200px]" title={sorted[0].check_in_address}>
                              In: {sorted[0].check_in_address}
                            </span>
                          ) : (
                            <span className="text-[9px] font-semibold text-muted-foreground/70 truncate max-w-[200px]" title="Location Unavailable">
                              In: Location Unavailable
                            </span>
                          )}
                          {lastOut && (
                            <span className="text-[9px] font-semibold text-muted-foreground/70 truncate max-w-[200px]" title={sorted[sorted.length - 1]?.check_out_address || "System Generated"}>
                              Out: {sorted[sorted.length - 1].check_out_address || (
                                sorted[sorted.length - 1].check_out_type === 'Forget Check Out' ? "Forgot to Checkout" :
                                sorted[sorted.length - 1].check_out_type === 'Manual' ? "Location Unavailable" : "System Generated (Auto)"
                              )}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                         <div className="flex items-center justify-center gap-2">
                            <Coffee className="size-3 text-amber-500" />
                            <span className="text-sm font-black text-slate-900 dark:text-white tabular-nums">{formatDuration(breakHours)}</span>
                         </div>
                      </TableCell>
                      <TableCell className="text-center">
                         <div className="flex flex-col gap-0.5">
                           <span className="text-sm font-black text-indigo-600 dark:text-indigo-400 tabular-nums">{formatDuration(availHours)}</span>
                           <span className="text-[9px] font-black text-muted-foreground uppercase tracking-tighter">TOTAL LOG</span>
                         </div>
                      </TableCell>
                      <TableCell className="text-center">
                         <div className="flex flex-col gap-0.5">
                           <span className="text-sm font-black text-slate-900 dark:text-white tabular-nums">{formatDuration(prodHours)}</span>
                           <span className={cn("text-[9px] font-black uppercase tracking-tighter", prodHours >= 8 ? "text-green-500" : "text-rose-500")}>
                             {prodHours >= 8 ? "Goal Reached" : `${(8 - prodHours).toFixed(1)}H REMAINING`}
                           </span>
                         </div>
                      </TableCell>
                      <TableCell className="pr-8 text-right">
                         <div className="inline-flex items-center justify-center px-4 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 font-black text-[10px] uppercase tracking-widest">
                            {isShiftComplete ? "YES" : "NO"}
                         </div>
                      </TableCell>
                    </TableRow>
                  );
                } else {
                  let statusBg = "";
                  let statusTextClass = "";
                  let statusDot = "";
                  
                  if (type === "holiday") {
                    statusBg = "bg-amber-50 dark:bg-amber-500/5 border-amber-100 dark:border-amber-500/10";
                    statusTextClass = "text-amber-600 dark:text-amber-400";
                    statusDot = "bg-amber-500";
                  } else if (type === "weekend") {
                    statusBg = "bg-slate-50 dark:bg-slate-800/30 border-slate-100 dark:border-slate-800/50";
                    statusTextClass = "text-slate-500 dark:text-slate-400";
                    statusDot = "bg-slate-400";
                  } else if (type === "leave") {
                    statusBg = "bg-rose-50 dark:bg-rose-500/5 border-rose-100 dark:border-rose-500/10";
                    statusTextClass = "text-rose-600 dark:text-rose-400";
                    statusDot = "bg-rose-500";
                  } else {
                    statusBg = "bg-red-50 dark:bg-red-500/5 border-red-100 dark:border-red-500/10";
                    statusTextClass = "text-red-600 dark:text-red-400";
                    statusDot = "bg-red-500 animate-pulse";
                  }

                  return (
                    <TableRow 
                      key={dateStr} 
                      className="border-b dark:border-slate-800 last:border-0 hover:bg-transparent"
                    >
                      <TableCell className="pl-8 py-6">
                        <div className="flex flex-col gap-1">
                          <span className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                            {new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                            <span className={cn("size-2 rounded-full shrink-0", statusDot)} />
                          </span>
                          <span className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">
                            No Clock In
                          </span>
                        </div>
                      </TableCell>
                      <TableCell colSpan={4} className="pr-8 text-right">
                        <div className={cn("inline-flex items-center px-4 py-2 rounded-2xl border text-xs font-black uppercase tracking-wider", statusBg, statusTextClass)}>
                          {details}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                }
              })}
              {dayStatuses.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-20 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <div className="size-16 rounded-3xl bg-slate-50 flex items-center justify-center text-slate-300">
                        <AlertCircle className="size-8" />
                      </div>
                      <p className="text-sm font-black text-muted-foreground uppercase tracking-widest">No records for this period</p>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* Mobile View */}
        <div className="block md:hidden space-y-4">
          {dayStatuses.map((day) => {
            const { dateStr, type, details, sessions } = day;

            if (type === "present" && sessions) {
              const sorted = [...sessions].sort((a, b) => new Date(a.check_in).getTime() - new Date(b.check_in).getTime());
              const firstIn = new Date(sorted[0].check_in);
              const lastOut = sorted[sorted.length - 1].check_out ? new Date(sorted[sorted.length - 1].check_out) : null;

              const availHours = lastOut ? (lastOut.getTime() - firstIn.getTime()) / 3600000 : 0;
              const prodHours = sessions.reduce((s: number, r: any) => s + (Number(r.hours_worked) || 0), 0);
              const breakHours = Math.max(0, availHours - prodHours);
              const remaining = Math.max(0, 8 - prodHours);
              const isShiftComplete = prodHours >= 8;

              return (
                <div
                  key={dateStr}
                  onClick={() => {
                    setSelectedTimelineDate(dateStr);
                    setIsTimelineOpen(true);
                  }}
                  className="bg-white dark:bg-slate-900 border-2 border-slate-50 dark:border-slate-800 rounded-3xl p-6 shadow-md hover:shadow-lg transition-all cursor-pointer active:scale-[0.98] space-y-4"
                >
                  <div className="flex items-start justify-between">
                    <div className="space-y-1">
                      <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                        {new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                        <span className="size-2 rounded-full bg-green-500 shrink-0" />
                      </h4>
                      <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">
                        {firstIn.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })} — {lastOut ? lastOut.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : "ACTIVE"}
                      </p>
                      {sorted[0]?.check_in_address ? (
                        <p className="text-[9px] font-semibold text-muted-foreground/70 truncate max-w-[180px]">
                          In: {sorted[0].check_in_address}
                        </p>
                      ) : (
                        <p className="text-[9px] font-semibold text-muted-foreground/70 truncate max-w-[180px]">
                          In: Location Unavailable
                        </p>
                      )}
                      {lastOut && (
                        <p className="text-[9px] font-semibold text-muted-foreground/70 truncate max-w-[180px]">
                          Out: {sorted[sorted.length - 1].check_out_address || (
                            sorted[sorted.length - 1].check_out_type === 'Forget Check Out' ? "Forgot to Checkout" :
                            sorted[sorted.length - 1].check_out_type === 'Manual' ? "Location Unavailable" : "System Generated (Auto)"
                          )}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="inline-flex items-center justify-center px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 font-black text-[9px] uppercase tracking-widest">
                        Shift Complete: {isShiftComplete ? "YES" : "NO"}
                      </div>
                      <span className={cn("text-[9px] font-black uppercase tracking-tighter px-2.5 py-0.5 rounded-full", isShiftComplete ? "bg-green-500/10 text-green-600 dark:text-green-400" : "bg-rose-500/10 text-rose-600 dark:text-rose-400")}>
                        {isShiftComplete ? "Goal Reached" : `${remaining.toFixed(1)}H REMAINING`}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t dark:border-slate-800 text-center">
                    <div className="flex flex-col items-center justify-center p-2 rounded-2xl bg-slate-50 dark:bg-slate-800/30">
                      <Coffee className="size-3.5 text-amber-500 mb-1" />
                      <span className="text-xs font-black text-slate-900 dark:text-white tabular-nums">{formatDuration(breakHours)}</span>
                      <span className="text-[8px] font-black text-muted-foreground uppercase tracking-tighter mt-0.5">Breaks</span>
                    </div>
                    <div className="flex flex-col items-center justify-center p-2 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20">
                      <Clock className="size-3.5 text-indigo-500 mb-1" />
                      <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 tabular-nums">{formatDuration(availHours)}</span>
                      <span className="text-[8px] font-black text-muted-foreground uppercase tracking-tighter mt-0.5">Total Log</span>
                    </div>
                    <div className="flex flex-col items-center justify-center p-2 rounded-2xl bg-slate-50 dark:bg-slate-800/30">
                      <Timer className="size-3.5 text-emerald-500 mb-1" />
                      <span className="text-xs font-black text-slate-900 dark:text-white tabular-nums">{formatDuration(prodHours)}</span>
                      <span className="text-[8px] font-black text-muted-foreground uppercase tracking-tighter mt-0.5">Production</span>
                    </div>
                  </div>
                </div>
              );
            } else {
              let statusBg = "";
              let statusTextClass = "";
              let statusDot = "";

              if (type === "holiday") {
                statusBg = "bg-amber-50 dark:bg-amber-500/5 border-amber-100 dark:border-amber-500/10";
                statusTextClass = "text-amber-600 dark:text-amber-400";
                statusDot = "bg-amber-500";
              } else if (type === "weekend") {
                statusBg = "bg-slate-50 dark:bg-slate-800/30 border-slate-100 dark:border-slate-800/50";
                statusTextClass = "text-slate-500 dark:text-slate-400";
                statusDot = "bg-slate-400";
              } else if (type === "leave") {
                statusBg = "bg-rose-50 dark:bg-rose-500/5 border-rose-100 dark:border-rose-500/10";
                statusTextClass = "text-rose-600 dark:text-rose-400";
                statusDot = "bg-rose-500";
              } else {
                statusBg = "bg-red-50 dark:bg-red-500/5 border-red-100 dark:border-red-500/10";
                statusTextClass = "text-red-600 dark:text-red-400";
                statusDot = "bg-red-500 animate-pulse";
              }

              return (
                <div
                  key={dateStr}
                  className="bg-white dark:bg-slate-900 border-2 border-slate-50 dark:border-slate-800 rounded-3xl p-6 shadow-sm flex items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                      {new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                      <span className={cn("size-2 rounded-full shrink-0", statusDot)} />
                    </h4>
                    <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">
                      No Clock In
                    </p>
                  </div>
                  <div className={cn("inline-flex items-center px-3 py-1.5 rounded-2xl border text-[10px] font-black uppercase tracking-wider", statusBg, statusTextClass)}>
                    {details}
                  </div>
                </div>
              );
            }
          })}

          {/* Empty State */}
          {dayStatuses.length === 0 && (
            <div className="bg-white dark:bg-slate-900 border-2 border-slate-50 dark:border-slate-800 rounded-3xl p-12 text-center">
              <div className="flex flex-col items-center gap-3">
                <div className="size-16 rounded-3xl bg-slate-50 flex items-center justify-center text-slate-300 mx-auto">
                  <AlertCircle className="size-8" />
                </div>
                <p className="text-sm font-black text-muted-foreground uppercase tracking-widest">No records for this period</p>
              </div>
            </div>
          )}
        </div>
          </>
        )}
      </div>

      <Sheet open={isTimelineOpen} onOpenChange={setIsTimelineOpen}>
        <SheetContent className="w-full sm:max-w-md bg-white dark:bg-slate-900 border-l dark:border-slate-800 p-0 overflow-y-auto">
          <div className="p-8 space-y-8">
            <SheetHeader className="flex flex-row items-center justify-between space-y-0 text-left">
               <div>
                 <SheetTitle className="text-2xl font-black tracking-tight flex items-center gap-3">
                    <Calendar className="size-6 text-indigo-500" />
                    {selectedTimelineDate ? new Date(selectedTimelineDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : "Timeline"}
                 </SheetTitle>
                 <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mt-1">Detailed Log Entry</p>
               </div>
               <Button variant="ghost" size="icon" onClick={() => setIsTimelineOpen(false)} className="rounded-full">
                 <X className="size-5" />
               </Button>
            </SheetHeader>

            <div className="relative pl-8 space-y-12 before:absolute before:left-[15px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-100 dark:before:bg-slate-800 before:dashed">
              {selectedTimelineDate && monthlyMetrics?.dailyGroups[selectedTimelineDate] && (
                ([...monthlyMetrics.dailyGroups[selectedTimelineDate]].sort((a, b) => new Date(a.check_in).getTime() - new Date(b.check_in).getTime())).map((s: any, idx: number, arr: any[]) => {
                  const checkIn = new Date(s.check_in);
                  const checkOut = s.check_out ? new Date(s.check_out) : null;
                  const prodHrs = checkOut ? (checkOut.getTime() - checkIn.getTime()) / 3600000 : 0;
                  let breakHrs = 0;
                  if (idx > 0) {
                    const prevOut = arr[idx-1].check_out ? new Date(arr[idx-1].check_out) : null;
                    if (prevOut) breakHrs = (checkIn.getTime() - prevOut.getTime()) / 3600000;
                  }

                  return (
                    <div key={s.id} className="space-y-12">
                      {breakHrs > 0 && (
                        <div className="relative">
                          <div className="absolute -left-[25px] top-1/2 -translate-y-1/2 size-4 rounded-full bg-slate-100 dark:bg-slate-800 border-4 border-white dark:border-slate-900 z-10" />
                          <div className="px-4 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-widest text-slate-500 w-fit">
                            Break: {formatDuration(breakHrs)}
                          </div>
                        </div>
                      )}

                      <div className="relative">
                        <div className="absolute -left-[25px] top-2 size-4 rounded-full bg-indigo-500 border-4 border-white dark:border-slate-900 z-10" />
                        <div className="flex items-start justify-between gap-4">
                           <div className="flex items-start gap-3">
                             <div className="space-y-1">
                               <p className="text-sm font-black text-slate-900 dark:text-white">In/Out Entry {idx + 1}(I)</p>
                               <p className="text-xs font-bold text-muted-foreground">{checkIn.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</p>
                               {s.check_in_address && (
                                 <p className="text-[10px] font-medium text-muted-foreground/80 mt-1 max-w-[220px] leading-tight">{s.check_in_address}</p>
                               )}
                               {s.metadata?.selfie && (
                                 <Dialog>
                                   <DialogTrigger asChild>
                                     <button onClick={(e) => e.stopPropagation()} className="mt-2 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 text-[10px] font-bold hover:bg-indigo-100 transition-colors shadow-sm border border-indigo-200/50 dark:border-indigo-800 w-fit">
                                       <Scan className="size-3" /> View Photo
                                     </button>
                                   </DialogTrigger>
                                   <DialogContent className="max-w-xs p-0 overflow-hidden bg-slate-950 border-slate-800 rounded-[2rem]">
                                     <img src={s.metadata.selfie} alt="Verification" className="w-full aspect-square object-cover" />
                                     <div className="p-4 text-center text-xs font-medium text-slate-400">
                                       Captured at {checkIn.toLocaleTimeString()}
                                     </div>
                                   </DialogContent>
                                 </Dialog>
                               )}
                             </div>
                             {s.check_in_lat && (
                               <a href={`https://www.google.com/maps?q=${s.check_in_lat},${s.check_in_lng}`} target="_blank" rel="noreferrer" 
                                  className="size-8 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 text-indigo-500 flex items-center justify-center hover:bg-indigo-500 hover:text-white transition-all border border-indigo-100 dark:border-indigo-500/20 shrink-0"
                                  title="Check-in Location">
                                 <MapPin className="size-3.5" />
                               </a>
                             )}
                           </div>
                           <div className="px-4 py-1.5 rounded-full bg-green-100 dark:bg-green-500/10 text-green-600 dark:text-green-400 text-[10px] font-black uppercase tracking-widest flex items-center gap-2 shrink-0">
                             {s.metadata?.punchSource === "QR" ? "Checked In (QR)" : "Checked In"}
                           </div>
                        </div>
                        
                        {prodHrs > 0 && (
                          <div className="mt-8 mb-8 relative">
                             <div className="px-4 py-1.5 rounded-full border border-indigo-100 dark:border-indigo-500/20 bg-indigo-50 dark:bg-indigo-500/10 text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400 w-fit">
                               Production: {formatDuration(prodHrs)}
                             </div>
                          </div>
                        )}

                        {checkOut && (
                          <div className="mt-12 relative">
                            <div className="absolute -left-[25px] top-2 size-4 rounded-full bg-rose-500 border-4 border-white dark:border-slate-900 z-10" />
                            <div className="flex items-start justify-between gap-4">
                               <div className="flex items-start gap-3">
                                 <div className="space-y-1">
                                   <p className="text-sm font-black text-slate-900 dark:text-white">In/Out Entry {idx + 1}(O)</p>
                                   <p className="text-xs font-bold text-muted-foreground">{checkOut.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</p>
                                   {s.check_out_address ? (
                                     <p className="text-[10px] font-medium text-muted-foreground/80 mt-1 max-w-[220px] leading-tight">{s.check_out_address}</p>
                                   ) : s.check_out_type === 'Forget Check Out' ? (
                                     <p className="text-[10px] font-medium text-rose-500/80 mt-1 max-w-[220px] leading-tight">System Generated (Forgot Checkout)</p>
                                   ) : s.check_out_type === 'Manual' ? (
                                     <p className="text-[10px] font-medium text-muted-foreground/80 mt-1 max-w-[220px] leading-tight">Location Unavailable</p>
                                   ) : (
                                     <p className="text-[10px] font-medium text-amber-500/80 mt-1 max-w-[220px] leading-tight">System Generated (Auto Checkout)</p>
                                   )}
                                   {s.metadata?.selfie_out && (
                                     <Dialog>
                                       <DialogTrigger asChild>
                                         <button onClick={(e) => e.stopPropagation()} className="mt-2 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-400 text-[10px] font-bold hover:bg-rose-100 transition-colors shadow-sm border border-rose-200/50 dark:border-rose-800 w-fit">
                                           <Scan className="size-3" /> View Photo
                                         </button>
                                       </DialogTrigger>
                                       <DialogContent className="max-w-xs p-0 overflow-hidden bg-slate-950 border-slate-800 rounded-[2rem]">
                                         <img src={s.metadata.selfie_out} alt="Verification" className="w-full aspect-square object-cover" />
                                         <div className="p-4 text-center text-xs font-medium text-slate-400">
                                           Captured at {checkOut.toLocaleTimeString()}
                                         </div>
                                       </DialogContent>
                                     </Dialog>
                                   )}
                                 </div>
                                 {s.check_out_lat && (
                                   <a href={`https://www.google.com/maps?q=${s.check_out_lat},${s.check_out_lng}`} target="_blank" rel="noreferrer" 
                                      className="size-8 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-500 flex items-center justify-center hover:bg-rose-500 hover:text-white transition-all border border-rose-100 dark:border-rose-500/20 shrink-0"
                                      title="Check-out Location">
                                     <MapPin className="size-3.5" />
                                   </a>
                                 )}
                               </div>
                               <div className={cn(
                                 "px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-2 shrink-0",
                                 s.check_out_type === "Automatic"
                                   ? "bg-amber-100 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400"
                                   : "bg-rose-100 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400"
                               )}>
                                 Checked Out ({s.check_out_type || "Manual"})
                               </div>
                            </div>
                          </div>
                        )}

                        {s.metadata && typeof s.metadata === "object" && (s.metadata as any).deviceInfo && (
                          <div className="text-[9px] font-mono font-bold text-muted-foreground mt-4 border-t pt-2 border-dashed border-slate-100 dark:border-slate-800">
                            Device: {(s.metadata as any).deviceInfo.os || "Unknown OS"} ({(s.metadata as any).deviceInfo.browser || "Unknown Browser"})
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function formatDuration(hours: number) {
  const h = Math.floor(hours);
  const m = Math.floor((hours % 1) * 60);
  return `${h.toString().padStart(2, '0')}h ${m.toString().padStart(2, '0')}m`;
}

function SummaryItem({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="p-4 md:p-5 flex flex-col gap-1">
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">{label}</p>
      <p className={cn("text-lg font-black tracking-tight tabular-nums", color || "text-slate-900 dark:text-white")}>{value}</p>
    </div>
  );
}

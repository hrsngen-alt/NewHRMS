import { useState } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Clock,
  CalendarDays,
  User,
  Zap,
  Scan,
  Stethoscope,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { useMyEmployee } from "@/hooks/useMyEmployee";
import { supabase } from "@/integrations/supabase/client";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";

export function MobileBottomNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, role } = useAuth();
  const { myEmployee } = useMyEmployee();
  const [quickOpen, setQuickOpen] = useState(false);

  const isReviewer = role === "admin" || role === "manager" || role === "hr";

  const { data: pendingCount = 0 } = useQuery({
    queryKey: ["mobile-nav-pending", user?.id, role, myEmployee?.full_name],
    enabled: !!user && isReviewer && (role !== "manager" || !!myEmployee?.full_name),
    staleTime: 30_000,
    queryFn: async () => {
      let lvQuery = (supabase.from("leaves") as any)
        .select("id, employees:employees!leaves_employee_id_fkey!inner(reporting_manager)")
        .ilike("status", "pending");
      let attQuery = (supabase.from("manual_attendance_requests" as any) as any)
        .select("id, employees(reporting_manager)")
        .ilike("status", "pending");

      if (role === "manager" && myEmployee?.full_name) {
        lvQuery = lvQuery.eq("employees.reporting_manager", myEmployee.full_name);
      }

      const [lv, att] = await Promise.all([lvQuery, attQuery]);
      const leavesList = (lv.data as any[]) || [];
      let attList = (att.data as any[]) || [];
      if (role === "manager" && myEmployee?.full_name) {
        attList = attList.filter((r: any) => r.employees?.reporting_manager === myEmployee.full_name);
      }
      return leavesList.length + attList.length;
    },
  });

  const leftItems = [
    { to: "/dashboard", label: "Home", icon: LayoutDashboard },
    { to: "/attendance", label: "Attendance", icon: Clock },
  ];

  const rightItems = [
    isReviewer
      ? { to: "/approvals", label: "Approvals", icon: ShieldCheck, badge: pendingCount }
      : { to: "/leaves", label: "Leaves", icon: CalendarDays, badge: 0 },
    { to: "/profile", label: "Profile", icon: User, badge: 0 },
  ];

  const quickActions = [
    {
      label: "Scan QR Check-In",
      desc: "Open instant QR attendance scanner",
      icon: Scan,
      color: "bg-indigo-600 text-white",
      to: "/dashboard",
      search: { scan: "1" },
      eventName: "hrms:open-qr-scanner",
    },
    {
      label: "Log Doctor Visit",
      desc: "Capture GPS & check in at clinic",
      icon: Stethoscope,
      color: "bg-sky-600 text-white",
      to: "/doctor-visits",
      search: { new: "1" },
      eventName: "hrms:new-doctor-visit",
    },
    {
      label: "Apply Leave",
      desc: "Submit casual, sick, or planned leave",
      icon: CalendarDays,
      color: "bg-rose-600 text-white",
      to: "/leaves",
      search: { apply: "1" },
      eventName: "hrms:apply-leave",
    },
    {
      label: "Expense Claim",
      desc: "Submit field travel & outstation bill",
      icon: Receipt,
      color: "bg-emerald-600 text-white",
      to: "/expenses",
    },
  ];

  return (
    <>
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800 pb-safe shadow-lg">
        <div className="grid grid-cols-5 items-center h-16 px-1.5">
          {leftItems.map((item) => {
            const isActive = location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "flex flex-col items-center justify-center h-full space-y-1 rounded-xl transition-colors",
                  isActive
                    ? "text-primary font-bold"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                )}
              >
                <item.icon className={cn("size-5", isActive && "animate-in zoom-in-75 duration-200")} />
                <span className="text-[10px] tracking-tight">{item.label}</span>
              </Link>
            );
          })}

          {/* Center Floating Quick Action Trigger */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              className="-mt-6 size-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/35 border-4 border-white dark:border-slate-900 flex items-center justify-center active:scale-95 transition-transform"
              aria-label="Quick Actions"
            >
              <Zap className="size-5 fill-current" />
            </button>
          </div>

          {rightItems.map((item) => {
            const isActive = location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "relative flex flex-col items-center justify-center h-full space-y-1 rounded-xl transition-colors",
                  isActive
                    ? "text-primary font-bold"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                )}
              >
                <div className="relative">
                  <item.icon className={cn("size-5", isActive && "animate-in zoom-in-75 duration-200")} />
                  {item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                      {item.badge > 9 ? "9+" : item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] tracking-tight">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* 1-Thumb Quick Action Drawer */}
      <Sheet open={quickOpen} onOpenChange={setQuickOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl px-5 pb-8 pt-6">
          <SheetHeader className="text-left pb-3">
            <SheetTitle className="text-base font-black flex items-center gap-2">
              <Zap className="size-4 text-amber-500" /> Quick Actions
            </SheetTitle>
            <SheetDescription className="text-xs">
              Jump directly to daily check-in, visits, leave, or claims.
            </SheetDescription>
          </SheetHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {quickActions.map((qa) => (
              <button
                key={qa.label}
                type="button"
                onClick={() => {
                  const alreadyOnPage = location.pathname.startsWith(qa.to);
                  setQuickOpen(false);
                  if (!alreadyOnPage) {
                    navigate({ to: qa.to as any, ...(qa.search ? { search: qa.search as any } : {}) });
                  }
                  if (qa.eventName) {
                    setTimeout(() => {
                      window.dispatchEvent(new CustomEvent(qa.eventName!));
                    }, 250);
                  }
                }}
                className="flex items-center gap-3.5 p-3.5 rounded-2xl border bg-slate-50/80 dark:bg-slate-900 hover:border-indigo-300 text-left transition-colors"
              >
                <div className={cn("size-10 rounded-xl flex items-center justify-center shrink-0 shadow-sm", qa.color)}>
                  <qa.icon className="size-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{qa.label}</p>
                  <p className="text-[11px] text-muted-foreground truncate">{qa.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

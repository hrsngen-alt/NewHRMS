import { useEffect, useState, useMemo } from "react";
import { Command } from "cmdk";
import { useNavigate } from "@tanstack/react-router";
import {
  Search,
  LayoutDashboard,
  Users,
  CalendarDays,
  Wallet,
  FileText,
  Settings,
  User,
  Clock,
  MapPin,
  Receipt,
  FileCheck,
  Megaphone,
  FolderOpen,
  Calendar as CalendarIcon,
  ShieldAlert,
  ShieldCheck,
  QrCode,
  Bug,
  IndianRupee,
  Activity,
  ArrowRight,
  TrendingUp,
  Sparkles,
  Zap,
  CheckCircle2,
  Lock,
  ChevronRight,
  UserCheck,
  CornerDownLeft,
  X
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

interface GlobalSearchProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type SearchCategory = "all" | "features" | "people" | "actions";

interface SearchFeatureItem {
  id: string;
  title: string;
  description: string;
  category: string;
  path: string;
  icon: any;
  keywords: string[];
  adminOnly?: boolean;
  badge?: string;
}

export function GlobalSearch({ open: controlledOpen, onOpenChange }: GlobalSearchProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<SearchCategory>("all");
  const navigate = useNavigate();
  const { role } = useAuth();
  const isAdmin = role === "admin";

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = (val: boolean) => {
    if (isControlled) {
      onOpenChange?.(val);
    } else {
      setUncontrolledOpen(val);
    }
    if (!val) {
      setQuery("");
      setActiveTab("all");
    }
  };

  // Keyboard shortcut listener for Cmd+K and Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen(!isOpen);
      } else if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  // Fetch employees for live people search
  const { data: employees = [], isLoading: isLoadingEmployees } = useQuery({
    queryKey: ["global-search-employees"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees" as any)
        .select("id, full_name, employee_code, designation, department, email, phone, photo_url, status")
        .order("full_name");
      if (error) {
        console.error("Master Search: failed to load employees", error);
        return [];
      }
      return (data as any[]) || [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const runCommand = (command: () => void) => {
    setOpen(false);
    command();
  };

  // Master catalog of all features and modules in NewHRMS
  const featureItems: SearchFeatureItem[] = useMemo(() => [
    {
      id: "dashboard",
      title: "Dashboard Overview",
      description: "Company metrics, quick widgets, attendance status & announcements",
      category: "Core Navigation",
      path: "/dashboard",
      icon: LayoutDashboard,
      keywords: ["home", "main", "analytics", "stats", "overview", "kpi"],
    },
    {
      id: "employees",
      title: "Employee Directory",
      description: "Manage employee records, profiles, departments and designations",
      category: "Human Resources",
      path: "/employees",
      icon: Users,
      keywords: ["staff", "team", "workers", "headcount", "roster", "add employee"],
    },
    {
      id: "employee-360",
      title: "Employee 360 Profile",
      description: "Complete individual dossier, history, salary, assets and timeline",
      category: "Human Resources",
      path: "/employee-360",
      icon: UserCheck,
      keywords: ["profile", "dossier", "full info", "employee details", "records"],
    },
    {
      id: "attendance",
      title: "Daily Attendance & Time Tracking",
      description: "Check-in/out records, timesheets, daily punches and shift tracking",
      category: "Time & Attendance",
      path: "/attendance",
      icon: Clock,
      keywords: ["punch", "check in", "check out", "clock", "timesheet", "timing", "shift"],
    },
    {
      id: "monthly-attendance",
      title: "Team Attendance Register",
      description: "Complete monthly attendance muster sheet, absent/present counts",
      category: "Time & Attendance",
      path: "/monthly-attendance",
      icon: CalendarIcon,
      keywords: ["team attendance", "monthly attendance", "muster", "monthly sheet", "attendance register", "month report", "present days"],
    },
    {
      id: "leaves",
      title: "Leave Management & Balances",
      description: "Apply for leaves, view balances (CL, SL, PL), manager approval workflows",
      category: "Time & Attendance",
      path: "/leaves",
      icon: CalendarDays,
      keywords: ["leave", "holiday", "vacation", "sick leave", "casual leave", "paid leave", "apply leave"],
    },
    {
      id: "approvals",
      title: "Manager Approvals Hub",
      description: "Review and approve pending team leaves, attendance corrections and claims",
      category: "Operations",
      path: "/approvals",
      icon: FileCheck,
      keywords: ["approve", "pending", "manager review", "requests", "workflow"],
    },
    {
      id: "expenses",
      title: "Expense Claims & 20-Day DA Batches",
      description: "Daily allowance, travel claims, lodging, petrol bills and batch reimbursement",
      category: "Expenses & Finance",
      path: "/expenses",
      icon: Receipt,
      keywords: ["travel", "da", "daily allowance", "claim", "bill", "reimbursement", "petrol", "hotel", "lodging"],
    },
    {
      id: "doctor-visits",
      title: "Doctor & Field Visits (DCR)",
      description: "Track field sales calls, doctor visits, chemist coverage and GPS check-ins",
      category: "Field Operations",
      path: "/doctor-visits",
      icon: MapPin,
      keywords: ["dcr", "doctor", "chemist", "field", "mr", "call report", "visit", "tour"],
    },
    {
      id: "reports-doctor-visits",
      title: "Doctor Visit Analytics & Reports",
      description: "Coverage analysis, doctor call frequencies and field performance reports",
      category: "Field Operations",
      path: "/reports-doctor-visits",
      icon: TrendingUp,
      keywords: ["visit report", "doctor analytics", "field coverage", "dcr report"],
    },
    {
      id: "payroll",
      title: "Payroll Processing",
      description: "Salary computation, earnings, deductions, PF, ESIC and payout run",
      category: "Payroll & Finance",
      path: "/payroll",
      icon: Wallet,
      keywords: ["salary", "payout", "earnings", "deductions", "run payroll", "net pay", "ctc"],
      adminOnly: true,
      badge: "Admin",
    },
    {
      id: "payslips",
      title: "My Payslips & Salary Slips",
      description: "Download monthly salary slips, tax summaries and earnings breakdown",
      category: "Payroll & Finance",
      path: "/payslips",
      icon: IndianRupee,
      keywords: ["payslip", "salary slip", "salary statement", "tax slip", "download payslip"],
    },
    {
      id: "salary-structure",
      title: "Salary Structure & CTC Config",
      description: "Configure CTC bands, Basic, HRA, DA, Special Allowances & PF rules",
      category: "Payroll & Finance",
      path: "/salary-structure",
      icon: Wallet,
      keywords: ["ctc", "salary bands", "hra", "basic", "allowance structure", "compensation"],
      adminOnly: true,
      badge: "Admin",
    },
    {
      id: "reports",
      title: "Reports & HR Analytics",
      description: "Custom HR reports, attendance exports, headcount metrics and audit trails",
      category: "Reports & Analytics",
      path: "/reports",
      icon: FileText,
      keywords: ["export", "csv", "excel", "analytics", "audit log", "reports", "insights"],
    },
    {
      id: "performance",
      title: "Performance Appraisals",
      description: "KPI tracking, quarterly appraisals, manager reviews and ratings",
      category: "Human Resources",
      path: "/performance",
      icon: Activity,
      keywords: ["appraisal", "kpi", "review", "goals", "rating", "performance"],
    },
    {
      id: "announcements",
      title: "SN Gene Bulletin & Announcements",
      description: "Company-wide circulars, notices, official announcements and updates",
      category: "Company & Culture",
      path: "/announcements",
      icon: Megaphone,
      keywords: ["notice", "circular", "news", "broadcast", "bulletin", "updates"],
    },
    {
      id: "documents",
      title: "Policy Hub & Documents",
      description: "Company policies, employee handbook, compliance guides and HR forms",
      category: "Company & Culture",
      path: "/documents",
      icon: FolderOpen,
      keywords: ["policy", "handbook", "guidelines", "compliance", "rules", "forms"],
    },
    {
      id: "holidays",
      title: "Holiday Calendar",
      description: "Company declared public holidays, national festivals and restricted leaves",
      category: "Company & Culture",
      path: "/holidays",
      icon: CalendarDays,
      keywords: ["holiday list", "calendar", "festival", "public holiday", "off days"],
    },
    {
      id: "directory",
      title: "Team Directory & Org Chart",
      description: "Visual corporate hierarchy, department tree, reporting lines and contacts",
      category: "Company & Culture",
      path: "/directory",
      icon: Users,
      keywords: ["org chart", "hierarchy", "contacts", "phone directory", "reporting tree"],
    },
    {
      id: "kiosk",
      title: "Attendance Kiosk & QR Scanner",
      description: "Tablet punch station, QR code scanner for office entrance attendance",
      category: "Time & Attendance",
      path: "/kiosk",
      icon: QrCode,
      keywords: ["kiosk", "qr punch", "scanner", "tablet mode", "office entrance"],
    },
    {
      id: "offer-letters",
      title: "Offer Letters & Onboarding",
      description: "Generate candidate offer letters, CTC attachments and appointment records",
      category: "Human Resources",
      path: "/offer-letters",
      icon: FileCheck,
      keywords: ["offer letter", "appointment", "new hire", "candidate", "joining letter"],
      adminOnly: true,
      badge: "Admin",
    },
    {
      id: "resignation",
      title: "Resignation & Offboarding",
      description: "Submit resignation, notice period tracking, clearance and exit interviews",
      category: "Human Resources",
      path: "/resignation",
      icon: User,
      keywords: ["exit", "resignation", "notice period", "separation", "relieving"],
    },
    {
      id: "feedback",
      title: "Safety, Whistleblower & Feedback",
      description: "Submit anonymous suggestions, safety concerns, POSH feedback or grievances",
      category: "Support & Safety",
      path: "/feedback",
      icon: ShieldAlert,
      keywords: ["whistleblower", "grievance", "complaint", "posh", "safety", "suggestion", "anonymous"],
    },
    {
      id: "bugs",
      title: "Bug Reports & System Support",
      description: "Submit technical tickets, log software glitches and track resolutions",
      category: "Support & Safety",
      path: "/bugs",
      icon: Bug,
      keywords: ["bug", "issue", "problem", "ticket", "support", "glitch", "error"],
    },
    {
      id: "access-control",
      title: "Access Control & RBAC Permissions",
      description: "Manage system roles (Admin, HR, Manager, Employee) and page privileges",
      category: "Administration",
      path: "/access-control",
      icon: ShieldCheck,
      keywords: ["rbac", "permissions", "roles", "admin rights", "manager rights"],
      adminOnly: true,
      badge: "Admin",
    },
    {
      id: "employee-access",
      title: "Employee Login & Credentials",
      description: "Manage user accounts, password resets, account locking and authentication",
      category: "Administration",
      path: "/employee-access",
      icon: Lock,
      keywords: ["passwords", "logins", "credentials", "auth", "accounts", "reset password"],
      adminOnly: true,
      badge: "Admin",
    },
    {
      id: "profile",
      title: "My Profile & Personal Details",
      description: "View and edit personal info, emergency contacts and profile picture",
      category: "Personal Account",
      path: "/profile",
      icon: User,
      keywords: ["my account", "my profile", "personal info", "password change", "avatar"],
    },
    {
      id: "settings",
      title: "System Settings",
      description: "Configure company branding, logo, timezone, theme and default policies",
      category: "Administration",
      path: "/settings",
      icon: Settings,
      keywords: ["preferences", "configuration", "logo", "theme", "branding", "settings"],
      adminOnly: true,
      badge: "Admin",
    },
  ], []);

  // Quick action shortcuts
  const quickActions = useMemo(() => [
    {
      title: "Punch Attendance / Check-In",
      desc: "Record your daily punch or check attendance status",
      icon: Clock,
      action: () => navigate({ to: "/attendance" }),
      category: "Quick Action",
      keywords: ["punch", "check in", "clock in", "attendance"],
    },
    {
      title: "Apply for Leave",
      desc: "Submit casual, sick, or earned leave request",
      icon: CalendarDays,
      action: () => navigate({ to: "/leaves" }),
      category: "Quick Action",
      keywords: ["apply leave", "take off", "vacation", "sick leave"],
    },
    {
      title: "File Travel / DA Expense Claim",
      desc: "Create a 20-day travel DA batch or claim reimbursement",
      icon: Receipt,
      action: () => navigate({ to: "/expenses" }),
      category: "Quick Action",
      keywords: ["claim", "expense", "bill", "da batch"],
    },
    {
      title: "Log Doctor Visit (DCR)",
      desc: "Submit daily doctor call report and chemist visit",
      icon: MapPin,
      action: () => navigate({ to: "/doctor-visits" }),
      category: "Quick Action",
      keywords: ["doctor visit", "chemist visit", "dcr", "field report"],
    },
    {
      title: "Download Latest Payslip",
      desc: "View and download your monthly salary statement",
      icon: IndianRupee,
      action: () => navigate({ to: "/payslips" }),
      category: "Quick Action",
      keywords: ["payslip", "salary slip", "salary"],
    },
    {
      title: "View Team Org Chart",
      desc: "Explore company hierarchy and reporting structure",
      icon: Users,
      action: () => navigate({ to: "/directory" }),
      category: "Quick Action",
      keywords: ["org chart", "team hierarchy", "directory"],
    },
  ], [navigate]);

  const trimmedQuery = query.trim().toLowerCase();
  const queryTerms = useMemo(
    () => trimmedQuery.split(/\s+/).filter(Boolean),
    [trimmedQuery]
  );

  const filteredEmployees = useMemo(() => {
    if (!trimmedQuery) return [];
    return employees
      .map((emp: any) => {
        const name = (emp.full_name || "").toLowerCase();
        const code = (emp.employee_code || "").toLowerCase();
        const designation = (emp.designation || "").toLowerCase();
        const department = (emp.department || "").toLowerCase();
        const email = (emp.email || "").toLowerCase();
        const phone = (emp.phone || "").toLowerCase();
        const haystack = `${name} ${code} ${designation} ${department} ${email} ${phone}`;

        if (!queryTerms.every((t) => haystack.includes(t))) return null;

        let score = 10;
        if (name === trimmedQuery || code === trimmedQuery) score = 100;
        else if (name.startsWith(trimmedQuery)) score = 90;
        else if (name.includes(trimmedQuery)) score = 75;
        else if (code.includes(trimmedQuery)) score = 60;
        else if (queryTerms.every((t) => name.includes(t))) score = 50;
        else if (designation.includes(trimmedQuery) || department.includes(trimmedQuery)) score = 30;

        return { emp, score };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.score - a.score || (a.emp.full_name || "").localeCompare(b.emp.full_name || ""))
      .map((x: any) => x.emp);
  }, [employees, trimmedQuery, queryTerms]);

  const filteredActions = useMemo(() => {
    if (!trimmedQuery) return [];
    return quickActions
      .map((act) => {
        const title = act.title.toLowerCase();
        const haystack = `${title} ${act.desc.toLowerCase()} ${act.keywords.join(" ").toLowerCase()}`;
        if (!queryTerms.every((t) => haystack.includes(t))) return null;

        let score = 10;
        if (title.startsWith(trimmedQuery)) score = 90;
        else if (title.includes(trimmedQuery)) score = 70;
        else if (act.keywords.some((k) => k.toLowerCase().includes(trimmedQuery))) score = 50;

        return { act, score };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.score - a.score)
      .map((x: any) => x.act);
  }, [quickActions, trimmedQuery, queryTerms]);

  const filteredFeatures = useMemo(() => {
    if (!trimmedQuery) return [];
    return featureItems
      .map((item) => {
        const title = item.title.toLowerCase();
        const haystack = `${title} ${item.description.toLowerCase()} ${item.category.toLowerCase()} ${item.keywords.join(" ").toLowerCase()}`;
        if (!queryTerms.every((t) => haystack.includes(t))) return null;

        let score = 10;
        if (title.startsWith(trimmedQuery)) score = 90;
        else if (title.includes(trimmedQuery)) score = 70;
        else if (item.keywords.some((k) => k.toLowerCase().includes(trimmedQuery))) score = 50;

        return { item, score };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.score - a.score)
      .map((x: any) => x.item);
  }, [featureItems, trimmedQuery, queryTerms]);

  const hasVisibleResults =
    (activeTab === "all" && (filteredEmployees.length > 0 || filteredActions.length > 0 || filteredFeatures.length > 0)) ||
    (activeTab === "people" && filteredEmployees.length > 0) ||
    (activeTab === "actions" && filteredActions.length > 0) ||
    (activeTab === "features" && filteredFeatures.length > 0);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-md flex items-start justify-center pt-[8vh] sm:pt-[12vh] px-3 sm:px-4 animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl overflow-hidden border border-border/80 flex flex-col max-h-[80vh] sm:max-h-[75vh] animate-in zoom-in-95 duration-150">
        <Command
          className="w-full h-full flex flex-col overflow-hidden"
          label="Keka Master Search"
          shouldFilter={false}
        >
          {/* Top Search Input Bar */}
          <div className="flex items-center gap-3 px-4 sm:px-6 py-4 border-b border-border/70 bg-slate-50/50 dark:bg-slate-900/50">
            <Search className="size-5 text-primary shrink-0 animate-pulse" />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              autoFocus
              className="flex h-10 w-full bg-transparent text-sm sm:text-base outline-none placeholder:text-muted-foreground/70 text-foreground font-medium"
              placeholder="Search features, employees, actions... (e.g., 'Payroll', 'EXP', 'Krupa')"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="size-6 rounded-full flex items-center justify-center text-muted-foreground hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
                title="Clear input"
              >
                <X className="size-3.5" />
              </button>
            )}
            <div className="hidden sm:flex items-center gap-1.5 text-[10px] font-black text-muted-foreground bg-slate-200/80 dark:bg-slate-800 px-2 py-1 rounded-md border border-border uppercase tracking-widest shrink-0">
              ESC
            </div>
          </div>

          {/* Category Filter Pills (shown only when user types) */}
          {trimmedQuery.length > 0 && (
            <div className="flex items-center gap-1.5 px-4 sm:px-6 py-2.5 border-b border-border/50 bg-slate-100/40 dark:bg-slate-900/40 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveTab("all")}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold transition-all shrink-0",
                  activeTab === "all"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-slate-200/60 dark:hover:bg-slate-800"
                )}
              >
                All Results ({filteredEmployees.length + filteredActions.length + filteredFeatures.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("features")}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shrink-0",
                  activeTab === "features"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-slate-200/60 dark:hover:bg-slate-800"
                )}
              >
                <Sparkles className="size-3" />
                Features ({filteredFeatures.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("people")}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shrink-0",
                  activeTab === "people"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-slate-200/60 dark:hover:bg-slate-800"
                )}
              >
                <Users className="size-3" />
                Employees ({filteredEmployees.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("actions")}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shrink-0",
                  activeTab === "actions"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-slate-200/60 dark:hover:bg-slate-800"
                )}
              >
                <Zap className="size-3" />
                Quick Actions ({filteredActions.length})
              </button>
            </div>
          )}

          {/* Results List */}
          <Command.List className="overflow-y-auto p-3 sm:p-4 space-y-4 max-h-[480px]">
            {!trimmedQuery ? (
              <div className="py-14 text-center px-4">
                <div className="size-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3">
                  <Search className="size-6 opacity-75" />
                </div>
                <p className="text-sm font-bold text-foreground">Type to search...</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  Start typing an employee name or ID to open their 360 profile, or search any HRMS feature.
                </p>
              </div>
            ) : !hasVisibleResults ? (
              <div className="py-16 text-center">
                <div className="size-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-muted-foreground flex items-center justify-center mx-auto mb-3">
                  <Search className="size-6 opacity-60" />
                </div>
                <p className="text-sm font-bold text-foreground">No matches found for &ldquo;{query}&rdquo;</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  Try searching with alternate terms like &ldquo;attendance&rdquo;, &ldquo;payroll&rdquo;, an employee ID like &ldquo;EMP1031&rdquo;, or an action like &ldquo;leave&rdquo;.
                </p>
              </div>
            ) : (
              <>
                {/* Live Employees / People Search (Visible when All or People is selected) */}
                {(activeTab === "all" || activeTab === "people") && filteredEmployees.length > 0 && (
                  <Command.Group
                    heading="Employees & Colleagues (360 Profile)"
                    className="text-[11px] font-black uppercase tracking-wider text-muted-foreground/80 px-2 mb-2"
                  >
                    <div className="space-y-1.5 mt-1.5">
                      {filteredEmployees.map((emp: any) => {
                        const initials = (emp.full_name || "EM")
                          .split(" ")
                          .map((n: string) => n[0])
                          .slice(0, 2)
                          .join("")
                          .toUpperCase();

                        return (
                          <Command.Item
                            key={emp.id}
                            value={emp.id}
                            onSelect={() =>
                              runCommand(() =>
                                navigate({
                                  to: "/employee-360",
                                  search: { id: emp.id } as any,
                                })
                              )
                            }
                            className="flex items-center justify-between p-2.5 sm:p-3 rounded-2xl text-foreground hover:bg-primary/5 hover:text-primary data-[selected='true']:bg-primary/10 data-[selected='true']:text-primary cursor-pointer transition-all border border-transparent hover:border-primary/20"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {emp.photo_url ? (
                                <img
                                  src={emp.photo_url}
                                  alt={emp.full_name}
                                  className="size-9 rounded-xl object-cover shrink-0 border"
                                />
                              ) : (
                                <div className="size-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 font-black text-xs flex items-center justify-center shrink-0">
                                  {initials}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-xs sm:text-sm font-bold truncate">{emp.full_name}</p>
                                  {emp.employee_code && (
                                    <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-muted-foreground shrink-0">
                                      {emp.employee_code}
                                    </span>
                                  )}
                                  <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 shrink-0">
                                    360 Profile
                                  </span>
                                </div>
                                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">
                                  {emp.designation || "Staff"} • {emp.department || "General"}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="hidden sm:inline-flex text-[10px] font-bold text-primary">
                                Open 360 Profile
                              </span>
                              <ChevronRight className="size-4 text-primary" />
                            </div>
                          </Command.Item>
                        );
                      })}
                    </div>
                  </Command.Group>
                )}

                {/* Quick Actions (Visible when All or Actions is selected) */}
                {(activeTab === "all" || activeTab === "actions") && filteredActions.length > 0 && (
                  <Command.Group
                    heading="Quick Actions"
                    className="text-[11px] font-black uppercase tracking-wider text-muted-foreground/80 px-2 mb-2"
                  >
                    <div className="space-y-1.5 mt-1.5">
                      {filteredActions.map((act) => {
                        const Icon = act.icon;
                        return (
                          <Command.Item
                            key={act.title}
                            value={`action-${act.title}`}
                            onSelect={() => runCommand(act.action)}
                            className="flex items-center justify-between p-2.5 sm:p-3 rounded-2xl text-foreground hover:bg-primary/5 hover:text-primary data-[selected='true']:bg-primary/10 data-[selected='true']:text-primary cursor-pointer transition-all border border-transparent hover:border-primary/20"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="size-9 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                                <Icon className="size-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-bold truncate">{act.title}</p>
                                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">{act.desc}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="hidden sm:inline-flex text-[9px] font-black px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                                Action
                              </span>
                              <CornerDownLeft className="size-3.5 text-muted-foreground/60" />
                            </div>
                          </Command.Item>
                        );
                      })}
                    </div>
                  </Command.Group>
                )}

                {/* Features & Modules (Visible when All or Features is selected) */}
                {(activeTab === "all" || activeTab === "features") && filteredFeatures.length > 0 && (
                  <Command.Group
                    heading="Features & Modules"
                    className="text-[11px] font-black uppercase tracking-wider text-muted-foreground/80 px-2 mb-2"
                  >
                    <div className="space-y-1.5 mt-1.5">
                      {filteredFeatures.map((item) => {
                        const Icon = item.icon;
                        return (
                          <Command.Item
                            key={item.id}
                            value={`feature-${item.id}`}
                            onSelect={() => runCommand(() => navigate({ to: item.path as any }))}
                            className="flex items-center justify-between p-2.5 sm:p-3 rounded-2xl text-foreground hover:bg-primary/5 hover:text-primary data-[selected='true']:bg-primary/10 data-[selected='true']:text-primary cursor-pointer transition-all border border-transparent hover:border-primary/20"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                <Icon className="size-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-xs sm:text-sm font-bold truncate">{item.title}</p>
                                  {item.badge && (
                                    <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 shrink-0">
                                      {item.badge}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">{item.description}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="hidden sm:inline-flex text-[9px] font-black uppercase tracking-wider text-muted-foreground/60 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                                {item.category}
                              </span>
                              <ArrowRight className="size-3.5 text-muted-foreground/50" />
                            </div>
                          </Command.Item>
                        );
                      })}
                    </div>
                  </Command.Group>
                )}
              </>
            )}
          </Command.List>
        </Command>

        {/* Footer with keyboard hints */}
        <div className="bg-slate-50 dark:bg-slate-900/60 border-t border-border/70 px-4 sm:px-6 py-2.5 flex items-center justify-between text-[11px] font-bold text-muted-foreground">
          <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
            <span className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded bg-background border border-border text-[9px] font-mono">↑</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-background border border-border text-[9px] font-mono">↓</kbd>
              Navigate
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded bg-background border border-border text-[9px] font-mono">↵</kbd>
              Open
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded bg-background border border-border text-[9px] font-mono">ESC</kbd>
              Close
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-[11px] font-bold text-muted-foreground hover:text-foreground transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

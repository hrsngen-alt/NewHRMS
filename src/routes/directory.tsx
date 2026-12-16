import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { OrgChart } from "@/components/OrgChart";
import { PageSkeleton, EmptyState } from "@/components/ui/page-states";
import {
  Search,
  Mail,
  Phone,
  Users,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Network,
  MessageCircle,
  Briefcase,
  Building2,
  UserCheck,
} from "lucide-react";
import { useState, useEffect, useMemo } from "react";
import { cn } from "@/lib/utils";
import { normalizeDepartment } from "@/lib/departments";

export const Route = createFileRoute("/directory")({
  component: () => (
    <AppShell>
      <DirectoryPage />
    </AppShell>
  ),
});

function buildWhatsAppUrl(phone: string, name: string) {
  let cleaned = phone.replace(/\D/g, "");
  if (cleaned.length === 10) cleaned = `91${cleaned}`;
  return `https://wa.me/${cleaned}?text=${encodeURIComponent(`Hi ${name}, reaching out via SN Gene HR!`)}`;
}

function DirectoryPage() {
  const [q, setQ] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"cards" | "table" | "org">("cards");
  const [selectedEmp, setSelectedEmp] = useState<any | null>(null);
  const [page, setPage] = useState(1);
  const perPage = 12;

  const { data: employees = [], isLoading } = useQuery({
    queryKey: ["employee-directory"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select(
          "id, full_name, department, designation, employee_code, email, phone, photo_url, status, reporting_manager, joining_date"
        )
        .eq("status", "active")
        .order("full_name");
      if (error) return [];
      return data || [];
    },
  });

  const departments = useMemo(() => {
    const map = new Map<string, number>();
    employees.forEach((e: any) => {
      const d = normalizeDepartment(e.department) || "General";
      map.set(d, (map.get(d) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [employees]);

  const filtered = useMemo(() => {
    return employees.filter((e: any) => {
      const deptNorm = normalizeDepartment(e.department) || "General";
      if (deptFilter !== "all" && deptNorm !== deptFilter) return false;
      if (!q.trim()) return true;
      const s = q.toLowerCase();
      return (
        e.full_name?.toLowerCase().includes(s) ||
        e.department?.toLowerCase().includes(s) ||
        e.designation?.toLowerCase().includes(s) ||
        e.email?.toLowerCase().includes(s) ||
        e.employee_code?.toLowerCase().includes(s)
      );
    });
  }, [employees, deptFilter, q]);

  useEffect(() => {
    setPage(1);
  }, [q, deptFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const paginatedEmployees = filtered.slice((page - 1) * perPage, page * perPage);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20">
      {/* ── HERO BANNER ── */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 md:p-7 shadow-xl border border-indigo-900/40 relative overflow-hidden">
        <div className="absolute -right-20 -top-20 size-64 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-indigo-200 mb-3">
              <Users className="size-3.5" /> {employees.length} Active Members • {departments.length} Departments
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
              Team Directory &amp; Org Chart
            </h1>
            <p className="text-xs sm:text-sm text-indigo-200/80 mt-1">
              Connect with colleagues, view reporting structure, and start calls or emails in one tap.
            </p>
          </div>

          <div className="relative w-full lg:w-80 shrink-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-indigo-200" />
            <Input
              placeholder="Search name, role, dept, or ID..."
              className="pl-10 h-11 rounded-xl bg-white/10 border-white/20 text-white placeholder:text-indigo-200/70 focus-visible:ring-indigo-400"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* ── DEPARTMENT FILTER PILLS & VIEW SWITCHER ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
          <button
            type="button"
            onClick={() => setDeptFilter("all")}
            className={cn(
              "px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition-colors",
              deptFilter === "all"
                ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                : "bg-card text-muted-foreground hover:text-foreground"
            )}
          >
            All ({employees.length})
          </button>
          {departments.map(([deptName, count]) => (
            <button
              key={deptName}
              type="button"
              onClick={() => setDeptFilter(deptName)}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition-colors",
                deptFilter === deptName
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                  : "bg-card text-muted-foreground hover:text-foreground"
              )}
            >
              {deptName} ({count})
            </button>
          ))}
        </div>

        <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as any)} className="shrink-0">
          <TabsList className="rounded-xl p-1">
            <TabsTrigger value="cards" className="rounded-lg gap-1.5 text-xs font-bold">
              <LayoutGrid className="size-3.5" /> Cards
            </TabsTrigger>
            <TabsTrigger value="table" className="rounded-lg gap-1.5 text-xs font-bold">
              <List className="size-3.5" /> Table
            </TabsTrigger>
            <TabsTrigger value="org" className="rounded-lg gap-1.5 text-xs font-bold">
              <Network className="size-3.5" /> Org Chart
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {isLoading ? (
        <PageSkeleton rows={6} />
      ) : (
        <Tabs value={viewMode} className="space-y-4">
          {/* ── CARD GRID VIEW ── */}
          <TabsContent value="cards" className="mt-0 space-y-5">
            {paginatedEmployees.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No teammates match your filter"
                description="Try clearing the search query or selecting All Departments."
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQ("");
                      setDeptFilter("all");
                    }}
                  >
                    Reset Filters
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {paginatedEmployees.map((e: any) => (
                  <div
                    key={e.id}
                    onClick={() => setSelectedEmp(e)}
                    className="rounded-2xl border bg-card p-5 shadow-sm hover:shadow-md hover:border-indigo-300 transition-all cursor-pointer flex flex-col justify-between gap-4 group"
                  >
                    <div className="flex items-start gap-3.5">
                      {e.photo_url ? (
                        <img
                          src={e.photo_url}
                          alt={e.full_name}
                          className="size-12 rounded-2xl object-cover border shrink-0 shadow-sm"
                        />
                      ) : (
                        <div className="size-12 rounded-2xl bg-gradient-to-br from-indigo-100 to-violet-100 dark:from-indigo-950 dark:to-violet-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-black text-lg shrink-0 border border-indigo-200/60 dark:border-indigo-800">
                          {e.full_name?.charAt(0)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="font-bold text-sm text-foreground group-hover:text-indigo-600 transition-colors truncate">
                          {e.full_name}
                        </h3>
                        <p className="text-xs text-muted-foreground truncate">
                          {e.designation || "Team Member"}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                            {normalizeDepartment(e.department) || "General"}
                          </span>
                          <span className="font-mono text-[10px] font-bold text-muted-foreground">
                            {e.employee_code}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-2 pt-3 border-t border-border/60"
                      onClick={(ev) => ev.stopPropagation()}
                    >
                      {e.email && (
                        <a
                          href={`mailto:${e.email}`}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold transition-colors"
                        >
                          <Mail className="size-3.5" /> Email
                        </a>
                      )}
                      {e.phone && (
                        <>
                          <a
                            href={`tel:${e.phone}`}
                            className="size-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors"
                            title={`Call ${e.phone}`}
                          >
                            <Phone className="size-3.5" />
                          </a>
                          <a
                            href={buildWhatsAppUrl(e.phone, e.full_name)}
                            target="_blank"
                            rel="noreferrer"
                            className="size-8 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center transition-colors"
                            title="Message on WhatsApp"
                          >
                            <MessageCircle className="size-3.5" />
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── TABLE VIEW ── */}
          <TabsContent value="table" className="mt-0">
            <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <Table className="w-full">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-6">Employee</TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead className="hidden md:table-cell">Department</TableHead>
                      <TableHead className="hidden md:table-cell">Designation</TableHead>
                      <TableHead className="hidden md:table-cell pr-6 text-right">Code</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedEmployees.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="p-4">
                          <EmptyState icon={Users} title="No teammates found" />
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedEmployees.map((e: any) => (
                        <TableRow
                          key={e.id}
                          onClick={() => setSelectedEmp(e)}
                          className="cursor-pointer"
                        >
                          <TableCell className="pl-6 py-3">
                            <div className="flex items-center gap-3">
                              {e.photo_url ? (
                                <img
                                  src={e.photo_url}
                                  alt={e.full_name}
                                  className="size-9 rounded-full object-cover border shrink-0"
                                />
                              ) : (
                                <div className="size-9 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-bold shrink-0">
                                  {e.full_name?.charAt(0)}
                                </div>
                              )}
                              <div>
                                <p className="font-bold text-sm">{e.full_name}</p>
                                <p className="text-[11px] text-muted-foreground md:hidden">
                                  {e.designation || "Team Member"} • {normalizeDepartment(e.department)}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {e.email && (
                              <a
                                href={`mailto:${e.email}`}
                                onClick={(ev) => ev.stopPropagation()}
                                className="hover:text-primary block truncate max-w-[200px]"
                              >
                                {e.email}
                              </a>
                            )}
                            {e.phone && (
                              <a
                                href={`tel:${e.phone}`}
                                onClick={(ev) => ev.stopPropagation()}
                                className="hover:text-primary block mt-0.5"
                              >
                                {e.phone}
                              </a>
                            )}
                          </TableCell>
                          <TableCell className="hidden md:table-cell">
                            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-bold">
                              {normalizeDepartment(e.department) || "General"}
                            </span>
                          </TableCell>
                          <TableCell className="hidden md:table-cell text-sm">
                            {e.designation || "N/A"}
                          </TableCell>
                          <TableCell className="hidden md:table-cell pr-6 text-right font-mono text-xs font-bold text-muted-foreground">
                            {e.employee_code || "—"}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </TabsContent>

          {/* ── ORG CHART VIEW ── */}
          <TabsContent value="org" className="mt-0">
            <div className="rounded-3xl border bg-card p-4 shadow-sm h-[580px]">
              <OrgChart employees={filtered} />
            </div>
          </TabsContent>
        </Tabs>
      )}

      {/* Pagination for Cards & Table */}
      {!isLoading && viewMode !== "org" && filtered.length > perPage && (
        <div className="flex items-center justify-between px-4 py-3 rounded-2xl border bg-card shadow-sm">
          <div className="text-xs sm:text-sm text-muted-foreground font-medium">
            Showing <span className="font-bold text-foreground">{(page - 1) * perPage + 1}</span> to{" "}
            <span className="font-bold text-foreground">
              {Math.min(page * perPage, filtered.length)}
            </span>{" "}
            of <span className="font-bold text-foreground">{filtered.length}</span> colleagues
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <div className="text-xs sm:text-sm font-bold w-12 text-center">
              {page} / {totalPages}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Quick Colleague Profile Drawer */}
      <Sheet open={!!selectedEmp} onOpenChange={(o) => !o && setSelectedEmp(null)}>
        <SheetContent side="right" className="w-full sm:max-w-[440px]">
          {selectedEmp && (
            <div className="space-y-6 pt-4">
              <SheetHeader className="text-left">
                <div className="flex items-center gap-4">
                  {selectedEmp.photo_url ? (
                    <img
                      src={selectedEmp.photo_url}
                      alt={selectedEmp.full_name}
                      className="size-16 rounded-2xl object-cover border shadow-md"
                    />
                  ) : (
                    <div className="size-16 rounded-2xl bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-black text-2xl">
                      {selectedEmp.full_name?.charAt(0)}
                    </div>
                  )}
                  <div>
                    <SheetTitle className="text-xl font-black">{selectedEmp.full_name}</SheetTitle>
                    <SheetDescription className="text-xs font-semibold">
                      {selectedEmp.designation || "Team Member"} • {selectedEmp.employee_code}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <div className="space-y-3 text-sm">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border flex items-center gap-3">
                  <Building2 className="size-4 text-indigo-600 shrink-0" />
                  <div>
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Department</p>
                    <p className="font-bold">{normalizeDepartment(selectedEmp.department) || "General"}</p>
                  </div>
                </div>
                {selectedEmp.reporting_manager && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border flex items-center gap-3">
                    <UserCheck className="size-4 text-indigo-600 shrink-0" />
                    <div>
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Reports To</p>
                      <p className="font-bold">{selectedEmp.reporting_manager}</p>
                    </div>
                  </div>
                )}
                {selectedEmp.email && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border flex items-center gap-3">
                    <Mail className="size-4 text-indigo-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Work Email</p>
                      <p className="font-bold truncate">{selectedEmp.email}</p>
                    </div>
                  </div>
                )}
                {selectedEmp.phone && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border flex items-center gap-3">
                    <Phone className="size-4 text-indigo-600 shrink-0" />
                    <div>
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Phone</p>
                      <p className="font-bold">{selectedEmp.phone}</p>
                    </div>
                  </div>
                )}
                {selectedEmp.joining_date && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border flex items-center gap-3">
                    <Briefcase className="size-4 text-indigo-600 shrink-0" />
                    <div>
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Joined On</p>
                      <p className="font-bold">{selectedEmp.joining_date}</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2">
                {selectedEmp.email && (
                  <Button asChild variant="outline" className="rounded-xl gap-1.5 text-xs font-bold">
                    <a href={`mailto:${selectedEmp.email}`}>
                      <Mail className="size-3.5" /> Email
                    </a>
                  </Button>
                )}
                {selectedEmp.phone && (
                  <>
                    <Button asChild variant="outline" className="rounded-xl gap-1.5 text-xs font-bold">
                      <a href={`tel:${selectedEmp.phone}`}>
                        <Phone className="size-3.5" /> Call
                      </a>
                    </Button>
                    <Button asChild className="rounded-xl gap-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white">
                      <a href={buildWhatsAppUrl(selectedEmp.phone, selectedEmp.full_name)} target="_blank" rel="noreferrer">
                        <MessageCircle className="size-3.5" /> WhatsApp
                      </a>
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

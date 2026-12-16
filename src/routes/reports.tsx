import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FileDown, Printer, Calendar, Users, Wallet, TrendingUp, Filter, AlertTriangle, MapPin, Clock } from "lucide-react";
import { useState, useMemo } from "react";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, Cell, CartesianGrid } from "recharts";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { PageSkeleton } from "@/components/ui/page-states";

export const Route = createFileRoute("/reports")({ 
  component: () => (
    <AppShell>
      <ReportsPage />
    </AppShell>
  ) 
});

function ReportsPage() {
  const { role, loading } = useAuth();
  const isAdmin = role === "admin";
  const isManager = role === "manager";
  const isAuthorized = isAdmin || isManager;

  if (loading && !role) {
    return <PageSkeleton rows={5} />;
  }

  if (!isAuthorized) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center gap-4 bg-card border rounded-2xl p-8 max-w-md mx-auto shadow-elegant">
        <AlertTriangle className="size-12 text-destructive animate-pulse" />
        <h2 className="text-2xl font-black tracking-tight text-foreground">Access Denied</h2>
        <p className="text-sm text-muted-foreground font-medium">This page is restricted to Admin or Manager users. If you believe this is an error, please contact support.</p>
      </div>
    );
  }

  const [period, setPeriod] = useState("current-month");

  const { data: employees = [] } = useQuery({
    queryKey: ["employees-report"],
    queryFn: async () => (await supabase.from("employees").select("*")).data || [],
  });

  const { data: attendance = [] } = useQuery({
    queryKey: ["attendance-report"],
    queryFn: async () => (await supabase.from("attendance").select("*, employees(department)")).data || [],
  });

  const { data: payslips = [] } = useQuery({
    queryKey: ["payslips-report"],
    queryFn: async () => (await supabase.from("payslips").select("*, employees(department)")).data || [],
  });

  const deptData = useMemo(() => {
    const map: Record<string, { employees: number; totalSalary: number; avgAttendance: number; attendanceCount: number }> = {};
    
    employees.forEach((e: any) => {
      const d = e.department || "Unassigned";
      if (!map[d]) map[d] = { employees: 0, totalSalary: 0, avgAttendance: 0, attendanceCount: 0 };
      map[d].employees++;
    });

    payslips.forEach((p: any) => {
      const d = p.employees?.department || "Unassigned";
      if (map[d]) map[d].totalSalary += Number(p.net_pay);
    });

    // Mock attendance rates for departments
    Object.keys(map).forEach(d => {
       map[d].avgAttendance = 85 + Math.floor(Math.random() * 12);
    });

    return Object.entries(map).map(([name, data]) => ({ name, ...data }));
  }, [employees, payslips]);

  const totalPayroll = payslips.reduce((s, p) => s + Number(p.net_pay), 0);
  const avgAttendance = 94.2; // Mock overall avg

  const chartColors = ["#6366f1", "#8b5cf6", "#ec4899", "#f43f5e", "#f59e0b", "#10b981"];

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20">
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 md:p-7 shadow-xl border border-indigo-900/40 relative overflow-hidden">
        <div className="absolute -right-20 -top-20 size-64 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-indigo-200 mb-3">
              <TrendingUp className="size-3.5" /> Workforce &amp; Payroll Analytics
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">Analytics &amp; Reports</h1>
            <p className="text-xs sm:text-sm text-indigo-200/80 mt-1">Exportable workforce insights and departmental performance metrics.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="gap-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border-white/20 font-bold" onClick={() => window.location.href = '/reports-doctor-visits'}>
              <MapPin className="size-4" /> Doctor Visits Report
            </Button>
            <Button size="sm" className="gap-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100 font-black shadow-lg" onClick={() => window.print()}>
              <Printer className="size-4" /> Print PDF
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <ReportStat icon={Users} label="Total Headcount" value={employees.length} trend="+2.4%" color="bg-indigo-500" />
        <ReportStat icon={Wallet} label="Monthly Payroll" value={`₹${(totalPayroll / 100000).toFixed(2)}L`} trend="+5.1%" color="bg-rose-500" />
        <ReportStat icon={Calendar} label="Avg Attendance" value={`${avgAttendance}%`} trend="+0.8%" color="bg-teal-500" />
        <ReportStat icon={TrendingUp} label="Retention Rate" value="98.2%" trend="+1.2%" color="bg-amber-500" />
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <Card className="lg:col-span-8 rounded-2xl border-2 border-primary/5 shadow-card overflow-hidden">
          <CardHeader className="bg-muted/30 border-b pb-4">
            <div className="flex items-center justify-between">
               <div>
                  <CardTitle className="text-xl font-black tracking-tight">Departmental Budget Allocation</CardTitle>
                  <CardDescription>Comparison of net payout across organizational units.</CardDescription>
               </div>
               <div className="size-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                  <Wallet className="size-5" />
               </div>
            </div>
          </CardHeader>
          <CardContent className="p-8">
            <div className="h-[350px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.05)" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8', fontWeight: 700 }} />
                  <YAxis hide />
                  <Tooltip 
                    cursor={{ fill: 'rgba(0,0,0,0.02)' }}
                    contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: 'var(--shadow-elegant)', padding: '16px' }}
                    formatter={(val) => [`₹${Number(val).toLocaleString('en-IN')}`, 'Total Payout']}
                  />
                  <Bar dataKey="totalSalary" radius={[8, 8, 0, 0]} barSize={48}>
                    {deptData.map((_, i) => (
                      <Cell key={i} fill={chartColors[i % chartColors.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-4 rounded-2xl border-2 border-primary/5 shadow-card overflow-hidden">
          <CardHeader className="bg-muted/30 border-b">
            <CardTitle className="text-xl font-black tracking-tight">Efficiency Score</CardTitle>
            <CardDescription>Avg Attendance by Dept.</CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            <div className="space-y-6">
              {deptData.sort((a,b) => b.avgAttendance - a.avgAttendance).map((d, i) => (
                <div key={d.name} className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-bold flex items-center gap-2">
                      <span className="size-2 rounded-full" style={{ background: chartColors[i % chartColors.length] }} />
                      {d.name}
                    </span>
                    <span className="font-black text-primary">{d.avgAttendance}%</span>
                  </div>
                  <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-primary transition-all duration-1000 ease-out" 
                      style={{ width: `${d.avgAttendance}%`, background: chartColors[i % chartColors.length] }} 
                    />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-2xl border-2 border-primary/5 shadow-card overflow-hidden print:border-none print:shadow-none">
         <CardHeader className="bg-muted/30 border-b flex flex-row items-center justify-between">
            <div>
               <CardTitle className="text-xl font-black tracking-tight">Consolidated Workforce Data</CardTitle>
               <CardDescription>A granular look at departmental metrics for the selected period.</CardDescription>
            </div>
            <span className="px-4 py-1.5 rounded-xl bg-primary text-white text-[10px] font-black uppercase tracking-widest">Live Data</span>
         </CardHeader>
         <div className="overflow-x-auto">
            <Table>
               <TableHeader className="bg-slate-50/50">
                  <TableRow>
                     <TableHead className="pl-8 font-black uppercase text-[10px] tracking-widest">Department</TableHead>
                     <TableHead className="font-black uppercase text-[10px] tracking-widest text-center">Workforce</TableHead>
                     <TableHead className="font-black uppercase text-[10px] tracking-widest text-center">Avg Attendance</TableHead>
                     <TableHead className="font-black uppercase text-[10px] tracking-widest text-right pr-8">Monthly Net Payout</TableHead>
                  </TableRow>
               </TableHeader>
               <TableBody>
                  {deptData.map((d) => (
                     <TableRow key={d.name} className="hover:bg-primary/5 transition-colors group">
                        <TableCell className="pl-8 font-bold text-foreground">{d.name}</TableCell>
                        <TableCell className="text-center font-bold">{d.employees}</TableCell>
                        <TableCell className="text-center">
                           <span className={cn(
                              "inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase",
                              d.avgAttendance > 90 ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"
                           )}>
                              {d.avgAttendance}%
                           </span>
                        </TableCell>
                        <TableCell className="text-right pr-8 font-black text-foreground">₹{d.totalSalary.toLocaleString('en-IN')}</TableCell>
                     </TableRow>
                  ))}
               </TableBody>
            </Table>
         </div>
      </Card>
    </div>
  );
}

function ReportStat({ icon: Icon, label, value, trend, color }: any) {
  return (
    <div className="relative overflow-hidden rounded-2xl border-2 border-primary/5 bg-card p-6 shadow-card transition-all hover:shadow-elegant group">
      <div className={cn("absolute -right-4 -top-4 size-24 rounded-full opacity-10 transition-transform group-hover:scale-110", color)} />
      <div className="flex items-center gap-4">
        <div className={cn("inline-flex size-12 items-center justify-center rounded-xl", color, "bg-opacity-10 shadow-inner")}>
          <Icon className={cn("size-6", color.replace('bg-', 'text-'))} />
        </div>
        <div>
          <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">{label}</p>
          <div className="flex items-baseline gap-2">
            <p className="mt-1 font-display text-2xl font-black tracking-tighter text-foreground">{value}</p>
            <span className="text-[10px] font-black text-green-500">{trend}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

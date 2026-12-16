import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CalendarDays, Gift, Plus, Edit2, Trash2, Send, FileSpreadsheet, LayoutGrid, List, CalendarPlus } from "lucide-react";
import { PageSkeleton, EmptyState } from "@/components/ui/page-states";
import { cn } from "@/lib/utils";
import * as XLSX from 'xlsx';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/holidays")({ component: () => <AppShell><HolidaysPage /></AppShell> });

function HolidaysPage() {
  const qc = useQueryClient();
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  const { data: holidays = [], isLoading } = useQuery<any[]>({
    queryKey: ["holidays"],
    queryFn: async () => {
      const { data, error } = await supabase.from("holidays" as any).select("*").order("date");
      if (error) return [];
      return (data as any[]) || [];
    },
  });

  const submitHoliday = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const fd = new FormData(e.currentTarget);
    
    try {
      const payload = {
        name: fd.get("name"),
        date: fd.get("date"),
        type: fd.get("type"),
        description: fd.get("description"),
      };

      if (editingItem) {
        const { error } = await supabase.from("holidays" as any).update(payload).eq("id", editingItem.id);
        if (error) throw error;
        toast.success("Holiday updated!");
      } else {
        const { error } = await supabase.from("holidays" as any).insert(payload);
        if (error) throw error;
        toast.success("Holiday added to calendar!");
      }

      setOpen(false);
      setEditingItem(null);
      qc.invalidateQueries({ queryKey: ["holidays"] });
    } catch (err: any) {
      toast.error(err.message || "Operation failed");
    } finally {
      setBusy(false);
    }
  };

  const deleteHoliday = async (id: string) => {
    if (!confirm("Are you sure you want to remove this holiday?")) return;
    try {
      const { error } = await supabase.from("holidays" as any).delete().eq("id", id);
      if (error) throw error;
      toast.success("Holiday removed");
      qc.invalidateQueries({ queryKey: ["holidays"] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);

    try {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const dataBuffer = evt.target?.result;
          const wb = XLSX.read(dataBuffer, { type: 'array', cellDates: true });
          const wsname = wb.SheetNames[0];
          const ws = wb.Sheets[wsname];
          const data = XLSX.utils.sheet_to_json(ws);

          if (!data.length) throw new Error("No data found in Excel sheet");

          const formatted = data.map((row: any) => {
            // Find keys case-insensitively and trim them
            const findValue = (possibleKeys: string[]) => {
              const key = Object.keys(row).find(k => 
                possibleKeys.some(pk => k.trim().toUpperCase() === pk.toUpperCase())
              );
              return key ? row[key] : null;
            };

            const name = findValue(['HOLIDAY NAME', 'NAME', 'HOLIDAY', 'TITLE']);
            const dateStr = findValue(['DATE', 'WHEN', 'HOLIDAY DATE']);
            const dayStr = findValue(['DAY', 'WEEKDAY']);
            const desc = findValue(['DESCRIPTION', 'REASON', 'NOTES']);
            
            if (!name || !dateStr) return null;

            // Handle Excel dates or string dates
            let date;
            try {
              if (dateStr instanceof Date) {
                date = dateStr.toISOString().split('T')[0];
              } else {
                const parsedDate = new Date(dateStr);
                if (isNaN(parsedDate.getTime())) return null;
                date = parsedDate.toISOString().split('T')[0];
              }
            } catch (e) {
              return null;
            }

            return {
              name: String(name).trim(),
              date: date,
              type: 'public',
              description: desc || (dayStr ? `Holiday on ${dayStr}` : "Public Holiday")
            };
          }).filter((item): item is { name: string; date: string; type: string; description: any; } => item !== null);

          if (formatted.length === 0) throw new Error("Could not find valid columns (Expected: DATE and HOLIDAY NAME)");

          const { error } = await supabase.from("holidays" as any).insert(formatted);
          if (error) throw error;

          toast.success(`Successfully imported ${formatted.length} holidays!`);
          qc.invalidateQueries({ queryKey: ["holidays"] });
        } catch (err: any) {
          console.error("Import Error:", err);
          toast.error(err.message || "Failed to process Excel file");
        } finally {
          setBusy(false);
          e.target.value = ''; 
        }
      };
      reader.readAsArrayBuffer(file);
    } catch (err: any) {
      toast.error("Failed to read file");
      setBusy(false);
    }
  };

  const todayMidnight = new Date(new Date().setHours(0, 0, 0, 0));
  const upcomingHolidays = holidays.filter((h: any) => new Date(`${String(h.date).slice(0, 10)}T00:00:00`) >= todayMidnight);
  const filteredHolidays = upcomingHolidays.filter((h: any) => typeFilter === "all" || h.type === typeFilter);
  const nextHoliday: any = upcomingHolidays[0] || null;
  const daysUntilNext = nextHoliday
    ? Math.max(
        0,
        Math.round(
          (new Date(`${String(nextHoliday.date).slice(0, 10)}T00:00:00`).getTime() - todayMidnight.getTime()) /
            (1000 * 60 * 60 * 24)
        )
      )
    : null;

  const downloadIcs = (h: any) => {
    const ymd = String(h.date).slice(0, 10).replace(/-/g, "");
    const nextDay = new Date(`${String(h.date).slice(0, 10)}T00:00:00`);
    nextDay.setDate(nextDay.getDate() + 1);
    const nextYmd = `${nextDay.getFullYear()}${String(nextDay.getMonth() + 1).padStart(2, "0")}${String(nextDay.getDate()).padStart(2, "0")}`;
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//SN Gene HR//Holidays//EN",
      "BEGIN:VEVENT",
      `UID:${h.id || ymd}@sngenehr`,
      `DTSTART;VALUE=DATE:${ymd}`,
      `DTEND;VALUE=DATE:${nextYmd}`,
      `SUMMARY:${h.name}`,
      `DESCRIPTION:${(h.description || "Company Holiday").replace(/\r?\n/g, " ")}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${String(h.name || "holiday").replace(/\s+/g, "_")}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Added ${h.name} calendar invite (.ics)`);
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20">
      {/* ── HOLIDAY COUNTDOWN HERO BANNER ── */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 md:p-7 shadow-xl border border-indigo-900/40 relative overflow-hidden">
        <div className="absolute -right-20 -top-20 size-64 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-indigo-200">
              <CalendarDays className="size-3.5" /> {upcomingHolidays.length} Upcoming Holiday{upcomingHolidays.length !== 1 ? "s" : ""}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">Holiday Calendar</h1>
            <p className="text-xs sm:text-sm text-indigo-200/80">Plan your time off around public and company holidays.</p>

            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <input type="file" id="holiday-import" className="hidden" accept=".xlsx, .xls, .csv" onChange={handleImport} disabled={busy} />
                <Button variant="outline" size="sm" onClick={() => document.getElementById('holiday-import')?.click()} disabled={busy} className="rounded-xl font-bold gap-2 bg-white/10 hover:bg-white/20 text-white border-white/20">
                  <FileSpreadsheet className="size-4" /> {busy ? "Importing..." : "Import Excel"}
                </Button>
                <Dialog open={open} onOpenChange={(v) => { if(!v) setEditingItem(null); setOpen(v); }}>
                  <DialogTrigger asChild>
                    <Button size="sm" className="rounded-xl font-black gap-2 bg-white text-slate-900 hover:bg-slate-100 shadow-lg">
                      <Plus className="size-4" /> Add Holiday
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="rounded-3xl p-8 border-2 border-primary/5 shadow-elegant max-w-xl">
                    <DialogHeader>
                      <DialogTitle className="text-2xl font-black tracking-tight">{editingItem ? "Edit Holiday" : "Schedule New Holiday"}</DialogTitle>
                      <DialogDescription>Add a public or company-wide holiday to the internal calendar.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={submitHoliday} className="space-y-6 mt-6">
                      <div className="space-y-2">
                        <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Holiday Name</Label>
                        <Input name="name" defaultValue={editingItem?.name} placeholder="e.g. Diwali, Christmas, Foundation Day" required className="h-12 rounded-xl border-2" />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Date</Label>
                          <Input type="date" name="date" defaultValue={editingItem?.date} required className="h-12 rounded-xl border-2" />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Type</Label>
                          <Select name="type" required defaultValue={editingItem?.type || "public"}>
                            <SelectTrigger className="h-12 rounded-xl border-2"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="public">Public Holiday</SelectItem>
                              <SelectItem value="company">Company Holiday</SelectItem>
                              <SelectItem value="optional">Optional Holiday</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Description (Optional)</Label>
                        <Textarea name="description" defaultValue={editingItem?.description} placeholder="Short note about the holiday..." className="min-h-[100px] rounded-xl border-2 p-4" />
                      </div>
                      <DialogFooter className="pt-6">
                        <Button type="submit" disabled={busy} className="w-full h-12 rounded-xl font-black gap-2">
                          {busy ? "Saving..." : <><Send className="size-4" /> {editingItem ? "Update Holiday" : "Add to Calendar"}</>}
                        </Button>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>
            )}
          </div>

          {nextHoliday && (
            <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4 sm:p-5 lg:min-w-[300px] flex items-center justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-indigo-200">Next Upcoming Holiday</p>
                <p className="text-lg font-black text-white mt-1">{nextHoliday.name}</p>
                <p className="text-xs text-indigo-200/80 mt-0.5">
                  {new Date(`${String(nextHoliday.date).slice(0, 10)}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => downloadIcs(nextHoliday)}
                  className="mt-2 h-7 px-2.5 text-[11px] font-bold text-white bg-white/10 hover:bg-white/20 rounded-lg gap-1.5"
                >
                  <CalendarPlus className="size-3.5" /> Add to Calendar
                </Button>
              </div>
              <div className="shrink-0 text-center px-3.5 py-2.5 rounded-2xl bg-indigo-500/30 border border-indigo-400/30">
                <p className="text-2xl font-black text-white leading-none">{daysUntilNext}</p>
                <p className="text-[10px] font-bold uppercase text-indigo-200 mt-1">
                  {daysUntilNext === 0 ? "Today!" : daysUntilNext === 1 ? "Day left" : "Days left"}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Filter Pills + View Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            { id: "all", label: `All (${upcomingHolidays.length})` },
            { id: "public", label: "Public" },
            { id: "company", label: "Company" },
            { id: "optional", label: "Optional" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTypeFilter(t.id)}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-bold border transition-colors whitespace-nowrap",
                typeFilter === t.id
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-card text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-xl border bg-muted/40 p-1">
          <button
            type="button"
            onClick={() => setViewMode("cards")}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors",
              viewMode === "cards" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"
            )}
          >
            <LayoutGrid className="size-3.5" /> Cards
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors",
              viewMode === "table" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"
            )}
          >
            <List className="size-3.5" /> Table
          </button>
        </div>
      </div>

      {isLoading ? (
        <PageSkeleton rows={5} />
      ) : filteredHolidays.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No upcoming holidays found"
          description="No holidays match the selected filter."
        />
      ) : viewMode === "cards" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredHolidays.map((h: any) => {
            const d = new Date(`${String(h.date).slice(0, 10)}T00:00:00`);
            const badgeColor =
              h.type === "public"
                ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                : h.type === "company"
                ? "bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300"
                : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300";

            return (
              <div key={h.id} className="rounded-2xl border bg-card p-5 shadow-sm hover:shadow-md hover:border-indigo-300 transition-all flex flex-col justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className={cn(
                    "w-14 h-14 rounded-2xl flex flex-col items-center justify-center shrink-0 text-white shadow-sm",
                    h.type === "public" ? "bg-indigo-600" : h.type === "company" ? "bg-teal-600" : "bg-amber-500"
                  )}>
                    <span className="text-[10px] font-bold uppercase tracking-wider opacity-85">
                      {d.toLocaleDateString("en-US", { month: "short" })}
                    </span>
                    <span className="text-xl font-black leading-none mt-0.5">{d.getDate()}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider", badgeColor)}>
                        {h.type}
                      </span>
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        {d.toLocaleDateString("en-US", { weekday: "short" })}
                      </span>
                    </div>
                    <h3 className="font-bold text-base text-foreground mt-1.5 truncate">{h.name}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                      {h.description || "Official company holiday"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-border/60">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => downloadIcs(h)}
                    className="h-7 px-2.5 text-xs font-bold text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 gap-1.5"
                  >
                    <CalendarPlus className="size-3.5" /> Add (.ics)
                  </Button>
                  {isAdmin && (
                    <div className="flex items-center gap-1">
                      <Button size="icon" variant="ghost" onClick={() => { setEditingItem(h); setOpen(true); }} className="size-7 rounded-lg">
                        <Edit2 className="size-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => deleteHoliday(h.id)} className="size-7 rounded-lg text-rose-600 hover:bg-rose-50">
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-primary/5 shadow-card overflow-hidden bg-card">
          <div className="overflow-x-auto">
            <Table className="w-full table-auto">
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="font-black text-[10px] uppercase tracking-widest py-4 pl-6">Holiday Name</TableHead>
                  <TableHead className="font-black text-[10px] uppercase tracking-widest py-4">Date</TableHead>
                  <TableHead className="hidden md:table-cell font-black text-[10px] uppercase tracking-widest py-4">Type</TableHead>
                  <TableHead className="hidden md:table-cell font-black text-[10px] uppercase tracking-widest py-4">Description</TableHead>
                  <TableHead className="font-black text-[10px] uppercase tracking-widest py-4 text-right pr-6">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredHolidays.map((h: any) => (
                  <TableRow key={h.id} className="group hover:bg-muted/30 transition-colors">
                    <TableCell className="font-bold pl-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className={cn(
                          "size-8 rounded-lg flex items-center justify-center text-white shrink-0",
                          h.type === 'public' ? "bg-indigo-500" : h.type === 'company' ? "bg-teal-500" : "bg-amber-500"
                        )}>
                          {h.type === 'public' ? <CalendarDays className="size-4" /> : <Gift className="size-4" />}
                        </div>
                        <span className="text-sm font-bold text-foreground">{h.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="font-medium text-muted-foreground text-xs sm:text-sm whitespace-nowrap">
                      {new Date(`${String(h.date).slice(0, 10)}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <span className={cn(
                        "px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-widest",
                        h.type === 'public' ? "bg-indigo-100 text-indigo-700" : h.type === 'company' ? "bg-teal-100 text-teal-700" : "bg-amber-100 text-amber-700"
                      )}>
                        {h.type}
                      </span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-muted-foreground font-medium max-w-xs truncate">
                      {h.description || "Public Holiday"}
                    </TableCell>
                    <TableCell className="text-right pr-6 py-4">
                      <div className="flex justify-end items-center gap-1">
                        <Button size="icon" variant="ghost" title="Download .ics" onClick={() => downloadIcs(h)} className="size-8 rounded-lg">
                          <CalendarPlus className="size-3.5" />
                        </Button>
                        {isAdmin && (
                          <>
                            <Button size="icon" variant="ghost" onClick={() => { setEditingItem(h); setOpen(true); }} className="size-8 rounded-lg hover:bg-primary/10 hover:text-primary">
                              <Edit2 className="size-3" />
                            </Button>
                            <Button size="icon" variant="ghost" onClick={() => deleteHoliday(h.id)} className="size-8 rounded-lg hover:bg-rose-100 hover:text-rose-600">
                              <Trash2 className="size-3" />
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}

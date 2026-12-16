import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Search, Trash2, Upload, Download, Users, Pencil, FileIcon, Eye, Clock, Calendar, FileText, AlertTriangle, ChevronLeft, ChevronRight, UserCog, CheckCircle2, UserX, Mail, ShieldCheck } from "lucide-react";
import { useState, useRef, useEffect, useMemo } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "../lib/utils";
import { STANDARD_DEPARTMENTS, normalizeDepartment } from "@/lib/departments";
import { getEmployeeKycStatus } from "@/lib/kyc";
import { PageSkeleton, EmptyState } from "@/components/ui/page-states";
import { InitiateExitDialog } from "@/components/InitiateExitDialog";

export const Route = createFileRoute("/employees")({ component: () => <AppShell><EmployeesPage /></AppShell> });

function EmployeesPage() {
  const qc = useQueryClient();
  const { role, user } = useAuth();
  const { hasPermission, isLoading: permsLoading } = usePermissions();
  const [q, setQ] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [kycFilter, setKycFilter] = useState<"all" | "incomplete" | "complete">("all");
  const [readinessFilter, setReadinessFilter] = useState<"all" | "active" | "pending_login" | "missing_email" | "exited">("all");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<any>(null);
  const [viewingEmployee, setViewingEmployee] = useState<any>(null);
  const [exitingEmployee, setExitingEmployee] = useState<any>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkEditOpen, setIsBulkEditOpen] = useState(false);
  const [bulkField, setBulkField] = useState<"reporting_manager" | "department" | "attendance_policy_id">("reporting_manager");
  const [bulkValue, setBulkValue] = useState<string>("");
  const fileRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);

  const { data: employees = [], isLoading } = useQuery({
    queryKey: ["employees"],
    queryFn: async () => {
      const { data: res, error } = await supabase.functions.invoke("employees-cached", {
        method: "GET",
      });
      if (error) throw error;
      if (!res) return [];
      const finalData = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
      return (finalData as any[]) || [];
    },
  });

  const { data: attendancePolicies = [] } = useQuery({
    queryKey: ["attendance-policies-for-bulk"],
    enabled: role === "admin",
    queryFn: async () => {
      const { data } = await (supabase as any).from("attendance_policies").select("id, name").order("name");
      return (data as any[]) || [];
    },
  });

  const { data: documents = [], refetch: fetchDocs } = useQuery({
    queryKey: ["employee_documents", editingEmployee?.id || viewingEmployee?.id],
    enabled: !!editingEmployee || !!viewingEmployee,
    queryFn: async () => {
      const targetId = editingEmployee?.id || viewingEmployee?.id;
      const { data, error } = await supabase.from("employee_documents" as any).select("*").eq("employee_id", targetId).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const departments = useMemo(() => {
    const set = new Set(employees.map(e => normalizeDepartment(e.department)).filter(Boolean));
    return Array.from(set).sort();
  }, [employees]);

  const [page, setPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  useEffect(() => {
    setPage(1);
  }, [q, deptFilter, kycFilter, readinessFilter]);

  useEffect(() => {
    if (employees.length > 0 && !open) {
      const params = new URLSearchParams(window.location.search);
      const editId = params.get("edit");
      if (editId) {
        const empToEdit = employees.find((e: any) => e.id === editId);
        if (empToEdit) {
          setEditingEmployee(empToEdit);
          setOpen(true);
          // Remove the query param so it doesn't reopen if the user closes it
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      }
    }
  }, [employees, open]);

  const employeeStats = useMemo(() => {
    const isExited = (e: any) => ["terminated", "resigned"].includes((e.status || "").toLowerCase());
    const active = employees.filter((e) => !isExited(e));
    return {
      activeCount: active.length,
      pendingLoginCount: active.filter((e) => !e.user_id).length,
      missingEmailCount: active.filter((e) => !e.email?.trim()).length,
      selfieCount: active.filter((e) => !!e.requires_selfie).length,
      exitedCount: employees.filter((e) => isExited(e)).length,
    };
  }, [employees]);

  const filtered = employees.filter((e) => {
    const matchesQ = `${e.full_name} ${e.email} ${e.employee_code} ${e.department ?? ""}`.toLowerCase().includes(q.toLowerCase());
    const matchesDept = deptFilter === "all" || normalizeDepartment(e.department) === deptFilter;
    if (!matchesQ || !matchesDept) return false;
    if (kycFilter !== "all") {
      const kyc = getEmployeeKycStatus(e);
      if (kycFilter === "incomplete" && kyc.isComplete) return false;
      if (kycFilter === "complete" && !kyc.isComplete) return false;
    }
    const exited = ["terminated", "resigned"].includes((e.status || "").toLowerCase());
    if (readinessFilter === "active" && exited) return false;
    if (readinessFilter === "exited" && !exited) return false;
    if (readinessFilter === "pending_login" && (exited || !!e.user_id)) return false;
    if (readinessFilter === "missing_email" && (exited || !!e.email?.trim())) return false;
    return true;
  });

  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const paginatedEmployees = useMemo(() => {
    const start = (page - 1) * ITEMS_PER_PAGE;
    return filtered.slice(start, start + ITEMS_PER_PAGE);
  }, [filtered, page]);

  const isAdmin = role === "admin";

  if (permsLoading) {
    return <PageSkeleton rows={6} />;
  }

  if (!hasPermission("Employee Directory", "manage")) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center gap-4 bg-card border rounded-2xl p-8 max-w-md mx-auto shadow-elegant">
        <AlertTriangle className="size-12 text-destructive animate-pulse" />
        <h2 className="text-2xl font-black tracking-tight text-foreground">Access Denied</h2>
        <p className="text-sm text-muted-foreground font-medium">This page is restricted. You do not have permission to manage the employee directory.</p>
      </div>
    );
  }

  const inviteEmployeeToPortal = async (emp: { email: string; full_name: string }) => {
    const { error: rpcError } = await supabase.rpc("create_invited_user", {
      p_email: emp.email,
      p_full_name: emp.full_name,
    });
    if (rpcError) throw rpcError;

    const { error } = await supabase.auth.resetPasswordForEmail(emp.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  };

  const renderPortalStatusBadge = (emp: any) => {
    const st = (emp.status || "").toLowerCase();
    if (st === "resigned" || st === "terminated") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          Exited
        </span>
      );
    }
    if (emp.login_enabled === false) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          Disabled
        </span>
      );
    }
    if (emp.user_id) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          <CheckCircle2 className="size-3" /> Active
        </span>
      );
    }
    return (
      <button
        type="button"
        disabled={busy}
        title="Click to send portal invite email"
        onClick={async () => {
          setBusy(true);
          try {
            await inviteEmployeeToPortal(emp);
            toast.success(`Portal invite sent to ${emp.email}`);
            qc.invalidateQueries({ queryKey: ["employees"] });
          } catch (err: any) {
            toast.error(err.message || "Failed to send invite");
          }
          setBusy(false);
        }}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-300 transition-colors"
      >
        <Mail className="size-3" /> Pending • Invite
      </button>
    );
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const fd = new FormData(e.currentTarget);
    const shouldAutoInvite = !editingEmployee && fd.get("send_portal_invite") === "true";
    fd.delete("send_portal_invite");
    const obj: any = {};
    fd.forEach((v, k) => { obj[k] = typeof v === "string" ? (v.trim() === "" ? null : v.trim()) : v; });
    if (obj.email) obj.email = String(obj.email).toLowerCase();
    // If HR changed the employee's email, unlink previous user_id so the old email can no longer log in
    if (editingEmployee && obj.email && (editingEmployee.email || "").trim().toLowerCase() !== obj.email) {
      obj.user_id = null;
    }
    if (obj.department) {
      obj.department = normalizeDepartment(obj.department);
    }
    ["basic_salary", "hra", "bonus", "pf_amount", "esic_amount", "gratuity_amount", "total_experience"].forEach((k) => { obj[k] = Number(obj[k] ?? 0); });
    if (obj.require_selfie === "true") obj.require_selfie = true;
    else if (obj.require_selfie === "false") obj.require_selfie = false;
    
    obj.conveyance = 0;
    obj.medical = 0;
    obj.special_allowance = 0;
    
    let error;
    if (editingEmployee) {
      const res = await supabase.from("employees").update(obj).eq("id", editingEmployee.id);
      error = res.error;
    } else {
      const res = await supabase.from("employees").insert(obj);
      error = res.error;
    }

    if (error) {
      if (error.code === "23505") {
        if (error.message.includes("email")) toast.error("An employee with this email already exists.");
        else if (error.message.includes("employee_code")) toast.error("This employee code is already taken.");
        else if (error.message.includes("pan_number")) toast.error("This PAN number is already registered.");
        else if (error.message.includes("aadhaar_number")) toast.error("This Aadhaar number is already registered.");
        else if (error.message.includes("uan_number")) toast.error("This UAN number is already registered.");
        else toast.error("This record already exists (duplicate unique field).");
      } else {
        toast.error(error.message);
      }
    } else {
      if (shouldAutoInvite && obj.email && obj.full_name) {
        try {
          await inviteEmployeeToPortal({ email: obj.email, full_name: obj.full_name });
          toast.success(`Employee added & portal invite sent to ${obj.email}!`);
        } catch (invErr: any) {
          toast.warning(`Employee added, but invite failed: ${invErr.message || "try Invite button later"}`);
        }
      } else {
        toast.success(`Employee ${editingEmployee ? "updated" : "added"}`);
      }
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["employees"] });
    }
    setBusy(false);
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this employee?")) return;
    const { error } = await supabase.from("employees").delete().eq("id", id);
    if (error) toast.error(error.message);
    else { toast.success("Employee deleted"); qc.invalidateQueries({ queryKey: ["employees"] }); }
  };

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingEmployee) return;
    setBusy(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${editingEmployee.id}/${Math.random()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from("employee_documents").upload(fileName, file);
      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage.from("employee_documents").getPublicUrl(fileName);
      
      const { error: dbError } = await supabase.from("employee_documents" as any).insert({
        employee_id: editingEmployee.id,
        document_name: file.name,
        document_url: publicUrl
      });
      if (dbError) throw dbError;

      toast.success("Document uploaded!");
      qc.invalidateQueries({ queryKey: ["employee_documents", editingEmployee.id] });
    } catch (err: any) {
      toast.error(err.message || "Failed to upload document");
    } finally {
      if (docRef.current) docRef.current.value = "";
      setBusy(false);
    }
  };

  const deleteDoc = async (doc: any) => {
    if (!confirm("Delete this document?")) return;
    setBusy(true);
    try {
      // Extract the path from the public URL to delete from storage
      const urlParts = doc.document_url.split('/employee_documents/');
      if (urlParts.length > 1) {
        const path = urlParts[1];
        const { error: storageError } = await supabase.storage.from("employee_documents").remove([path]);
        if (storageError) console.error("Storage delete error:", storageError);
      }

      const { error } = await supabase.from("employee_documents" as any).delete().eq("id", doc.id);
      if (error) throw error;
      
      toast.success("Document deleted");
      qc.invalidateQueries({ queryKey: ["employee_documents", editingEmployee?.id] });
    } catch (err: any) {
      toast.error(err.message || "Failed to delete document");
    } finally {
      setBusy(false);
    }
  };

  const downloadTemplate = () => {
    const ws = XLSX.utils.json_to_sheet([
      {
        "Full Name": "John Doe",
        "Email": "john.doe@pulsehr.com",
        "Phone": "9876543210",
        "Department": "Engineering",
        "Designation": "Software Engineer",
        "Joining Date": "2026-06-01",
        "PAN Number": "ABCDE1234F",
        "Aadhaar Number": "123456789012",
        "UAN Number": "100987654321",
        "Reporting Manager": "Jane Smith",
        "Bank Name": "HDFC Bank",
        "Bank Account": "50100123456789",
        "Bank IFSC": "HDFC0000123",
        "Basic Salary": 50000,
        "Bonus": 5000,
        "PF Amount": 1800,
        "ESIC Amount": 0,
        "Gratuity Amount": 0
      }
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Employees");
    XLSX.writeFile(wb, "employees_template.xlsx");
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const arrayBuffer = evt.target?.result as ArrayBuffer;
        const wb = XLSX.read(arrayBuffer, { type: "array", cellDates: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rawData = XLSX.utils.sheet_to_json(ws);
        
        // 1. Fetch all existing unique IDs to avoid duplicates
        const { data: existing } = await supabase
          .from("employees")
          .select("email, pan_number, aadhaar_number, uan_number");
        
        const existingEmails = new Set(existing?.map(e => e.email?.toLowerCase()) || []);
        const existingPans = new Set(existing?.map(e => e.pan_number?.toUpperCase()) || []);
        const existingAadhaars = new Set(existing?.map(e => e.aadhaar_number) || []);
        const existingUans = new Set(existing?.map(e => e.uan_number) || []);

        const processedEmails = new Set<string>();
        const processedPans = new Set<string>();

        let skippedCount = 0;
        const inserts = rawData.map((row: any) => {
          // Normalize keys for easier matching: "Full Name" -> "fullname"
          const n: any = {};
          for (const key in row) {
            const k = key.trim().toLowerCase().replace(/[\s_-]+/g, '');
            n[k] = row[key];
          }

          const get = (...variants: string[]) => {
            for (const v of variants) {
              const normalizedV = v.toLowerCase().replace(/[\s_-]+/g, '');
              if (n[normalizedV] !== undefined) return n[normalizedV];
            }
            return null;
          };

          const emp: any = {
            full_name: get("full_name", "name", "employee_name"),
            email: get("email", "work_email", "email_address"),
            phone: get("phone", "mobile", "contact_number"),
            department: get("department", "dept") ? normalizeDepartment(get("department", "dept")) : null,
            designation: get("designation", "role", "position"),
            joining_date: get("joining_date", "doj", "date_of_joining"),
            pan_number: get("pan_number", "pan", "pan_card")?.toString().toUpperCase(),
            aadhaar_number: get("aadhaar_number", "aadhaar", "adhaar")?.toString(),
            uan_number: get("uan_number", "uan")?.toString(),
            reporting_manager: get("reporting_manager", "manager", "supervisor"),
            bank_name: get("bank_name", "bank"),
            bank_account: get("bank_account", "account_number", "account")?.toString(),
            bank_ifsc: get("bank_ifsc", "ifsc", "ifsc_code"),
            basic_salary: Number(get("basic_salary", "basic", "monthly_basic") || 0),
            conveyance: 0,
            medical: 0,
            special_allowance: 0,
            bonus: Number(get("bonus", "monthly_bonus") || 0),
            pf_amount: Number(get("pf_amount", "pf", "pf_deduction") || 0),
            esic_amount: Number(get("esic_amount", "esic", "esic_deduction") || 0),
            gratuity_amount: Number(get("gratuity_amount", "gratuity", "gratuity_deduction") || 0),
          };
          return emp;
        }).filter(row => {
          if (!row.full_name || !row.email) {
            skippedCount++;
            return false;
          }

          const emailLower = row.email.toLowerCase();
          const panUpper = row.pan_number;

          // Skip if email exists in DB or is duplicate in current file
          if (existingEmails.has(emailLower) || processedEmails.has(emailLower)) {
            skippedCount++;
            return false;
          }

          // Skip if PAN exists in DB or is duplicate in current file
          if (panUpper && (existingPans.has(panUpper) || processedPans.has(panUpper))) {
            skippedCount++;
            return false;
          }

          // Skip if Aadhaar or UAN exist in DB
          if (row.aadhaar_number && existingAadhaars.has(row.aadhaar_number)) {
            skippedCount++;
            return false;
          }
          if (row.uan_number && existingUans.has(row.uan_number)) {
            skippedCount++;
            return false;
          }

          processedEmails.add(emailLower);
          if (panUpper) processedPans.add(panUpper);
          return true;
        });

        if (inserts.length === 0) {
          return toast.error(skippedCount > 0 ? `No new records found. ${skippedCount} skipped due to duplicates or missing data.` : "No valid rows found");
        }

        const { error } = await supabase
          .from("employees")
          .insert(inserts);
        
        if (error) {
          toast.error(error.message);
        } else {
          toast.success(`Import complete! ${inserts.length} added, ${skippedCount} skipped.`);
          qc.invalidateQueries({ queryKey: ["employees"] });
        }
      } catch (err) {
        console.error(err);
        toast.error("Error parsing file");
      } finally {
        if (fileRef.current) fileRef.current.value = "";
        setBusy(false);
      }
    };
    reader.readAsArrayBuffer(file);
  };



  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Style 1: Dark Indigo Hero Command Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 md:p-7 shadow-xl border border-indigo-900/40 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 size-72 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-24 size-64 rounded-full bg-sky-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold uppercase tracking-wider text-indigo-200">
              <Users className="size-3.5 text-indigo-300" /> Workforce Directory
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">Employees</h1>
            <p className="text-sm font-medium text-indigo-200/80">
              {isLoading ? "Fetching records..." : `Managing ${employees.length} workforce records · Login readiness, KYC & lifecycle controls`}
            </p>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
              <input type="file" accept=".xlsx, .xls, .csv" className="hidden" ref={fileRef} onChange={handleImport} />
              <Button variant="outline" className="h-10 gap-2 bg-white/10 hover:bg-white/20 text-white border-white/20 hover:text-white rounded-xl font-bold" onClick={downloadTemplate} disabled={busy}>
                <Download className="size-4" /> Template
              </Button>
              <Button variant="outline" className="h-10 gap-2 bg-white/10 hover:bg-white/20 text-white border-white/20 hover:text-white rounded-xl font-bold" onClick={() => fileRef.current?.click()} disabled={busy}>
                <Upload className="size-4" /> Import
              </Button>
            
            {selectedIds.size > 0 && (
              <>
                <Button
                  variant="outline"
                  className="h-10 gap-2 bg-emerald-500/20 border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/30 hover:text-white rounded-xl font-bold animate-in zoom-in duration-200"
                  disabled={busy}
                  onClick={() => {
                    setBulkValue("");
                    setIsBulkEditOpen(true);
                  }}
                >
                  <UserCog className="size-4" /> Bulk Edit ({selectedIds.size})
                </Button>
                <Button 
                  className="h-10 gap-2 bg-indigo-500 hover:bg-indigo-400 text-white rounded-xl font-bold animate-in zoom-in duration-200"
                  disabled={busy}
                  onClick={async () => {
                    const pending = employees.filter(e => selectedIds.has(e.id) && !e.user_id);
                    if (pending.length === 0) return toast.info("Selected employees already have accounts!");
                    if (!confirm(`Send welcome invites to ${pending.length} selected employees?`)) return;
                    
                    setBusy(true);
                    let success = 0;
                    let failed = 0;
                    for (const emp of pending) {
                      try {
                        // 1. Securely pre-create the user in auth.users
                        const { data: userId, error: rpcError } = await supabase.rpc('create_invited_user', {
                          p_email: emp.email,
                          p_full_name: emp.full_name
                        });
                        if (rpcError) throw rpcError;

                        // 2. Trigger the reset password / onboarding email
                        const { error } = await supabase.auth.resetPasswordForEmail(emp.email, {
                          redirectTo: `${window.location.origin}/reset-password`,
                        });
                        if (error) throw error;
                        success++;
                      } catch (err) {
                        console.error(`Failed to invite ${emp.email}:`, err);
                        failed++;
                      }
                    }
                    if (failed > 0) {
                      toast.success(`Invited ${success} employees. Failed to invite ${failed}.`);
                    } else {
                      toast.success(`Sent ${success} invites!`);
                    }
                    setSelectedIds(new Set());
                    setBusy(false);
                  }}
                >
                  <Users className="size-4" /> Invite Selected ({selectedIds.size})
                </Button>
              </>
            )}

            {/* Bulk Edit Selected Employees Dialog */}
            <Dialog open={isBulkEditOpen} onOpenChange={setIsBulkEditOpen}>
              <DialogContent className="sm:max-w-md rounded-2xl">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <UserCog className="size-5 text-primary" /> Bulk Update {selectedIds.size} Employee(s)
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Field to Update</Label>
                    <Select
                      value={bulkField}
                      onValueChange={(v: any) => {
                        setBulkField(v);
                        setBulkValue("");
                      }}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="reporting_manager">Reporting Manager</SelectItem>
                        <SelectItem value="department">Department</SelectItem>
                        <SelectItem value="attendance_policy_id">Attendance Policy</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">New Value</Label>
                    {bulkField === "department" ? (
                      <Select value={bulkValue} onValueChange={setBulkValue}>
                        <SelectTrigger><SelectValue placeholder="Select department..." /></SelectTrigger>
                        <SelectContent>
                          {STANDARD_DEPARTMENTS.map((d) => (
                            <SelectItem key={d} value={d}>{d}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : bulkField === "attendance_policy_id" ? (
                      <Select value={bulkValue} onValueChange={setBulkValue}>
                        <SelectTrigger><SelectValue placeholder="Select attendance policy..." /></SelectTrigger>
                        <SelectContent>
                          {attendancePolicies.map((p: any) => (
                            <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Select value={bulkValue} onValueChange={setBulkValue}>
                        <SelectTrigger><SelectValue placeholder="Select reporting manager..." /></SelectTrigger>
                        <SelectContent>
                          {employees
                            .filter((e) => (e.status || "").toLowerCase() === "active")
                            .map((e) => (
                              <SelectItem key={e.id} value={e.full_name}>{e.full_name} ({e.employee_code})</SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setIsBulkEditOpen(false)}>Cancel</Button>
                  <Button
                    disabled={busy || !bulkValue}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const ids = Array.from(selectedIds);
                        const patch =
                          bulkField === "department"
                            ? { department: normalizeDepartment(bulkValue) }
                            : bulkField === "attendance_policy_id"
                            ? { attendance_policy_id: bulkValue }
                            : { reporting_manager: bulkValue };
                        const { error } = await supabase.from("employees").update(patch).in("id", ids);
                        if (error) throw error;
                        toast.success(`Updated ${ids.length} employee(s) successfully.`);
                        setIsBulkEditOpen(false);
                        setSelectedIds(new Set());
                        qc.invalidateQueries({ queryKey: ["employees"] });
                      } catch (err: any) {
                        toast.error(err.message || "Bulk update failed");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {busy ? "Updating..." : "Apply to Selected"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Button
              variant="outline"
              className="h-10 gap-2 bg-white/10 hover:bg-white/20 text-white border-white/20 hover:text-white rounded-xl font-bold"
              disabled={busy || employees.length === 0}
              onClick={async () => {
                const pending = employees.filter(e => !e.user_id);
                if (pending.length === 0) return toast.info("All employees already have accounts!");
                if (!confirm(`Send welcome invites to ${pending.length} employees?`)) return;
                
                setBusy(true);
                let success = 0;
                let failed = 0;

                for (const emp of pending) {
                  try {
                    // 1. Securely pre-create the user in auth.users
                    const { data: userId, error: rpcError } = await supabase.rpc('create_invited_user', {
                      p_email: emp.email,
                      p_full_name: emp.full_name
                    });
                    if (rpcError) throw rpcError;

                    // 2. Trigger the reset password / onboarding email
                    const { error } = await supabase.auth.resetPasswordForEmail(emp.email, {
                      redirectTo: `${window.location.origin}/reset-password`,
                    });
                    if (error) throw error;
                    success++;
                  } catch (err) {
                    console.error(`Failed to invite ${emp.email}:`, err);
                    failed++;
                  }
                }

                toast.success(`Onboarding complete! ${success} invited, ${failed} failed.`);
                setBusy(false);
              }}
            >
              <Users className="size-4" /> Invite All
            </Button>
            
            {/* View Employee Dialog */}
            <Dialog open={!!viewingEmployee} onOpenChange={(val) => { if (!val) setViewingEmployee(null); }}>
              <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="text-2xl font-bold flex items-center gap-3 text-primary">
                    <Users className="size-6" /> Employee Profile
                  </DialogTitle>
                </DialogHeader>
                {viewingEmployee && (
                  <div className="mt-6 space-y-8">
                    <div className="flex flex-col md:flex-row items-center gap-8 pb-8 border-b border-slate-100 dark:border-slate-800">
                      <div className="w-28 h-36 rounded-[32px] shadow-2xl shadow-slate-200 dark:shadow-none overflow-hidden bg-white dark:bg-slate-800 flex items-center justify-center shrink-0 border-4 border-white dark:border-slate-700">
                        {(viewingEmployee as any).photo_url ? (
                          <img src={(viewingEmployee as any).photo_url} alt={viewingEmployee.full_name} className="size-full object-cover" />
                        ) : (
                          <div className="text-4xl font-black text-slate-200 uppercase">{viewingEmployee.full_name?.charAt(0)}</div>
                        )}
                      </div>
                      <div className="text-center md:text-left space-y-2">
                        <h2 className="text-3xl font-black tracking-tight text-slate-900 dark:text-white">{viewingEmployee.full_name}</h2>
                        <p className="text-slate-500 font-mono text-sm tracking-tight">{viewingEmployee.employee_code}</p>
                        <div className="mt-4 flex flex-wrap justify-center md:justify-start gap-2 pt-2">
                          <span className="px-4 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[10px] font-black uppercase tracking-widest border border-indigo-100 dark:border-indigo-500/20">{viewingEmployee.department}</span>
                          <span className="px-4 py-1.5 rounded-full bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-black uppercase tracking-widest border border-slate-100 dark:border-slate-700">{viewingEmployee.designation}</span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <section className="space-y-4">
                        <h3 className="text-sm font-bold uppercase tracking-widest text-muted-foreground border-l-4 border-primary pl-3">Personal & Contact</h3>
                        <div className="grid grid-cols-1 gap-3 text-sm ml-4">
                          <DetailItem label="Email" value={viewingEmployee.email} />
                          <DetailItem label="Phone" value={viewingEmployee.phone} isPhone employeeName={viewingEmployee.full_name} />
                          <DetailItem label="Date of Birth" value={viewingEmployee.date_of_birth} />
                          <DetailItem label="PAN" value={viewingEmployee.pan_number} />
                          <DetailItem label="Aadhaar" value={viewingEmployee.aadhaar_number} />
                          <DetailItem label="UAN" value={viewingEmployee.uan_number} />
                        </div>
                      </section>

                      <section className="space-y-4">
                        <h3 className="text-sm font-bold uppercase tracking-widest text-muted-foreground border-l-4 border-primary pl-3">Employment Details</h3>
                        <div className="grid grid-cols-1 gap-3 text-sm ml-4">
                          <DetailItem label="Joining Date" value={viewingEmployee.joining_date} />
                          <DetailItem label="Manager" value={viewingEmployee.reporting_manager} />
                          <DetailItem label="Status" value={viewingEmployee.status} badge />
                        </div>
                      </section>

                      <section className="space-y-4">
                        <h3 className="text-sm font-bold uppercase tracking-widest text-muted-foreground border-l-4 border-primary pl-3">Banking Info</h3>
                        <div className="grid grid-cols-1 gap-3 text-sm ml-4">
                          <DetailItem label="Bank Name" value={viewingEmployee.bank_name} />
                          <DetailItem label="Account" value={viewingEmployee.bank_account} />
                          <DetailItem label="IFSC" value={viewingEmployee.bank_ifsc} />
                        </div>
                      </section>

                      <section className="space-y-4">
                        <h3 className="text-sm font-bold uppercase tracking-widest text-muted-foreground border-l-4 border-primary pl-3">Salary Structure</h3>
                        <div className="grid grid-cols-1 gap-3 text-sm ml-4">
                          <DetailItem label="Basic Pay" value={`₹${Number(viewingEmployee.basic_salary).toLocaleString("en-IN")}`} />
                          <DetailItem label="HRA" value={`₹${Number(viewingEmployee.hra).toLocaleString("en-IN")}`} />
                          <DetailItem label="Monthly Bonus" value={`₹${Number(viewingEmployee.bonus || 0).toLocaleString("en-IN")}`} />
                          <div className="border-t border-b py-2 my-2 grid grid-cols-1 gap-2 bg-slate-50/50 p-2.5 rounded-lg border-slate-100">
                            <DetailItem label="Gross Salary" value={`₹${Number(
                              Number(viewingEmployee.basic_salary || 0) +
                              Number(viewingEmployee.hra || 0) +
                              Number(viewingEmployee.bonus || 0)
                            ).toLocaleString("en-IN")}`} />
                          </div>
                          <div className="flex flex-col gap-1 mt-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground/60">Deduction Details (Monthly)</span>
                            <div className="flex flex-wrap gap-2 mt-0.5">
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase border bg-slate-50 text-slate-700 border-slate-200">
                                PF: ₹{Number(viewingEmployee.pf_amount || 0).toLocaleString("en-IN")}
                              </span>
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase border bg-slate-50 text-slate-700 border-slate-200">
                                ESIC: ₹{Number(viewingEmployee.esic_amount || 0).toLocaleString("en-IN")}
                              </span>
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase border bg-slate-50 text-slate-700 border-slate-200">
                                Gratuity: ₹{Number(viewingEmployee.gratuity_amount || 0).toLocaleString("en-IN")}
                              </span>
                            </div>
                          </div>
                        </div>
                      </section>



                      <section className="md:col-span-2 space-y-4">
                        <h3 className="text-sm font-bold uppercase tracking-widest text-muted-foreground border-l-4 border-primary pl-3">Employee Documents</h3>
                        <div className="ml-4 border rounded-xl divide-y bg-slate-50/30 overflow-hidden">
                          {documents.length === 0 ? (
                            <div className="p-8 text-center text-sm text-muted-foreground italic">No documents uploaded for this employee.</div>
                          ) : documents.map((doc: any) => (
                            <div key={doc.id} className="flex items-center justify-between p-4 hover:bg-white/80 transition-colors">
                              <div className="flex items-center gap-4 overflow-hidden">
                                <div className="size-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                                  <FileText className="size-6" />
                                </div>
                                <div className="overflow-hidden">
                                  <p className="text-sm font-bold truncate">{doc.document_name}</p>
                                  <p className="text-[10px] text-muted-foreground uppercase font-black tracking-widest">{new Date(doc.created_at).toLocaleDateString()}</p>
                                </div>
                              </div>
                              <Button size="sm" variant="outline" asChild className="gap-2 shadow-none border-dashed">
                                <a href={doc.document_url} target="_blank" rel="noreferrer">
                                  <Eye className="size-4" /> View
                                </a>
                              </Button>
                            </div>
                          ))}
                        </div>
                      </section>
                    </div>
                  </div>
                )}
                <DialogFooter className="mt-8 pt-4 border-t gap-2">
                  {isAdmin && viewingEmployee && !["terminated", "resigned"].includes((viewingEmployee.status || "").toLowerCase()) && (
                    <Button
                      variant="destructive"
                      className="gap-2 mr-auto"
                      onClick={() => {
                        const target = viewingEmployee;
                        setViewingEmployee(null);
                        setExitingEmployee(target);
                      }}
                    >
                      <UserX className="size-4" /> Initiate Exit
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setViewingEmployee(null)}>Close Profile</Button>
                  <Button onClick={() => { setEditingEmployee(viewingEmployee); setViewingEmployee(null); setOpen(true); }}>Edit Record</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <InitiateExitDialog
              employee={exitingEmployee}
              open={!!exitingEmployee}
              onOpenChange={(val) => { if (!val) setExitingEmployee(null); }}
            />

            {/* Add/Edit Employee Dialog */}
            <Dialog open={open} onOpenChange={(val) => { setOpen(val); if (!val) setEditingEmployee(null); }}>
              <DialogTrigger asChild>
                <Button className="h-10 gap-2 bg-indigo-500 hover:bg-indigo-400 text-white rounded-xl font-black shadow-lg shadow-indigo-500/30" onClick={() => setEditingEmployee(null)}>
                  <Plus className="size-4" /> Add Employee
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="text-xl">{editingEmployee ? "Edit Employee" : "Add New Employee"}</DialogTitle>
                </DialogHeader>
                
                {editingEmployee ? (
                  <Tabs defaultValue="details" className="mt-4">
                    <TabsList className="grid w-full grid-cols-2 mb-4">
                      <TabsTrigger value="details">Details</TabsTrigger>
                      <TabsTrigger value="documents">Documents</TabsTrigger>
                    </TabsList>
                    <TabsContent value="details">
                      <EmployeeForm onSubmit={onSubmit} busy={busy} setOpen={setOpen} editingEmployee={editingEmployee} allEmployees={employees} />
                    </TabsContent>
                    <TabsContent value="documents" className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold">Attached Documents</h3>
                        <div>
                          <input type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" className="hidden" ref={docRef} onChange={handleDocUpload} />
                          <Button size="sm" onClick={() => docRef.current?.click()} disabled={busy} className="gap-2">
                            <Upload className="size-4" /> Upload
                          </Button>
                        </div>
                      </div>
                      <div className="border rounded-md divide-y">
                        {documents.length === 0 ? (
                          <div className="p-8 text-center text-sm text-muted-foreground">No documents uploaded yet.</div>
                        ) : documents.map((doc: any) => (
                          <div key={doc.id} className="flex items-center justify-between p-3 hover:bg-muted/30">
                            <div className="flex items-center gap-3 overflow-hidden">
                              <FileIcon className="size-5 text-primary shrink-0" />
                              <a href={doc.document_url} target="_blank" rel="noreferrer" className="text-sm font-medium hover:underline truncate">
                                {doc.document_name}
                              </a>
                            </div>
                            <div className="flex gap-1 shrink-0">
                              <Button size="icon" variant="ghost" asChild className="text-primary hover:text-primary">
                                <a href={doc.document_url} target="_blank" rel="noreferrer" title="View Document">
                                  <Eye className="size-4" />
                                </a>
                              </Button>
                              <Button size="icon" variant="ghost" onClick={() => deleteDoc(doc)} disabled={busy} className="text-destructive hover:bg-destructive/10" title="Delete Document">
                                <Trash2 className="size-4" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                      <DialogFooter className="mt-6 pt-4 border-t">
                        <Button variant="outline" className="w-full sm:w-auto" onClick={() => { setOpen(false); setEditingEmployee(null); }}>Finish & Close</Button>
                      </DialogFooter>
                    </TabsContent>
                  </Tabs>
                ) : (
                  <EmployeeForm onSubmit={onSubmit} busy={busy} setOpen={setOpen} editingEmployee={null} allEmployees={employees} />
                )}
              </DialogContent>
            </Dialog>
          </div>
          )}
        </div>

        {/* 4 Glass KPI Badges */}
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-6 pt-5 border-t border-white/10">
          <button
            type="button"
            onClick={() => setReadinessFilter(readinessFilter === "active" ? "all" : "active")}
            className={cn(
              "text-left rounded-2xl border backdrop-blur-md p-4 transition-all",
              readinessFilter === "active"
                ? "bg-indigo-500/25 border-indigo-400/50"
                : "bg-white/10 border-white/15 hover:bg-white/15"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-200">Active Staff</span>
              <Users className="size-4 text-indigo-300" />
            </div>
            <p className="text-2xl font-black tracking-tight text-white mt-1.5 tabular-nums">{employeeStats.activeCount}</p>
            <p className="text-[11px] font-medium text-indigo-200/75 mt-0.5">{departments.length} departments</p>
          </button>

          <button
            type="button"
            onClick={() => setReadinessFilter(readinessFilter === "pending_login" ? "all" : "pending_login")}
            className={cn(
              "text-left rounded-2xl border backdrop-blur-md p-4 transition-all",
              readinessFilter === "pending_login"
                ? "bg-amber-500/25 border-amber-400/50"
                : "bg-white/10 border-white/15 hover:bg-white/15"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-amber-200">Pending Login</span>
              <Mail className="size-4 text-amber-300" />
            </div>
            <p className="text-2xl font-black tracking-tight text-white mt-1.5 tabular-nums">{employeeStats.pendingLoginCount}</p>
            <p className="text-[11px] font-medium text-indigo-200/75 mt-0.5">{employeeStats.missingEmailCount} missing email</p>
          </button>

          <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-200">Selfie Auth</span>
              <ShieldCheck className="size-4 text-emerald-300" />
            </div>
            <p className="text-2xl font-black tracking-tight text-white mt-1.5 tabular-nums">{employeeStats.selfieCount}</p>
            <p className="text-[11px] font-medium text-indigo-200/75 mt-0.5">Live photo punch enabled</p>
          </div>

          <button
            type="button"
            onClick={() => setReadinessFilter(readinessFilter === "exited" ? "all" : "exited")}
            className={cn(
              "text-left rounded-2xl border backdrop-blur-md p-4 transition-all",
              readinessFilter === "exited"
                ? "bg-rose-500/25 border-rose-400/50"
                : "bg-white/10 border-white/15 hover:bg-white/15"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-rose-200">Exited / Left</span>
              <UserX className="size-4 text-rose-300" />
            </div>
            <p className="text-2xl font-black tracking-tight text-white mt-1.5 tabular-nums">{employeeStats.exitedCount}</p>
            <p className="text-[11px] font-medium text-indigo-200/75 mt-0.5">Resigned &amp; terminated</p>
          </button>
        </div>
      </div>

      {/* Readiness Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: "all", label: `All (${employees.length})` },
          { key: "active", label: `Active (${employeeStats.activeCount})` },
          { key: "pending_login", label: `Pending Login Setup (${employeeStats.pendingLoginCount})` },
          { key: "missing_email", label: `Missing Email (${employeeStats.missingEmailCount})` },
          { key: "exited", label: `Exited (${employeeStats.exitedCount})` },
        ].map((pill) => (
          <button
            key={pill.key}
            type="button"
            onClick={() => setReadinessFilter(pill.key as any)}
            className={cn(
              "px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all",
              readinessFilter === pill.key
                ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                : pill.key === "pending_login" && employeeStats.pendingLoginCount > 0
                ? "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100"
                : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50"
            )}
          >
            {pill.label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-card shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b bg-muted/20 px-4 py-1">
          <Search className="size-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employees..." className="border-0 bg-transparent shadow-none flex-1 min-w-[200px]" />
          <div className="h-6 w-px bg-border mx-2 hidden sm:block" />
          <Select value={deptFilter} onValueChange={setDeptFilter}>
            <SelectTrigger className="w-48 border-0 bg-transparent shadow-none focus:ring-0 text-xs font-semibold uppercase">
              <SelectValue placeholder="All Departments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Departments</SelectItem>
              {departments.map(d => (
                <SelectItem key={d} value={d || "none"}>{d}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="h-6 w-px bg-border mx-1 hidden sm:block" />
          <Select value={kycFilter} onValueChange={(v: any) => setKycFilter(v)}>
            <SelectTrigger className="w-44 border-0 bg-transparent shadow-none focus:ring-0 text-xs font-semibold uppercase">
              <SelectValue placeholder="All KYC Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All KYC Status</SelectItem>
              <SelectItem value="incomplete">Incomplete KYC (&lt;100%)</SelectItem>
              <SelectItem value="complete">Complete KYC (100%)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/30">
              <TableRow>
                {isAdmin && (
                  <TableHead className="w-12">
                    <input 
                      type="checkbox" 
                      className="size-4 rounded border-gray-300"
                      checked={paginatedEmployees.length > 0 && paginatedEmployees.every(e => selectedIds.has(e.id))}
                      onChange={(e) => {
                        const next = new Set(selectedIds);
                        if (e.target.checked) {
                          paginatedEmployees.forEach(e => next.add(e.id));
                        } else {
                          paginatedEmployees.forEach(e => next.delete(e.id));
                        }
                        setSelectedIds(next);
                      }}
                    />
                  </TableHead>
                )}
                <TableHead>Code</TableHead>
                <TableHead>Employee Name</TableHead>
                <TableHead>Work Email</TableHead>
                <TableHead>Department</TableHead>
                <TableHead className="text-center">Portal</TableHead>
                <TableHead className="text-center">KYC Status</TableHead>
                <TableHead className="text-right">Monthly Basic</TableHead>
                {isAdmin && <TableHead className="w-24"></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedEmployees.map((e) => {
                const kyc = getEmployeeKycStatus(e);
                return (
                <TableRow key={e.id} className={cn("group hover:bg-primary/5", selectedIds.has(e.id) && "bg-primary/5")}>
                  {isAdmin && (
                    <TableCell>
                      <input 
                        type="checkbox" 
                        className="size-4 rounded border-gray-300"
                        checked={selectedIds.has(e.id)}
                        onChange={() => {
                          const next = new Set(selectedIds);
                          if (next.has(e.id)) next.delete(e.id);
                          else next.add(e.id);
                          setSelectedIds(next);
                        }}
                      />
                    </TableCell>
                  )}
                  <TableCell className="font-mono text-xs">{e.employee_code}</TableCell>
                  <TableCell 
                    className="font-semibold cursor-pointer hover:text-primary hover:underline transition-colors" 
                    onClick={() => setViewingEmployee(e)}
                  >
                    {e.full_name}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{e.email}</TableCell>
                  <TableCell>{e.department}</TableCell>
                  <TableCell className="text-center">{renderPortalStatusBadge(e)}</TableCell>
                  <TableCell className="text-center">
                    <span
                      title={kyc.isComplete ? "All KYC & Bank fields complete" : `Missing: ${kyc.missingFields.join(", ")}`}
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black cursor-help",
                        kyc.isComplete
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : kyc.percent >= 70
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                          : "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                      )}
                    >
                      {kyc.isComplete && <CheckCircle2 className="size-3" />}
                      {kyc.percent}%
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-medium">₹{Number(e.basic_salary).toLocaleString("en-IN")}</TableCell>
                  {isAdmin && (
                    <TableCell>
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity justify-end">
                        {!e.user_id && (
                          <Button 
                            size="icon" 
                            variant="ghost" 
                            title="Invite to Portal" 
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await inviteEmployeeToPortal(e);
                                toast.success("Invite sent!");
                              } catch (err: any) {
                                toast.error(err.message || "Failed to send invite");
                              }
                              setBusy(false);
                            }}
                          >
                            <Plus className="size-4 text-indigo-600" />
                          </Button>
                        )}
                        <Button size="icon" variant="ghost" title="View Profile" onClick={() => setViewingEmployee(e)}>
                          <Eye className="size-4 text-primary" />
                        </Button>
                        <Button size="icon" variant="ghost" title="Edit Record" onClick={() => { setEditingEmployee(e); setOpen(true); }}>
                          <Pencil className="size-4 text-primary" />
                        </Button>
                        <Button size="icon" variant="ghost" title="Delete" onClick={() => remove(e.id)}>
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {/* Mobile Cards View */}
        <div className="block md:hidden divide-y divide-border">
          {paginatedEmployees.map((e) => (
            <div key={e.id} className={cn("p-4 space-y-3 transition-colors hover:bg-muted/10", selectedIds.has(e.id) && "bg-primary/5")}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  {isAdmin && (
                    <input 
                      type="checkbox" 
                      className="size-4 rounded border-gray-300 mt-1.5 shrink-0"
                      checked={selectedIds.has(e.id)}
                      onChange={() => {
                        const next = new Set(selectedIds);
                        if (next.has(e.id)) next.delete(e.id);
                        else next.add(e.id);
                        setSelectedIds(next);
                      }}
                    />
                  )}
                  <div className="size-10 rounded-full bg-gradient-to-tr from-primary/20 to-primary/5 border border-primary/10 flex items-center justify-center font-bold text-primary text-sm shrink-0">
                    {e.full_name ? e.full_name.trim().split(/\s+/).map((n: string) => n[0] || "").join("").toUpperCase().slice(0, 2) : ""}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm tracking-tight text-foreground cursor-pointer hover:text-primary hover:underline" onClick={() => setViewingEmployee(e)}>
                      {e.full_name}
                    </h3>
                    <p className="text-[10px] text-muted-foreground font-mono">{e.employee_code}</p>
                  </div>
                </div>
                
                {/* Actions */}
                {isAdmin && (
                  <div className="flex gap-1 shrink-0">
                    {!e.user_id && (
                      <Button 
                        size="icon" 
                        variant="ghost" 
                        className="h-8 w-8 text-indigo-600 hover:bg-indigo-50"
                        title="Invite to Portal" 
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const { data: userId, error: rpcError } = await supabase.rpc('create_invited_user', {
                              p_email: e.email,
                              p_full_name: e.full_name
                            });
                            if (rpcError) throw rpcError;

                            const { error } = await supabase.auth.resetPasswordForEmail(e.email, {
                              redirectTo: `${window.location.origin}/reset-password`,
                            });
                            if (error) throw error;
                            toast.success("Invite sent!");
                          } catch (err: any) {
                            toast.error(err.message || "Failed to send invite");
                          }
                          setBusy(false);
                        }}
                      >
                        <Plus className="size-4" />
                      </Button>
                    )}
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-primary" title="View Profile" onClick={() => setViewingEmployee(e)}>
                      <Eye className="size-4" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-primary" title="Edit Record" onClick={() => { setEditingEmployee(e); setOpen(true); }}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:bg-destructive/10" title="Delete" onClick={() => remove(e.id)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div className="col-span-2">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground/60 block">Email</span>
                  <span className="text-muted-foreground truncate block max-w-full font-medium">{e.email}</span>
                </div>
                <div>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground/60 block">Department</span>
                  <span className="font-semibold text-foreground">{e.department || "N/A"}</span>
                </div>
                <div>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground/60 block">Monthly Basic</span>
                  <span className="font-bold text-foreground">₹{Number(e.basic_salary).toLocaleString("en-IN")}</span>
                </div>
                <div className="col-span-2 flex items-center justify-between pt-1 border-t border-border/50">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground/60">Portal Access</span>
                  {renderPortalStatusBadge(e)}
                </div>
                <div className="col-span-2 flex items-center justify-between pt-1 border-t border-border/50">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground/60">KYC Completion</span>
                  {(() => {
                    const kyc = getEmployeeKycStatus(e);
                    return (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black",
                          kyc.isComplete
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                        )}
                      >
                        {kyc.percent}% {!kyc.isComplete && `(Missing: ${kyc.missingFields.slice(0, 2).join(", ")}${kyc.missingFields.length > 2 ? "..." : ""})`}
                      </span>
                    );
                  })()}
                </div>
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="p-4">
              <EmptyState
                icon={Users}
                title="No employees found"
                description="Try clearing the search query or department filter."
              />
            </div>
          )}
        </div>
        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t bg-muted/10 px-6 py-4">
            <div className="text-xs text-muted-foreground font-medium">
              Showing <span className="font-bold text-foreground">{(page - 1) * ITEMS_PER_PAGE + 1}</span> to{" "}
              <span className="font-bold text-foreground">
                {Math.min(page * ITEMS_PER_PAGE, filtered.length)}
              </span>{" "}
              of <span className="font-bold text-foreground">{filtered.length}</span> employees
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-8 p-0 rounded-lg"
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                <ChevronLeft className="size-4" />
              </Button>
              
              {/* Page numbers */}
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
                .map((p, idx, arr) => {
                  const showEllipsis = idx > 0 && p - arr[idx - 1] > 1;
                  return (
                    <div key={p} className="flex items-center gap-2">
                      {showEllipsis && (
                        <span className="text-xs text-muted-foreground px-1">...</span>
                      )}
                      <Button
                        variant={page === p ? "default" : "outline"}
                        size="sm"
                        className={cn(
                          "h-8 w-8 p-0 rounded-lg text-xs font-bold transition-all",
                          page === p ? "shadow-md text-white" : ""
                        )}
                        onClick={() => setPage(p)}
                      >
                        {p}
                      </Button>
                    </div>
                  );
                })}

              <Button
                variant="outline"
                size="sm"
                className="h-8 w-8 p-0 rounded-lg"
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DetailItem({ label, value, badge, isPhone, employeeName }: { label: string; value: any; badge?: boolean; isPhone?: boolean; employeeName?: string }) {
  if (!value) return null;
  
  const getWhatsAppLink = (phone: string, name: string) => {
    let cleaned = phone.replace(/\D/g, "");
    if (cleaned.length === 10) {
      cleaned = "91" + cleaned; // Default to India prefix
    }
    const text = `Hi ${name || 'there'}, just reaching out from HR SNGeneLab.`;
    return `https://wa.me/${cleaned}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] font-bold uppercase text-muted-foreground/60">{label}</span>
      {badge ? (
        <span className={cn(
          "w-fit px-2 py-0.5 rounded text-[10px] font-bold uppercase",
          value?.toString().toLowerCase() === 'active' ? "bg-green-100 text-green-700" : 
          value?.toString().toLowerCase() === 'resigned' ? "bg-red-100 text-red-700" : 
          "bg-slate-100 text-slate-700"
        )}>
          {value}
        </span>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-foreground font-medium">{value}</span>
          {isPhone && (
            <a 
              href={getWhatsAppLink(String(value), employeeName || '')} 
              target="_blank" 
              rel="noreferrer" 
              className="text-green-500 hover:text-green-600 transition-colors"
              title="Message on WhatsApp"
            >
              <svg className="size-4 fill-current" viewBox="0 0 24 24">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.662c1.746.953 3.71 1.455 5.703 1.456h.008c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
              </svg>
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function EmployeeForm({ onSubmit, busy, setOpen, editingEmployee, allEmployees = [] }: any) {
  const [basic, setBasic] = useState(editingEmployee?.basic_salary ?? 0);
  const [hra, setHra] = useState(editingEmployee?.hra ?? 0);
  const [bonus, setBonus] = useState(editingEmployee?.bonus ?? 0);
  const [pf, setPf] = useState(editingEmployee?.pf_amount ?? 0);
  const [esic, setEsic] = useState(editingEmployee?.esic_amount ?? 0);
  const [gratuity, setGratuity] = useState(editingEmployee?.gratuity_amount ?? 0);
  const [policyId, setPolicyId] = useState<string>(editingEmployee?.attendance_policy_id ?? "default");
  const [manager, setManager] = useState(editingEmployee?.reporting_manager ?? "None");
  const [requireSelfie, setRequireSelfie] = useState(editingEmployee?.require_selfie ?? false);
  const [sendPortalInvite, setSendPortalInvite] = useState(true);

  const departmentOptions = useMemo(() => {
    const list = new Set([
      ...STANDARD_DEPARTMENTS,
      ...allEmployees.map((e: any) => normalizeDepartment(e.department)).filter(Boolean)
    ]);
    return Array.from(list).sort();
  }, [allEmployees]);

  const [dept, setDept] = useState<string>(() => {
    if (editingEmployee?.department) {
      return normalizeDepartment(editingEmployee.department);
    }
    return "Marketing";
  });
  const [customDept, setCustomDept] = useState("");
  const isCustomDept = dept === "OTHER_CUSTOM";

  const { data: policies = [] } = useQuery({
    queryKey: ["attendance-policies"],
    queryFn: async () => {
      const { data } = await supabase.from("attendance_policies" as any).select("id, name");
      return data || [];
    }
  });

  useEffect(() => {
    setBasic(editingEmployee?.basic_salary ?? 0);
    setHra(editingEmployee?.hra ?? 0);
    setBonus(editingEmployee?.bonus ?? 0);
    setPf(editingEmployee?.pf_amount ?? 0);
    setEsic(editingEmployee?.esic_amount ?? 0);
    setGratuity(editingEmployee?.gratuity_amount ?? 0);
    setPolicyId(editingEmployee?.attendance_policy_id ?? "default");
    setManager(editingEmployee?.reporting_manager ?? "None");
    setRequireSelfie(editingEmployee?.require_selfie ?? false);

    if (editingEmployee?.department) {
      const norm = normalizeDepartment(editingEmployee.department);
      if (departmentOptions.includes(norm)) {
        setDept(norm);
        setCustomDept("");
      } else {
        setDept("OTHER_CUSTOM");
        setCustomDept(norm);
      }
    } else {
      setDept("Marketing");
      setCustomDept("");
    }
  }, [editingEmployee, departmentOptions]);

  const grossSalary = Number(basic || 0) + Number(hra || 0) + Number(bonus || 0);

  const personalFields = [
    ["full_name", "Full Name", true], ["email", "Work Email", true, "email"],
    ["phone", "Phone Number"], ["department", "Department"],
    ["designation", "Designation"], ["joining_date", "Joining Date", false, "date"],
    ["date_of_birth", "Date of Birth", false, "date"],
    ["pan_number", "PAN Card"], ["aadhaar_number", "Aadhaar Number"],
    ["uan_number", "UAN Number"], ["reporting_manager", "Reporting Manager"],
    ["bank_name", "Bank Name"], ["bank_account", "Account Number"],
    ["bank_ifsc", "IFSC Code"], ["total_experience", "Total Exp (Yrs)", false, "number"]
  ];

  return (
    <form onSubmit={onSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-5 mt-4">
      {personalFields.map(([name, label, req, type]) => (
        <div key={name as string} className={name === "full_name" || name === "email" ? "col-span-1 sm:col-span-2" : ""}>
          <Label htmlFor={name as string} className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 block">{label as string}</Label>
          {name === "reporting_manager" ? (
            <>
              <input type="hidden" name="reporting_manager" value={manager === "None" ? "" : manager} />
              <Select value={manager} onValueChange={setManager}>
                <SelectTrigger className="bg-muted/30 focus:bg-white h-10 border rounded-md">
                  <SelectValue placeholder="Select Manager" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="None">None</SelectItem>
                  {allEmployees.map((emp: any) => (
                    <SelectItem key={emp.id} value={emp.full_name}>{emp.full_name} ({emp.department})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          ) : name === "department" ? (
            <>
              <input type="hidden" name="department" value={isCustomDept ? customDept.trim() : dept} />
              <Select value={dept} onValueChange={setDept}>
                <SelectTrigger className="bg-muted/30 focus:bg-white h-10 border rounded-md">
                  <SelectValue placeholder="Select Department" />
                </SelectTrigger>
                <SelectContent>
                  {departmentOptions.map((d) => (
                    <SelectItem key={d} value={d}>{d}</SelectItem>
                  ))}
                  <SelectItem value="OTHER_CUSTOM">+ Add Custom Department...</SelectItem>
                </SelectContent>
              </Select>
              {isCustomDept && (
                <Input
                  placeholder="Type department name..."
                  value={customDept}
                  onChange={(e) => setCustomDept(e.target.value)}
                  className="bg-muted/30 focus:bg-white mt-2"
                  required
                />
              )}
            </>
          ) : (
            <Input 
              id={name as string} name={name as string} type={(type as string) || "text"} 
              required={Boolean(req)} className="bg-muted/30 focus:bg-white" 
              defaultValue={editingEmployee ? editingEmployee[name as string] : ""}
            />
          )}
        </div>
      ))}

      <div className="col-span-1 sm:col-span-2 border-t pt-4 mt-2">
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Attendance Settings</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 block">Attendance Policy</Label>
            <input type="hidden" name="attendance_policy_id" value={policyId === "default" ? "" : policyId} />
            <Select value={policyId} onValueChange={setPolicyId}>
              <SelectTrigger className="h-10 rounded-lg bg-muted/30 focus:bg-white border">
                <SelectValue placeholder="Default (Based on Department)" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Default (Based on Department)</SelectItem>
                {policies.map((p: any) => (
                  <SelectItem key={p.id} value={p.id}>{p.name} Policy</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 block">Require Selfie Check-In</Label>
            <input type="hidden" name="require_selfie" value={requireSelfie ? "true" : "false"} />
            <div className="flex items-center gap-3 h-10 px-3 bg-muted/30 border rounded-lg">
              <Switch checked={requireSelfie} onCheckedChange={setRequireSelfie} id="require_selfie" />
              <span className="text-sm font-semibold">{requireSelfie ? "Enabled" : "Disabled"}</span>
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">Forces employee to take a live photo.</p>
          </div>
          {!editingEmployee && (
            <div className="sm:col-span-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 block">Auto-Send Portal Invite Email</Label>
              <input type="hidden" name="send_portal_invite" value={sendPortalInvite ? "true" : "false"} />
              <div className="flex items-center justify-between gap-3 h-10 px-3 bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900 rounded-lg">
                <div className="flex items-center gap-3">
                  <Switch checked={sendPortalInvite} onCheckedChange={setSendPortalInvite} id="send_portal_invite" />
                  <span className="text-sm font-semibold">
                    {sendPortalInvite ? "Send onboarding invite immediately on save" : "Save only (invite later)"}
                  </span>
                </div>
                <Mail className="size-4 text-indigo-600 shrink-0" />
              </div>
            </div>
          )}
        </div>
      </div>
      
      <div className="col-span-1 sm:col-span-2 border-t pt-4 mt-2">
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Salary Structure</h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <Label htmlFor="basic_salary" className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 block">Basic Pay</Label>
            <Input 
              id="basic_salary" name="basic_salary" type="number" 
              className="bg-muted/30 focus:bg-white font-medium" 
              value={basic}
              onChange={(e) => setBasic(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <Label htmlFor="hra" className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 block">HRA</Label>
            <Input 
              id="hra" name="hra" type="number" 
              className="bg-muted/30 focus:bg-white font-medium" 
              value={hra}
              onChange={(e) => setHra(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <Label htmlFor="bonus" className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 block">Monthly Bonus</Label>
            <Input 
              id="bonus" name="bonus" type="number" 
              className="bg-muted/30 focus:bg-white font-medium" 
              value={bonus}
              onChange={(e) => setBonus(Number(e.target.value) || 0)}
            />
          </div>
        </div>
      </div>
      
      <div className="col-span-1 sm:col-span-2 bg-slate-50/50 border border-slate-100 rounded-xl p-4 mt-2 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/80 block">Calculated Gross Salary</span>
          <span className="text-xl font-black text-slate-900 mt-1 block">₹{grossSalary.toLocaleString("en-IN")}</span>
        </div>
        <div className="text-right text-[10px] text-muted-foreground font-medium leading-relaxed max-w-xs">
          Gross pay is the sum of Basic Pay, HRA, and Monthly Bonus.
        </div>
      </div>

      <div className="col-span-1 sm:col-span-2 border-t pt-4 mt-2">
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Deduction Details (Monthly Amounts)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 animate-in fade-in duration-300">
          <div>
            <Label htmlFor="pf_amount" className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 block">PF Deduction</Label>
            <Input 
              id="pf_amount" name="pf_amount" type="number" step="0.01"
              className="bg-muted/30 focus:bg-white font-medium" 
              value={pf}
              onChange={(e) => setPf(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <Label htmlFor="esic_amount" className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 block">ESIC Deduction</Label>
            <Input 
              id="esic_amount" name="esic_amount" type="number" step="0.01"
              className="bg-muted/30 focus:bg-white font-medium" 
              value={esic}
              onChange={(e) => setEsic(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <Label htmlFor="gratuity_amount" className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 block">Gratuity Deduction</Label>
            <Input 
              id="gratuity_amount" name="gratuity_amount" type="number" step="0.01"
              className="bg-muted/30 focus:bg-white font-medium" 
              value={gratuity}
              onChange={(e) => setGratuity(Number(e.target.value) || 0)}
            />
          </div>
        </div>
      </div>

      <DialogFooter className="col-span-1 sm:col-span-2 pt-4 border-t mt-2">
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        <Button type="submit" disabled={busy} className="px-8">{busy ? "Processing..." : "Save Details"}</Button>
      </DialogFooter>
    </form>
  );
}

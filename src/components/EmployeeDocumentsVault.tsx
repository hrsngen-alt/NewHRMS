import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  BookOpen,
  Briefcase,
  CheckCircle2,
  Eye,
  FileCheck,
  FileText,
  GraduationCap,
  Landmark,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";

export type DocCategory =
  | "Education"
  | "Identity & KYC"
  | "Employment"
  | "Banking & Statutory"
  | "HR Letters";

export const DOCUMENT_CATALOG: Record<
  DocCategory,
  { label: string; badgeClass: string; items: string[] }
> = {
  Education: {
    label: "Education & Qualifications",
    badgeClass: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800",
    items: [
      "10th Marksheet / SSC Certificate",
      "12th Marksheet / HSC Certificate",
      "Diploma / ITI Certificate",
      "Graduation Degree / Consolidated Marksheet",
      "Post-Graduation / Master's Degree",
      "Skill / Professional Certification",
    ],
  },
  "Identity & KYC": {
    label: "Identity & Address KYC",
    badgeClass: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
    items: [
      "Aadhaar Card (Front & Back)",
      "PAN Card",
      "Passport / Driving License / Voter ID",
      "Current Address Proof",
      "Passport Size Photograph",
    ],
  },
  Employment: {
    label: "Previous Employment",
    badgeClass: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800",
    items: [
      "Updated Resume / CV",
      "Previous Company Offer / Appointment Letter",
      "Experience & Relieving Letter",
      "Last 3 Months Payslips",
      "Form 16 / Tax Statement",
    ],
  },
  "Banking & Statutory": {
    label: "Banking, PF & ESIC",
    badgeClass: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800",
    items: [
      "Cancelled Cheque / Bank Passbook Front Page",
      "UAN / EPF Nomination Form",
      "ESIC Card / Form",
    ],
  },
  "HR Letters": {
    label: "HR Issued & Compliance",
    badgeClass: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800",
    items: [
      "Signed Offer Letter",
      "Appointment / Confirmation Letter",
      "NDA / Policy Acknowledgement",
      "Appraisal / Increment Letter",
      "Exit / Relieving / Full & Final",
    ],
  },
};

const CORE_HR_CHECKLIST: { label: string; category: DocCategory; docType: string; keywords: string[] }[] = [
  { label: "10th / 12th", category: "Education", docType: "10th Marksheet / SSC Certificate", keywords: ["10th", "12th", "ssc", "hsc", "secondary"] },
  { label: "Degree / Edu", category: "Education", docType: "Graduation Degree / Consolidated Marksheet", keywords: ["degree", "graduation", "bachelor", "master", "diploma", "education", "marksheet"] },
  { label: "Aadhaar Card", category: "Identity & KYC", docType: "Aadhaar Card (Front & Back)", keywords: ["aadhaar", "aadhar"] },
  { label: "PAN Card", category: "Identity & KYC", docType: "PAN Card", keywords: ["pan"] },
  { label: "Bank Proof", category: "Banking & Statutory", docType: "Cancelled Cheque / Bank Passbook Front Page", keywords: ["cheque", "passbook", "bank"] },
  { label: "Resume / CV", category: "Employment", docType: "Updated Resume / CV", keywords: ["resume", "cv"] },
  { label: "Experience Letter", category: "Employment", docType: "Experience & Relieving Letter", keywords: ["experience", "relieving"] },
  { label: "Offer Letter", category: "HR Letters", docType: "Signed Offer Letter", keywords: ["offer", "appointment"] },
];

function parseDocumentMeta(rawName: string): { category: DocCategory | "General"; displayName: string } {
  const name = (rawName || "Document").trim();
  const match = name.match(/^\[(Education|Identity & KYC|Employment|Banking & Statutory|HR Letters)\]\s*(.+)$/i);
  if (match) {
    const matchedCat = (Object.keys(DOCUMENT_CATALOG) as DocCategory[]).find(
      (c) => c.toLowerCase() === match[1].toLowerCase()
    );
    return {
      category: matchedCat || "General",
      displayName: match[2].trim(),
    };
  }

  const lower = name.toLowerCase();
  if (/10th|12th|ssc|hsc|degree|diploma|bachelor|master|marksheet|education|certificate/.test(lower)) {
    return { category: "Education", displayName: name };
  }
  if (/aadhaar|aadhar|pan|passport|voter|license|photo|kyc/.test(lower)) {
    return { category: "Identity & KYC", displayName: name };
  }
  if (/resume|cv|relieving|experience|form 16|payslip/.test(lower)) {
    return { category: "Employment", displayName: name };
  }
  if (/bank|cheque|passbook|uan|pf|esic/.test(lower)) {
    return { category: "Banking & Statutory", displayName: name };
  }
  if (/offer|appointment|nda|policy|appraisal|increment|termination/.test(lower)) {
    return { category: "HR Letters", displayName: name };
  }
  return { category: "General", displayName: name };
}

interface EmployeeDocumentsVaultProps {
  employeeId: string;
  employeeName?: string;
  canManage?: boolean;
}

export function EmployeeDocumentsVault({
  employeeId,
  employeeName,
  canManage = true,
}: EmployeeDocumentsVaultProps) {
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedCategory, setSelectedCategory] = useState<DocCategory>("Education");
  const [selectedDocType, setSelectedDocType] = useState<string>(DOCUMENT_CATALOG.Education.items[3]);
  const [customTitle, setCustomTitle] = useState("");
  const [filterCat, setFilterCat] = useState<"all" | DocCategory>("all");
  const [uploading, setUploading] = useState(false);

  const { data: documents = [], isLoading } = useQuery({
    queryKey: ["employee-360-documents", employeeId],
    enabled: !!employeeId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employee_documents" as any)
        .select("*")
        .eq("employee_id", employeeId)
        .order("created_at", { ascending: false });
      if (error) return [];
      return (data as any[]) || [];
    },
  });

  const parsedDocs = useMemo(
    () =>
      documents.map((doc: any) => ({
        ...doc,
        ...parseDocumentMeta(doc.document_name),
      })),
    [documents]
  );

  const filteredDocs = useMemo(() => {
    if (filterCat === "all") return parsedDocs;
    return parsedDocs.filter((d: any) => d.category === filterCat);
  }, [parsedDocs, filterCat]);

  const checklistStatus = useMemo(() => {
    return CORE_HR_CHECKLIST.map((item) => {
      const found = parsedDocs.some((d: any) => {
        const lower = String(d.document_name || "").toLowerCase();
        return item.keywords.some((kw) => lower.includes(kw));
      });
      return { ...item, uploaded: found };
    });
  }, [parsedDocs]);

  const handleCategoryChange = (cat: DocCategory) => {
    setSelectedCategory(cat);
    const items = DOCUMENT_CATALOG[cat].items;
    setSelectedDocType(items[0] || "Custom Document");
    setCustomTitle("");
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !employeeId) return;

    const docLabel =
      selectedDocType === "__custom__"
        ? customTitle.trim() || file.name
        : customTitle.trim()
        ? `${selectedDocType} (${customTitle.trim()})`
        : selectedDocType;

    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "pdf";
      const safeSlug = selectedCategory.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const storagePath = `${employeeId}/${safeSlug}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("employee_documents")
        .upload(storagePath, file);
      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from("employee_documents").getPublicUrl(storagePath);

      const storedName = `[${selectedCategory}] ${docLabel}`;
      const { error: dbError } = await supabase.from("employee_documents" as any).insert({
        employee_id: employeeId,
        document_name: storedName,
        document_url: publicUrl,
      });
      if (dbError) throw dbError;

      toast.success(`Uploaded "${docLabel}"`);
      setCustomTitle("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["employee-360-documents", employeeId] }),
        qc.invalidateQueries({ queryKey: ["employee_documents", employeeId] }),
      ]);
    } catch (err: any) {
      toast.error(err.message || "Failed to upload document");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
      setUploading(false);
    }
  };

  const handleDeleteDoc = async (doc: any) => {
    if (!confirm(`Delete "${doc.displayName}"?`)) return;
    try {
      const urlParts = String(doc.document_url || "").split("/employee_documents/");
      if (urlParts.length > 1) {
        await supabase.storage.from("employee_documents").remove([urlParts[1]]);
      }
      const { error } = await supabase.from("employee_documents" as any).delete().eq("id", doc.id);
      if (error) throw error;

      toast.success("Document deleted");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["employee-360-documents", employeeId] }),
        qc.invalidateQueries({ queryKey: ["employee_documents", employeeId] }),
      ]);
    } catch (err: any) {
      toast.error(err.message || "Failed to delete document");
    }
  };

  const getCategoryIcon = (cat: DocCategory | "General") => {
    switch (cat) {
      case "Education":
        return <GraduationCap className="size-4 text-indigo-600 dark:text-indigo-400" />;
      case "Identity & KYC":
        return <ShieldCheck className="size-4 text-emerald-600 dark:text-emerald-400" />;
      case "Employment":
        return <Briefcase className="size-4 text-amber-600 dark:text-amber-400" />;
      case "Banking & Statutory":
        return <Landmark className="size-4 text-sky-600 dark:text-sky-400" />;
      case "HR Letters":
        return <FileCheck className="size-4 text-purple-600 dark:text-purple-400" />;
      default:
        return <FileText className="size-4 text-slate-500" />;
    }
  };

  const uploadedChecklistCount = checklistStatus.filter((c) => c.uploaded).length;

  return (
    <div className="space-y-6">
      {/* HR Document Checklist Readiness */}
      <Card className="rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-50/70 dark:bg-slate-900/60 border-b pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base sm:text-lg font-black flex items-center gap-2">
              <BookOpen className="size-5 text-indigo-600" />
              HR &amp; Education Document Checklist
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              {employeeName ? `${employeeName} — ` : ""}Click any pending item below to upload that document directly.
            </CardDescription>
          </div>
          <Badge variant="outline" className="w-fit font-black text-xs px-3 py-1 bg-white dark:bg-slate-900">
            {uploadedChecklistCount} / {checklistStatus.length} Key Docs Ready
          </Badge>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-wrap gap-2">
            {checklistStatus.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  if (!canManage) return;
                  setSelectedCategory(item.category);
                  setSelectedDocType(item.docType);
                  setCustomTitle("");
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all",
                  item.uploaded
                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                    : "bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100"
                )}
              >
                {item.uploaded ? (
                  <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Upload className="size-3.5 text-amber-600 dark:text-amber-400" />
                )}
                {item.label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Upload New Education / HR Document */}
      {canManage && (
        <Card className="rounded-3xl border-2 border-indigo-100 dark:border-indigo-900/40 shadow-sm overflow-hidden">
          <CardHeader className="bg-indigo-50/50 dark:bg-indigo-950/20 border-b pb-4">
            <CardTitle className="text-base sm:text-lg font-black flex items-center gap-2 text-indigo-900 dark:text-indigo-200">
              <Upload className="size-5 text-indigo-600 dark:text-indigo-400" />
              Upload Education / HR Document
            </CardTitle>
            <CardDescription className="text-xs">
              Supports PDF, JPG, PNG, DOC, DOCX. Employees &amp; HR can upload degrees, marksheets, KYC, experience, and HR letters.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 sm:p-6 space-y-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Document Category
                </Label>
                <Select value={selectedCategory} onValueChange={(v) => handleCategoryChange(v as DocCategory)}>
                  <SelectTrigger className="h-11 rounded-xl bg-slate-50 dark:bg-slate-900 font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(DOCUMENT_CATALOG) as DocCategory[]).map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Document Type (HR Preset)
                </Label>
                <Select value={selectedDocType} onValueChange={setSelectedDocType}>
                  <SelectTrigger className="h-11 rounded-xl bg-slate-50 dark:bg-slate-900 font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DOCUMENT_CATALOG[selectedCategory].items.map((docItem) => (
                      <SelectItem key={docItem} value={docItem}>
                        {docItem}
                      </SelectItem>
                    ))}
                    <SelectItem value="__custom__">Other / Custom Document Name</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {selectedDocType === "__custom__" ? "Custom Document Title" : "Extra Note / Year (Optional)"}
                </Label>
                <Input
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder={selectedDocType === "__custom__" ? "e.g. B.Pharm Sem 8" : "e.g. 2021 Passout / Sem 1-6"}
                  className="h-11 rounded-xl bg-slate-50 dark:bg-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <p className="text-xs text-muted-foreground font-medium">
                Selected:{" "}
                <span className="font-bold text-foreground">
                  [{selectedCategory}] {selectedDocType === "__custom__" ? customTitle || "Custom Document" : selectedDocType}
                </span>
              </p>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                  className="hidden"
                  onChange={handleFileChange}
                />
                <Button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full sm:w-auto h-11 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-2 shadow-md shadow-indigo-500/20"
                >
                  <Upload className={cn("size-4", uploading && "animate-bounce")} />
                  {uploading ? "Uploading File..." : "Choose File & Upload"}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Uploaded Document Vault */}
      <Card className="rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-50/70 dark:bg-slate-900/60 border-b pb-4 space-y-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base sm:text-lg font-black flex items-center gap-2">
              <FileText className="size-5 text-indigo-600" />
              Uploaded Documents ({filteredDocs.length})
            </CardTitle>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["all", ...(Object.keys(DOCUMENT_CATALOG) as DocCategory[])] as const).map((cat) => {
              const count =
                cat === "all"
                  ? parsedDocs.length
                  : parsedDocs.filter((d: any) => d.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilterCat(cat)}
                  className={cn(
                    "px-3 py-1 rounded-full text-xs font-bold border transition-all",
                    filterCat === cat
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                      : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50"
                  )}
                >
                  {cat === "all" ? `All (${count})` : `${cat} (${count})`}
                </button>
              );
            })}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading documents...</div>
          ) : filteredDocs.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <GraduationCap className="size-10 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                No documents in this category yet
              </p>
              <p className="text-xs text-muted-foreground">
                Use the uploader above to attach education certificates, KYC proofs, or HR letters.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredDocs.map((doc: any) => {
                const badgeClass =
                  doc.category !== "General"
                    ? DOCUMENT_CATALOG[doc.category as DocCategory].badgeClass
                    : "bg-slate-100 text-slate-700 border-slate-200";
                return (
                  <div
                    key={doc.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                  >
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <div className="size-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                        {getCategoryIcon(doc.category)}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <p className="font-bold text-sm text-foreground truncate" title={doc.displayName}>
                          {doc.displayName}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold border", badgeClass)}>
                            {doc.category}
                          </span>
                          {doc.created_at && (
                            <span className="text-[11px] text-muted-foreground">
                              Uploaded {new Date(doc.created_at).toLocaleDateString("en-GB")}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        asChild
                        className="h-9 px-3 rounded-xl font-bold gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-900 dark:text-indigo-300"
                      >
                        <a href={doc.document_url} target="_blank" rel="noreferrer">
                          <Eye className="size-3.5" /> View / Download
                        </a>
                      </Button>
                      {canManage && (
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => handleDeleteDoc(doc)}
                          className="h-9 w-9 rounded-xl text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Delete Document"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

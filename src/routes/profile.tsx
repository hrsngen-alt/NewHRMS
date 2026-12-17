import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent } from "@/components/ui/card";
import {
  Building2,
  Mail,
  Phone,
  Calendar,
  Fingerprint,
  ShieldCheck,
  Download,
  Share2,
  Scan,
  Camera,
  Lock,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Briefcase,
  Landmark,
  CreditCard,
  UserCheck,
  Eye,
  EyeOff,
  RotateCw,
  Award,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "../lib/utils";
import { getEmployeeKycStatus } from "@/lib/kyc";
import { findEmployeeByRegisteredEmail } from "@/lib/employee-auth";
import { EmployeeDocumentsVault } from "@/components/EmployeeDocumentsVault";
import { PageSkeleton, EmptyState } from "@/components/ui/page-states";
import { useRef, useState, useEffect } from "react";
import { jsPDF } from "jspdf";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

export const Route = createFileRoute("/profile")({
  component: () => (
    <AppShell>
      <ProfilePage />
    </AppShell>
  ),
});

async function hashPin(pin: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(pin);
  const hashBuffer = await window.crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function maskSensitive(val?: string | null, showFull = false): string {
  if (!val) return "Not provided";
  const str = String(val).trim();
  if (showFull || str.length <= 4) return str;
  return `${"•".repeat(Math.max(4, str.length - 4))}${str.slice(-4)}`;
}

function ProfilePage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const cardRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showSensitive, setShowSensitive] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "kyc" | "security">("overview");

  const [passcodeEnabled, setPasscodeEnabled] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("pwa_passcode_enabled") === "true";
    }
    return false;
  });
  const [biometricsEnabled, setBiometricsEnabled] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("pwa_biometrics_enabled") === "true";
    }
    return false;
  });
  const [isBiometricsSupported, setIsBiometricsSupported] = useState(false);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [pinStep, setPinStep] = useState<"set" | "confirm" | "disable">("set");
  const [pinValue, setPinValue] = useState("");
  const [confirmPinValue, setConfirmPinValue] = useState("");
  const [verificationPinValue, setVerificationPinValue] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined" && window.PublicKeyCredential) {
      window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
        .then((available) => setIsBiometricsSupported(available))
        .catch(() => setIsBiometricsSupported(false));
    }
  }, []);

  const { data: employee, isLoading } = useQuery({
    queryKey: ["my-profile", user?.id, user?.email],
    enabled: !!user,
    queryFn: async () => {
      return await findEmployeeByRegisteredEmail(user?.email);
    },
  });

  const handlePasscodeToggle = (checked: boolean) => {
    if (checked) {
      setPinStep("set");
      setPinValue("");
      setConfirmPinValue("");
      setIsPinModalOpen(true);
    } else {
      setPinStep("disable");
      setVerificationPinValue("");
      setIsPinModalOpen(true);
    }
  };

  const handleBiometricsToggle = async (checked: boolean) => {
    if (checked) {
      if (!passcodeEnabled) {
        toast.error("Please enable a Passcode lock first before configuring biometrics.");
        return;
      }
      await registerBiometrics();
    } else {
      localStorage.setItem("pwa_biometrics_enabled", "false");
      setBiometricsEnabled(false);
      toast.success("Biometric lock disabled");
    }
  };

  const registerBiometrics = async () => {
    try {
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);
      const userId = new Uint8Array(16);
      window.crypto.getRandomValues(userId);

      const credential = await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: {
            name: "SN Gene HR",
            id: window.location.hostname,
          },
          user: {
            id: userId,
            name: employee?.email || "user@sngene.com",
            displayName: employee?.full_name || "User",
          },
          pubKeyCredParams: [
            { alg: -7, type: "public-key" },
            { alg: -257, type: "public-key" },
          ],
          authenticatorSelection: {
            authenticatorAttachment: "platform",
            userVerification: "required",
          },
          timeout: 60000,
        },
      });

      if (credential) {
        localStorage.setItem("pwa_biometrics_enabled", "true");
        setBiometricsEnabled(true);
        toast.success("Biometric authentication enabled successfully!");
      }
    } catch (err: any) {
      console.error("Biometric registration error:", err);
      toast.error(
        err.message ||
          "Failed to register biometrics. Please ensure your device supports biometric credentials."
      );
    }
  };

  const handlePinComplete = async (value: string) => {
    if (pinStep === "set") {
      setPinValue(value);
      setPinStep("confirm");
    } else if (pinStep === "confirm") {
      if (value === pinValue) {
        const hash = await hashPin(value);
        localStorage.setItem("pwa_passcode_hash", hash);
        localStorage.setItem("pwa_passcode_enabled", "true");
        setPasscodeEnabled(true);
        setIsPinModalOpen(false);
        toast.success("Passcode lock enabled!");
      } else {
        toast.error("PINs do not match. Let's try again.");
        setPinValue("");
        setConfirmPinValue("");
        setPinStep("set");
      }
    } else if (pinStep === "disable") {
      const hash = await hashPin(value);
      const storedHash = localStorage.getItem("pwa_passcode_hash");
      if (hash === storedHash) {
        localStorage.setItem("pwa_passcode_enabled", "false");
        localStorage.setItem("pwa_biometrics_enabled", "false");
        setPasscodeEnabled(false);
        setBiometricsEnabled(false);
        setIsPinModalOpen(false);
        toast.success("Passcode lock disabled!");
      } else {
        toast.error("Incorrect passcode. Try again.");
        setVerificationPinValue("");
      }
    }
  };

  const handleDownload = async () => {
    if (!employee) return;
    setDownloading(true);
    const toastId = toast.loading("Generating your Digital ID...");

    try {
      const CARD_W = 560;
      const CARD_H = 840;
      const GAP = 48;
      const PAD = 48;
      const RADIUS = 64;
      const TOTAL_W = PAD * 2 + CARD_W * 2 + GAP;
      const TOTAL_H = PAD * 2 + CARD_H;

      const canvas = document.createElement("canvas");
      canvas.width = TOTAL_W;
      canvas.height = TOTAL_H;
      const ctx = canvas.getContext("2d")!;

      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, TOTAL_W, TOTAL_H);

      const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      };

      // Preload original company logo (/logo.png)
      let logoImg: HTMLImageElement | null = null;
      try {
        const img = new Image();
        img.crossOrigin = "anonymous";
        await new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = () => rej(new Error("Logo load failed"));
          img.src = "/logo.png";
        });
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          logoImg = img;
        }
      } catch {
        logoImg = null;
      }

      // Front card (Option 1: White Brand Header + Deep Indigo Lower Card)
      const fx = PAD;
      const fy = PAD;
      const frontGrad = ctx.createLinearGradient(fx, fy, fx + CARD_W, fy + CARD_H);
      frontGrad.addColorStop(0, "#1E1B4B");
      frontGrad.addColorStop(0.55, "#312E81");
      frontGrad.addColorStop(1, "#4338CA");
      roundRect(fx, fy, CARD_W, CARD_H, RADIUS);
      ctx.fillStyle = frontGrad;
      ctx.fill();

      ctx.save();
      roundRect(fx, fy, CARD_W, CARD_H, RADIUS);
      ctx.clip();

      // White curved upper brand header (asymmetric gentle swoop matching mockup)
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + CARD_W, fy);
      ctx.lineTo(fx + CARD_W, fy + 246);
      ctx.bezierCurveTo(fx + 420, fy + 334, fx + 180, fy + 350, fx, fy + 292);
      ctx.closePath();
      ctx.fill();

      if (logoImg) {
        const targetH = 128;
        const targetW = Math.min(CARD_W - 88, (logoImg.naturalWidth / logoImg.naturalHeight) * targetH);
        const drawH = (targetW / logoImg.naturalWidth) * logoImg.naturalHeight;
        ctx.drawImage(logoImg, fx + CARD_W / 2 - targetW / 2, fy + 40, targetW, drawH);
      } else {
        ctx.fillStyle = "#1E1B4B";
        ctx.font = "bold 32px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("SN GENE LAB", fx + CARD_W / 2, fy + 110);
      }

      // Circular portrait overlapping the curve
      const cx = fx + CARD_W / 2;
      const cy = fy + 312;
      const avatarR = 108;

      ctx.fillStyle = "#312E81";
      ctx.beginPath();
      ctx.arc(cx, cy, avatarR, 0, Math.PI * 2);
      ctx.fill();

      const photoUrl = employee.photo_url;
      if (photoUrl) {
        try {
          const img = new Image();
          img.crossOrigin = "anonymous";
          await new Promise<void>((res) => {
            img.onload = () => res();
            img.onerror = () => res();
            img.src = photoUrl;
          });
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, avatarR - 6, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(img, cx - (avatarR - 6), cy - (avatarR - 6), (avatarR - 6) * 2, (avatarR - 6) * 2);
          ctx.restore();
        } catch {
          // ignore image load issues
        }
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        ctx.font = "bold 92px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(employee.full_name?.charAt(0) || "?", cx, cy);
        ctx.textBaseline = "alphabetic";
      }

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, avatarR - 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 40px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(employee.full_name || "", cx, fy + 480);

      const subtitle = `${employee.designation || "TEAM MEMBER"}${employee.department ? ` • ${employee.department}` : ""}`.toUpperCase();
      ctx.fillStyle = "#c7d2fe";
      ctx.font = "700 18px sans-serif";
      ctx.fillText(subtitle, cx, fy + 520);

      // Employee Code pill
      const codeText = employee.employee_code || "EMP";
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      roundRect(cx - 88, fy + 550, 176, 42, 21);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 19px monospace";
      ctx.fillText(codeText, cx, fy + 577);

      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.font = "700 15px sans-serif";
      ctx.fillText("OFFICIAL IDENTITY CARD", cx, fy + CARD_H - 56);

      ctx.restore();

      // Back card (Back Option A: White Credentials Upper + Curved Indigo QR Footer)
      const bx = PAD + CARD_W + GAP;
      const by = PAD;
      roundRect(bx, by, CARD_W, CARD_H, RADIUS);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      roundRect(bx, by, CARD_W, CARD_H, RADIUS);
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.save();
      roundRect(bx, by, CARD_W, CARD_H, RADIUS);
      ctx.clip();

      if (logoImg) {
        const backLogoH = 74;
        const backLogoW = Math.min(CARD_W - 220, (logoImg.naturalWidth / logoImg.naturalHeight) * backLogoH);
        const backDrawH = (backLogoW / logoImg.naturalWidth) * logoImg.naturalHeight;
        ctx.drawImage(logoImg, bx + 36, by + 24, backLogoW, backDrawH);
      } else {
        ctx.fillStyle = "#1e293b";
        ctx.font = "bold 20px sans-serif";
        ctx.textAlign = "left";
        ctx.fillText("SN GENE LAB", bx + 36, by + 58);
      }

      // CREDENTIALS badge top-right
      ctx.fillStyle = "#f1f5f9";
      roundRect(bx + CARD_W - 172, by + 34, 136, 32, 16);
      ctx.fill();
      ctx.fillStyle = "#64748b";
      ctx.font = "700 12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("CREDENTIALS", bx + CARD_W - 104, by + 54);

      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(bx + 36, by + 112);
      ctx.lineTo(bx + CARD_W - 36, by + 112);
      ctx.stroke();

      const joinedStr = employee.joining_date
        ? new Date(employee.joining_date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
        : "—";

      const drawField = (label: string, val: string, x: number, y: number, maxWidth: number) => {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "700 14px sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(label, x, y);
        ctx.fillStyle = "#0f172a";
        ctx.font = "700 21px sans-serif";
        let out = val || "—";
        while (ctx.measureText(out).width > maxWidth && out.length > 3) {
          out = out.slice(0, -1);
        }
        if (out !== (val || "—")) out = out.slice(0, -1) + "…";
        ctx.fillText(out, x, y + 30);
      };

      const colW = (CARD_W - 96) / 2;
      drawField("EMPLOYEE ID", employee.employee_code || "—", bx + 36, by + 150, colW);
      drawField("JOINING DATE", joinedStr, bx + 60 + colW, by + 150, colW);
      drawField("DEPARTMENT", employee.department || "—", bx + 36, by + 244, colW);
      drawField("PHONE", employee.phone || "—", bx + 60 + colW, by + 244, colW);
      drawField("WORK EMAIL", employee.email || "—", bx + 36, by + 338, CARD_W - 72);

      // Curved Indigo QR Footer on Back Card (asymmetric diagonal wave matching Back Option A mockup)
      const footerGrad = ctx.createLinearGradient(bx, by + 440, bx + CARD_W, by + CARD_H);
      footerGrad.addColorStop(0, "#1E1B4B");
      footerGrad.addColorStop(0.55, "#312E81");
      footerGrad.addColorStop(1, "#4338CA");
      ctx.fillStyle = footerGrad;
      ctx.beginPath();
      ctx.moveTo(bx, by + 530);
      ctx.quadraticCurveTo(bx + CARD_W * 0.54, by + 602, bx + CARD_W, by + 448);
      ctx.lineTo(bx + CARD_W, by + CARD_H);
      ctx.lineTo(bx, by + CARD_H);
      ctx.closePath();
      ctx.fill();

      const isActiveStatus = !["terminated", "resigned"].includes((employee.status || "active").toLowerCase());
      const badgeLabel = isActiveStatus ? "● ACTIVE EMPLOYEE" : `● ${(employee.status || "").toUpperCase()}`;

      ctx.fillStyle = isActiveStatus ? "rgba(16,185,129,0.22)" : "rgba(244,63,94,0.25)";
      roundRect(bx + CARD_W / 2 - 118, by + 564, 236, 38, 19);
      ctx.fill();
      ctx.strokeStyle = isActiveStatus ? "rgba(52,211,153,0.45)" : "rgba(251,113,133,0.45)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = isActiveStatus ? "#a7f3d0" : "#fecdd3";
      ctx.font = "700 15px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(badgeLabel, bx + CARD_W / 2, by + 588);

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 20px sans-serif";
      ctx.fillText("SN GENE LAB • HEAD OFFICE", bx + CARD_W / 2, by + 642);

      ctx.fillStyle = "#c7d2fe";
      ctx.font = "600 16px sans-serif";
      ctx.fillText("Surat, Gujarat  ·  hr@sngenelab.com", bx + CARD_W / 2, by + 672);

      ctx.fillStyle = "rgba(255,255,255,0.12)";
      roundRect(bx + 42, by + 708, CARD_W - 84, 72, 16);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = "#e0e7ff";
      ctx.font = "600 15px sans-serif";
      ctx.fillText("Property of SN Gene Lab.", bx + CARD_W / 2, by + 738);
      ctx.fillText("If found, please return to HR.", bx + CARD_W / 2, by + 762);

      ctx.restore();

      const imgData = canvas.toDataURL("image/png");
      const pdfW = 210;
      const pdfH = (canvas.height * pdfW) / canvas.width;
      const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: [pdfW, pdfH] });
      pdf.addImage(imgData, "PNG", 0, 0, pdfW, pdfH);
      pdf.save(`SNGENE_ID_${employee.employee_code || "card"}.pdf`);
      toast.success("ID Card downloaded successfully!", { id: toastId });
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate PDF. Please try again.", { id: toastId });
    } finally {
      setDownloading(false);
    }
  };

  const handleShare = async () => {
    if (!employee) return;
    const shareData = {
      title: `Digital ID - ${employee.full_name}`,
      text: `Official Digital ID for ${employee.full_name} (${employee.employee_code}) at SN Gene HR.`,
      url: window.location.href,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(window.location.href);
        toast.success("Profile link copied to clipboard!");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !employee) return;
    setDownloading(true);
    const tid = toast.loading("Uploading your official photo...");

    try {
      const ext = file.name.split(".").pop();
      const path = `${employee.id}/photo_${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("employee_documents").upload(path, file);
      if (upErr) throw upErr;

      const {
        data: { publicUrl },
      } = supabase.storage.from("employee_documents").getPublicUrl(path);
      const { error: dbErr } = await supabase
        .from("employees")
        .update({ photo_url: publicUrl } as any)
        .eq("id", employee.id);
      if (dbErr) throw dbErr;

      toast.success("Photo updated successfully!", { id: tid });
      qc.invalidateQueries({ queryKey: ["my-profile"] });
      qc.invalidateQueries({ queryKey: ["my-employee"] });
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to upload photo", { id: tid });
    } finally {
      setDownloading(false);
    }
  };

  if (isLoading) return <PageSkeleton rows={5} />;
  if (!employee) {
    return (
      <div className="max-w-2xl mx-auto py-8">
        <EmptyState
          icon={UserCheck}
          title="Employee profile not found"
          description="Your account is signed in, but no matching employee profile was found. Please contact HR."
        />
      </div>
    );
  }

  const kyc = getEmployeeKycStatus(employee);
  const companyTenureYrs = employee.joining_date
    ? Math.max(
        0,
        Math.floor(
          (Date.now() - new Date(employee.joining_date).getTime()) / (1000 * 3600 * 24 * 365.25)
        )
      )
    : 0;

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* ── DARK INDIGO PROFILE HERO BANNER ── */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 md:p-8 shadow-xl border border-indigo-900/40 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 size-72 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -bottom-24 size-64 rounded-full bg-violet-500/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left">
            {/* Interactive Avatar with Always-Accessible Camera Button */}
            <div className="relative shrink-0">
              <div className="size-24 sm:size-28 rounded-3xl overflow-hidden border-4 border-white/20 bg-white/10 shadow-2xl">
                {employee.photo_url ? (
                  <img
                    src={employee.photo_url}
                    alt={employee.full_name}
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="size-full flex items-center justify-center text-4xl font-black text-white">
                    {employee.full_name?.charAt(0)}
                  </div>
                )}
              </div>
              <label
                title="Change Profile Photo"
                className="absolute -bottom-2 -right-2 size-9 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white border-2 border-slate-900 shadow-lg flex items-center justify-center cursor-pointer transition-colors"
              >
                <Camera className="size-4" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoUpload}
                  disabled={downloading}
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
                  {employee.full_name}
                </h1>
                <span
                  className={cn(
                    "px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border",
                    (employee.status || "").toLowerCase() === "active"
                      ? "bg-emerald-500/20 border-emerald-400/30 text-emerald-200"
                      : "bg-rose-500/20 border-rose-400/30 text-rose-200"
                  )}
                >
                  {employee.status || "Active"}
                </span>
              </div>

              <p className="text-sm font-semibold text-indigo-200 flex items-center justify-center sm:justify-start gap-2">
                <Briefcase className="size-4 shrink-0" />
                {employee.designation || "Team Member"}
                <span className="opacity-50">•</span>
                {employee.department || "General"}
              </p>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1 text-xs text-indigo-100/85">
                <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 font-mono font-bold">
                  {employee.employee_code}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 inline-flex items-center gap-1.5">
                  <Mail className="size-3.5" /> {employee.email}
                </span>
                {employee.joining_date && (
                  <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 inline-flex items-center gap-1.5">
                    <Calendar className="size-3.5" /> Joined {employee.joining_date}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Hero Actions & Compact Stats */}
          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            <div className="flex items-center justify-center gap-2.5">
              <Button
                variant="outline"
                onClick={handleDownload}
                disabled={downloading}
                className="rounded-xl gap-2 bg-white/10 hover:bg-white/20 text-white border-white/20 font-bold"
              >
                <Download className="size-4" />
                {downloading ? "Generating..." : "Download ID PDF"}
              </Button>
              <Button
                onClick={handleShare}
                className="rounded-xl gap-2 bg-white text-slate-900 hover:bg-slate-100 font-black shadow-lg"
              >
                <Share2 className="size-4" /> Share ID
              </Button>
            </div>

            <div className="flex items-center justify-center sm:justify-end gap-2 text-[11px] font-bold">
              <span
                className={cn(
                  "px-3 py-1 rounded-full border",
                  kyc.isComplete
                    ? "bg-emerald-500/20 border-emerald-400/30 text-emerald-200"
                    : "bg-amber-500/20 border-amber-400/30 text-amber-200"
                )}
              >
                KYC {kyc.percent}% Complete
              </span>
              <span className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-indigo-100">
                {companyTenureYrs} Yr{companyTenureYrs !== 1 ? "s" : ""} Tenure
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── WORKSPACE TABS ── */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="space-y-6">
        <div className="border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
          <TabsList className="bg-transparent h-auto p-0 gap-6 rounded-none">
            <TabsTrigger
              value="overview"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 py-3 text-sm font-bold text-muted-foreground data-[state=active]:text-indigo-600 dark:data-[state=active]:text-indigo-400"
            >
              Overview &amp; Digital ID
            </TabsTrigger>
            <TabsTrigger
              value="kyc"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 py-3 text-sm font-bold text-muted-foreground data-[state=active]:text-indigo-600 dark:data-[state=active]:text-indigo-400 gap-2"
            >
              KYC &amp; Banking
              {!kyc.isComplete && (
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  {kyc.percent}%
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger
              value="documents"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 py-3 text-sm font-bold text-muted-foreground data-[state=active]:text-indigo-600 dark:data-[state=active]:text-indigo-400"
            >
              Documents &amp; Education
            </TabsTrigger>
            <TabsTrigger
              value="security"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 py-3 text-sm font-bold text-muted-foreground data-[state=active]:text-indigo-600 dark:data-[state=active]:text-indigo-400"
            >
              App Security
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ── TAB 1: OVERVIEW & DIGITAL ID ── */}
        <TabsContent value="overview" className="mt-0">
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            {/* Digital ID Card Showcase */}
            <div className="lg:col-span-5 flex flex-col items-center rounded-3xl border bg-card p-6 shadow-sm">
              <div className="w-full flex items-center justify-between mb-4">
                <span className="text-xs font-black uppercase tracking-widest text-muted-foreground">
                  Corporate Digital ID
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setIsFlipped(!isFlipped)}
                  className="h-7 px-2.5 text-[11px] font-bold rounded-lg gap-1.5"
                >
                  <RotateCw className="size-3" /> {isFlipped ? "Show Front" : "Show Back"}
                </Button>
              </div>

              {/* 3D Flipping Card */}
              <div
                onClick={() => setIsFlipped(!isFlipped)}
                className="relative w-[280px] h-[440px] cursor-pointer select-none shrink-0"
                style={{ perspective: "1000px" }}
              >
                <div
                  className="relative w-full h-full transition-transform duration-700"
                  style={{
                    transformStyle: "preserve-3d",
                    transform: isFlipped ? "rotateY(180deg)" : "rotateY(0deg)",
                  }}
                >
                  {/* Front Side (Option 1: White Brand Header + Deep Indigo Lower Card) */}
                  <div
                    className={cn(
                      "absolute inset-0 rounded-[28px] overflow-hidden shadow-2xl flex flex-col items-center text-white bg-gradient-to-br from-[#1E1B4B] via-[#312E81] to-[#4338CA] transition-opacity duration-150 delay-150",
                      isFlipped ? "opacity-0 pointer-events-none" : "opacity-100 z-10"
                    )}
                    style={{
                      backfaceVisibility: "hidden",
                      WebkitBackfaceVisibility: "hidden",
                      transform: "rotateY(0deg) translateZ(1px)",
                    }}
                  >
                    {/* Crisp SVG curved white top brand header matching Option 1 mockup */}
                    <div className="relative w-full h-[184px] shrink-0 flex items-start justify-center pt-5 px-5">
                      <svg
                        viewBox="0 0 280 184"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full pointer-events-none"
                      >
                        <path d="M0,0 H280 V128 C210,174 90,182 0,152 Z" fill="#ffffff" />
                      </svg>
                      <img
                        src="/logo.png"
                        alt="SN Gene Lab"
                        className="relative z-10 w-[86%] max-w-[232px] h-[90px] object-contain"
                      />
                    </div>

                    <div
                      className="relative group/photo -mt-[68px] z-10 shrink-0"
                      style={{ backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" }}
                    >
                      <div className="size-[116px] rounded-full border-4 border-white shadow-xl overflow-hidden bg-indigo-950">
                        {employee.photo_url ? (
                          <img
                            src={employee.photo_url}
                            alt={employee.full_name}
                            className="size-full object-cover"
                          />
                        ) : (
                          <div className="size-full flex items-center justify-center text-4xl font-black text-white">
                            {employee.full_name?.charAt(0)}
                          </div>
                        )}
                      </div>
                      <label
                        onClick={(e) => e.stopPropagation()}
                        className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 group-hover/photo:opacity-100 transition-opacity cursor-pointer rounded-full"
                      >
                        <Camera className="size-7 text-white" />
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handlePhotoUpload}
                          disabled={downloading}
                        />
                      </label>
                    </div>

                    <div className="relative px-5 pt-3.5 pb-6 flex-1 flex flex-col items-center text-center w-full">
                      <h2 className="text-[22px] font-black tracking-tight text-white leading-tight line-clamp-2">
                        {employee.full_name}
                      </h2>
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-200 mt-1">
                        {employee.designation || "Team Member"}
                        {employee.department ? ` • ${employee.department}` : ""}
                      </p>

                      <div className="mt-3 px-4 py-1 rounded-full bg-white/15 border border-white/25 text-xs font-mono font-bold tracking-wider text-white">
                        {employee.employee_code}
                      </div>

                      <div className="mt-auto inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.18em] uppercase text-indigo-200/90">
                        <ShieldCheck className="size-3.5 text-indigo-300" />
                        Official Identity Card
                      </div>
                    </div>
                  </div>

                  {/* Back Side (Back Option A: White Credentials Upper + Curved Indigo QR Footer) */}
                  <div
                    className={cn(
                      "absolute inset-0 rounded-[28px] overflow-hidden shadow-2xl flex flex-col text-slate-900 bg-white border border-slate-200 transition-opacity duration-150 delay-150",
                      isFlipped ? "opacity-100 z-10" : "opacity-0 pointer-events-none"
                    )}
                    style={{
                      backfaceVisibility: "hidden",
                      WebkitBackfaceVisibility: "hidden",
                      transform: "rotateY(180deg) translateZ(1px)",
                    }}
                  >
                    <div className="p-5 pb-1 flex-1 flex flex-col">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3.5">
                        <img src="/logo.png" alt="SN Gene Lab" className="h-11 w-auto max-w-[140px] object-contain" />
                        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-[9px] font-black uppercase tracking-wider text-slate-500">
                          Credentials
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-x-3 gap-y-3 text-left">
                        <div>
                          <span className="text-[8px] font-black uppercase text-slate-400 tracking-wider block">
                            Employee ID
                          </span>
                          <span className="font-bold font-mono text-xs text-slate-900">
                            {employee.employee_code || "—"}
                          </span>
                        </div>
                        <div>
                          <span className="text-[8px] font-black uppercase text-slate-400 tracking-wider block">
                            Joined
                          </span>
                          <span className="font-bold text-xs text-slate-900">
                            {employee.joining_date
                              ? new Date(employee.joining_date).toLocaleDateString("en-GB", {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                })
                              : "—"}
                          </span>
                        </div>
                        <div>
                          <span className="text-[8px] font-black uppercase text-slate-400 tracking-wider block">
                            Department
                          </span>
                          <span className="font-bold text-xs text-slate-900 truncate block">
                            {employee.department || "—"}
                          </span>
                        </div>
                        <div>
                          <span className="text-[8px] font-black uppercase text-slate-400 tracking-wider block">
                            Phone
                          </span>
                          <span className="font-bold text-xs text-slate-900 truncate block">
                            {employee.phone || "—"}
                          </span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-[8px] font-black uppercase text-slate-400 tracking-wider block">
                            Work Email
                          </span>
                          <span className="font-bold text-slate-900 text-xs truncate block">
                            {employee.email || "—"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Asymmetric Curved Indigo Office & Return-to-HR Footer (No QR) */}
                    <div className="relative h-[182px] shrink-0 flex flex-col items-center justify-end pb-4 px-5 text-white text-center">
                      <svg
                        viewBox="0 0 280 182"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full pointer-events-none"
                      >
                        <defs>
                          <linearGradient id="idCardBackFooterGrad" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%" stopColor="#1E1B4B" />
                            <stop offset="55%" stopColor="#312E81" />
                            <stop offset="100%" stopColor="#4338CA" />
                          </linearGradient>
                        </defs>
                        <path d="M0,44 Q150,78 280,6 V182 H0 Z" fill="url(#idCardBackFooterGrad)" />
                      </svg>
                      <div className="relative z-10 w-full space-y-2.5">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider border",
                            ["terminated", "resigned"].includes((employee.status || "active").toLowerCase())
                              ? "bg-rose-500/20 border-rose-400/35 text-rose-200"
                              : "bg-emerald-500/20 border-emerald-400/35 text-emerald-200"
                          )}
                        >
                          <span
                            className={cn(
                              "size-1.5 rounded-full",
                              ["terminated", "resigned"].includes((employee.status || "active").toLowerCase())
                                ? "bg-rose-400"
                                : "bg-emerald-400"
                            )}
                          />
                          {["terminated", "resigned"].includes((employee.status || "active").toLowerCase())
                            ? employee.status
                            : "Active Employee"}
                        </span>

                        <div>
                          <div className="text-[11px] font-black tracking-wide uppercase text-white">
                            SN Gene Lab • Head Office
                          </div>
                          <div className="text-[10px] text-indigo-200 mt-0.5">
                            Surat, Gujarat · hr@sngenelab.com
                          </div>
                        </div>

                        <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-[9px] text-indigo-100 leading-snug">
                          Property of SN Gene Lab. If found, please return to HR.
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-muted-foreground mt-4 font-semibold">
                Tap card to flip front &amp; back
              </p>

              {/* Hidden ref preserved */}
              <div ref={cardRef} className="hidden" />
            </div>

            {/* Right: Employment & Contact Information */}
            <div className="lg:col-span-7 space-y-6">
              <div className="rounded-3xl border bg-card p-6 shadow-sm space-y-4">
                <h3 className="text-xs font-black uppercase tracking-[0.2em] text-indigo-600 dark:text-indigo-400 flex items-center gap-2">
                  <Building2 className="size-4" /> Employment Profile
                </h3>
                <div className="grid sm:grid-cols-2 gap-3.5">
                  <InfoItem icon={Fingerprint} label="Employee Code" value={employee.employee_code} />
                  <InfoItem icon={Briefcase} label="Department" value={employee.department} />
                  <InfoItem icon={Award} label="Designation" value={employee.designation} />
                  <InfoItem icon={UserCheck} label="Reporting Manager" value={employee.reporting_manager || "Not assigned"} />
                  <InfoItem icon={Calendar} label="Joining Date" value={employee.joining_date} />
                  <InfoItem
                    icon={Calendar}
                    label="Date of Birth"
                    value={employee.manual_birthday_date || employee.date_of_birth}
                  />
                  <InfoItem icon={ShieldCheck} label="Status" value={employee.status} badge />
                  <InfoItem
                    icon={Briefcase}
                    label="Total Experience"
                    value={employee.total_experience ? `${employee.total_experience} Years` : undefined}
                  />
                </div>
              </div>

              <div className="rounded-3xl border bg-card p-6 shadow-sm space-y-4">
                <h3 className="text-xs font-black uppercase tracking-[0.2em] text-indigo-600 dark:text-indigo-400 flex items-center gap-2">
                  <Mail className="size-4" /> Contact Information
                </h3>
                <div className="grid sm:grid-cols-2 gap-3.5">
                  <InfoItem icon={Mail} label="Work Email" value={employee.email} />
                  <InfoItem icon={Phone} label="Phone Number" value={employee.phone} />
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/60 dark:border-indigo-900/40 flex items-start gap-3.5">
                <div className="size-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Scan className="size-5" />
                </div>
                <div>
                  <p className="text-xs font-black text-indigo-700 dark:text-indigo-300 uppercase tracking-wider">
                    Verified Corporate Identity
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed mt-1">
                    This Digital ID card is valid for office entry and status verification. Need to update personal details or bank/KYC info? Please contact HR.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ── TAB 2: KYC & BANKING ── */}
        <TabsContent value="kyc" className="mt-0 space-y-6">
          <div className="rounded-3xl border bg-card p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {kyc.isComplete ? (
                  <CheckCircle2 className="size-5 text-emerald-500" />
                ) : (
                  <AlertCircle className="size-5 text-amber-500" />
                )}
                <div>
                  <h3 className="text-base font-black text-foreground">KYC &amp; Profile Completion</h3>
                  <p className="text-xs text-muted-foreground">
                    {kyc.completedCount} of {kyc.totalCount} required fields verified
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowSensitive((v) => !v)}
                  className="rounded-xl gap-1.5 text-xs font-bold"
                >
                  {showSensitive ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  {showSensitive ? "Hide Numbers" : "Show Numbers"}
                </Button>
                <span
                  className={cn(
                    "text-xs font-black px-3 py-1 rounded-full",
                    kyc.isComplete
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  )}
                >
                  {kyc.percent}%
                </span>
              </div>
            </div>

            <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-500",
                  kyc.isComplete ? "bg-emerald-500" : kyc.percent >= 70 ? "bg-indigo-500" : "bg-amber-500"
                )}
                style={{ width: `${kyc.percent}%` }}
              />
            </div>

            {!kyc.isComplete && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {kyc.missingFields.map((field) => (
                  <span
                    key={field}
                    className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                  >
                    Missing: {field}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="rounded-3xl border bg-card p-6 shadow-sm space-y-4">
              <h3 className="text-xs font-black uppercase tracking-[0.2em] text-indigo-600 dark:text-indigo-400 flex items-center gap-2">
                <CreditCard className="size-4" /> Statutory &amp; Tax IDs
              </h3>
              <div className="space-y-3">
                <InfoItem icon={CreditCard} label="PAN Card" value={maskSensitive(employee.pan_number, showSensitive)} />
                <InfoItem icon={Fingerprint} label="Aadhaar Number" value={maskSensitive(employee.aadhaar_number, showSensitive)} />
                <InfoItem icon={ShieldCheck} label="UAN Number" value={maskSensitive(employee.uan_number, showSensitive)} />
              </div>
            </div>

            <div className="rounded-3xl border bg-card p-6 shadow-sm space-y-4">
              <h3 className="text-xs font-black uppercase tracking-[0.2em] text-indigo-600 dark:text-indigo-400 flex items-center gap-2">
                <Landmark className="size-4" /> Salary Bank Account
              </h3>
              <div className="space-y-3">
                <InfoItem icon={Landmark} label="Bank Name" value={employee.bank_name || "Not provided"} />
                <InfoItem icon={CreditCard} label="Account Number" value={maskSensitive(employee.bank_account, showSensitive)} />
                <InfoItem icon={Building2} label="IFSC Code" value={employee.bank_ifsc || "Not provided"} />
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ── TAB 3: APP SECURITY ── */}
        <TabsContent value="security" className="mt-0">
          <div className="max-w-2xl rounded-3xl border bg-card p-6 shadow-sm space-y-6">
            <div className="flex items-center gap-3 pb-4 border-b">
              <div className="size-10 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 flex items-center justify-center">
                <Lock className="size-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-foreground">Device &amp; PWA Security</h3>
                <p className="text-xs text-muted-foreground">
                  Protect your HRMS app on this phone or browser with a 4-digit PIN &amp; biometrics.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <span className="text-sm font-bold text-foreground">Passcode Lock</span>
                <span className="text-xs text-muted-foreground">
                  Require a 4-digit PIN passcode on app startup and refocus.
                </span>
              </div>
              <Switch checked={passcodeEnabled} onCheckedChange={handlePasscodeToggle} />
            </div>

            {passcodeEnabled && (
              <div className="flex items-center justify-between gap-4 border-t border-muted/50 pt-4">
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-bold text-foreground">Change Passcode PIN</span>
                  <span className="text-xs text-muted-foreground">
                    Reset your local device passcode lock PIN.
                  </span>
                </div>
                <Button
                  variant="outline"
                  className="rounded-xl border-2 gap-2 text-xs font-black uppercase"
                  onClick={() => {
                    setPinStep("set");
                    setPinValue("");
                    setConfirmPinValue("");
                    setIsPinModalOpen(true);
                  }}
                >
                  <KeyRound className="size-4" /> Change PIN
                </Button>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 border-t border-muted/50 pt-4">
              <div className="flex flex-col gap-1">
                <span className="text-sm font-bold text-foreground">Biometric Lock</span>
                <span className="text-xs text-muted-foreground">
                  Use Face ID, Touch ID, or fingerprint verification to unlock.
                </span>
              </div>
              <Switch
                checked={biometricsEnabled}
                onCheckedChange={handleBiometricsToggle}
                disabled={!passcodeEnabled || !isBiometricsSupported}
              />
            </div>

            {!isBiometricsSupported && passcodeEnabled && (
              <p className="text-[11px] text-muted-foreground/70 italic">
                * Biometrics is not supported or not configured on this browser/device.
              </p>
            )}
          </div>
        </TabsContent>

        {/* ── TAB 4: DOCUMENTS & EDUCATION UPLOAD VAULT ── */}
        <TabsContent value="documents" className="mt-0">
          <EmployeeDocumentsVault
            employeeId={employee.id}
            employeeName={employee.full_name}
            canManage={true}
          />
        </TabsContent>
      </Tabs>

      {/* PIN Modal */}
      <Dialog open={isPinModalOpen} onOpenChange={setIsPinModalOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6 border-2 border-primary/5">
          <DialogHeader className="flex flex-col items-center text-center">
            <div className="size-12 rounded-full bg-primary/10 flex items-center justify-center text-primary mb-3">
              <Lock className="size-6 animate-pulse" />
            </div>
            <DialogTitle className="font-display font-black text-xl">
              {pinStep === "set" && "Set 4-Digit Passcode"}
              {pinStep === "confirm" && "Confirm Passcode"}
              {pinStep === "disable" && "Enter Passcode to Disable"}
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground mt-1">
              {pinStep === "set" && "Create a secure PIN to lock SN Gene HR PWA on this device."}
              {pinStep === "confirm" && "Re-enter the 4-digit PIN to confirm accuracy."}
              {pinStep === "disable" && "Verify your current device PIN to disable security lock."}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col items-center justify-center py-6">
            <InputOTP
              maxLength={4}
              value={
                pinStep === "set"
                  ? pinValue
                  : pinStep === "confirm"
                  ? confirmPinValue
                  : verificationPinValue
              }
              onChange={(val) => {
                if (pinStep === "set") setPinValue(val);
                else if (pinStep === "confirm") setConfirmPinValue(val);
                else setVerificationPinValue(val);
              }}
              onComplete={handlePinComplete}
              autoFocus
            >
              <InputOTPGroup className="gap-2">
                <InputOTPSlot index={0} className="w-12 h-12 rounded-xl border-2 text-lg font-black" />
                <InputOTPSlot index={1} className="w-12 h-12 rounded-xl border-2 text-lg font-black" />
                <InputOTPSlot index={2} className="w-12 h-12 rounded-xl border-2 text-lg font-black" />
                <InputOTPSlot index={3} className="w-12 h-12 rounded-xl border-2 text-lg font-black" />
              </InputOTPGroup>
            </InputOTP>
          </div>

          <DialogFooter className="sm:justify-center">
            <Button
              variant="ghost"
              className="rounded-xl font-bold hover:bg-muted"
              onClick={() => setIsPinModalOpen(false)}
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InfoItem({ icon: Icon, label, value, badge }: any) {
  if (!value) return null;
  return (
    <Card className="rounded-2xl border bg-slate-50/60 dark:bg-slate-900/60 shadow-none overflow-hidden hover:border-indigo-300 transition-colors group">
      <CardContent className="p-3.5 flex items-center gap-3.5">
        <div className="size-9 rounded-xl bg-white dark:bg-slate-950 border group-hover:bg-indigo-50 dark:group-hover:bg-indigo-950 flex items-center justify-center text-muted-foreground group-hover:text-indigo-600 transition-colors shrink-0">
          <Icon className="size-4" />
        </div>
        <div className="flex flex-col min-w-0 flex-1">
          <span className="text-[10px] font-bold uppercase text-muted-foreground/75 tracking-wider">
            {label}
          </span>
          {badge ? (
            <span
              className={cn(
                "w-fit px-2 py-0.5 rounded-md text-[10px] font-black uppercase mt-1",
                String(value).toLowerCase() === "active"
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
              )}
            >
              {value}
            </span>
          ) : (
            <span className="text-sm font-bold text-foreground leading-snug mt-0.5 break-all">
              {value}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { UserX, AlertTriangle } from "lucide-react";

interface InitiateExitDialogProps {
  employee: any | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExited?: () => void;
}

const EXIT_REASONS = [
  "Voluntary Resignation",
  "End of Contract",
  "Performance Issues",
  "Misconduct",
  "Attendance Issues",
  "Policy Violation",
  "Absconding",
  "Redundancy / Downsizing",
  "Medical Reason",
  "Other",
];

export function InitiateExitDialog({
  employee,
  open,
  onOpenChange,
  onExited,
}: InitiateExitDialogProps) {
  const qc = useQueryClient();
  const { employeeId: adminEmpId, user } = useAuth();
  const today = new Date().toISOString().slice(0, 10);

  const [exitType, setExitType] = useState<"Terminated" | "Resigned">("Resigned");
  const [lastWorkingDate, setLastWorkingDate] = useState(today);
  const [reasonCategory, setReasonCategory] = useState("Voluntary Resignation");
  const [reasonNotes, setReasonNotes] = useState("");
  const [revokeAccess, setRevokeAccess] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setExitType("Resigned");
      setLastWorkingDate(new Date().toISOString().slice(0, 10));
      setReasonCategory("Voluntary Resignation");
      setReasonNotes("");
      setRevokeAccess(true);
    }
  }, [open, employee?.id]);

  const handleConfirmExit = async () => {
    if (!employee) return;
    if (!lastWorkingDate) {
      toast.error("Please select the last working date.");
      return;
    }
    if (!reasonNotes.trim()) {
      toast.error("Please enter exit remarks / reason.");
      return;
    }

    setBusy(true);
    try {
      // 1. Update employee status & revoke portal login
      const { error: empErr } = await (supabase.from("employees") as any)
        .update({
          status: exitType,
          login_enabled: !revokeAccess,
        })
        .eq("id", employee.id);

      if (empErr) throw empErr;

      // 2. Record exit in the corresponding offboarding ledger
      if (exitType === "Terminated") {
        const { error: termErr } = await (supabase.from("terminations" as any) as any).insert({
          employee_id: employee.id,
          termination_date: today,
          last_working_date: lastWorkingDate,
          termination_type: reasonCategory,
          termination_reason: reasonNotes.trim(),
          approved_by: adminEmpId,
          notice_period: 0,
          exit_interview_required: false,
          company_assets: [],
          recovery_status: "Pending",
          status: "Terminated",
          audit_created_by: adminEmpId,
          audit_ip_address: "web_client",
        });
        if (termErr) console.error("Termination ledger insert warning:", termErr);
      } else {
        const { error: resErr } = await (supabase.from("resignations" as any) as any).insert({
          employee_id: employee.id,
          resignation_date: today,
          last_working_day: lastWorkingDate,
          reason: `${reasonCategory}: ${reasonNotes.trim()}`,
          status: "approved",
          approved_by: user?.id || null,
        });
        if (resErr) console.error("Resignation ledger insert warning:", resErr);
      }

      // 3. Log access revocation in employee_access_logs
      if (revokeAccess) {
        await (supabase.from("employee_access_logs" as any) as any).insert({
          employee_id: employee.id,
          action: "Disabled",
          reason: exitType === "Terminated" ? "Termination" : "Resignation",
          notes: `${reasonCategory}: ${reasonNotes.trim()} (Last working day: ${lastWorkingDate})`,
          performed_by: adminEmpId,
          ip_address: "web_client",
        });
      }

      toast.success(
        `${employee.full_name} marked as ${exitType}${revokeAccess ? " and software access revoked" : ""}.`
      );

      // Purge Redis employees cache so directory reflects updated status immediately
      await supabase.functions.invoke("employees-cached", { method: "POST" }).catch(() => {});

      qc.invalidateQueries({ queryKey: ["employees"] });
      qc.invalidateQueries({ queryKey: ["employee-360-details", employee.id] });
      qc.invalidateQueries({ queryKey: ["employee-360-exit", employee.id] });
      qc.invalidateQueries({ queryKey: ["employees-360-list"] });
      qc.invalidateQueries({ queryKey: ["employee-access-list"] });
      qc.invalidateQueries({ queryKey: ["resignations"] });
      qc.invalidateQueries({ queryKey: ["terminations"] });
      qc.invalidateQueries({ queryKey: ["active-employees-term"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      qc.invalidateQueries({ queryKey: ["live-team-roll-call"] });

      onOpenChange(false);
      onExited?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to process employee exit.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-rose-600 font-black text-xl">
            <UserX className="size-5" /> Initiate Employment Exit
          </DialogTitle>
          <DialogDescription>
            Exit <span className="font-bold text-foreground">{employee?.full_name}</span> ({employee?.employee_code}) from the company and revoke their HRMS portal access.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Exit Type</Label>
              <Select
                value={exitType}
                onValueChange={(v: "Terminated" | "Resigned") => {
                  setExitType(v);
                  if (v === "Resigned") setReasonCategory("Voluntary Resignation");
                  else if (reasonCategory === "Voluntary Resignation") setReasonCategory("Performance Issues");
                }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Resigned">Resigned (Voluntary Exit)</SelectItem>
                  <SelectItem value="Terminated">Terminated (Company Exit)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Last Working Date</Label>
              <Input
                type="date"
                value={lastWorkingDate}
                onChange={(e) => setLastWorkingDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Exit Reason Category</Label>
            <Select value={reasonCategory} onValueChange={setReasonCategory}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {EXIT_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Exit Remarks / Notes *</Label>
            <Textarea
              value={reasonNotes}
              onChange={(e) => setReasonNotes(e.target.value)}
              placeholder="Enter exit reason, handover status, or remarks..."
              className="min-h-[85px]"
            />
          </div>

          <label className="flex items-start gap-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 cursor-pointer">
            <Checkbox
              checked={revokeAccess}
              onCheckedChange={(checked) => setRevokeAccess(checked === true)}
              className="mt-0.5"
            />
            <div className="text-xs">
              <p className="font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="size-3.5" /> Revoke Software & Login Access Immediately
              </p>
              <p className="text-muted-foreground mt-0.5">
                Prevents login, blocks attendance/leaves/kiosk punches, and signs out active sessions.
              </p>
            </div>
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirmExit}
            disabled={busy}
            className="gap-2 font-bold"
          >
            <UserX className="size-4" />
            {busy ? "Processing..." : `Confirm ${exitType}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import { useState, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Search, FileSpreadsheet, CheckCircle2, UserPlus, UserX } from "lucide-react";
import {
  PayrollRowState,
  PayAction,
  MONTHS_UPPER,
  computePayrollRowSalary,
} from "./payroll-types";

export type StepModalId =
  | null
  | "joinees_exits"
  | "bonus_overtime"
  | "reimburse_adhoc"
  | "hold_arrears"
  | "override_taxes"
  | "review_all";

interface PayrollStepModalsProps {
  activeModal: StepModalId;
  onClose: () => void;
  month: number;
  year: number;
  rows: PayrollRowState[];
  linkAttendanceLop: boolean;
  isLocked: boolean;
  isProcessing: boolean;
  onUpdateRow: (empId: string, patch: Partial<PayrollRowState>) => void;
  onCompleteStep: (stepKey: string) => void;
  onExportExcel: () => void;
  onProcessPayroll: () => void;
}

export function PayrollStepModals({
  activeModal,
  onClose,
  month,
  year,
  rows,
  linkAttendanceLop,
  isLocked,
  isProcessing,
  onUpdateRow,
  onCompleteStep,
  onExportExcel,
  onProcessPayroll,
}: PayrollStepModalsProps) {
  const [search, setSearch] = useState("");
  const cycleLabel = `${MONTHS_UPPER[month - 1]}-${year}`;

  const q = search.trim().toLowerCase();
  const filteredRows = useMemo(() => {
    if (!q) return rows;
    return rows.filter((r) =>
      `${r.employee.full_name} ${r.employee.employee_code || ""} ${r.employee.department || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [rows, q]);

  const newJoinees = useMemo(() => filteredRows.filter((r) => r.isNewJoinee), [filteredRows]);
  const exits = useMemo(() => filteredRows.filter((r) => r.isExit), [filteredRows]);

  const reviewTotals = useMemo(() => {
    return rows.reduce(
      (acc, r) => {
        const c = computePayrollRowSalary(r, linkAttendanceLop);
        const isHeld = r.payAction === "hold";
        return {
          gross: acc.gross + c.gross,
          ded: acc.ded + c.totalDed,
          net: acc.net + (isHeld ? 0 : c.netPay),
          heldNet: acc.heldNet + (isHeld ? c.netPay : 0),
          contrib: acc.contrib + c.employerContrib,
        };
      },
      { gross: 0, ded: 0, net: 0, heldNet: 0, contrib: 0 }
    );
  }, [rows, linkAttendanceLop]);

  const saveStep = (stepKey: string) => {
    onCompleteStep(stepKey);
    setSearch("");
    onClose();
  };

  return (
    <>
      {/* STEP 2: New Joinees & Exits */}
      <Dialog open={activeModal === "joinees_exits"} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-4xl w-[94vw] max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              New Joinees &amp; Exits: {cycleLabel}
            </DialogTitle>
          </DialogHeader>

          <div className="relative w-full sm:w-72">
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          <Tabs defaultValue="joinees" className="flex-1 overflow-hidden flex flex-col">
            <TabsList className="w-fit">
              <TabsTrigger value="joinees" className="gap-1.5 text-xs font-bold">
                <UserPlus className="size-3.5" /> New Joinees ({newJoinees.length})
              </TabsTrigger>
              <TabsTrigger value="exits" className="gap-1.5 text-xs font-bold">
                <UserX className="size-3.5" /> Exits / F&amp;F ({exits.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="joinees" className="flex-1 overflow-y-auto border rounded-xl mt-3">
              <Table>
                <TableHeader className="bg-slate-50 dark:bg-slate-900">
                  <TableRow>
                    <TableHead className="pl-4">Employee</TableHead>
                    <TableHead>Joining Date</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead className="text-right pr-4">Pay Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {newJoinees.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="py-10 text-center text-xs text-muted-foreground italic">
                        No new employees joined during {cycleLabel}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    newJoinees.map((r) => (
                      <TableRow key={r.employee.id}>
                        <TableCell className="pl-4">
                          <p className="font-bold text-xs">{r.employee.full_name}</p>
                          <p className="text-[10px] text-muted-foreground">{r.employee.employee_code}</p>
                        </TableCell>
                        <TableCell className="text-xs">{r.employee.joining_date || "—"}</TableCell>
                        <TableCell className="text-xs">{r.employee.department || "—"}</TableCell>
                        <TableCell className="text-right pr-4">
                          <Select
                            disabled={isLocked}
                            value={r.payAction}
                            onValueChange={(v: PayAction) => onUpdateRow(r.employee.id, { payAction: v })}
                          >
                            <SelectTrigger className="w-40 ml-auto h-8 text-xs font-semibold">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="process">Process Salary</SelectItem>
                              <SelectItem value="hold">Hold Salary</SelectItem>
                              <SelectItem value="void">Void / Skip Cycle</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TabsContent>

            <TabsContent value="exits" className="flex-1 overflow-y-auto border rounded-xl mt-3">
              <Table>
                <TableHeader className="bg-slate-50 dark:bg-slate-900">
                  <TableRow>
                    <TableHead className="pl-4">Employee</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead className="text-right pr-4">F&amp;F / Pay Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {exits.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="py-10 text-center text-xs text-muted-foreground italic">
                        No resigned or terminated exits in {cycleLabel}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    exits.map((r) => (
                      <TableRow key={r.employee.id}>
                        <TableCell className="pl-4">
                          <p className="font-bold text-xs">{r.employee.full_name}</p>
                          <p className="text-[10px] text-muted-foreground">{r.employee.employee_code}</p>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px] text-rose-700 border-rose-200 bg-rose-50">
                            {r.exitStatus || r.employee.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">{r.employee.department || "—"}</TableCell>
                        <TableCell className="text-right pr-4">
                          <Select
                            disabled={isLocked}
                            value={r.payAction}
                            onValueChange={(v: PayAction) => onUpdateRow(r.employee.id, { payAction: v })}
                          >
                            <SelectTrigger className="w-40 ml-auto h-8 text-xs font-semibold">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="process">Process F&amp;F</SelectItem>
                              <SelectItem value="hold">Hold Settlement</SelectItem>
                              <SelectItem value="void">Exclude / Void</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TabsContent>
          </Tabs>

          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Close</Button>
            <Button onClick={() => saveStep("joinees_exits")} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
              Save &amp; Mark Completed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* STEP 3: Bonus, Salary Revisions & Overtime */}
      <Dialog open={activeModal === "bonus_overtime"} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-4xl w-[94vw] max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              Bonus, Salary Revisions &amp; Overtime: {cycleLabel}
            </DialogTitle>
          </DialogHeader>

          <div className="relative w-full sm:w-72">
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="flex-1 overflow-y-auto border rounded-xl">
            <Table>
              <TableHeader className="bg-slate-50 dark:bg-slate-900 sticky top-0">
                <TableRow>
                  <TableHead className="pl-4">Employee</TableHead>
                  <TableHead className="text-right">Monthly Base CTC</TableHead>
                  <TableHead className="text-right w-36">Bonus (₹)</TableHead>
                  <TableHead className="text-right w-40 pr-4">Overtime / Incentive (₹)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((r) => {
                  const e = r.employee;
                  const monthlyCtc =
                    Number(e.basic_salary || 0) +
                    Number(e.hra || 0) +
                    Number(e.conveyance || 0) +
                    Number(e.medical || 0) +
                    Number(e.special_allowance || 0);
                  return (
                    <TableRow key={e.id}>
                      <TableCell className="pl-4">
                        <p className="font-bold text-xs">{e.full_name}</p>
                        <p className="text-[10px] text-muted-foreground">{e.employee_code} • {e.department || "General"}</p>
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium">₹{monthlyCtc.toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-right">
                        <Input
                          disabled={isLocked}
                          type="number"
                          min={0}
                          value={r.bonus}
                          onChange={(ev) => onUpdateRow(e.id, { bonus: Math.max(0, Number(ev.target.value) || 0) })}
                          className="h-8 w-28 ml-auto text-right text-xs font-bold"
                        />
                      </TableCell>
                      <TableCell className="text-right pr-4">
                        <Input
                          disabled={isLocked}
                          type="number"
                          min={0}
                          value={r.overtimePay}
                          onChange={(ev) => onUpdateRow(e.id, { overtimePay: Math.max(0, Number(ev.target.value) || 0) })}
                          className="h-8 w-28 ml-auto text-right text-xs font-bold"
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Close</Button>
            <Button onClick={() => saveStep("bonus_overtime")} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
              Save &amp; Mark Completed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* STEP 4: Reimbursement, Adhoc Payment, Deduction */}
      <Dialog open={activeModal === "reimburse_adhoc"} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-4xl w-[94vw] max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              Reimbursement, Adhoc Payment &amp; Deduction: {cycleLabel}
            </DialogTitle>
          </DialogHeader>

          <div className="relative w-full sm:w-72">
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="flex-1 overflow-y-auto border rounded-xl">
            <Table>
              <TableHeader className="bg-slate-50 dark:bg-slate-900 sticky top-0">
                <TableRow>
                  <TableHead className="pl-4">Employee</TableHead>
                  <TableHead className="text-right w-44">Reimbursement / Adhoc Pay (₹)</TableHead>
                  <TableHead className="text-right w-44 pr-4">Adhoc / Other Deduction (₹)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((r) => (
                  <TableRow key={r.employee.id}>
                    <TableCell className="pl-4">
                      <p className="font-bold text-xs">{r.employee.full_name}</p>
                      <p className="text-[10px] text-muted-foreground">{r.employee.employee_code} • {r.employee.department || "General"}</p>
                    </TableCell>
                    <TableCell className="text-right">
                      <Input
                        disabled={isLocked}
                        type="number"
                        min={0}
                        value={r.reimbursement}
                        onChange={(ev) => onUpdateRow(r.employee.id, { reimbursement: Math.max(0, Number(ev.target.value) || 0) })}
                        className="h-8 w-28 ml-auto text-right text-xs font-bold"
                      />
                    </TableCell>
                    <TableCell className="text-right pr-4">
                      <Input
                        disabled={isLocked}
                        type="number"
                        min={0}
                        value={r.otherDeduction}
                        onChange={(ev) => onUpdateRow(r.employee.id, { otherDeduction: Math.max(0, Number(ev.target.value) || 0) })}
                        className="h-8 w-28 ml-auto text-right text-xs font-bold"
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Close</Button>
            <Button onClick={() => saveStep("reimburse_adhoc")} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
              Save &amp; Mark Completed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* STEP 5: Salaries on Hold & Arrears */}
      <Dialog open={activeModal === "hold_arrears"} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-4xl w-[94vw] max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              Salaries on Hold &amp; Arrears: {cycleLabel}
            </DialogTitle>
          </DialogHeader>

          <div className="relative w-full sm:w-72">
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="flex-1 overflow-y-auto border rounded-xl">
            <Table>
              <TableHeader className="bg-slate-50 dark:bg-slate-900 sticky top-0">
                <TableRow>
                  <TableHead className="pl-4">Employee</TableHead>
                  <TableHead className="text-center">Hold Salary</TableHead>
                  <TableHead className="text-right w-40 pr-4">Arrears (₹)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((r) => (
                  <TableRow key={r.employee.id}>
                    <TableCell className="pl-4">
                      <p className="font-bold text-xs">{r.employee.full_name}</p>
                      <p className="text-[10px] text-muted-foreground">{r.employee.employee_code} • {r.employee.department || "General"}</p>
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="inline-flex items-center gap-2">
                        <Switch
                          disabled={isLocked}
                          checked={r.payAction === "hold"}
                          onCheckedChange={(checked) =>
                            onUpdateRow(r.employee.id, { payAction: checked ? "hold" : "process" })
                          }
                        />
                        <span className="text-xs font-medium">
                          {r.payAction === "hold" ? "On Hold" : "Release"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right pr-4">
                      <Input
                        disabled={isLocked}
                        type="number"
                        min={0}
                        value={r.arrears}
                        onChange={(ev) => onUpdateRow(r.employee.id, { arrears: Math.max(0, Number(ev.target.value) || 0) })}
                        className="h-8 w-28 ml-auto text-right text-xs font-bold"
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Close</Button>
            <Button onClick={() => saveStep("hold_arrears")} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
              Save &amp; Mark Completed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* STEP 6: Override (PT, ESI, TDS) */}
      <Dialog open={activeModal === "override_taxes"} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-5xl w-[95vw] max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              Override Statutory Deductions (PF, ESI, PT, TDS): {cycleLabel}
            </DialogTitle>
          </DialogHeader>

          <div className="relative w-full sm:w-72">
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="flex-1 overflow-y-auto border rounded-xl">
            <Table>
              <TableHeader className="bg-slate-50 dark:bg-slate-900 sticky top-0">
                <TableRow>
                  <TableHead className="pl-4">Employee</TableHead>
                  <TableHead className="text-right w-28">PF (₹)</TableHead>
                  <TableHead className="text-right w-28">ESIC (₹)</TableHead>
                  <TableHead className="text-right w-28">PT (₹)</TableHead>
                  <TableHead className="text-right w-28 pr-4">TDS (₹)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((r) => {
                  const c = computePayrollRowSalary(r, linkAttendanceLop);
                  return (
                    <TableRow key={r.employee.id}>
                      <TableCell className="pl-4">
                        <p className="font-bold text-xs">{r.employee.full_name}</p>
                        <p className="text-[10px] text-muted-foreground">Gross: ₹{c.gross.toLocaleString("en-IN")}</p>
                      </TableCell>
                      <TableCell className="text-right">
                        <Input
                          disabled={isLocked}
                          type="number"
                          min={0}
                          value={c.pf}
                          onChange={(ev) => onUpdateRow(r.employee.id, { pfOverride: Math.max(0, Number(ev.target.value) || 0) })}
                          className="h-8 w-24 ml-auto text-right text-xs font-bold"
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Input
                          disabled={isLocked}
                          type="number"
                          min={0}
                          value={c.esic}
                          onChange={(ev) => onUpdateRow(r.employee.id, { esicOverride: Math.max(0, Number(ev.target.value) || 0) })}
                          className="h-8 w-24 ml-auto text-right text-xs font-bold"
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Input
                          disabled={isLocked}
                          type="number"
                          min={0}
                          value={c.pt}
                          onChange={(ev) => onUpdateRow(r.employee.id, { ptOverride: Math.max(0, Number(ev.target.value) || 0) })}
                          className="h-8 w-24 ml-auto text-right text-xs font-bold"
                        />
                      </TableCell>
                      <TableCell className="text-right pr-4">
                        <Input
                          disabled={isLocked}
                          type="number"
                          min={0}
                          value={c.tds}
                          onChange={(ev) => onUpdateRow(r.employee.id, { tdsOverride: Math.max(0, Number(ev.target.value) || 0) })}
                          className="h-8 w-24 ml-auto text-right text-xs font-bold"
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Close</Button>
            <Button onClick={() => saveStep("override_taxes")} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
              Save &amp; Mark Completed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Review All Employees Modal */}
      <Dialog open={activeModal === "review_all"} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-6xl w-[96vw] h-[88vh] flex flex-col">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
              <div>
                <DialogTitle className="text-lg font-bold">
                  Review All Employees — {cycleLabel} ({rows.length} Employees)
                </DialogTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Gross: ₹{reviewTotals.gross.toLocaleString("en-IN")} • Deductions: ₹{reviewTotals.ded.toLocaleString("en-IN")} • Net Payout: ₹{reviewTotals.net.toLocaleString("en-IN")}
                  {reviewTotals.heldNet > 0 ? ` • Held: ₹${reviewTotals.heldNet.toLocaleString("en-IN")}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative w-56">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search employee..."
                    className="pl-9 h-9 text-xs"
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onExportExcel}
                  className="gap-1.5 border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-bold"
                >
                  <FileSpreadsheet className="size-4" /> Export Excel
                </Button>
                {!isLocked && (
                  <Button
                    size="sm"
                    disabled={isProcessing}
                    onClick={() => {
                      onClose();
                      onProcessPayroll();
                    }}
                    className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                  >
                    <CheckCircle2 className="size-4" /> Process Payroll
                  </Button>
                )}
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-auto border rounded-xl">
            <Table>
              <TableHeader className="bg-slate-50 dark:bg-slate-900 sticky top-0 z-10">
                <TableRow>
                  <TableHead className="pl-4">Employee</TableHead>
                  <TableHead className="text-center">Attendance (P / L / LOP)</TableHead>
                  <TableHead className="text-center">Paid Days</TableHead>
                  <TableHead className="text-right">Bonus</TableHead>
                  <TableHead className="text-right">Reimburse</TableHead>
                  <TableHead className="text-right">Gross (₹)</TableHead>
                  <TableHead className="text-right">Ded. (₹)</TableHead>
                  <TableHead className="text-right">Net Pay (₹)</TableHead>
                  <TableHead className="text-center pr-4">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((r) => {
                  const c = computePayrollRowSalary(r, linkAttendanceLop);
                  return (
                    <TableRow key={r.employee.id}>
                      <TableCell className="pl-4">
                        <p className="font-bold text-xs">{r.employee.full_name}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {r.employee.employee_code} • {r.employee.department || "General"}
                        </p>
                      </TableCell>
                      <TableCell className="text-center text-xs">
                        <span className="text-emerald-600 font-semibold">{r.presentDays}P</span>
                        {" / "}
                        <span className="text-indigo-600 font-semibold">{r.leaveDays}L</span>
                        {" / "}
                        <span className={c.effectiveLop > 0 ? "text-rose-600 font-semibold" : "text-muted-foreground"}>
                          {c.effectiveLop} LOP
                        </span>
                      </TableCell>
                      <TableCell className="text-center text-xs font-bold">{c.paidDays}</TableCell>
                      <TableCell className="text-right text-xs">₹{c.bonus.toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-right text-xs">₹{r.reimbursement.toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-right text-xs font-semibold">₹{c.gross.toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-right text-xs text-rose-600 font-semibold">₹{c.totalDed.toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-right text-xs font-black text-emerald-600">₹{c.netPay.toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-center pr-4">
                        <Badge
                          variant="outline"
                          className={
                            r.payAction === "hold"
                              ? "text-[10px] bg-amber-50 text-amber-700 border-amber-200"
                              : r.payAction === "void"
                              ? "text-[10px] bg-slate-100 text-slate-600"
                              : "text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200"
                          }
                        >
                          {r.payAction === "hold" ? "On Hold" : r.payAction === "void" ? "Skipped" : "Pay"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

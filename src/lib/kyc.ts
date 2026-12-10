export interface KycStatus {
  percent: number;
  completedCount: number;
  totalCount: number;
  missingFields: string[];
  isComplete: boolean;
}

/**
 * Computes profile & payroll KYC completion status for an employee record.
 */
export function getEmployeeKycStatus(emp: any): KycStatus {
  if (!emp) {
    return { percent: 0, completedCount: 0, totalCount: 8, missingFields: [], isComplete: false };
  }

  const hasVal = (val: unknown) => Boolean(val !== null && val !== undefined && String(val).trim().length > 0);

  const checks: { label: string; ok: boolean }[] = [
    { label: "Photo", ok: hasVal(emp.photo_url) },
    { label: "Phone", ok: hasVal(emp.phone) },
    { label: "Date of Birth", ok: hasVal(emp.date_of_birth) },
    { label: "PAN", ok: hasVal(emp.pan_number) },
    { label: "Aadhaar", ok: hasVal(emp.aadhaar_number) },
    { label: "UAN", ok: hasVal(emp.uan_number) },
    { label: "Bank Account", ok: hasVal(emp.bank_account) && hasVal(emp.bank_name) },
    { label: "Bank IFSC", ok: hasVal(emp.bank_ifsc) },
  ];

  const completedCount = checks.filter((c) => c.ok).length;
  const totalCount = checks.length;
  const percent = Math.round((completedCount / totalCount) * 100);
  const missingFields = checks.filter((c) => !c.ok).map((c) => c.label);

  return {
    percent,
    completedCount,
    totalCount,
    missingFields,
    isComplete: completedCount === totalCount,
  };
}

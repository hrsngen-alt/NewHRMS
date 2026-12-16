import { supabase } from "@/integrations/supabase/client";

/**
 * Strictly look up an employee ONLY by their registered Work Email (`employees.email`).
 * Employees are NOT allowed to sign in with any other email address, even if a stale
 * `user_id` existed prior to HR updating their email.
 */
export async function findEmployeeByRegisteredEmail(
  email?: string | null,
  select = "*"
): Promise<any | null> {
  const cleanEmail = (email || "").trim().toLowerCase();
  if (!cleanEmail) return null;

  const { data, error } = await (supabase.from("employees") as any)
    .select(select)
    .ilike("email", cleanEmail)
    .maybeSingle();

  if (error || !data) return null;
  return data;
}

/**
 * Link the Supabase Auth user ID to the matched employee record if not already set,
 * or fill missing full_name.
 */
export async function linkRegisteredEmployeeUser(opts: {
  employee: any;
  userId: string;
  fullName?: string | null;
}): Promise<any> {
  const { employee, userId, fullName } = opts;
  const updates: Record<string, any> = {};

  if (employee.user_id !== userId) {
    updates.user_id = userId;
  }
  if (!employee.full_name && fullName) {
    updates.full_name = fullName;
  }

  if (Object.keys(updates).length === 0) {
    return employee;
  }

  const { error } = await (supabase.from("employees") as any)
    .update(updates)
    .eq("id", employee.id);

  if (error) {
    console.warn("[EmployeeAuth] Failed to link user_id:", error.message);
    return employee;
  }

  return { ...employee, ...updates };
}

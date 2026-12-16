/**
 * useMyEmployee — Fetches the current user's employee record strictly matching
 * their registered `employees.email` address (no alternate emails or auto-creation).
 */
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { findEmployeeByRegisteredEmail, linkRegisteredEmployeeUser } from "@/lib/employee-auth";

export function useMyEmployee() {
  const { user } = useAuth();

  const { data: myEmployee, isLoading, refetch } = useQuery({
    queryKey: ["my-employee", user?.id, user?.email],
    enabled: !!user,
    staleTime: 1000 * 60 * 5, // 5 min cache
    queryFn: async () => {
      if (!user) return null;

      const employee = await findEmployeeByRegisteredEmail(user.email);

      if (employee) {
        const fullName =
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          user.email?.split("@")[0];
        return await linkRegisteredEmployeeUser({
          employee,
          userId: user.id,
          fullName,
        });
      }

      console.warn("[useMyEmployee] No employee record found for registered email:", user.email);
      return null;
    },
  });

  const isLinked = !!myEmployee;

  return { myEmployee, isLoading, isLinked, refetch };
}

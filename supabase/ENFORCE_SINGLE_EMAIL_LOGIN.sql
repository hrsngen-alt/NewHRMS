-- ============================================================================
-- STRICT SINGLE-EMAIL LOGIN ENFORCEMENT & DUPLICATE PROFILE CLEANUP
-- Run this script once in your Supabase SQL Editor.
-- ============================================================================

-- 1. Update handle_new_user() so sign-up / Google OAuth ONLY links an existing
--    employee matching employees.email, and NEVER auto-creates a duplicate blank
--    employee row for any unregistered or personal email.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Ensure profile & default role exist
  INSERT INTO public.profiles (id, full_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'employee')
  ON CONFLICT (user_id, role) DO NOTHING;

  -- Strictly link ONLY if this email matches an HR-registered employee email
  UPDATE public.employees
  SET user_id = NEW.id
  WHERE LOWER(TRIM(email)) = LOWER(TRIM(NEW.email));

  -- Do NOT auto-insert unregistered emails as new employees
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$$;

-- 2. Remove existing duplicate non-work-email employee rows so those employees
--    can ONLY sign in with their registered Work Email (@sngenelab.com):
--    - Deepika Suri: keep EMP1534 (deepika@sngenelab.com), remove EMP1886 (deepikasuri45@gmail.com)
--    - Urvisha Beladiya: keep EMP1578 (urvisha@sngenelab.com), remove EMP1974 (urvishabeladiya3@gmail.com)
DO $$
DECLARE
  pair RECORD;
  primary_id UUID;
  dup_id UUID;
BEGIN
  FOR pair IN
    SELECT * FROM (VALUES
      ('deepika@sngenelab.com', 'deepikasuri45@gmail.com'),
      ('urvisha@sngenelab.com', 'urvishabeladiya3@gmail.com')
    ) AS t(work_email, dup_email)
  LOOP
    SELECT id INTO primary_id FROM public.employees WHERE LOWER(TRIM(email)) = pair.work_email LIMIT 1;
    SELECT id INTO dup_id FROM public.employees WHERE LOWER(TRIM(email)) = pair.dup_email LIMIT 1;

    IF primary_id IS NOT NULL AND dup_id IS NOT NULL AND primary_id <> dup_id THEN
      IF to_regclass('public.attendance') IS NOT NULL THEN
        DELETE FROM public.attendance a_dup
        WHERE a_dup.employee_id = dup_id
          AND EXISTS (
            SELECT 1 FROM public.attendance a_pri
            WHERE a_pri.employee_id = primary_id AND a_pri.date = a_dup.date
          );
        UPDATE public.attendance SET employee_id = primary_id WHERE employee_id = dup_id;
      END IF;
      IF to_regclass('public.leaves') IS NOT NULL THEN
        UPDATE public.leaves SET employee_id = primary_id WHERE employee_id = dup_id;
      END IF;
      IF to_regclass('public.doctor_visits') IS NOT NULL THEN
        UPDATE public.doctor_visits SET employee_id = primary_id WHERE employee_id = dup_id;
      END IF;
      IF to_regclass('public.expense_claims') IS NOT NULL THEN
        UPDATE public.expense_claims SET employee_id = primary_id WHERE employee_id = dup_id;
      END IF;
      IF to_regclass('public.payslips') IS NOT NULL THEN
        DELETE FROM public.payslips p_dup
        WHERE p_dup.employee_id = dup_id
          AND EXISTS (
            SELECT 1 FROM public.payslips p_pri
            WHERE p_pri.employee_id = primary_id AND p_pri.payroll_run_id = p_dup.payroll_run_id
          );
        UPDATE public.payslips SET employee_id = primary_id WHERE employee_id = dup_id;
      END IF;
      IF to_regclass('public.manual_attendance_requests') IS NOT NULL THEN
        UPDATE public.manual_attendance_requests SET employee_id = primary_id WHERE employee_id = dup_id;
      END IF;
      IF to_regclass('public.resignations') IS NOT NULL THEN
        UPDATE public.resignations SET employee_id = primary_id WHERE employee_id = dup_id;
      END IF;
      IF to_regclass('public.birthday_wishes') IS NOT NULL THEN
        UPDATE public.birthday_wishes SET sender_employee_id = primary_id WHERE sender_employee_id = dup_id;
        UPDATE public.birthday_wishes SET receiver_employee_id = primary_id WHERE receiver_employee_id = dup_id;
      END IF;

      DELETE FROM public.employees WHERE id = dup_id;
    END IF;
  END LOOP;
END $$;

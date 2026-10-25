-- =====================================================================
-- BAMMS: barangay positions, certification requests, and the audit log
-- Run in Supabase -> SQL Editor BEFORE deploying the new code.
-- Safe to run more than once. It adds things; it deletes no data.
--
-- What it does
--   1. profiles: position, position_assigned_at, position_prompt_pending
--      (only an admin can change them; the guard below enforces it)
--   2. Access helpers: private.is_admin(), private.is_secretary(),
--      private.can_manage_records()  (= admin OR Barangay Secretary)
--   3. meetings: created_by / meeting_minutes: updated_by (who did it)
--   4. The four meeting tables: open to admins AND the Barangay Secretary
--   5. certification_requests (+ policies)
--   6. activity_log: the audit trail (only admins can read it)
-- =====================================================================

-- 0) Private schema and the admin check (re-created so this script works on its own)
CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- 1) Position columns on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS "position"               text,
  ADD COLUMN IF NOT EXISTS position_assigned_at     timestamptz,
  ADD COLUMN IF NOT EXISTS position_prompt_pending  boolean NOT NULL DEFAULT false;

-- To allow more positions later, add them to this list (and to lib/positions.ts)
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_position_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_position_check
  CHECK ("position" IS NULL OR "position" IN ('barangay_secretary'));

-- 2) Helpers used by the policies
CREATE OR REPLACE FUNCTION private.is_secretary()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND "position" = 'barangay_secretary'
  );
$$;

CREATE OR REPLACE FUNCTION private.can_manage_records()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND (role = 'admin' OR "position" = 'barangay_secretary')
  );
$$;

REVOKE ALL ON FUNCTION private.is_admin()           FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_secretary()       FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_manage_records() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_admin()           TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_secretary()       TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_manage_records() TO authenticated;

-- Position guard: a signed-in user (the public API) cannot change position fields
-- unless they are an admin. Server code (service role) and the SQL editor are not restricted.
-- SECURITY DEFINER so it works no matter which role runs the update.
CREATE OR REPLACE FUNCTION private.guard_profile_position()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (auth.uid() IS NOT NULL OR current_setting('role', true) IN ('anon', 'authenticated'))
     AND NOT private.is_admin()
     AND (   NEW."position"               IS DISTINCT FROM OLD."position"
          OR NEW.position_assigned_at     IS DISTINCT FROM OLD.position_assigned_at
          OR NEW.position_prompt_pending  IS DISTINCT FROM OLD.position_prompt_pending)
  THEN
    RAISE EXCEPTION 'Only an administrator can change position assignments'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_profile_position() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_guard_position ON public.profiles;
CREATE TRIGGER profiles_guard_position
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.guard_profile_position();

-- 3) Who created / last saved meeting records
ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.meeting_minutes
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 4) Meeting tables: admins and the Barangay Secretary (old policies are replaced)
DO $$
DECLARE t text; r record;
BEGIN
  FOREACH t IN ARRAY ARRAY['meetings', 'meeting_minutes', 'meeting_attendees', 'meeting_action_items']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      FOR r IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t
      LOOP
        EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, t);
      END LOOP;

      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated
           USING (private.can_manage_records()) WITH CHECK (private.can_manage_records())',
        t || '_records_access', t);
    END IF;
  END LOOP;
END $$;

-- 5) Certification requests
CREATE TABLE IF NOT EXISTS public.certification_requests (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  request_no       bigint      GENERATED ALWAYS AS IDENTITY,
  resident_name    text        NOT NULL,
  resident_address text,
  contact_number   text,
  certificate_type text        NOT NULL CHECK (certificate_type IN (
                     'barangay_clearance', 'certificate_of_residency',
                     'certificate_of_indigency', 'good_moral_character',
                     'business_clearance', 'other')),
  purpose          text        NOT NULL,
  status           text        NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'processing', 'approved', 'released', 'rejected')),
  remarks          text,
  requested_on     date        NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Manila')::date),
  created_by       uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  processed_by     uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  processed_at     timestamptz,
  released_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_certification_requests_status  ON public.certification_requests(status);
CREATE INDEX IF NOT EXISTS idx_certification_requests_created ON public.certification_requests(created_at DESC);

ALTER TABLE public.certification_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cert_select ON public.certification_requests;
DROP POLICY IF EXISTS cert_insert ON public.certification_requests;
DROP POLICY IF EXISTS cert_update ON public.certification_requests;
DROP POLICY IF EXISTS cert_delete ON public.certification_requests;

CREATE POLICY cert_select ON public.certification_requests
  FOR SELECT TO authenticated USING (private.can_manage_records());
CREATE POLICY cert_insert ON public.certification_requests
  FOR INSERT TO authenticated WITH CHECK (private.can_manage_records());
CREATE POLICY cert_update ON public.certification_requests
  FOR UPDATE TO authenticated
  USING (private.can_manage_records()) WITH CHECK (private.can_manage_records());
CREATE POLICY cert_delete ON public.certification_requests
  FOR DELETE TO authenticated USING (private.is_admin());

-- 6) Audit trail. Rows are written by the server only; admins can read them.
CREATE TABLE IF NOT EXISTS public.activity_log (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id       uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name     text,
  actor_role     text,
  actor_position text,
  action         text        NOT NULL,
  entity_type    text        NOT NULL,
  entity_id      text,
  summary        text        NOT NULL,
  details        jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_log_created ON public.activity_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_log_actor   ON public.activity_log(actor_id);

ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS activity_log_admin_read ON public.activity_log;
CREATE POLICY activity_log_admin_read ON public.activity_log
  FOR SELECT TO authenticated USING (private.is_admin());
REVOKE INSERT, UPDATE, DELETE ON public.activity_log FROM anon, authenticated;

-- Make the Supabase API see the new columns and tables right away
NOTIFY pgrst, 'reload schema';

-- =====================================================================
-- CHECKS (run after the above)
-- =====================================================================
-- should list 3 columns:
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'profiles'
  AND column_name IN ('position', 'position_assigned_at', 'position_prompt_pending')
ORDER BY column_name;

-- should list the new tables:
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' AND table_name IN ('certification_requests', 'activity_log')
ORDER BY table_name;

-- should show *_records_access on the meeting tables, cert_* on certification_requests:
SELECT tablename, policyname, cmd FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('meetings','meeting_minutes','meeting_attendees','meeting_action_items',
                    'certification_requests','activity_log')
ORDER BY tablename, policyname;

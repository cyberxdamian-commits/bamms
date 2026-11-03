-- =====================================================================
-- BAMMS: Super Admin assigns positions + the Captain approves the Secretary's records
-- Run in Supabase -> SQL Editor BEFORE deploying the new code.
-- Run it AFTER supabase_positions_certifications.sql.
-- Safe to run more than once.
--
-- How access works after this script
--   * New staff are UNASSIGNED. Only an administrator (Super Admin / Punong Barangay)
--     can set a position, and the profile guard refuses anyone else, even via the API.
--   * Meetings created by the Barangay Secretary start as PENDING; the administrator
--     approves or rejects them. Editing an approved meeting sends it back for review.
--   * Certification requests the Secretary files start as PENDING. The administrator
--     approves or rejects; the Secretary then marks an approved one as RELEASED.
--   * All of this is enforced by database triggers and policies, not only by the app.
-- =====================================================================

-- 0) Helpers
CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'); $$;

CREATE OR REPLACE FUNCTION private.is_secretary()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND "position" = 'barangay_secretary'); $$;

CREATE OR REPLACE FUNCTION private.can_manage_records()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles
                 WHERE id = auth.uid() AND (role = 'admin' OR "position" = 'barangay_secretary'));
$$;

-- True for requests made through the public API (signed-in users / anon).
-- False for server code (service role) and the SQL editor.
CREATE OR REPLACE FUNCTION private.is_api_caller()
RETURNS boolean
LANGUAGE sql STABLE
AS $$ SELECT auth.uid() IS NOT NULL OR current_setting('role', true) IN ('anon', 'authenticated'); $$;

REVOKE ALL ON FUNCTION private.is_admin()            FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_secretary()        FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_manage_records()  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_admin()           TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_secretary()       TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_manage_records() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_api_caller()      TO authenticated, anon;

-- 1) Registration approval fields. Existing profiles stay active; new public registrations default to pending.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS approval_status text,
  ADD COLUMN IF NOT EXISTS approval_reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approval_reviewed_at timestamptz;

ALTER TABLE public.profiles ALTER COLUMN approval_status SET DEFAULT 'pending';
UPDATE public.profiles SET approval_status = 'approved' WHERE approval_status IS NULL;
ALTER TABLE public.profiles ALTER COLUMN approval_status SET NOT NULL;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_approval_status_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_approval_status_check
  CHECK (approval_status IN ('pending', 'approved', 'rejected'));

-- Profile guard: role, position, verification, and approval are administrator-only
CREATE OR REPLACE FUNCTION private.guard_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT private.is_api_caller() OR private.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- A profile created through the public API always starts as an unverified, unassigned staff account
    NEW.role                    := 'staff';
    NEW."position"              := NULL;
    NEW.position_assigned_at    := NULL;
    NEW.position_prompt_pending := false;
    NEW.email_verified          := false;
    NEW.approval_status         := 'pending';
    NEW.approval_reviewed_by    := NULL;
    NEW.approval_reviewed_at    := NULL;
    RETURN NEW;
  END IF;

  IF NEW.role                       IS DISTINCT FROM OLD.role
     OR NEW."position"              IS DISTINCT FROM OLD."position"
     OR NEW.position_assigned_at    IS DISTINCT FROM OLD.position_assigned_at
     OR NEW.position_prompt_pending IS DISTINCT FROM OLD.position_prompt_pending
     OR NEW.email_verified          IS DISTINCT FROM OLD.email_verified
     OR NEW.approval_status         IS DISTINCT FROM OLD.approval_status
     OR NEW.approval_reviewed_by    IS DISTINCT FROM OLD.approval_reviewed_by
     OR NEW.approval_reviewed_at    IS DISTINCT FROM OLD.approval_reviewed_at
  THEN
    RAISE EXCEPTION 'Only an administrator can change role, position, verification, or registration approval'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_profile_privileged_columns() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_guard_position   ON public.profiles;
DROP TRIGGER IF EXISTS profiles_guard_privileged ON public.profiles;
DROP FUNCTION IF EXISTS private.guard_profile_position();
CREATE TRIGGER profiles_guard_privileged
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.guard_profile_privileged_columns();

-- 2) The positions an administrator can assign (keep in step with lib/positions.ts)
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_position_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_position_check
  CHECK ("position" IS NULL OR "position" IN (
    'barangay_secretary', 'barangay_treasurer', 'sk_chairperson',
    'barangay_kagawad', 'barangay_tanod', 'barangay_health_worker'));

-- 3) The self-request workflow is retired: positions are assigned by the administrator.
--    (Removes the table from the previous version. Positions already assigned are kept.)
DROP TABLE IF EXISTS public.position_requests CASCADE;
DROP FUNCTION IF EXISTS private.position_requests_before_update();
DROP FUNCTION IF EXISTS private.position_requests_apply();
DROP FUNCTION IF EXISTS private.holds_position();

-- 4) MEETINGS: created by the Secretary -> pending until the administrator decides
ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS reviewed_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at     timestamptz,
  ADD COLUMN IF NOT EXISTS review_note     text;

ALTER TABLE public.meetings DROP CONSTRAINT IF EXISTS meetings_approval_status_check;
ALTER TABLE public.meetings
  ADD CONSTRAINT meetings_approval_status_check
  CHECK (approval_status IN ('pending', 'approved', 'rejected'));

CREATE OR REPLACE FUNCTION private.meetings_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE api boolean := private.is_api_caller();
        adm boolean := private.is_admin();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF api AND NOT adm THEN
      NEW.approval_status := 'pending';
      NEW.reviewed_by := NULL; NEW.reviewed_at := NULL; NEW.review_note := NULL;
      NEW.created_by := auth.uid();
    ELSIF api THEN
      -- A meeting the administrator schedules is approved from the start
      NEW.approval_status := 'approved';
      NEW.reviewed_by := auth.uid(); NEW.reviewed_at := now();
      NEW.created_by := COALESCE(NEW.created_by, auth.uid());
    END IF;
    RETURN NEW;
  END IF;

  IF api AND NOT adm THEN
    -- Approval fields belong to the administrator
    IF NEW.approval_status IS DISTINCT FROM OLD.approval_status
       OR NEW.reviewed_by  IS DISTINCT FROM OLD.reviewed_by
       OR NEW.reviewed_at  IS DISTINCT FROM OLD.reviewed_at
       OR NEW.review_note  IS DISTINCT FROM OLD.review_note THEN
      RAISE EXCEPTION 'Only an administrator can approve or reject meetings' USING ERRCODE = '42501';
    END IF;

    -- Changing what was approved (or fixing a rejected meeting) sends it back for review
    IF OLD.approval_status <> 'pending'
       AND (NEW.title  IS DISTINCT FROM OLD.title
         OR NEW.date   IS DISTINCT FROM OLD.date
         OR NEW.time   IS DISTINCT FROM OLD.time
         OR NEW.venue  IS DISTINCT FROM OLD.venue
         OR NEW.agenda IS DISTINCT FROM OLD.agenda) THEN
      NEW.approval_status := 'pending';
      NEW.reviewed_by := NULL; NEW.reviewed_at := NULL; NEW.review_note := NULL;
    END IF;
  ELSIF NEW.approval_status IS DISTINCT FROM OLD.approval_status THEN
    -- A decision: stamp who and when (an admin session, or trusted server code that names the reviewer)
    NEW.reviewed_at := now();
    NEW.reviewed_by := COALESCE(auth.uid(), NEW.reviewed_by);
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.meetings_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS meetings_guard ON public.meetings;
CREATE TRIGGER meetings_guard
  BEFORE INSERT OR UPDATE ON public.meetings
  FOR EACH ROW EXECUTE FUNCTION private.meetings_guard();

-- Meetings policies: the Secretary can add and edit; deleting an APPROVED meeting is admin-only
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meetings'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.meetings', r.policyname);
  END LOOP;
END $$;

ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;
CREATE POLICY meetings_select ON public.meetings FOR SELECT TO authenticated
  USING (private.can_manage_records());
CREATE POLICY meetings_insert ON public.meetings FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_records());
CREATE POLICY meetings_update ON public.meetings FOR UPDATE TO authenticated
  USING (private.can_manage_records()) WITH CHECK (private.can_manage_records());
CREATE POLICY meetings_delete ON public.meetings FOR DELETE TO authenticated
  USING (private.is_admin() OR (private.is_secretary() AND approval_status <> 'approved'));

-- 5) CERTIFICATION REQUESTS: the administrator decides, the Secretary releases
ALTER TABLE public.certification_requests
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text;

CREATE OR REPLACE FUNCTION private.certification_requests_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE api boolean := private.is_api_caller();
        adm boolean := private.is_admin();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF api THEN
      NEW.status := 'pending';
      NEW.reviewed_by := NULL; NEW.reviewed_at := NULL; NEW.review_note := NULL;
      NEW.processed_by := NULL; NEW.processed_at := NULL; NEW.released_at := NULL;
      NEW.created_by := auth.uid();
    END IF;
    RETURN NEW;
  END IF;

  IF api AND NOT adm THEN
    -- Review fields belong to the administrator: they stay exactly as they were
    NEW.reviewed_by := OLD.reviewed_by;
    NEW.reviewed_at := OLD.reviewed_at;
    NEW.review_note := OLD.review_note;

    -- Details can be edited only while the request is still open
    IF (NEW.resident_name    IS DISTINCT FROM OLD.resident_name
     OR NEW.resident_address IS DISTINCT FROM OLD.resident_address
     OR NEW.contact_number   IS DISTINCT FROM OLD.contact_number
     OR NEW.certificate_type IS DISTINCT FROM OLD.certificate_type
     OR NEW.purpose          IS DISTINCT FROM OLD.purpose
     OR NEW.remarks          IS DISTINCT FROM OLD.remarks)
       AND OLD.status NOT IN ('pending', 'processing', 'rejected') THEN
      RAISE EXCEPTION 'An approved request can no longer be edited' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
         (OLD.status IN ('pending', 'processing') AND NEW.status IN ('approved', 'rejected') AND (adm OR NOT api))
      OR (OLD.status = 'approved' AND NEW.status = 'rejected' AND (adm OR NOT api))
      OR (OLD.status = 'approved' AND NEW.status = 'released')
      OR (OLD.status = 'rejected' AND NEW.status = 'pending')
    ) THEN
      RAISE EXCEPTION 'A % request cannot become % (or you are not allowed to do that)', OLD.status, NEW.status
        USING ERRCODE = '42501';
    END IF;

    IF NEW.status IN ('approved', 'rejected') THEN
      NEW.reviewed_at := now();
      NEW.reviewed_by := COALESCE(auth.uid(), NEW.reviewed_by);
    ELSIF NEW.status = 'pending' THEN
      NEW.reviewed_by := NULL; NEW.reviewed_at := NULL; NEW.review_note := NULL;
      NEW.processed_by := NULL; NEW.processed_at := NULL; NEW.released_at := NULL;
    ELSIF NEW.status = 'released' THEN
      NEW.released_at := now();
      NEW.processed_at := now();
      NEW.processed_by := COALESCE(auth.uid(), NEW.processed_by);
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.certification_requests_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS certification_requests_guard ON public.certification_requests;
CREATE TRIGGER certification_requests_guard
  BEFORE INSERT OR UPDATE ON public.certification_requests
  FOR EACH ROW EXECUTE FUNCTION private.certification_requests_guard();

NOTIFY pgrst, 'reload schema';

-- =====================================================================
-- CHECKS (run after the above)
-- =====================================================================
-- should list approval_status, reviewed_at, reviewed_by, review_note:
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'meetings'
  AND column_name IN ('approval_status', 'reviewed_by', 'reviewed_at', 'review_note')
ORDER BY column_name;

-- should list the guard triggers:
SELECT tgrelid::regclass AS "table", tgname FROM pg_trigger
WHERE NOT tgisinternal
  AND tgname IN ('profiles_guard_privileged', 'meetings_guard', 'certification_requests_guard')
ORDER BY 1;

-- should list meetings_select / insert / update / delete:
SELECT policyname, cmd FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'meetings' ORDER BY policyname;

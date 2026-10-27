-- =====================================================================
-- BAMMS: position APPROVAL workflow + hardened profile rules
-- Run in Supabase -> SQL Editor BEFORE deploying the new code.
-- Run it AFTER supabase_positions_certifications.sql.
-- Safe to run more than once. It adds things; it deletes no data.
--
-- The rules live in the DATABASE, so they hold even if application code is bypassed:
--   * A user can ASK for a position (position_requests), never grant it to themselves.
--   * Only an administrator can approve / reject / revoke. Approval is applied by a trigger.
--   * profiles.role, position, and email_verified cannot be changed through the public
--     API by anyone except an administrator; a profile created through the API always
--     starts as an unverified, position-less "staff" account.
-- =====================================================================

-- 0) Private schema and the admin check (re-created so this script works on its own)
CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin');
$$;

CREATE OR REPLACE FUNCTION private.holds_position()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND "position" IS NOT NULL);
$$;

REVOKE ALL ON FUNCTION private.is_admin()       FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.holds_position() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_admin()       TO authenticated;
GRANT EXECUTE ON FUNCTION private.holds_position() TO authenticated;

-- 1) Profile guard (replaces the earlier position-only guard)
--    Applies only to requests made through the public API (signed-in users and anon).
--    Server code (service role) and the SQL editor are not restricted.
CREATE OR REPLACE FUNCTION private.guard_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (auth.uid() IS NOT NULL OR current_setting('role', true) IN ('anon', 'authenticated'))
     OR private.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- A profile created through the public API can never start as admin, verified, or with a position
    NEW.role                    := 'staff';
    NEW."position"              := NULL;
    NEW.position_assigned_at    := NULL;
    NEW.position_prompt_pending := false;
    NEW.email_verified          := false;
    RETURN NEW;
  END IF;

  IF NEW.role                    IS DISTINCT FROM OLD.role
     OR NEW."position"           IS DISTINCT FROM OLD."position"
     OR NEW.position_assigned_at IS DISTINCT FROM OLD.position_assigned_at
     OR NEW.position_prompt_pending IS DISTINCT FROM OLD.position_prompt_pending
     OR NEW.email_verified       IS DISTINCT FROM OLD.email_verified
  THEN
    RAISE EXCEPTION 'Only an administrator can change role, position, or verification status'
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

-- 2) Position requests: a user asks, an administrator decides
CREATE TABLE IF NOT EXISTS public.position_requests (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  "position"   text        NOT NULL CHECK ("position" IN ('barangay_secretary')),
  status       text        NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'approved', 'rejected', 'revoked')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by  uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at  timestamptz,
  review_note  text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- One open request per person
CREATE UNIQUE INDEX IF NOT EXISTS uq_position_requests_one_pending
  ON public.position_requests(user_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_position_requests_status
  ON public.position_requests(status, requested_at DESC);

ALTER TABLE public.position_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pr_select ON public.position_requests;
DROP POLICY IF EXISTS pr_insert ON public.position_requests;
DROP POLICY IF EXISTS pr_update ON public.position_requests;

-- You can see your own requests; administrators see all
CREATE POLICY pr_select ON public.position_requests
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR private.is_admin());

-- You can only file a PENDING request for yourself (admins and people who already hold a position cannot)
CREATE POLICY pr_insert ON public.position_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND status = 'pending'
    AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL
    AND NOT private.is_admin()
    AND NOT private.holds_position()
  );

-- Only administrators can review. There is no delete policy: requests are a permanent record.
CREATE POLICY pr_update ON public.position_requests
  FOR UPDATE TO authenticated
  USING (private.is_admin()) WITH CHECK (private.is_admin());

-- Rules for changing a request (cannot be bypassed by the app)
CREATE OR REPLACE FUNCTION private.position_requests_before_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id      IS DISTINCT FROM OLD.user_id
     OR NEW."position" IS DISTINCT FROM OLD."position"
     OR NEW.requested_at IS DISTINCT FROM OLD.requested_at THEN
    RAISE EXCEPTION 'A position request cannot be re-assigned' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT ((OLD.status = 'pending'  AND NEW.status IN ('approved', 'rejected'))
         OR (OLD.status = 'approved' AND NEW.status = 'revoked')) THEN
      RAISE EXCEPTION 'A % request cannot become %', OLD.status, NEW.status USING ERRCODE = '22023';
    END IF;
    NEW.reviewed_at := now();
    -- The reviewer is whoever is signed in; it cannot be spoofed from the payload
    IF auth.uid() IS NOT NULL THEN
      NEW.reviewed_by := auth.uid();
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Approval is APPLIED here, in the database: approved -> position granted, revoked -> removed
CREATE OR REPLACE FUNCTION private.position_requests_apply()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'approved' AND OLD.status IS DISTINCT FROM 'approved' THEN
    UPDATE public.profiles
       SET "position" = NEW."position",
           position_assigned_at = now(),
           position_prompt_pending = false
     WHERE id = NEW.user_id;
  ELSIF NEW.status = 'revoked' AND OLD.status = 'approved' THEN
    UPDATE public.profiles
       SET "position" = NULL, position_assigned_at = NULL
     WHERE id = NEW.user_id AND "position" = NEW."position";
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.position_requests_before_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.position_requests_apply()         FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS position_requests_before_update ON public.position_requests;
CREATE TRIGGER position_requests_before_update
  BEFORE UPDATE ON public.position_requests
  FOR EACH ROW EXECUTE FUNCTION private.position_requests_before_update();

DROP TRIGGER IF EXISTS position_requests_apply ON public.position_requests;
CREATE TRIGGER position_requests_apply
  AFTER UPDATE OF status ON public.position_requests
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION private.position_requests_apply();

-- 3) Positions that were assigned before this workflow become "approved" requests,
--    so the history and the Revoke button stay consistent.
INSERT INTO public.position_requests (user_id, "position", status, reviewed_at, review_note)
SELECT p.id, p."position", 'approved', COALESCE(p.position_assigned_at, now()),
       'Assigned before the approval workflow existed'
FROM public.profiles p
WHERE p."position" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.position_requests r
                  WHERE r.user_id = p.id AND r.status = 'approved');

NOTIFY pgrst, 'reload schema';

-- =====================================================================
-- CHECKS (run after the above)
-- =====================================================================
-- should list position_requests:
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' AND table_name = 'position_requests';

-- should list pr_select, pr_insert, pr_update:
SELECT policyname, cmd FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'position_requests' ORDER BY policyname;

-- should list profiles_guard_privileged:
SELECT tgname FROM pg_trigger WHERE tgrelid = 'public.profiles'::regclass AND NOT tgisinternal;

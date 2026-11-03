-- Require Super Admin approval before newly registered staff can use BAMMS.
-- Run after the existing profile/position SQL scripts and BEFORE deploying the matching app code.
-- Existing accounts are marked approved so current staff keep access.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS approval_reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approval_reviewed_at timestamptz;

ALTER TABLE public.profiles
  ALTER COLUMN approval_status SET DEFAULT 'approved';
UPDATE public.profiles
SET approval_status = 'approved'
WHERE approval_status IS NULL;
ALTER TABLE public.profiles
  ALTER COLUMN approval_status SET NOT NULL;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_approval_status_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_approval_status_check
  CHECK (approval_status IN ('pending', 'approved', 'rejected'));

CREATE INDEX IF NOT EXISTS idx_profiles_pending_approval
  ON public.profiles (created_at)
  WHERE role = 'staff' AND approval_status = 'pending';

CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.is_api_caller()
RETURNS boolean
LANGUAGE sql STABLE
AS $$
  SELECT auth.uid() IS NOT NULL
      OR current_setting('role', true) IN ('anon', 'authenticated');
$$;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION private.is_api_caller() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_api_caller() TO authenticated, anon;
REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated;

-- Prevent public API callers from setting approval metadata, even if another
-- profiles policy permits them to update their own row.
CREATE OR REPLACE FUNCTION private.guard_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_api_caller() OR private.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'staff';
    NEW."position" := NULL;
    NEW.position_assigned_at := NULL;
    NEW.position_prompt_pending := false;
    NEW.email_verified := false;
    NEW.approval_status := 'pending';
    NEW.approval_reviewed_by := NULL;
    NEW.approval_reviewed_at := NULL;
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW."position" IS DISTINCT FROM OLD."position"
     OR NEW.position_assigned_at IS DISTINCT FROM OLD.position_assigned_at
     OR NEW.position_prompt_pending IS DISTINCT FROM OLD.position_prompt_pending
     OR NEW.email_verified IS DISTINCT FROM OLD.email_verified
     OR NEW.approval_status IS DISTINCT FROM OLD.approval_status
     OR NEW.approval_reviewed_by IS DISTINCT FROM OLD.approval_reviewed_by
     OR NEW.approval_reviewed_at IS DISTINCT FROM OLD.approval_reviewed_at
  THEN
    RAISE EXCEPTION 'Only a Super Admin can change account approval or privileged profile fields'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_profile_privileged_columns()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_guard_position ON public.profiles;
DROP TRIGGER IF EXISTS profiles_guard_privileged ON public.profiles;
DROP FUNCTION IF EXISTS private.guard_profile_position();

CREATE TRIGGER profiles_guard_privileged
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.guard_profile_privileged_columns();

NOTIFY pgrst, 'reload schema';

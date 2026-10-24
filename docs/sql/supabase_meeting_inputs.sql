-- =====================================================================
-- BAMMS: meeting attendees picker, action items / resolutions, approval names
-- Run in Supabase -> SQL Editor BEFORE deploying the new code.
-- Safe to run more than once. It only ADDS things; nothing is deleted.
-- =====================================================================

-- 0) Admin check in a private schema (same as in the RLS hardening step;
--    re-created here so this script works on its own)
CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_admin() FROM anon;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated;

-- 0b) Make sure meeting_attendees has the column the app uses: staff_id.
--     (Some databases were created with a different name, e.g. profile_id or user_id.)
--     If staff_id is missing, a single obvious replacement column is renamed to staff_id;
--     if there is none, an empty staff_id column is added.
DO $$
DECLARE alt text;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'public' AND table_name = 'meeting_attendees')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'meeting_attendees'
                       AND column_name = 'staff_id') THEN

    SELECT column_name INTO alt
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'meeting_attendees'
      AND column_name IN ('profile_id', 'user_id', 'attendee_id', 'staff_profile_id',
                          'profiles_id', 'employee_id', 'member_id')
    ORDER BY CASE column_name WHEN 'profile_id' THEN 1 WHEN 'user_id' THEN 2 ELSE 3 END
    LIMIT 1;

    IF alt IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.meeting_attendees RENAME COLUMN %I TO staff_id', alt);
      RAISE NOTICE 'Renamed meeting_attendees.% to staff_id', alt;
    ELSE
      ALTER TABLE public.meeting_attendees
        ADD COLUMN staff_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE;
      RAISE NOTICE 'Added meeting_attendees.staff_id';
    END IF;
  END IF;
END $$;

-- 1) Approval names, saved with the meeting minutes
ALTER TABLE public.meeting_minutes
  ADD COLUMN IF NOT EXISTS prepared_by text,   -- Barangay Secretary
  ADD COLUMN IF NOT EXISTS noted_by    text;   -- Punong Barangay

-- 2) Action items & resolutions (meeting_id automatically matches meetings.id: uuid or bigint)
DO $$
DECLARE id_type text;
BEGIN
  SELECT format_type(atttypid, atttypmod) INTO id_type
  FROM pg_attribute
  WHERE attrelid = 'public.meetings'::regclass AND attname = 'id';

  EXECUTE format($f$
    CREATE TABLE IF NOT EXISTS public.meeting_action_items (
      id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
      meeting_id  %s          NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
      kind        text        NOT NULL DEFAULT 'action' CHECK (kind IN ('action', 'resolution')),
      description text        NOT NULL,
      responsible text,
      deadline    date,
      sort_order  integer     NOT NULL DEFAULT 0,
      created_at  timestamptz NOT NULL DEFAULT now(),
      updated_at  timestamptz NOT NULL DEFAULT now()
    )$f$, id_type);
END $$;

CREATE INDEX IF NOT EXISTS idx_meeting_action_items_meeting_id
  ON public.meeting_action_items(meeting_id);

-- 3) Row Level Security: admins only, for the three meeting tables the admin screens use.
--    (Old policies on these tables are replaced.)
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT tablename, policyname FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('meeting_action_items', 'meeting_attendees')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

ALTER TABLE public.meeting_action_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_attendees    ENABLE ROW LEVEL SECURITY;

CREATE POLICY "meeting_action_items_admin_all"
  ON public.meeting_action_items FOR ALL TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

CREATE POLICY "meeting_attendees_admin_all"
  ON public.meeting_attendees FOR ALL TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

-- Make the Supabase API see the new table and columns right away
NOTIFY pgrst, 'reload schema';

-- =====================================================================
-- CHECKS (run after the above)
-- =====================================================================
-- should list prepared_by and noted_by:
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'meeting_minutes'
  AND column_name IN ('prepared_by', 'noted_by') ORDER BY column_name;

-- should list the two admin policies:
SELECT tablename, policyname, cmd FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('meeting_action_items', 'meeting_attendees')
ORDER BY tablename;

-- should include meeting_id and staff_id:
SELECT column_name, data_type FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'meeting_attendees'
ORDER BY ordinal_position;

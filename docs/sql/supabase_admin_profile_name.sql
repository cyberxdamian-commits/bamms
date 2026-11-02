-- Allows a signed-in administrator to change only their own display name.
-- Run this once in the Supabase SQL Editor for the BAMMS project.

CREATE OR REPLACE FUNCTION public.update_admin_profile_name(
  p_first_name text,
  p_last_name text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller_id uuid := auth.uid();
  clean_first_name text := pg_catalog.btrim(p_first_name);
  clean_last_name text := pg_catalog.btrim(p_last_name);
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '28000';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = caller_id AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Only an administrator can update this profile name'
      USING ERRCODE = '42501';
  END IF;

  IF clean_first_name IS NULL OR clean_first_name = ''
     OR clean_last_name IS NULL OR clean_last_name = '' THEN
    RAISE EXCEPTION 'First and last name are required'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles
  SET first_name = clean_first_name,
      last_name = clean_last_name
  WHERE id = caller_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Administrator profile not found'
      USING ERRCODE = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.update_admin_profile_name(text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_admin_profile_name(text, text)
  TO authenticated;

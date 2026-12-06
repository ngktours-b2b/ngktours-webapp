-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- TWO-FILE WORKFLOW: keep this file + database-ngk.sql in sync. Replace this
-- file's contents on every DB change. Do not add a supabase/migrations/ copy.
--
-- Current patch: Branding logo display sizes (sm/md/lg/free) for header, footer,
-- CMS, and mark slots + updated admin_update_cms_branding RPC.
--
-- Apply in Supabase SQL Editor after deploying branding logo size controls.
-- ============================================================================

ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_header_size text NOT NULL DEFAULT 'md';
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_header_free_height_px integer NULL;
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_footer_size text NOT NULL DEFAULT 'md';
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_footer_free_height_px integer NULL;
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_cms_size text NOT NULL DEFAULT 'md';
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_cms_free_height_px integer NULL;
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_mark_size text NOT NULL DEFAULT 'sm';
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_mark_free_height_px integer NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cms_branding_settings_logo_header_size_chk'
  ) THEN
    ALTER TABLE public.cms_branding_settings
      ADD CONSTRAINT cms_branding_settings_logo_header_size_chk
      CHECK (logo_header_size IN ('sm', 'md', 'lg', 'free'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cms_branding_settings_logo_header_free_height_chk'
  ) THEN
    ALTER TABLE public.cms_branding_settings
      ADD CONSTRAINT cms_branding_settings_logo_header_free_height_chk
      CHECK (logo_header_free_height_px IS NULL OR logo_header_free_height_px BETWEEN 16 AND 120);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cms_branding_settings_logo_footer_size_chk'
  ) THEN
    ALTER TABLE public.cms_branding_settings
      ADD CONSTRAINT cms_branding_settings_logo_footer_size_chk
      CHECK (logo_footer_size IN ('sm', 'md', 'lg', 'free'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cms_branding_settings_logo_footer_free_height_chk'
  ) THEN
    ALTER TABLE public.cms_branding_settings
      ADD CONSTRAINT cms_branding_settings_logo_footer_free_height_chk
      CHECK (logo_footer_free_height_px IS NULL OR logo_footer_free_height_px BETWEEN 16 AND 120);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cms_branding_settings_logo_cms_size_chk'
  ) THEN
    ALTER TABLE public.cms_branding_settings
      ADD CONSTRAINT cms_branding_settings_logo_cms_size_chk
      CHECK (logo_cms_size IN ('sm', 'md', 'lg', 'free'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cms_branding_settings_logo_cms_free_height_chk'
  ) THEN
    ALTER TABLE public.cms_branding_settings
      ADD CONSTRAINT cms_branding_settings_logo_cms_free_height_chk
      CHECK (logo_cms_free_height_px IS NULL OR logo_cms_free_height_px BETWEEN 16 AND 120);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cms_branding_settings_logo_mark_size_chk'
  ) THEN
    ALTER TABLE public.cms_branding_settings
      ADD CONSTRAINT cms_branding_settings_logo_mark_size_chk
      CHECK (logo_mark_size IN ('sm', 'md', 'lg', 'free'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cms_branding_settings_logo_mark_free_height_chk'
  ) THEN
    ALTER TABLE public.cms_branding_settings
      ADD CONSTRAINT cms_branding_settings_logo_mark_free_height_chk
      CHECK (logo_mark_free_height_px IS NULL OR logo_mark_free_height_px BETWEEN 16 AND 120);
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.admin_update_cms_branding(
  text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text
);

CREATE OR REPLACE FUNCTION public.admin_update_cms_branding(
  p_brand_name text,
  p_brand_tagline text,
  p_brand_domain text,
  p_logo_header_path text,
  p_logo_footer_path text,
  p_logo_cms_path text,
  p_logo_mark_path text,
  p_favicon_path text,
  p_logo_header_size text,
  p_logo_header_free_height_px integer,
  p_logo_footer_size text,
  p_logo_footer_free_height_px integer,
  p_logo_cms_size text,
  p_logo_cms_free_height_px integer,
  p_logo_mark_size text,
  p_logo_mark_free_height_px integer,
  p_support_email text,
  p_support_phone text,
  p_support_address text,
  p_social_facebook_url text,
  p_social_instagram_url text,
  p_social_twitter_url text,
  p_social_youtube_url text,
  p_social_linkedin_url text,
  p_copyright_text text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_row public.cms_branding_settings%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.branding.manage')
    OR public.current_user_has_permission('cms.content.manage')
  ) THEN
    RAISE EXCEPTION 'Missing branding management permission.' USING ERRCODE = '42501';
  END IF;

  SELECT p.email
    INTO v_actor_email
    FROM public.profiles p
   WHERE p.id = v_actor_id;

  UPDATE public.cms_branding_settings
     SET brand_name = btrim(p_brand_name),
         brand_tagline = btrim(p_brand_tagline),
         brand_domain = lower(btrim(p_brand_domain)),
         logo_header_path = btrim(p_logo_header_path),
         logo_footer_path = btrim(p_logo_footer_path),
         logo_cms_path = btrim(p_logo_cms_path),
         logo_mark_path = btrim(p_logo_mark_path),
         favicon_path = btrim(p_favicon_path),
         logo_header_size = lower(btrim(p_logo_header_size)),
         logo_header_free_height_px = p_logo_header_free_height_px,
         logo_footer_size = lower(btrim(p_logo_footer_size)),
         logo_footer_free_height_px = p_logo_footer_free_height_px,
         logo_cms_size = lower(btrim(p_logo_cms_size)),
         logo_cms_free_height_px = p_logo_cms_free_height_px,
         logo_mark_size = lower(btrim(p_logo_mark_size)),
         logo_mark_free_height_px = p_logo_mark_free_height_px,
         support_email = lower(btrim(p_support_email)),
         support_phone = btrim(p_support_phone),
         support_address = btrim(p_support_address),
         social_facebook_url = btrim(COALESCE(p_social_facebook_url, '')),
         social_instagram_url = btrim(COALESCE(p_social_instagram_url, '')),
         social_twitter_url = btrim(COALESCE(p_social_twitter_url, '')),
         social_youtube_url = btrim(COALESCE(p_social_youtube_url, '')),
         social_linkedin_url = btrim(COALESCE(p_social_linkedin_url, '')),
         copyright_text = btrim(p_copyright_text),
         updated_by = v_actor_id
   WHERE id = 1
   RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Branding settings row is missing.' USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.branding.update',
    'cms_branding_settings',
    '1',
    jsonb_build_object(
      'brand_name', v_row.brand_name,
      'brand_domain', v_row.brand_domain
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_cms_branding(
  text, text, text, text, text, text, text, text, text, integer, text, integer, text, integer, text, integer, text, text, text, text, text, text, text, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_branding(
  text, text, text, text, text, text, text, text, text, integer, text, integer, text, integer, text, integer, text, text, text, text, text, text, text, text, text
) TO authenticated;

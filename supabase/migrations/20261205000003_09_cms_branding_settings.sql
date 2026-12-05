-- Phase 3 Migration 09: CMS Branding Settings
-- Singleton public branding row, dedicated permission, public-read RLS,
-- update RPC with audit logging, and a public Storage bucket for logo assets.

-- ============================================================================
-- 1. Permission seed
-- ============================================================================

INSERT INTO public.permissions (code, module, portal, name, description)
VALUES (
  'cms.branding.manage',
  'cms',
  'cms',
  'Manage Branding',
  'Manage brand identity, logos, contact details, and social links used across the storefront and CMS.'
)
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      portal = EXCLUDED.portal,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

WITH desired_mappings (role_slug, permission_code) AS (
  VALUES
    ('super_admin', 'cms.branding.manage'),
    ('admin', 'cms.branding.manage'),
    ('content_manager', 'cms.branding.manage')
)
INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
SELECT r.id, p.id, NULL
FROM desired_mappings dm
INNER JOIN public.roles r ON r.slug = dm.role_slug
INNER JOIN public.permissions p ON p.code = dm.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- ============================================================================
-- 2. Singleton branding settings table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cms_branding_settings (
  id smallint PRIMARY KEY DEFAULT 1
    CONSTRAINT cms_branding_settings_singleton_chk CHECK (id = 1),
  brand_name text NOT NULL DEFAULT 'NGK Tours'
    CONSTRAINT cms_branding_settings_brand_name_chk
      CHECK (char_length(btrim(brand_name)) BETWEEN 2 AND 80),
  brand_tagline text NOT NULL DEFAULT
    'Book flights, hotels, tours, cars, cruises, and more with NGK Tours — your trusted travel partner.'
    CONSTRAINT cms_branding_settings_brand_tagline_chk
      CHECK (char_length(btrim(brand_tagline)) BETWEEN 0 AND 280),
  brand_domain text NOT NULL DEFAULT 'ngktours.com'
    CONSTRAINT cms_branding_settings_brand_domain_chk
      CHECK (char_length(btrim(brand_domain)) BETWEEN 3 AND 120),
  logo_header_path text NOT NULL DEFAULT '/brand/logo.svg'
    CONSTRAINT cms_branding_settings_logo_header_chk
      CHECK (char_length(btrim(logo_header_path)) BETWEEN 1 AND 500),
  logo_footer_path text NOT NULL DEFAULT '/brand/logo-inverted.svg'
    CONSTRAINT cms_branding_settings_logo_footer_chk
      CHECK (char_length(btrim(logo_footer_path)) BETWEEN 1 AND 500),
  logo_cms_path text NOT NULL DEFAULT '/brand/logo.svg'
    CONSTRAINT cms_branding_settings_logo_cms_chk
      CHECK (char_length(btrim(logo_cms_path)) BETWEEN 1 AND 500),
  logo_mark_path text NOT NULL DEFAULT '/brand/mark.svg'
    CONSTRAINT cms_branding_settings_logo_mark_chk
      CHECK (char_length(btrim(logo_mark_path)) BETWEEN 1 AND 500),
  favicon_path text NOT NULL DEFAULT '/brand/mark.svg'
    CONSTRAINT cms_branding_settings_favicon_chk
      CHECK (char_length(btrim(favicon_path)) BETWEEN 1 AND 500),
  support_email text NOT NULL DEFAULT 'email@agency.com'
    CONSTRAINT cms_branding_settings_support_email_chk
      CHECK (char_length(btrim(support_email)) BETWEEN 3 AND 254),
  support_phone text NOT NULL DEFAULT '+123456789'
    CONSTRAINT cms_branding_settings_support_phone_chk
      CHECK (char_length(btrim(support_phone)) BETWEEN 3 AND 40),
  support_address text NOT NULL DEFAULT '71 St, Suite 900 San Francisco, United States'
    CONSTRAINT cms_branding_settings_support_address_chk
      CHECK (char_length(btrim(support_address)) BETWEEN 0 AND 240),
  social_facebook_url text NOT NULL DEFAULT ''
    CONSTRAINT cms_branding_settings_facebook_chk
      CHECK (char_length(social_facebook_url) <= 300),
  social_instagram_url text NOT NULL DEFAULT ''
    CONSTRAINT cms_branding_settings_instagram_chk
      CHECK (char_length(social_instagram_url) <= 300),
  social_twitter_url text NOT NULL DEFAULT ''
    CONSTRAINT cms_branding_settings_twitter_chk
      CHECK (char_length(social_twitter_url) <= 300),
  social_youtube_url text NOT NULL DEFAULT ''
    CONSTRAINT cms_branding_settings_youtube_chk
      CHECK (char_length(social_youtube_url) <= 300),
  social_linkedin_url text NOT NULL DEFAULT ''
    CONSTRAINT cms_branding_settings_linkedin_chk
      CHECK (char_length(social_linkedin_url) <= 300),
  copyright_text text NOT NULL DEFAULT 'All rights reserved.'
    CONSTRAINT cms_branding_settings_copyright_chk
      CHECK (char_length(btrim(copyright_text)) BETWEEN 0 AND 160),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS cms_branding_settings_set_updated_at ON public.cms_branding_settings;
CREATE TRIGGER cms_branding_settings_set_updated_at
  BEFORE UPDATE ON public.cms_branding_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.cms_branding_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 3. Grants & RLS
-- ============================================================================

GRANT SELECT ON public.cms_branding_settings TO anon, authenticated;
GRANT UPDATE ON public.cms_branding_settings TO authenticated;

ALTER TABLE public.cms_branding_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_branding_settings_select_public ON public.cms_branding_settings;
CREATE POLICY cms_branding_settings_select_public
  ON public.cms_branding_settings
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS cms_branding_settings_update_managers ON public.cms_branding_settings;
CREATE POLICY cms_branding_settings_update_managers
  ON public.cms_branding_settings
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.branding.manage')
    OR public.current_user_has_permission('cms.content.manage')
  )
  WITH CHECK (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.branding.manage')
    OR public.current_user_has_permission('cms.content.manage')
  );

-- ============================================================================
-- 4. Atomic update RPC with audit trail
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_update_cms_branding(
  p_brand_name text,
  p_brand_tagline text,
  p_brand_domain text,
  p_logo_header_path text,
  p_logo_footer_path text,
  p_logo_cms_path text,
  p_logo_mark_path text,
  p_favicon_path text,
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
  text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_branding(
  text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text
) TO authenticated;

-- ============================================================================
-- 5. Public Storage bucket for branding logos
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cms-branding',
  'cms-branding',
  true,
  2097152,
  ARRAY[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/svg+xml',
    'image/x-icon',
    'image/vnd.microsoft.icon'
  ]::text[]
)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS cms_branding_storage_select_public ON storage.objects;
CREATE POLICY cms_branding_storage_select_public
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'cms-branding');

DROP POLICY IF EXISTS cms_branding_storage_insert_managers ON storage.objects;
CREATE POLICY cms_branding_storage_insert_managers
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'cms-branding'
    AND (
      public.current_user_is_super_admin()
      OR public.current_user_has_permission('cms.branding.manage')
      OR public.current_user_has_permission('cms.content.manage')
      OR public.current_user_has_permission('cms.media.manage')
    )
  );

DROP POLICY IF EXISTS cms_branding_storage_update_managers ON storage.objects;
CREATE POLICY cms_branding_storage_update_managers
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'cms-branding'
    AND (
      public.current_user_is_super_admin()
      OR public.current_user_has_permission('cms.branding.manage')
      OR public.current_user_has_permission('cms.content.manage')
      OR public.current_user_has_permission('cms.media.manage')
    )
  )
  WITH CHECK (
    bucket_id = 'cms-branding'
    AND (
      public.current_user_is_super_admin()
      OR public.current_user_has_permission('cms.branding.manage')
      OR public.current_user_has_permission('cms.content.manage')
      OR public.current_user_has_permission('cms.media.manage')
    )
  );

DROP POLICY IF EXISTS cms_branding_storage_delete_managers ON storage.objects;
CREATE POLICY cms_branding_storage_delete_managers
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'cms-branding'
    AND (
      public.current_user_is_super_admin()
      OR public.current_user_has_permission('cms.branding.manage')
      OR public.current_user_has_permission('cms.content.manage')
      OR public.current_user_has_permission('cms.media.manage')
    )
  );

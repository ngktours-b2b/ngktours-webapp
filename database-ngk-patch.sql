-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- Current patch: Create MISSING CMS branding + media tables only.
-- (SMTP settings + email templates are already Available in your project.)
--
-- Run this ENTIRE file in Supabase SQL Editor. Then:
--   1) Settings → API → Reload schema (or wait ~10s for NOTIFY below)
--   2) CMS → Database Settings → Test connection
-- Branding logos still require R2_* in .env.local after tables are OK.
-- ============================================================================

-- SECTION: CMS BRANDING SETTINGS (Migration 09)
-- Source: supabase/migrations/20261205000003_09_cms_branding_settings.sql
-- ============================================================================

-- Phase 3 Migration 09: CMS Branding Settings
-- Singleton public branding row, dedicated permission, public-read RLS,
-- and update RPC with audit logging. Logo files are stored in Cloudflare R2.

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
  logo_header_size text NOT NULL DEFAULT 'md'
    CONSTRAINT cms_branding_settings_logo_header_size_chk
      CHECK (logo_header_size IN ('sm', 'md', 'lg', 'free')),
  logo_header_free_height_px integer NULL
    CONSTRAINT cms_branding_settings_logo_header_free_height_chk
      CHECK (logo_header_free_height_px IS NULL OR logo_header_free_height_px BETWEEN 16 AND 120),
  logo_footer_size text NOT NULL DEFAULT 'md'
    CONSTRAINT cms_branding_settings_logo_footer_size_chk
      CHECK (logo_footer_size IN ('sm', 'md', 'lg', 'free')),
  logo_footer_free_height_px integer NULL
    CONSTRAINT cms_branding_settings_logo_footer_free_height_chk
      CHECK (logo_footer_free_height_px IS NULL OR logo_footer_free_height_px BETWEEN 16 AND 120),
  logo_cms_size text NOT NULL DEFAULT 'md'
    CONSTRAINT cms_branding_settings_logo_cms_size_chk
      CHECK (logo_cms_size IN ('sm', 'md', 'lg', 'free')),
  logo_cms_free_height_px integer NULL
    CONSTRAINT cms_branding_settings_logo_cms_free_height_chk
      CHECK (logo_cms_free_height_px IS NULL OR logo_cms_free_height_px BETWEEN 16 AND 120),
  logo_mark_size text NOT NULL DEFAULT 'sm'
    CONSTRAINT cms_branding_settings_logo_mark_size_chk
      CHECK (logo_mark_size IN ('sm', 'md', 'lg', 'free')),
  logo_mark_free_height_px integer NULL
    CONSTRAINT cms_branding_settings_logo_mark_free_height_chk
      CHECK (logo_mark_free_height_px IS NULL OR logo_mark_free_height_px BETWEEN 16 AND 120),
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

-- Idempotent logo display-size columns for databases created before this revision.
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

-- ============================================================================
-- 5. Branding media storage note
-- ============================================================================
-- Branding logos/icons are stored in Cloudflare R2 under branding/ keys and
-- registered in cms_media_assets (category = branding). Do NOT create a
-- Supabase Storage bucket for branding or public CMS media.

-- ============================================================================
-- SECTION: CMS MEDIA STORAGE / CLOUDFLARE R2 METADATA (Migration 10)
-- Source: supabase/migrations/20261205000004_10_cms_media_storage.sql
-- Latest incremental operator patch: database-ngk-patch.sql
-- ============================================================================

-- Phase 3 Migration 10: CMS Media Storage (Cloudflare R2 metadata)
-- Destinations reference list, media asset catalogue, operational storage settings,
-- RLS policies, and helper RPCs. R2 credentials remain environment-only.

-- ============================================================================
-- 1. Ensure cms.media.manage permission mappings exist
-- ============================================================================

INSERT INTO public.permissions (code, module, portal, name, description)
VALUES (
  'cms.media.manage',
  'cms',
  'cms',
  'Manage CMS Media',
  'Upload, organize, and manage media assets stored in Cloudflare R2.'
)
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      portal = EXCLUDED.portal,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

WITH desired_mappings (role_slug, permission_code) AS (
  VALUES
    ('super_admin', 'cms.media.manage'),
    ('admin', 'cms.media.manage'),
    ('content_manager', 'cms.media.manage')
)
INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
SELECT r.id, p.id, NULL
FROM desired_mappings dm
INNER JOIN public.roles r ON r.slug = dm.role_slug
INNER JOIN public.permissions p ON p.code = dm.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- ============================================================================
-- 2. Destinations reference table (dynamic filter source)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cms_destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL
    CONSTRAINT cms_destinations_slug_chk
      CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 80),
  name text NOT NULL
    CONSTRAINT cms_destinations_name_chk
      CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  country_code text NOT NULL DEFAULT ''
    CONSTRAINT cms_destinations_country_chk
      CHECK (char_length(country_code) <= 8),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cms_destinations_slug_key UNIQUE (slug)
);

CREATE INDEX IF NOT EXISTS cms_destinations_active_sort_idx
  ON public.cms_destinations (is_active, sort_order, name);

DROP TRIGGER IF EXISTS cms_destinations_set_updated_at ON public.cms_destinations;
CREATE TRIGGER cms_destinations_set_updated_at
  BEFORE UPDATE ON public.cms_destinations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.cms_destinations (slug, name, country_code, is_active, sort_order)
VALUES
  ('uae', 'UAE', 'AE', true, 10),
  ('egypt', 'Egypt', 'EG', true, 20)
ON CONFLICT (slug) DO UPDATE
  SET name = EXCLUDED.name,
      country_code = EXCLUDED.country_code,
      is_active = EXCLUDED.is_active,
      sort_order = EXCLUDED.sort_order;

GRANT SELECT ON public.cms_destinations TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.cms_destinations TO authenticated;

ALTER TABLE public.cms_destinations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_destinations_select_public ON public.cms_destinations;
CREATE POLICY cms_destinations_select_public
  ON public.cms_destinations
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.current_user_has_permission('cms.media.manage') OR public.current_user_is_super_admin());

DROP POLICY IF EXISTS cms_destinations_write_managers ON public.cms_destinations;
CREATE POLICY cms_destinations_write_managers
  ON public.cms_destinations
  FOR ALL
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
    OR public.current_user_has_permission('cms.content.manage')
  )
  WITH CHECK (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
    OR public.current_user_has_permission('cms.content.manage')
  );

-- ============================================================================
-- 3. Operational storage settings (no credentials)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cms_media_storage_settings (
  id smallint PRIMARY KEY DEFAULT 1
    CONSTRAINT cms_media_storage_settings_singleton_chk CHECK (id = 1),
  max_upload_bytes integer NOT NULL DEFAULT 10485760
    CONSTRAINT cms_media_storage_settings_max_upload_chk
      CHECK (max_upload_bytes BETWEEN 102400 AND 52428800),
  allowed_mime_types text[] NOT NULL DEFAULT ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'image/x-icon',
    'image/vnd.microsoft.icon'
  ]::text[]
    CONSTRAINT cms_media_storage_settings_mime_chk
      CHECK (cardinality(allowed_mime_types) BETWEEN 1 AND 40),
  last_connection_test_at timestamptz,
  last_connection_test_ok boolean,
  last_connection_test_message text
    CONSTRAINT cms_media_storage_settings_test_msg_chk
      CHECK (last_connection_test_message IS NULL OR char_length(last_connection_test_message) <= 500),
  last_upload_at timestamptz,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS cms_media_storage_settings_set_updated_at ON public.cms_media_storage_settings;
CREATE TRIGGER cms_media_storage_settings_set_updated_at
  BEFORE UPDATE ON public.cms_media_storage_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.cms_media_storage_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

GRANT SELECT ON public.cms_media_storage_settings TO authenticated;
GRANT UPDATE ON public.cms_media_storage_settings TO authenticated;

ALTER TABLE public.cms_media_storage_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_media_storage_settings_select_managers ON public.cms_media_storage_settings;
CREATE POLICY cms_media_storage_settings_select_managers
  ON public.cms_media_storage_settings
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
    OR public.current_user_has_permission('cms.content.manage')
  );

DROP POLICY IF EXISTS cms_media_storage_settings_update_managers ON public.cms_media_storage_settings;
CREATE POLICY cms_media_storage_settings_update_managers
  ON public.cms_media_storage_settings
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
  )
  WITH CHECK (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
  );

-- ============================================================================
-- 4. Media assets catalogue
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cms_media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_name text NOT NULL DEFAULT 'ngk-media'
    CONSTRAINT cms_media_assets_bucket_chk
      CHECK (char_length(btrim(bucket_name)) BETWEEN 3 AND 120),
  object_key text NOT NULL
    CONSTRAINT cms_media_assets_object_key_chk
      CHECK (
        char_length(object_key) BETWEEN 3 AND 500
        AND object_key !~ '\.\.'
        AND (object_key LIKE 'branding/%' OR object_key LIKE 'cms/%')
      ),
  original_filename text NOT NULL
    CONSTRAINT cms_media_assets_filename_chk
      CHECK (char_length(btrim(original_filename)) BETWEEN 1 AND 255),
  mime_type text NOT NULL
    CONSTRAINT cms_media_assets_mime_chk
      CHECK (char_length(btrim(mime_type)) BETWEEN 3 AND 120),
  media_kind text NOT NULL DEFAULT 'image'
    CONSTRAINT cms_media_assets_kind_chk
      CHECK (media_kind IN ('image', 'video', 'document', 'other')),
  file_size bigint NOT NULL
    CONSTRAINT cms_media_assets_size_chk
      CHECK (file_size >= 0 AND file_size <= 52428800),
  width integer
    CONSTRAINT cms_media_assets_width_chk
      CHECK (width IS NULL OR width BETWEEN 1 AND 20000),
  height integer
    CONSTRAINT cms_media_assets_height_chk
      CHECK (height IS NULL OR height BETWEEN 1 AND 20000),
  category text NOT NULL
    CONSTRAINT cms_media_assets_category_chk
      CHECK (category IN (
        'branding', 'tours', 'hotels', 'transfers',
        'packages', 'destinations', 'banners', 'other'
      )),
  destination_id uuid REFERENCES public.cms_destinations(id) ON DELETE SET NULL,
  destination_slug text
    CONSTRAINT cms_media_assets_destination_slug_chk
      CHECK (
        destination_slug IS NULL
        OR (destination_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(destination_slug) <= 80)
      ),
  content_type text
    CONSTRAINT cms_media_assets_content_type_chk
      CHECK (content_type IS NULL OR char_length(btrim(content_type)) BETWEEN 1 AND 80),
  content_id uuid,
  content_slug text
    CONSTRAINT cms_media_assets_content_slug_chk
      CHECK (
        content_slug IS NULL
        OR (content_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(content_slug) <= 80)
      ),
  content_title text
    CONSTRAINT cms_media_assets_content_title_chk
      CHECK (content_title IS NULL OR char_length(content_title) <= 200),
  media_role text NOT NULL DEFAULT 'other'
    CONSTRAINT cms_media_assets_role_chk
      CHECK (media_role IN (
        'cover', 'gallery', 'thumbnail', 'hero', 'logo',
        'banner', 'vehicle', 'icon', 'favicon', 'mark', 'other'
      )),
  alt_text text NOT NULL DEFAULT ''
    CONSTRAINT cms_media_assets_alt_chk
      CHECK (char_length(alt_text) <= 300),
  description text NOT NULL DEFAULT ''
    CONSTRAINT cms_media_assets_description_chk
      CHECK (char_length(description) <= 1000),
  sort_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'ready'
    CONSTRAINT cms_media_assets_status_chk
      CHECK (status IN ('pending', 'ready', 'orphaned', 'failed')),
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cms_media_assets_object_key_key UNIQUE (object_key)
);

CREATE INDEX IF NOT EXISTS cms_media_assets_category_idx
  ON public.cms_media_assets (category, created_at DESC);
CREATE INDEX IF NOT EXISTS cms_media_assets_destination_idx
  ON public.cms_media_assets (destination_slug, created_at DESC);
CREATE INDEX IF NOT EXISTS cms_media_assets_content_idx
  ON public.cms_media_assets (content_type, content_id, content_slug);
CREATE INDEX IF NOT EXISTS cms_media_assets_created_idx
  ON public.cms_media_assets (created_at DESC);
CREATE INDEX IF NOT EXISTS cms_media_assets_mime_idx
  ON public.cms_media_assets (mime_type);
CREATE INDEX IF NOT EXISTS cms_media_assets_status_idx
  ON public.cms_media_assets (status);
CREATE INDEX IF NOT EXISTS cms_media_assets_filename_trgm_idx
  ON public.cms_media_assets (original_filename);

DROP TRIGGER IF EXISTS cms_media_assets_set_updated_at ON public.cms_media_assets;
CREATE TRIGGER cms_media_assets_set_updated_at
  BEFORE UPDATE ON public.cms_media_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

GRANT SELECT ON public.cms_media_assets TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.cms_media_assets TO authenticated;

ALTER TABLE public.cms_media_assets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_media_assets_select_ready_public ON public.cms_media_assets;
CREATE POLICY cms_media_assets_select_ready_public
  ON public.cms_media_assets
  FOR SELECT
  TO anon, authenticated
  USING (
    status = 'ready'
    OR public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
    OR public.current_user_has_permission('cms.content.manage')
  );

DROP POLICY IF EXISTS cms_media_assets_insert_managers ON public.cms_media_assets;
CREATE POLICY cms_media_assets_insert_managers
  ON public.cms_media_assets
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
    OR public.current_user_has_permission('cms.content.manage')
  );

DROP POLICY IF EXISTS cms_media_assets_update_managers ON public.cms_media_assets;
CREATE POLICY cms_media_assets_update_managers
  ON public.cms_media_assets
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
    OR public.current_user_has_permission('cms.content.manage')
  )
  WITH CHECK (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
    OR public.current_user_has_permission('cms.content.manage')
  );

DROP POLICY IF EXISTS cms_media_assets_delete_managers ON public.cms_media_assets;
CREATE POLICY cms_media_assets_delete_managers
  ON public.cms_media_assets
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
  );

-- ============================================================================
-- 5. Helper RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_update_cms_media_storage_settings(
  p_max_upload_bytes integer,
  p_allowed_mime_types text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_media_storage_settings%ROWTYPE;
  v_actor_id uuid := auth.uid();
  v_actor_email text;
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_max_upload_bytes IS NULL OR p_max_upload_bytes < 102400 OR p_max_upload_bytes > 52428800 THEN
    RAISE EXCEPTION 'invalid_max_upload_bytes' USING ERRCODE = '22023';
  END IF;

  IF p_allowed_mime_types IS NULL OR cardinality(p_allowed_mime_types) < 1 THEN
    RAISE EXCEPTION 'invalid_allowed_mime_types' USING ERRCODE = '22023';
  END IF;

  UPDATE public.cms_media_storage_settings
  SET max_upload_bytes = p_max_upload_bytes,
      allowed_mime_types = p_allowed_mime_types,
      updated_by = v_actor_id
  WHERE id = 1
  RETURNING * INTO v_row;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.media.storage_settings.update',
    'cms_media_storage_settings',
    '1',
    jsonb_build_object(
      'max_upload_bytes', p_max_upload_bytes,
      'allowed_mime_types', to_jsonb(p_allowed_mime_types)
    )
  );

  RETURN jsonb_build_object(
    'id', v_row.id,
    'max_upload_bytes', v_row.max_upload_bytes,
    'allowed_mime_types', to_jsonb(v_row.allowed_mime_types),
    'updated_at', v_row.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_record_cms_media_connection_test(
  p_ok boolean,
  p_message text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_media_storage_settings%ROWTYPE;
  v_message text := left(coalesce(p_message, ''), 500);
  v_actor_id uuid := auth.uid();
  v_actor_email text;
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE public.cms_media_storage_settings
  SET last_connection_test_at = now(),
      last_connection_test_ok = p_ok,
      last_connection_test_message = NULLIF(v_message, ''),
      updated_by = v_actor_id
  WHERE id = 1
  RETURNING * INTO v_row;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.media.storage_settings.connection_test',
    'cms_media_storage_settings',
    '1',
    jsonb_build_object('ok', p_ok, 'message', v_message)
  );

  RETURN jsonb_build_object(
    'last_connection_test_at', v_row.last_connection_test_at,
    'last_connection_test_ok', v_row.last_connection_test_ok,
    'last_connection_test_message', v_row.last_connection_test_message
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_touch_cms_media_last_upload()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
    OR public.current_user_has_permission('cms.content.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE public.cms_media_storage_settings
  SET last_upload_at = now(),
      updated_by = auth.uid()
  WHERE id = 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_write_cms_media_audit_log(
  p_action text,
  p_resource_id text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_action text := pg_catalog.btrim(COALESCE(p_action, ''));
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
    OR public.current_user_has_permission('cms.content.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_action NOT IN (
    'cms.media.upload',
    'cms.media.update',
    'cms.media.delete',
    'cms.media.replace'
  ) THEN
    RAISE EXCEPTION 'invalid_media_audit_action' USING ERRCODE = '22023';
  END IF;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    v_action,
    'cms_media_assets',
    NULLIF(pg_catalog.btrim(COALESCE(p_resource_id, '')), ''),
    COALESCE(p_metadata, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_cms_media_storage_settings(integer, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_media_storage_settings(integer, text[]) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_record_cms_media_connection_test(boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_record_cms_media_connection_test(boolean, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_touch_cms_media_last_upload() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_touch_cms_media_last_upload() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_write_cms_media_audit_log(text, text, jsonb)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_write_cms_media_audit_log(text, text, jsonb) TO authenticated;

-- ============================================================================

-- ============================================================================

-- Reload PostgREST schema cache so CMS Database Settings sees the new tables.
NOTIFY pgrst, 'reload schema';

-- Verification (should return 3 rows):
SELECT c.relname AS table_name
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN ('cms_branding_settings', 'cms_media_assets', 'cms_media_storage_settings')
ORDER BY 1;

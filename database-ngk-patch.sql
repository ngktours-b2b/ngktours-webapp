-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- Three-file schema workflow (always keep all three in sync on DB changes):
--   1) database-ngk.sql                              = FULL consolidated schema
--   2) database-ngk-patch.sql                        = SMALL latest incremental patch
--   3) supabase/migrations/<timestamp>_<nn>_<name>.sql = versioned patch copy (always add)
--
-- How to apply this patch:
--   Open Supabase SQL Editor -> paste this entire file -> Run.
--   Do NOT re-run the full database-ngk.sql unless bootstrapping a new empty database.
--
-- Current patch: Migration 10 - CMS Media Storage / Cloudflare R2 metadata
-- Replaces the previous patch contents whenever a new DB feature is added or removed.
-- Versioned copy: supabase/migrations/20261205000004_10_cms_media_storage.sql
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
SET search_path = public
AS $$
DECLARE
  v_row public.cms_media_storage_settings%ROWTYPE;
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
      updated_by = auth.uid()
  WHERE id = 1
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (
    actor_user_id,
    actor_email,
    action,
    resource_type,
    resource_id,
    metadata
  )
  VALUES (
    auth.uid(),
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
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
SET search_path = public
AS $$
DECLARE
  v_row public.cms_media_storage_settings%ROWTYPE;
  v_message text := left(coalesce(p_message, ''), 500);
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
      updated_by = auth.uid()
  WHERE id = 1
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (
    actor_user_id,
    actor_email,
    action,
    resource_type,
    resource_id,
    metadata
  )
  VALUES (
    auth.uid(),
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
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
SET search_path = public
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

REVOKE ALL ON FUNCTION public.admin_update_cms_media_storage_settings(integer, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_media_storage_settings(integer, text[]) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_record_cms_media_connection_test(boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_record_cms_media_connection_test(boolean, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_touch_cms_media_last_upload() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_touch_cms_media_last_upload() TO authenticated;

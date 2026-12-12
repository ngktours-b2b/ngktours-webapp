/**
 * Emits Phase 1 CMS Search Filters SQL and appends it to schema files.
 * Run: npx tsx scripts/emit-search-filters-phase1-sql.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const defaultConfig = readFileSync(
  join(root, "scripts/search-filter-default-config.json"),
  "utf8",
).trim();

// Escape for SQL dollar-quoting — config must not contain the tag.
const tag = "ngk_search_cfg";
if (defaultConfig.includes(tag)) {
  throw new Error("Default config unexpectedly contains dollar-quote tag");
}

const sql = `
-- ============================================================================
-- CMS Search Filters settings (Phase 1)
-- ============================================================================
-- Purpose:
--   1. Singleton cms_search_filter_settings with draft + published JSONB.
--   2. Optimistic concurrency via draft_version on Save Draft / Publish.
--   3. DB validation of structure, service/field keys, duplicates, default tab,
--      icons, translation labels, option lists, and field visibility rules.
--   4. Permission cms.search_filters.manage (super_admin + admin).
--   5. Public RPC returns published_config only.
--
-- Safe / idempotent. Does not apply itself to live Supabase.
-- ============================================================================

INSERT INTO public.permissions (code, module, portal, name, description)
VALUES (
  'cms.search_filters.manage',
  'cms',
  'cms',
  'Manage Search Filters',
  'Configure storefront hero search tabs and per-service search/filter settings (draft and publish).'
)
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      portal = EXCLUDED.portal,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

WITH desired_search_filters_manage_mappings (role_slug, permission_code) AS (
  VALUES
    ('super_admin', 'cms.search_filters.manage'),
    ('admin', 'cms.search_filters.manage')
)
INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
SELECT r.id, p.id, NULL
FROM desired_search_filters_manage_mappings dm
INNER JOIN public.roles r ON r.slug = dm.role_slug
INNER JOIN public.permissions p ON p.code = dm.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.cms_search_filter_settings (
  id integer PRIMARY KEY,
  CONSTRAINT cms_search_filter_settings_singleton_chk CHECK (id = 1),
  draft_config jsonb NOT NULL,
  published_config jsonb NOT NULL,
  draft_version bigint NOT NULL DEFAULT 1,
  CONSTRAINT cms_search_filter_settings_draft_version_chk CHECK (draft_version >= 1),
  draft_updated_at timestamptz NOT NULL DEFAULT now(),
  draft_updated_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_at timestamptz NULL,
  published_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS cms_search_filter_settings_set_updated_at
  ON public.cms_search_filter_settings;
CREATE TRIGGER cms_search_filter_settings_set_updated_at
  BEFORE UPDATE ON public.cms_search_filter_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cms_search_filter_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cms_search_filter_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.cms_search_filter_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cms_search_filter_settings TO service_role;

DROP POLICY IF EXISTS cms_search_filter_settings_select_managers
  ON public.cms_search_filter_settings;
CREATE POLICY cms_search_filter_settings_select_managers
  ON public.cms_search_filter_settings
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.search_filters.manage')
  );

-- --------------------------------------------------------------------------
-- Allowlists + field visibility metadata (must stay in sync with app registry)
-- visibility: always_visible | required_hideable | optional
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cms_search_filter_is_service_key(p_key text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT p_key = ANY (ARRAY[
    'flights','stays','tours','packages','cars','cruises','bus','ferries','rail'
  ]::text[]);
$$;

CREATE OR REPLACE FUNCTION public.cms_search_filter_normalize_icon(p_icon text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_icon text := lower(btrim(COALESCE(p_icon, '')));
  v_allow text[] := ARRAY[
    'flight_takeoff','apartment','explore','package_2','directions_car',
    'directions_boat','directions_bus','train','search','apps','tune',
    'calendar_month','person','payments','star','check_circle','cancel',
    'location_on','schedule','hotel','mosque','sim_card','hiking','museum',
    'beach_access','location_city','pets','today','date_range',
    'calendar_view_week','event_repeat','all_inclusive'
  ]::text[];
BEGIN
  IF v_icon = ANY (v_allow) THEN
    RETURN v_icon;
  END IF;
  RETURN 'search';
END;
$$;

CREATE OR REPLACE FUNCTION public.cms_search_filter_field_meta(
  p_service text,
  p_area text,
  p_key text,
  OUT visibility text,
  OUT options_editable boolean,
  OUT max_options integer
)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  visibility := NULL;
  options_editable := false;
  max_options := 50;

  IF p_service IN ('tours', 'packages') AND p_area = 'hero' THEN
    CASE p_key
      WHEN 'destination' THEN visibility := 'optional'; options_editable := true;
      WHEN 'date' THEN visibility := 'optional';
      WHEN 'duration' THEN visibility := 'optional'; options_editable := true;
      WHEN 'type' THEN visibility := 'optional'; options_editable := true;
      WHEN 'guests' THEN visibility := 'always_visible';
      ELSE NULL;
    END CASE;
  ELSIF p_service IN ('tours', 'packages') AND p_area = 'results' THEN
    CASE p_key
      WHEN 'nameSearch' THEN visibility := 'optional';
      WHEN 'price' THEN visibility := 'optional';
      WHEN 'ratings' THEN visibility := 'optional';
      WHEN 'durations' THEN visibility := 'optional';
      WHEN 'inclusions' THEN visibility := 'optional'; options_editable := true;
      WHEN 'exclusions' THEN visibility := 'optional'; options_editable := true;
      ELSE NULL;
    END CASE;
  END IF;
  -- Other services currently have empty field lists; unknown keys rejected below.
END;
$$;

CREATE OR REPLACE FUNCTION public.cms_search_filter_assert_label_map(p_label jsonb, p_ctx text)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_en text;
  v_key text;
  v_val text;
BEGIN
  IF p_label IS NULL OR jsonb_typeof(p_label) <> 'object' THEN
    RAISE EXCEPTION '%: label must be an object with locale keys.', p_ctx
      USING ERRCODE = 'P0001';
  END IF;

  v_en := NULLIF(btrim(COALESCE(p_label->>'en', '')), '');
  IF v_en IS NULL OR char_length(v_en) > 120 THEN
    RAISE EXCEPTION '%: label.en is required (1–120 chars).', p_ctx
      USING ERRCODE = 'P0001';
  END IF;

  FOR v_key, v_val IN
    SELECT key, value #>> '{}'
    FROM jsonb_each(p_label)
  LOOP
    IF char_length(v_key) > 32 THEN
      RAISE EXCEPTION '%: locale key too long.', p_ctx USING ERRCODE = 'P0001';
    END IF;
    IF v_val IS NULL OR btrim(v_val) = '' OR char_length(v_val) > 120 THEN
      RAISE EXCEPTION '%: label values must be 1–120 chars.', p_ctx
        USING ERRCODE = 'P0001';
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.cms_search_filter_assert_options(
  p_options jsonb,
  p_options_editable boolean,
  p_max_options integer,
  p_ctx text
)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_item jsonb;
  v_value text;
  v_seen text[] := ARRAY[]::text[];
  v_count integer := 0;
BEGIN
  IF p_options IS NULL THEN
    RETURN;
  END IF;

  IF NOT p_options_editable THEN
    RAISE EXCEPTION '%: options are not editable for this field.', p_ctx
      USING ERRCODE = 'P0001';
  END IF;

  IF jsonb_typeof(p_options) <> 'array' THEN
    RAISE EXCEPTION '%: options must be an array.', p_ctx USING ERRCODE = 'P0001';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_options)
  LOOP
    v_count := v_count + 1;
    IF v_count > p_max_options THEN
      RAISE EXCEPTION '%: too many options (max %).', p_ctx, p_max_options
        USING ERRCODE = 'P0001';
    END IF;
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION '%: each option must be an object.', p_ctx
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT (v_item ? 'value') THEN
      RAISE EXCEPTION '%: option.value is required.', p_ctx USING ERRCODE = 'P0001';
    END IF;
    v_value := COALESCE(v_item->>'value', '');
    IF char_length(v_value) > 120 THEN
      RAISE EXCEPTION '%: option.value too long.', p_ctx USING ERRCODE = 'P0001';
    END IF;
    IF v_value = ANY (v_seen) THEN
      RAISE EXCEPTION '%: duplicate option value %.', p_ctx, v_value
        USING ERRCODE = 'P0001';
    END IF;
    v_seen := array_append(v_seen, v_value);
    PERFORM public.cms_search_filter_assert_label_map(
      v_item->'label',
      p_ctx || ' option[' || v_value || ']'
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.cms_search_filter_assert_fields(
  p_service text,
  p_area text,
  p_fields jsonb,
  p_ctx text
)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_item jsonb;
  v_key text;
  v_enabled boolean;
  v_sort integer;
  v_vis text;
  v_opts_editable boolean;
  v_max_opts integer;
  v_seen text[] := ARRAY[]::text[];
  v_count integer := 0;
BEGIN
  IF p_fields IS NULL OR jsonb_typeof(p_fields) <> 'array' THEN
    RAISE EXCEPTION '%: fields must be an array.', p_ctx USING ERRCODE = 'P0001';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_fields)
  LOOP
    v_count := v_count + 1;
    IF v_count > 40 THEN
      RAISE EXCEPTION '%: too many fields.', p_ctx USING ERRCODE = 'P0001';
    END IF;
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION '%: field entries must be objects.', p_ctx
        USING ERRCODE = 'P0001';
    END IF;

    v_key := NULLIF(btrim(COALESCE(v_item->>'key', '')), '');
    IF v_key IS NULL OR char_length(v_key) > 64 THEN
      RAISE EXCEPTION '%: invalid field key.', p_ctx USING ERRCODE = 'P0001';
    END IF;

    SELECT m.visibility, m.options_editable, m.max_options
      INTO v_vis, v_opts_editable, v_max_opts
    FROM public.cms_search_filter_field_meta(p_service, p_area, v_key) AS m;

    IF v_vis IS NULL THEN
      RAISE EXCEPTION '%: unknown field key %.', p_ctx, v_key
        USING ERRCODE = 'P0001';
    END IF;

    IF v_key = ANY (v_seen) THEN
      RAISE EXCEPTION '%: duplicate field key %.', p_ctx, v_key
        USING ERRCODE = 'P0001';
    END IF;
    v_seen := array_append(v_seen, v_key);

    v_enabled := COALESCE((v_item->>'enabled')::boolean, false);
    IF v_vis = 'always_visible' AND v_enabled IS NOT TRUE THEN
      RAISE EXCEPTION '%: field % must remain enabled (always_visible).', p_ctx, v_key
        USING ERRCODE = 'P0001';
    END IF;

    BEGIN
      v_sort := (v_item->>'sortOrder')::integer;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION '%: field % sortOrder must be an integer.', p_ctx, v_key
        USING ERRCODE = 'P0001';
    END;
    IF v_sort IS NULL OR v_sort < 0 OR v_sort > 100000 THEN
      RAISE EXCEPTION '%: field % sortOrder out of range.', p_ctx, v_key
        USING ERRCODE = 'P0001';
    END IF;

    -- Operators must not persist a required flag — ignore if present.
    IF v_item ? 'required' THEN
      RAISE EXCEPTION '%: field % must not include operator-controlled required.', p_ctx, v_key
        USING ERRCODE = 'P0001';
    END IF;

    PERFORM public.cms_search_filter_assert_label_map(
      v_item->'label',
      p_ctx || '.' || v_key
    );

    IF v_item ? 'options' THEN
      PERFORM public.cms_search_filter_assert_options(
        v_item->'options',
        v_opts_editable,
        v_max_opts,
        p_ctx || '.' || v_key
      );
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.cms_validate_search_filter_config(p_config jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_hero jsonb;
  v_services jsonb;
  v_tabs jsonb;
  v_tab jsonb;
  v_id text;
  v_enabled boolean;
  v_sort integer;
  v_icon text;
  v_default text;
  v_enabled_ids text[] := ARRAY[]::text[];
  v_seen_tabs text[] := ARRAY[]::text[];
  v_service_key text;
  v_service jsonb;
  v_required text;
  v_all_services text[] := ARRAY[
    'flights','stays','tours','packages','cars','cruises','bus','ferries','rail'
  ]::text[];
  v_normalized jsonb;
  v_norm_tabs jsonb := '[]'::jsonb;
  v_show_ai boolean;
BEGIN
  IF p_config IS NULL OR jsonb_typeof(p_config) <> 'object' THEN
    RAISE EXCEPTION 'Search filter config must be an object.' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE((p_config->>'version')::integer, 0) <> 1 THEN
    RAISE EXCEPTION 'Unsupported search filter config version.' USING ERRCODE = 'P0001';
  END IF;

  v_hero := p_config->'hero';
  v_services := p_config->'services';
  IF v_hero IS NULL OR jsonb_typeof(v_hero) <> 'object' THEN
    RAISE EXCEPTION 'hero is required.' USING ERRCODE = 'P0001';
  END IF;
  IF v_services IS NULL OR jsonb_typeof(v_services) <> 'object' THEN
    RAISE EXCEPTION 'services is required.' USING ERRCODE = 'P0001';
  END IF;

  FOREACH v_required IN ARRAY v_all_services LOOP
    IF NOT (v_services ? v_required) THEN
      RAISE EXCEPTION 'Missing services.% configuration.', v_required
        USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  FOR v_service_key IN SELECT jsonb_object_keys(v_services)
  LOOP
    IF NOT public.cms_search_filter_is_service_key(v_service_key) THEN
      RAISE EXCEPTION 'Unknown service key %.', v_service_key USING ERRCODE = 'P0001';
    END IF;
    v_service := v_services->v_service_key;
    IF jsonb_typeof(v_service) <> 'object' THEN
      RAISE EXCEPTION 'services.% must be an object.', v_service_key
        USING ERRCODE = 'P0001';
    END IF;
    PERFORM public.cms_search_filter_assert_fields(
      v_service_key,
      'hero',
      COALESCE(v_service->'heroFields', '[]'::jsonb),
      'services.' || v_service_key || '.heroFields'
    );
    PERFORM public.cms_search_filter_assert_fields(
      v_service_key,
      'results',
      COALESCE(v_service->'resultsFilters', '[]'::jsonb),
      'services.' || v_service_key || '.resultsFilters'
    );
  END LOOP;

  v_tabs := v_hero->'tabs';
  IF v_tabs IS NULL OR jsonb_typeof(v_tabs) <> 'array' THEN
    RAISE EXCEPTION 'hero.tabs must be an array.' USING ERRCODE = 'P0001';
  END IF;

  FOR v_tab IN SELECT value FROM jsonb_array_elements(v_tabs)
  LOOP
    IF jsonb_typeof(v_tab) <> 'object' THEN
      RAISE EXCEPTION 'hero.tabs entries must be objects.' USING ERRCODE = 'P0001';
    END IF;
    v_id := NULLIF(btrim(COALESCE(v_tab->>'id', '')), '');
    IF v_id IS NULL OR NOT public.cms_search_filter_is_service_key(v_id) THEN
      RAISE EXCEPTION 'Invalid hero tab id.' USING ERRCODE = 'P0001';
    END IF;
    IF v_id = ANY (v_seen_tabs) THEN
      RAISE EXCEPTION 'Duplicate hero tab id %.', v_id USING ERRCODE = 'P0001';
    END IF;
    v_seen_tabs := array_append(v_seen_tabs, v_id);

    v_enabled := COALESCE((v_tab->>'enabled')::boolean, false);
    BEGIN
      v_sort := (v_tab->>'sortOrder')::integer;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'hero.tabs.%.sortOrder must be an integer.', v_id
        USING ERRCODE = 'P0001';
    END;
    IF v_sort IS NULL OR v_sort < 0 OR v_sort > 100000 THEN
      RAISE EXCEPTION 'hero.tabs.%.sortOrder out of range.', v_id
        USING ERRCODE = 'P0001';
    END IF;

    PERFORM public.cms_search_filter_assert_label_map(
      v_tab->'label',
      'hero.tabs.' || v_id
    );

    v_icon := public.cms_search_filter_normalize_icon(v_tab->>'icon');
    IF v_enabled THEN
      v_enabled_ids := array_append(v_enabled_ids, v_id);
    END IF;

    v_norm_tabs := v_norm_tabs || jsonb_build_array(
      jsonb_build_object(
        'id', v_id,
        'enabled', v_enabled,
        'label', v_tab->'label',
        'icon', v_icon,
        'sortOrder', v_sort
      )
    );
  END LOOP;

  FOREACH v_required IN ARRAY v_all_services LOOP
    IF NOT (v_required = ANY (v_seen_tabs)) THEN
      RAISE EXCEPTION 'hero.tabs must include allowlisted service %.', v_required
        USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  IF COALESCE(array_length(v_enabled_ids, 1), 0) < 1 THEN
    RAISE EXCEPTION 'At least one hero tab must be enabled.' USING ERRCODE = 'P0001';
  END IF;

  v_default := NULLIF(btrim(COALESCE(v_hero->>'defaultTab', '')), '');
  IF v_default IS NULL OR NOT (v_default = ANY (v_enabled_ids)) THEN
    RAISE EXCEPTION 'hero.defaultTab must be an enabled tab.' USING ERRCODE = 'P0001';
  END IF;

  BEGIN
    v_show_ai := COALESCE((v_hero->>'showAiTripPlanner')::boolean, false);
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'hero.showAiTripPlanner must be a boolean.' USING ERRCODE = 'P0001';
  END;

  v_normalized := jsonb_build_object(
    'version', 1,
    'hero', jsonb_build_object(
      'defaultTab', v_default,
      'showAiTripPlanner', v_show_ai,
      'tabs', v_norm_tabs
    ),
    'services', v_services
  );

  RETURN v_normalized;
END;
$$;

REVOKE ALL ON FUNCTION public.cms_search_filter_is_service_key(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cms_search_filter_normalize_icon(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cms_search_filter_field_meta(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cms_search_filter_assert_label_map(jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cms_search_filter_assert_options(jsonb, boolean, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cms_search_filter_assert_fields(text, text, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cms_validate_search_filter_config(jsonb) FROM PUBLIC;
-- Keep validate executable by authenticated for CMS dry-run if needed; still not public.
GRANT EXECUTE ON FUNCTION public.cms_validate_search_filter_config(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_cms_search_filter_settings()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_row public.cms_search_filter_settings%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.search_filters.manage')
  ) THEN
    RAISE EXCEPTION 'Missing search filters management permission.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.cms_search_filter_settings WHERE id = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Search filter settings row missing.' USING ERRCODE = 'P0001';
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'draft_config', v_row.draft_config,
    'published_config', v_row.published_config,
    'draft_version', v_row.draft_version,
    'draft_updated_at', v_row.draft_updated_at,
    'published_at', v_row.published_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_cms_search_filter_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_cms_search_filter_settings() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_cms_search_filter_draft(
  p_config jsonb,
  p_expected_draft_version bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_normalized jsonb;
  v_row public.cms_search_filter_settings%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.search_filters.manage')
  ) THEN
    RAISE EXCEPTION 'Missing search filters management permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_expected_draft_version IS NULL OR p_expected_draft_version < 1 THEN
    RAISE EXCEPTION 'expected_draft_version is required.' USING ERRCODE = 'P0001';
  END IF;

  v_normalized := public.cms_validate_search_filter_config(p_config);

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  UPDATE public.cms_search_filter_settings
     SET draft_config = v_normalized,
         draft_version = draft_version + 1,
         draft_updated_at = now(),
         draft_updated_by = v_actor_id
   WHERE id = 1
     AND draft_version = p_expected_draft_version
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Draft conflict: reload and retry.'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.search_filters.draft_save',
    'cms_search_filter_settings',
    '1',
    jsonb_build_object(
      'draft_version', v_row.draft_version,
      'expected_draft_version', p_expected_draft_version
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'draft_version', v_row.draft_version,
    'draft_updated_at', v_row.draft_updated_at,
    'draft_config', v_row.draft_config
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_cms_search_filter_draft(jsonb, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_cms_search_filter_draft(jsonb, bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_publish_cms_search_filter_settings(
  p_expected_draft_version bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_normalized jsonb;
  v_row public.cms_search_filter_settings%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.search_filters.manage')
  ) THEN
    RAISE EXCEPTION 'Missing search filters management permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_expected_draft_version IS NULL OR p_expected_draft_version < 1 THEN
    RAISE EXCEPTION 'expected_draft_version is required.' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_row
  FROM public.cms_search_filter_settings
  WHERE id = 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Search filter settings row missing.' USING ERRCODE = 'P0001';
  END IF;

  IF v_row.draft_version <> p_expected_draft_version THEN
    RAISE EXCEPTION 'Draft conflict: reload and retry.' USING ERRCODE = 'P0001';
  END IF;

  v_normalized := public.cms_validate_search_filter_config(v_row.draft_config);

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  UPDATE public.cms_search_filter_settings
     SET draft_config = v_normalized,
         published_config = v_normalized,
         published_at = now(),
         published_by = v_actor_id
   WHERE id = 1
     AND draft_version = p_expected_draft_version
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Draft conflict: reload and retry.' USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.search_filters.publish',
    'cms_search_filter_settings',
    '1',
    jsonb_build_object(
      'draft_version', v_row.draft_version,
      'published_at', v_row.published_at
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'draft_version', v_row.draft_version,
    'published_at', v_row.published_at,
    'published_config', v_row.published_config
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_publish_cms_search_filter_settings(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_publish_cms_search_filter_settings(bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.public_get_published_search_filter_settings()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_published jsonb;
BEGIN
  SELECT s.published_config
    INTO v_published
  FROM public.cms_search_filter_settings s
  WHERE s.id = 1;

  IF v_published IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'published_config', NULL);
  END IF;

  RETURN jsonb_build_object('ok', true, 'published_config', v_published);
END;
$$;

REVOKE ALL ON FUNCTION public.public_get_published_search_filter_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_get_published_search_filter_settings()
  TO anon, authenticated;

-- Seed singleton with identical validated draft + published defaults.
INSERT INTO public.cms_search_filter_settings (
  id,
  draft_config,
  published_config,
  draft_version,
  draft_updated_at,
  published_at
)
VALUES (
  1,
  public.cms_validate_search_filter_config(\$${tag}$${defaultConfig}\$${tag}$::jsonb),
  public.cms_validate_search_filter_config(\$${tag}$${defaultConfig}\$${tag}$::jsonb),
  1,
  now(),
  now()
)
ON CONFLICT (id) DO NOTHING;

NOTIFY pgrst, 'reload schema';

-- --------------------------------------------------------------------------
-- CMS Search Filters verification queries (run after apply)
-- --------------------------------------------------------------------------
-- 1) Singleton row exists with matching draft/published version seed.
-- SELECT id, draft_version, published_at IS NOT NULL AS has_published
-- FROM public.cms_search_filter_settings WHERE id = 1;
-- Expected: 1 | >=1 | true
--
-- 2) Permission mappings.
-- SELECT p.code, r.slug FROM public.permissions p
-- INNER JOIN public.role_permissions rp ON rp.permission_id = p.id
-- INNER JOIN public.roles r ON r.id = rp.role_id
-- WHERE p.code = 'cms.search_filters.manage' ORDER BY r.slug;
-- Expected: admin, super_admin
--
-- 3) Table grants — authenticated SELECT only; no INSERT/UPDATE.
-- SELECT
--   pg_catalog.has_table_privilege('authenticated','public.cms_search_filter_settings','SELECT') AS sel,
--   pg_catalog.has_table_privilege('authenticated','public.cms_search_filter_settings','INSERT') AS ins,
--   pg_catalog.has_table_privilege('authenticated','public.cms_search_filter_settings','UPDATE') AS upd,
--   pg_catalog.has_table_privilege('anon','public.cms_search_filter_settings','SELECT') AS anon_sel;
-- Expected: true / false / false / false
--
-- 4) RPC execute matrix.
-- SELECT p.proname,
--   pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
--   pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
-- FROM pg_catalog.pg_proc p
-- INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public' AND p.proname IN (
--   'cms_validate_search_filter_config',
--   'admin_get_cms_search_filter_settings',
--   'admin_save_cms_search_filter_draft',
--   'admin_publish_cms_search_filter_settings',
--   'public_get_published_search_filter_settings'
-- ) ORDER BY p.proname;
-- Expected: public_get_* anon+auth true; admin_* anon false auth true
--
-- 5) Public RPC does not expose draft (compare keys).
-- SELECT jsonb_object_keys(public.public_get_published_search_filter_settings()) AS k;
-- Expected: ok, published_config only
`;

const marker = "-- CMS Search Filters settings (Phase 1)";
const fullPath = join(root, "database-ngk.sql");
const patchPath = join(root, "database-ngk-patch.sql");

function appendOnce(path: string, section: string) {
  const current = readFileSync(path, "utf8");
  if (current.includes(marker)) {
    console.log(`skip ${path} (section already present)`);
    return;
  }
  // Strip trailing NOTIFY from full schema if present; section includes NOTIFY.
  let next = current.replace(/\r?\nNOTIFY pgrst, 'reload schema';\s*$/u, "\n");
  if (!next.endsWith("\n")) next += "\n";
  next += section.trimStart();
  if (!next.endsWith("\n")) next += "\n";
  writeFileSync(path, next, "utf8");
  console.log(`appended Phase 1 search filters SQL to ${path}`);
}

appendOnce(fullPath, sql);
appendOnce(patchPath, sql);

// Update patch header description lightly
const patch = readFileSync(patchPath, "utf8");
const updatedHeader = patch.replace(
  /CMS Locales \(languages \/ currencies \/\r?\n-- exchange rates, cms\.locales\.manage, transactional default RPCs\)\./,
  `CMS Locales (languages / currencies /
-- exchange rates, cms.locales.manage, transactional default RPCs), plus
-- CMS Search Filters (draft/publish, cms.search_filters.manage).`,
);
if (updatedHeader !== patch) {
  writeFileSync(patchPath, updatedHeader, "utf8");
  console.log("updated patch header");
}

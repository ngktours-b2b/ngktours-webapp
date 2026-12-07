-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- Current patch: Phase 4.2 destinations RLS + SMTP search_path hardening,
-- plus database-level audit logging for public.cms_media_assets.
--
-- Apply in Supabase SQL Editor.
-- Safe / idempotent.
-- Does NOT modify media row data, media RLS policies, table grants, storage
-- connection-test auditing, or reorder application logic.
-- ============================================================================

-- ============================================================================
-- Phase 4.2 — restrict cms_destinations mutations to
-- super admin or explicitly granted cms.destinations.manage.
--
-- Purpose:
--   1. Seed permission cms.destinations.manage (catalogue only).
--   2. Map it to super_admin only (do NOT auto-grant to admin / content /
--      media roles). Existing admin role_permissions rows are left intact.
--   3. Replace destination mutation RLS so cms.media.manage and
--      cms.content.manage no longer authorize create/update/delete.
--   4. Keep public active SELECT free of auth helpers.
--
-- Prerequisites:
--   - public.cms_destinations
--   - public.permissions / public.role_permissions / public.roles
--   - public.current_user_is_super_admin()
--   - public.current_user_has_permission(text)
--
-- Safe / idempotent: INSERT ON CONFLICT, DROP POLICY IF EXISTS + CREATE.
-- Does NOT modify destination row data.
-- Does NOT change media, branding, SMTP, or auth policies.
-- ============================================================================

-- --------------------------------------------------------------------------
-- Permission catalogue + super_admin mapping only
-- --------------------------------------------------------------------------

INSERT INTO public.permissions (code, module, portal, name, description)
VALUES (
  'cms.destinations.manage',
  'cms',
  'cms',
  'Manage Destinations',
  'Create, update, and delete CMS destination reference records used by media and catalog filters.'
)
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      portal = EXCLUDED.portal,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

WITH desired_destination_manage_mappings (role_slug, permission_code) AS (
  VALUES
    ('super_admin', 'cms.destinations.manage')
)
INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
SELECT r.id, p.id, NULL
FROM desired_destination_manage_mappings dm
INNER JOIN public.roles r ON r.slug = dm.role_slug
INNER JOIN public.permissions p ON p.code = dm.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- --------------------------------------------------------------------------
-- cms_destinations — public SELECT unchanged; mutations restricted
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS cms_destinations_select_public ON public.cms_destinations;
CREATE POLICY cms_destinations_select_public
  ON public.cms_destinations
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS cms_destinations_select_managers ON public.cms_destinations;
CREATE POLICY cms_destinations_select_managers
  ON public.cms_destinations
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.destinations.manage')
  );

-- Remove legacy FOR ALL policy that granted mutations via media/content manage.
DROP POLICY IF EXISTS cms_destinations_write_managers ON public.cms_destinations;

DROP POLICY IF EXISTS cms_destinations_insert_managers ON public.cms_destinations;
CREATE POLICY cms_destinations_insert_managers
  ON public.cms_destinations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.destinations.manage')
  );

DROP POLICY IF EXISTS cms_destinations_update_managers ON public.cms_destinations;
CREATE POLICY cms_destinations_update_managers
  ON public.cms_destinations
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.destinations.manage')
  )
  WITH CHECK (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.destinations.manage')
  );

DROP POLICY IF EXISTS cms_destinations_delete_managers ON public.cms_destinations;
CREATE POLICY cms_destinations_delete_managers
  ON public.cms_destinations
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.destinations.manage')
  );

NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- SMTP / email SECURITY DEFINER search_path hardening
-- Appended after the preserved Phase 4.2 destinations patch above.
-- ============================================================================
-- Purpose:
--   1. Set search_path = '' on the six current SMTP/email admin RPCs.
--   2. Drop the legacy 8-arg admin_update_cms_smtp_provider overload if present.
--   3. Re-assert existing authenticated EXECUTE grants only.
--   4. Provide verification queries for settings, ownership, signatures,
--      overloads, effective EXECUTE, and explicit ACL / PUBLIC privileges.
--
-- Prerequisites:
--   - The six current SMTP/email RPCs already exist.
--   - public.current_user_is_super_admin()
--   - public.current_user_has_permission(text)
--
-- Safe / idempotent: ALTER FUNCTION, DROP FUNCTION IF EXISTS, REVOKE/GRANT.
-- Does NOT rewrite function bodies, permissions, RLS, or business logic.
-- Does NOT change anon/service_role/other role privileges except by
-- re-asserting the existing PUBLIC revoke + authenticated EXECUTE grants.
-- Does NOT drop admin_set_cms_smtp_default_provider if a leftover copy exists.
-- ============================================================================

ALTER FUNCTION public.admin_update_cms_smtp_provider(
  text, boolean, text, text, text, text, text
) SET search_path = '';

ALTER FUNCTION public.admin_assign_all_cms_smtp_categories(text)
  SET search_path = '';

ALTER FUNCTION public.admin_update_cms_smtp_category_routing(jsonb, boolean)
  SET search_path = '';

ALTER FUNCTION public.admin_record_cms_smtp_connection_test(
  text, boolean, text
) SET search_path = '';

ALTER FUNCTION public.admin_upsert_cms_email_template(
  text, text, text, text, text, text, boolean
) SET search_path = '';

ALTER FUNCTION public.admin_reset_cms_email_template(text, text)
  SET search_path = '';

-- Legacy overload from the earlier provider RPC signature.
DROP FUNCTION IF EXISTS public.admin_update_cms_smtp_provider(
  text, boolean, text, text, text, text, boolean, boolean
);

REVOKE ALL ON FUNCTION public.admin_update_cms_smtp_provider(text, boolean, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_smtp_provider(text, boolean, text, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_assign_all_cms_smtp_categories(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_assign_all_cms_smtp_categories(text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_cms_smtp_category_routing(jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_smtp_category_routing(jsonb, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_record_cms_smtp_connection_test(text, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_record_cms_smtp_connection_test(text, boolean, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_email_template(text, text, text, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_email_template(text, text, text, text, text, text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_reset_cms_email_template(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reset_cms_email_template(text, text) TO authenticated;

-- --------------------------------------------------------------------------
-- Verification queries (run in SQL Editor after apply; not auto-executed)
-- --------------------------------------------------------------------------
-- 1) Exact search_path, SECURITY DEFINER, owner, signatures, overloads.
-- Expected for the six current RPCs:
--   prosecdef = true
--   search_path_is_empty = true
--   one row per current identity signature
-- If admin_set_cms_smtp_default_provider appears, report it; this patch
-- does not drop leftover unused RPCs.
SELECT
  p.proname,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_args,
  p.prosecdef,
  p.proconfig,
  EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg(setting)
    WHERE cfg.setting = 'search_path=""'
  ) AS search_path_is_empty,
  pg_catalog.pg_get_userbyid(p.proowner) AS owner
FROM pg_catalog.pg_proc p
INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'admin_assign_all_cms_smtp_categories',
    'admin_record_cms_smtp_connection_test',
    'admin_reset_cms_email_template',
    'admin_set_cms_smtp_default_provider',
    'admin_update_cms_smtp_category_routing',
    'admin_update_cms_smtp_provider',
    'admin_upsert_cms_email_template'
  )
ORDER BY p.proname, identity_args;

-- 2) Effective EXECUTE for anon and authenticated.
-- Expected: anon_exec = false, authenticated_exec = true
SELECT
  p.proname,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_args,
  pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_exec
FROM pg_catalog.pg_proc p
INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'admin_assign_all_cms_smtp_categories',
    'admin_record_cms_smtp_connection_test',
    'admin_reset_cms_email_template',
    'admin_update_cms_smtp_category_routing',
    'admin_update_cms_smtp_provider',
    'admin_upsert_cms_email_template'
  )
ORDER BY p.proname, identity_args;

-- 3) Explicit ACL entries, including PUBLIC, via aclexplode.
-- Expected: authenticated has EXECUTE; PUBLIC has no EXECUTE row.
-- NULL proacl is expanded with acldefault so default PUBLIC privileges
-- are visible if a function ACL was never rewritten.
SELECT
  p.proname,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_args,
  CASE
    WHEN acl.grantee = 0 THEN 'PUBLIC'
    ELSE pg_catalog.pg_get_userbyid(acl.grantee)
  END AS grantee,
  acl.privilege_type,
  acl.is_grantable
FROM pg_catalog.pg_proc p
INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
LEFT JOIN LATERAL pg_catalog.aclexplode(
  COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))
) AS acl ON true
WHERE n.nspname = 'public'
  AND p.proname IN (
    'admin_assign_all_cms_smtp_categories',
    'admin_record_cms_smtp_connection_test',
    'admin_reset_cms_email_template',
    'admin_update_cms_smtp_category_routing',
    'admin_update_cms_smtp_provider',
    'admin_upsert_cms_email_template'
  )
ORDER BY p.proname, identity_args, grantee, acl.privilege_type;

NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- Database-level audit logging for public.cms_media_assets
-- ============================================================================
-- Purpose:
--   1. Add AFTER INSERT OR UPDATE OR DELETE trigger
--      public.cms_media_assets_audit_changes.
--   2. Write audit_logs through public.internal_write_audit_log in the same
--      transaction as the media mutation.
--   3. Map INSERT/UPDATE/DELETE to cms.media.upload / cms.media.update /
--      cms.media.delete. Actor identity comes from auth.uid() only.
--   4. Drop the client-callable public.admin_write_cms_media_audit_log RPC so
--      callers cannot fabricate events or duplicate trigger-written rows.
--
-- Prerequisites:
--   - public.cms_media_assets
--   - public.audit_logs
--   - public.internal_write_audit_log(uuid, text, text, text, text, jsonb)
--
-- Safe / idempotent: CREATE OR REPLACE, DROP TRIGGER IF EXISTS, DROP FUNCTION
-- IF EXISTS, REVOKE.
-- Does NOT modify media row data, RLS policies, table grants, storage
-- connection-test auditing, or reorder application logic.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.audit_cms_media_asset_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_media_assets%ROWTYPE;
  v_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_row := NEW;
    v_action := 'cms.media.upload';
  ELSIF TG_OP = 'UPDATE' THEN
    v_row := NEW;
    v_action := 'cms.media.update';
  ELSIF TG_OP = 'DELETE' THEN
    v_row := OLD;
    v_action := 'cms.media.delete';
  ELSE
    RAISE EXCEPTION 'unsupported_media_audit_operation' USING ERRCODE = '22023';
  END IF;

  PERFORM public.internal_write_audit_log(
    auth.uid(),
    NULL,
    v_action,
    'cms_media_assets',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'object_key', v_row.object_key,
      'category', v_row.category,
      'status', v_row.status,
      'mime_type', v_row.mime_type,
      'file_size', v_row.file_size,
      'operation', pg_catalog.lower(TG_OP)
    )
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_cms_media_asset_changes()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS cms_media_assets_audit_changes ON public.cms_media_assets;
CREATE TRIGGER cms_media_assets_audit_changes
  AFTER INSERT OR UPDATE OR DELETE ON public.cms_media_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_cms_media_asset_changes();

-- Remove the previous client-writable media audit RPC.
DROP FUNCTION IF EXISTS public.admin_write_cms_media_audit_log(text, text, jsonb);

NOTIFY pgrst, 'reload schema';

-- --------------------------------------------------------------------------
-- Media audit verification queries (run in SQL Editor after apply)
-- --------------------------------------------------------------------------
-- 1) Trigger function is SECURITY DEFINER with empty search_path.
SELECT
  p.proname,
  p.prosecdef,
  p.proconfig,
  EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg(setting)
    WHERE cfg.setting = 'search_path=""'
  ) AS search_path_is_empty
FROM pg_catalog.pg_proc p
INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'audit_cms_media_asset_changes';

-- 2) Trigger exists for INSERT, UPDATE, and DELETE.
SELECT
  t.tgname,
  pg_catalog.pg_get_triggerdef(t.oid) AS trigger_def
FROM pg_catalog.pg_trigger t
INNER JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
INNER JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname = 'cms_media_assets'
  AND t.tgname = 'cms_media_assets_audit_changes'
  AND NOT t.tgisinternal;

-- 3) Client-callable media audit RPC is gone.
SELECT
  p.proname
FROM pg_catalog.pg_proc p
INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'admin_write_cms_media_audit_log';

-- ============================================================================
-- CMS media storage connection-test recording hardening
-- ============================================================================
-- Purpose:
--   1. Replace admin_record_cms_media_connection_test(boolean, text) with
--      admin_record_cms_media_connection_test(uuid, text).
--   2. Accept a trusted server-supplied actor id and allowlisted classification.
--   3. Validate the actor is active staff with super_admin or cms.media.manage.
--   4. Persist only fixed classification messages and audit { ok, classification }.
--   5. Revoke EXECUTE from PUBLIC, anon, and authenticated; grant service_role.
--
-- Prerequisites:
--   - public.cms_media_storage_settings
--   - public.profiles / public.user_roles / public.roles / public.role_permissions
--   - public.permissions
--   - public.internal_write_audit_log(uuid, text, text, text, text, jsonb)
--
-- Safe / idempotent: DROP FUNCTION IF EXISTS, CREATE OR REPLACE, REVOKE/GRANT.
-- Does NOT change media RLS, upload validation, R2 connectivity, or media-asset
-- audit triggers.
-- ============================================================================

DROP FUNCTION IF EXISTS public.admin_record_cms_media_connection_test(boolean, text);

CREATE OR REPLACE FUNCTION public.admin_record_cms_media_connection_test(
  p_actor_id uuid,
  p_classification text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_media_storage_settings%ROWTYPE;
  v_classification text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_classification, '')));
  v_ok boolean;
  v_message text;
  v_actor_email text;
  v_authorized boolean := false;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    INNER JOIN public.user_roles ur ON ur.user_id = p.id
    INNER JOIN public.roles r ON r.id = ur.role_id
    WHERE p.id = p_actor_id
      AND p.account_type = 'staff'
      AND p.status = 'active'
      AND r.slug = 'super_admin'
      AND r.is_active = true
  )
  OR EXISTS (
    SELECT 1
    FROM public.profiles p
    INNER JOIN public.user_roles ur ON ur.user_id = p.id
    INNER JOIN public.roles r ON r.id = ur.role_id
    INNER JOIN public.role_permissions rp ON rp.role_id = r.id
    INNER JOIN public.permissions perm ON perm.id = rp.permission_id
    WHERE p.id = p_actor_id
      AND p.account_type = 'staff'
      AND p.status = 'active'
      AND r.is_active = true
      AND perm.code = 'cms.media.manage'
  )
  INTO v_authorized;

  IF NOT v_authorized THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_classification = 'connected' THEN
    v_ok := true;
    v_message := 'Connected to R2 bucket and public media domain is reachable.';
  ELSIF v_classification = 'public_domain_unverified' THEN
    v_ok := true;
    v_message := 'Connected to R2 bucket. Public media domain could not be verified.';
  ELSIF v_classification = 'missing_config' THEN
    v_ok := false;
    v_message := 'R2 is not fully configured.';
  ELSIF v_classification = 'bucket_unreachable' THEN
    v_ok := false;
    v_message := 'Could not access the media storage bucket.';
  ELSIF v_classification = 'unknown' THEN
    v_ok := false;
    v_message := 'Unable to complete the storage connection test.';
  ELSE
    RAISE EXCEPTION 'invalid_connection_test_classification' USING ERRCODE = '22023';
  END IF;

  UPDATE public.cms_media_storage_settings
  SET last_connection_test_at = pg_catalog.now(),
      last_connection_test_ok = v_ok,
      last_connection_test_message = v_message,
      updated_by = p_actor_id
  WHERE id = 1
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'media_storage_settings_missing' USING ERRCODE = 'P0001';
  END IF;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = p_actor_id;

  PERFORM public.internal_write_audit_log(
    p_actor_id,
    v_actor_email,
    'cms.media.storage_settings.connection_test',
    'cms_media_storage_settings',
    '1',
    pg_catalog.jsonb_build_object(
      'ok', v_ok,
      'classification', v_classification
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'last_connection_test_at', v_row.last_connection_test_at,
    'last_connection_test_ok', v_row.last_connection_test_ok,
    'last_connection_test_message', v_row.last_connection_test_message
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_cms_media_connection_test(uuid, text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_record_cms_media_connection_test(uuid, text) TO service_role;

NOTIFY pgrst, 'reload schema';

-- --------------------------------------------------------------------------
-- Connection-test RPC verification queries (run in SQL Editor after apply)
-- --------------------------------------------------------------------------
-- 1) SECURITY DEFINER, empty search_path, owner, signatures, overloads.
-- Expected: one row for (uuid, text); prosecdef = true; search_path_is_empty = true.
-- The legacy (boolean, text) signature should be absent.
SELECT
  p.proname,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_args,
  p.prosecdef,
  p.proconfig,
  EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg(setting)
    WHERE cfg.setting = 'search_path=""'
  ) AS search_path_is_empty,
  pg_catalog.pg_get_userbyid(p.proowner) AS owner
FROM pg_catalog.pg_proc p
INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'admin_record_cms_media_connection_test'
ORDER BY identity_args;

-- 2) Effective EXECUTE.
-- Expected: anon_exec = false, authenticated_exec = false, service_role_exec = true
SELECT
  p.proname,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_args,
  pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_exec,
  pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_exec
FROM pg_catalog.pg_proc p
INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'admin_record_cms_media_connection_test';

-- 3) Explicit ACL entries, including PUBLIC.
-- Expected: service_role has EXECUTE; PUBLIC / anon / authenticated have no EXECUTE row.
SELECT
  p.proname,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_args,
  CASE
    WHEN acl.grantee = 0 THEN 'PUBLIC'
    ELSE pg_catalog.pg_get_userbyid(acl.grantee)
  END AS grantee,
  acl.privilege_type,
  acl.is_grantable
FROM pg_catalog.pg_proc p
INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
LEFT JOIN LATERAL pg_catalog.aclexplode(
  COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))
) AS acl ON true
WHERE n.nspname = 'public'
  AND p.proname = 'admin_record_cms_media_connection_test'
ORDER BY identity_args, grantee, acl.privilege_type;

-- ============================================================================
-- Revoke direct authenticated UPDATE on cms_media_storage_settings
-- ============================================================================
-- Purpose:
--   Prevent authenticated sessions from directly updating connection-test
--   fields (and other settings columns) outside the SECURITY DEFINER RPCs.
--   Application settings saves already use
--   public.admin_update_cms_media_storage_settings.
--
-- Prerequisites:
--   - public.cms_media_storage_settings
--   - public.admin_update_cms_media_storage_settings(integer, text[])
--
-- Safe / idempotent: REVOKE is repeatable. SELECT grant is re-asserted.
-- Does NOT drop RLS policies, change RPC authorization, or grant column UPDATE.
-- ============================================================================

GRANT SELECT ON public.cms_media_storage_settings TO authenticated;
REVOKE UPDATE ON public.cms_media_storage_settings FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

-- --------------------------------------------------------------------------
-- Storage settings grant verification queries (run in SQL Editor after apply)
-- --------------------------------------------------------------------------
-- 1) Effective table privileges for authenticated.
-- Expected: select_priv = true, update_priv = false, insert_priv = false, delete_priv = false
SELECT
  pg_catalog.has_table_privilege('authenticated', 'public.cms_media_storage_settings', 'SELECT') AS select_priv,
  pg_catalog.has_table_privilege('authenticated', 'public.cms_media_storage_settings', 'UPDATE') AS update_priv,
  pg_catalog.has_table_privilege('authenticated', 'public.cms_media_storage_settings', 'INSERT') AS insert_priv,
  pg_catalog.has_table_privilege('authenticated', 'public.cms_media_storage_settings', 'DELETE') AS delete_priv;

-- 2) Connection-test columns are not directly updatable by authenticated.
-- Expected: all three update privileges = false
SELECT
  pg_catalog.has_column_privilege('authenticated', 'public.cms_media_storage_settings', 'last_connection_test_ok', 'UPDATE') AS last_connection_test_ok_update,
  pg_catalog.has_column_privilege('authenticated', 'public.cms_media_storage_settings', 'last_connection_test_message', 'UPDATE') AS last_connection_test_message_update,
  pg_catalog.has_column_privilege('authenticated', 'public.cms_media_storage_settings', 'last_connection_test_at', 'UPDATE') AS last_connection_test_at_update;

-- 3) Required SELECT remains for authenticated.
-- Expected: true
SELECT
  pg_catalog.has_table_privilege('authenticated', 'public.cms_media_storage_settings', 'SELECT') AS authenticated_select,
  pg_catalog.has_column_privilege('authenticated', 'public.cms_media_storage_settings', 'max_upload_bytes', 'SELECT') AS max_upload_bytes_select,
  pg_catalog.has_column_privilege('authenticated', 'public.cms_media_storage_settings', 'last_connection_test_ok', 'SELECT') AS last_connection_test_ok_select;

-- 4) Settings-update RPC remains executable by authenticated callers.
-- Expected: anon_exec = false, authenticated_exec = true
SELECT
  p.proname,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_args,
  p.prosecdef,
  pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_exec
FROM pg_catalog.pg_proc p
INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'admin_update_cms_media_storage_settings';

-- 5) Explicit table ACL for cms_media_storage_settings.
-- Expected: authenticated has SELECT and no UPDATE; service_role may still have UPDATE.
SELECT
  CASE
    WHEN acl.grantee = 0 THEN 'PUBLIC'
    ELSE pg_catalog.pg_get_userbyid(acl.grantee)
  END AS grantee,
  acl.privilege_type
FROM pg_catalog.pg_class c
INNER JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN LATERAL pg_catalog.aclexplode(
  COALESCE(c.relacl, pg_catalog.acldefault('r', c.relowner))
) AS acl ON true
WHERE n.nspname = 'public'
  AND c.relname = 'cms_media_storage_settings'
ORDER BY grantee, acl.privilege_type;

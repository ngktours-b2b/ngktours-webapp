-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- TWO-FILE WORKFLOW: keep this file + database-ngk.sql in sync. Replace this
-- file's contents on every DB change. Do not add a supabase/migrations/ copy.
--
-- Current patch: Phase 1 security remediation
-- - profiles.mfa_enabled / profiles.mfa_bypass (default MFA on)
-- - B2B self-register leaves agents invited pending email + admin activation
-- - Harden CMS media SECURITY DEFINER RPCs (search_path = '')
-- - admin_write_cms_media_audit_log RPC (authorized audit writes)
-- - admin_update_portal_user accepts MFA flags
--
-- Apply in Supabase SQL Editor after deploying Phase 1 security app changes.
-- ============================================================================

-- 1) MFA control columns on profiles (default: MFA required)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS mfa_enabled boolean NOT NULL DEFAULT true;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS mfa_bypass boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.profiles.mfa_enabled IS
  'When true, password login requires email OTP verification. Default true.';
COMMENT ON COLUMN public.profiles.mfa_bypass IS
  'Admin break-glass: when true, skips OTP even if mfa_enabled is true.';

-- 2) B2B self-registration: invited + pending admin activation (not active)
CREATE OR REPLACE FUNCTION public.self_register_b2b_agent(
  p_user_id uuid,
  p_full_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_name text;
  v_role_id uuid;
BEGIN
  v_clean_name := pg_catalog.btrim(COALESCE(p_full_name, ''));

  IF pg_catalog.char_length(v_clean_name) < 2 OR pg_catalog.char_length(v_clean_name) > 120 THEN
    RAISE EXCEPTION 'Full name must be between 2 and 120 characters' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user_id) THEN
    RAISE EXCEPTION 'Target profile does not exist' USING ERRCODE = '23503';
  END IF;

  SELECT r.id
    INTO v_role_id
    FROM public.roles r
   WHERE r.slug = 'b2b_agent'
     AND r.is_active = true
   LIMIT 1;

  IF v_role_id IS NULL THEN
    RAISE EXCEPTION 'B2B Agent role is not available. Apply Migration 05 first.'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_catalog.set_config('ngk.internal_admin_rpc', '1', true);

  UPDATE public.profiles
     SET full_name = v_clean_name,
         account_type = 'agent',
         status = 'invited',
         mfa_enabled = true,
         mfa_bypass = false
   WHERE id = p_user_id;

  INSERT INTO public.user_roles (user_id, role_id, assigned_by)
  VALUES (p_user_id, v_role_id, NULL)
  ON CONFLICT (user_id, role_id) DO NOTHING;

  PERFORM public.internal_write_audit_log(
    NULL,
    NULL,
    'auth.b2b_agent.self_register',
    'profiles',
    p_user_id::text,
    jsonb_build_object(
      'account_type', 'agent',
      'status', 'invited',
      'role_slug', 'b2b_agent'
    )
  );

  RETURN jsonb_build_object(
    'user_id', p_user_id,
    'account_type', 'agent',
    'status', 'invited',
    'role_slug', 'b2b_agent',
    'mfa_enabled', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.self_register_b2b_agent(uuid, text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.self_register_b2b_agent(uuid, text) TO service_role;

-- 3) Portal user update: include MFA flags (managers only via existing authz)
CREATE OR REPLACE FUNCTION public.admin_update_portal_user(
  p_user_id uuid,
  p_full_name text,
  p_status text,
  p_role_ids uuid[],
  p_mfa_enabled boolean DEFAULT true,
  p_mfa_bypass boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_is_super_admin boolean;
  v_clean_name text;
  v_target_account_type text;
  v_target_is_super_admin boolean;
  v_role_id uuid;
  v_role_slug text;
  v_role_scope text;
  v_role_active boolean;
  v_desired_ids uuid[];
  v_mfa_enabled boolean;
  v_mfa_bypass boolean;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_has_cms_access()
    AND public.current_user_has_permission('users.manage')
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to update portal users' USING ERRCODE = '42501';
  END IF;

  v_is_super_admin := public.current_user_is_super_admin();
  v_clean_name := pg_catalog.btrim(COALESCE(p_full_name, ''));
  v_desired_ids := COALESCE(p_role_ids, ARRAY[]::uuid[]);
  v_mfa_enabled := COALESCE(p_mfa_enabled, true);
  v_mfa_bypass := COALESCE(p_mfa_bypass, false);

  IF pg_catalog.char_length(v_clean_name) < 2 OR pg_catalog.char_length(v_clean_name) > 120 THEN
    RAISE EXCEPTION 'Full name must be between 2 and 120 characters' USING ERRCODE = '22023';
  END IF;

  IF p_status NOT IN ('invited', 'active', 'suspended', 'deactivated') THEN
    RAISE EXCEPTION 'Invalid account status' USING ERRCODE = '22023';
  END IF;

  -- Only Super Admin may grant MFA bypass.
  IF v_mfa_bypass AND NOT v_is_super_admin THEN
    RAISE EXCEPTION 'Only Super Admin may enable MFA bypass' USING ERRCODE = '42501';
  END IF;

  SELECT p.account_type
    INTO v_target_account_type
    FROM public.profiles p
   WHERE p.id = p_user_id;

  IF v_target_account_type IS NULL OR v_target_account_type NOT IN ('staff', 'agent') THEN
    RAISE EXCEPTION 'Target portal user not found' USING ERRCODE = '23503';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    INNER JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = p_user_id
      AND r.slug = 'super_admin'
  ) INTO v_target_is_super_admin;

  IF v_target_is_super_admin AND NOT v_is_super_admin THEN
    RAISE EXCEPTION 'Only Super Admin may modify a Super Admin account' USING ERRCODE = '42501';
  END IF;

  FOREACH v_role_id IN ARRAY v_desired_ids LOOP
    SELECT r.slug, r.scope, r.is_active
      INTO v_role_slug, v_role_scope, v_role_active
      FROM public.roles r
     WHERE r.id = v_role_id;

    IF v_role_slug IS NULL THEN
      RAISE EXCEPTION 'Referenced role does not exist' USING ERRCODE = '23503';
    END IF;
    IF v_role_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Inactive roles cannot be assigned' USING ERRCODE = '42501';
    END IF;
    IF v_role_scope IS DISTINCT FROM v_target_account_type
       AND NOT (v_role_scope = 'system' AND v_target_account_type = 'staff') THEN
      RAISE EXCEPTION 'Role scope must match target account type' USING ERRCODE = 'P0001';
    END IF;
    IF v_role_slug = 'super_admin' AND NOT v_is_super_admin THEN
      RAISE EXCEPTION 'Only Super Admin may assign the super_admin role' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  PERFORM pg_catalog.set_config('ngk.internal_admin_rpc', '1', true);

  UPDATE public.profiles
     SET full_name = v_clean_name,
         status = p_status,
         mfa_enabled = v_mfa_enabled,
         mfa_bypass = v_mfa_bypass
   WHERE id = p_user_id;

  INSERT INTO public.user_roles (user_id, role_id, assigned_by)
  SELECT p_user_id, rid, v_actor_id
  FROM unnest(v_desired_ids) AS rid
  ON CONFLICT (user_id, role_id) DO NOTHING;

  DELETE FROM public.user_roles
   WHERE user_id = p_user_id
     AND NOT (role_id = ANY(v_desired_ids));

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'cms.users.update',
    'profiles',
    p_user_id::text,
    jsonb_build_object(
      'status', p_status,
      'mfa_enabled', v_mfa_enabled,
      'mfa_bypass', v_mfa_bypass
    )
  );

  RETURN jsonb_build_object(
    'user_id', p_user_id,
    'status', p_status,
    'mfa_enabled', v_mfa_enabled,
    'mfa_bypass', v_mfa_bypass
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_portal_user(uuid, text, text, uuid[], boolean, boolean)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_portal_user(uuid, text, text, uuid[], boolean, boolean)
TO authenticated;

-- Keep legacy 4-arg overload callable during rolling deploys
CREATE OR REPLACE FUNCTION public.admin_update_portal_user(
  p_user_id uuid,
  p_full_name text,
  p_status text,
  p_role_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN public.admin_update_portal_user(
    p_user_id,
    p_full_name,
    p_status,
    p_role_ids,
    true,
    false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_portal_user(uuid, text, text, uuid[])
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_portal_user(uuid, text, text, uuid[])
TO authenticated;

-- 4) Harden media storage RPCs + authorized media audit RPC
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

-- 5) Guard: users cannot self-edit MFA flags (admin RPC uses ngk.internal_admin_rpc)
CREATE OR REPLACE FUNCTION public.guard_profile_mutations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_auth_email_matches boolean;
  v_is_internal_admin_rpc boolean;
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'profiles.id is immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'profiles.created_at is immutable' USING ERRCODE = '42501';
  END IF;

  NEW.email := pg_catalog.lower(pg_catalog.btrim(COALESCE(NEW.email, '')));

  IF NEW.email IS DISTINCT FROM OLD.email THEN
    SELECT EXISTS (
      SELECT 1
      FROM auth.users u
      WHERE u.id = OLD.id
        AND pg_catalog.lower(pg_catalog.btrim(COALESCE(u.email, ''))) = NEW.email
    )
    INTO v_auth_email_matches;

    IF NOT (
      pg_catalog.pg_trigger_depth() >= 2
      AND CURRENT_USER = 'postgres'
      AND pg_catalog.current_setting('ngk.internal_email_sync', true) = '1'
      AND v_auth_email_matches
      AND NEW.full_name IS NOT DISTINCT FROM OLD.full_name
      AND NEW.avatar_url IS NOT DISTINCT FROM OLD.avatar_url
      AND NEW.account_type IS NOT DISTINCT FROM OLD.account_type
      AND NEW.status IS NOT DISTINCT FROM OLD.status
      AND NEW.last_login_at IS NOT DISTINCT FROM OLD.last_login_at
      AND NEW.mfa_enabled IS NOT DISTINCT FROM OLD.mfa_enabled
      AND NEW.mfa_bypass IS NOT DISTINCT FROM OLD.mfa_bypass
    ) THEN
      RAISE EXCEPTION 'Direct modification of profiles.email is prohibited'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  v_is_internal_admin_rpc := (
    CURRENT_USER = 'postgres'
    AND pg_catalog.current_setting('ngk.internal_admin_rpc', true) = '1'
  );

  IF v_is_internal_admin_rpc THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    IF NEW.account_type IS DISTINCT FROM OLD.account_type THEN
      RAISE EXCEPTION 'Direct modification of profiles.account_type is prohibited'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.last_login_at IS DISTINCT FROM OLD.last_login_at THEN
      RAISE EXCEPTION 'Direct modification of profiles.last_login_at is prohibited'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.mfa_enabled IS DISTINCT FROM OLD.mfa_enabled
       OR NEW.mfa_bypass IS DISTINCT FROM OLD.mfa_bypass THEN
      RAISE EXCEPTION 'Direct modification of MFA settings is prohibited'
        USING ERRCODE = '42501';
    END IF;

    IF OLD.id = auth.uid() THEN
      IF OLD.status IS DISTINCT FROM 'active' THEN
        RAISE EXCEPTION 'Only active accounts may update their own profile'
          USING ERRCODE = '42501';
      END IF;

      IF NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Users cannot modify their own account status'
          USING ERRCODE = '42501';
      END IF;
    ELSE
      IF OLD.account_type IS DISTINCT FROM 'staff' OR NEW.account_type IS DISTINCT FROM 'staff' THEN
        RAISE EXCEPTION 'Staff managers may only manage staff profiles directly'
          USING ERRCODE = '42501';
      END IF;

      IF NOT public.current_user_can_manage_staff_profile(OLD.id) THEN
        RAISE EXCEPTION 'Insufficient permissions to manage target staff profile'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

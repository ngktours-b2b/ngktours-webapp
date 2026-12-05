-- Phase 3 Migration 07: Storefront TMS Auth Context
-- Enables frontend (/login) verification for TMS Office Staff and B2B Agents.
-- Existing permission helpers remain staff-scoped; this RPC is dedicated to
-- storefront session checks and intentionally includes account_type = 'agent'.

CREATE OR REPLACE FUNCTION public.get_storefront_auth_context()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_role_slugs text[];
  v_permissions text[];
  v_has_tms_access boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT *
    INTO v_profile
    FROM public.profiles p
   WHERE p.id = auth.uid();

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_profile.status IS DISTINCT FROM 'active' THEN
    RETURN NULL;
  END IF;

  IF v_profile.account_type NOT IN ('staff', 'agent') THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(array_agg(r.slug ORDER BY r.slug), ARRAY[]::text[])
    INTO v_role_slugs
    FROM public.user_roles ur
    INNER JOIN public.roles r ON r.id = ur.role_id
   WHERE ur.user_id = v_profile.id
     AND r.is_active = true;

  IF v_role_slugs IS NULL OR pg_catalog.array_length(v_role_slugs, 1) IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(array_agg(DISTINCT perm.code ORDER BY perm.code), ARRAY[]::text[])
    INTO v_permissions
    FROM public.user_roles ur
    INNER JOIN public.roles r ON r.id = ur.role_id
    INNER JOIN public.role_permissions rp ON rp.role_id = r.id
    INNER JOIN public.permissions perm ON perm.id = rp.permission_id
   WHERE ur.user_id = v_profile.id
     AND r.is_active = true;

  -- TMS access: Super Admin, any active TMS-portal role, or TMS/agent permissions
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    INNER JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = v_profile.id
      AND r.is_active = true
      AND (
        r.slug = 'super_admin'
        OR r.portal = 'tms'
        OR r.slug IN (
          'operations_staff',
          'finance_staff',
          'agent_manager',
          'tms_admin',
          'tms_accounts',
          'tms_reservation',
          'b2b_agent'
        )
      )
  )
  OR EXISTS (
    SELECT 1
    FROM unnest(COALESCE(v_permissions, ARRAY[]::text[])) AS code(code)
    WHERE code.code LIKE 'tms.%'
       OR code.code LIKE 'agents.%'
       OR code.code LIKE 'erp.%'
  )
  INTO v_has_tms_access;

  IF NOT v_has_tms_access THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'userId', v_profile.id,
    'email', v_profile.email,
    'fullName', v_profile.full_name,
    'status', v_profile.status,
    'accountType', v_profile.account_type,
    'roleSlugs', to_jsonb(v_role_slugs),
    'permissions', to_jsonb(COALESCE(v_permissions, ARRAY[]::text[]))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_storefront_auth_context() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_storefront_auth_context() TO authenticated;

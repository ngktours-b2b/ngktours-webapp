-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- Current patch: Migration 12 - allow system-scoped Super Admin assignment to staff
-- Fixes bootstrap/seed failure:
--   ERROR: Role scope must match target profile account type
-- Versioned copy: supabase/migrations/20261205000006_12_fix_super_admin_scope_assign.sql
--
-- Apply in Supabase SQL Editor, then run: npm run seed:cms-admin
-- ============================================================================

CREATE OR REPLACE FUNCTION public.guard_user_roles_mutations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target_account_type text;
  v_role_is_active boolean;
  v_role_scope text;
  v_is_internal_admin_rpc boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Updating user_roles rows is prohibited; use INSERT or DELETE'
      USING ERRCODE = '42501';
  END IF;

  v_is_internal_admin_rpc := (
    CURRENT_USER IN ('postgres', 'supabase_admin')
    AND pg_catalog.current_setting('ngk.internal_admin_rpc', true) = '1'
  );

  IF TG_OP = 'INSERT' THEN
    SELECT p.account_type
      INTO v_target_account_type
      FROM public.profiles p
     WHERE p.id = NEW.user_id;

    IF v_target_account_type NOT IN ('staff', 'agent') THEN
      RAISE EXCEPTION 'Roles may only be assigned to staff or agent profiles'
        USING ERRCODE = '42501';
    END IF;

    SELECT r.is_active, r.scope
      INTO v_role_is_active, v_role_scope
      FROM public.roles r
     WHERE r.id = NEW.role_id;

    IF v_role_is_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Inactive roles cannot be assigned'
        USING ERRCODE = '42501';
    END IF;

    -- system-scoped roles (super_admin) may be assigned to staff profiles
    IF v_role_scope IS DISTINCT FROM v_target_account_type
       AND NOT (v_role_scope = 'system' AND v_target_account_type = 'staff') THEN
      RAISE EXCEPTION 'Role scope must match target profile account type'
        USING ERRCODE = 'P0001';
    END IF;

    IF auth.uid() IS NOT NULL AND NOT v_is_internal_admin_rpc THEN
      IF NOT public.current_user_can_assign_user_role(NEW.user_id, NEW.role_id) THEN
        RAISE EXCEPTION 'Insufficient permissions to assign this role'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF auth.uid() IS NOT NULL THEN
      NEW.assigned_by := auth.uid();
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF auth.uid() IS NOT NULL AND NOT v_is_internal_admin_rpc THEN
      IF NOT public.current_user_can_revoke_user_role(OLD.user_id, OLD.role_id) THEN
        RAISE EXCEPTION 'Insufficient permissions to revoke this role'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.bootstrap_first_super_admin(
  p_user_id uuid,
  p_email text,
  p_full_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
  v_full_name text;
  v_auth_email text;
  v_super_admin_role_id uuid;
  v_already_same_super_admin boolean;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required' USING ERRCODE = '22023';
  END IF;

  v_email := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_email, '')));
  v_full_name := pg_catalog.btrim(COALESCE(p_full_name, ''));

  IF v_email = '' THEN
    RAISE EXCEPTION 'p_email must be non-blank' USING ERRCODE = '22023';
  END IF;

  IF v_full_name = '' THEN
    RAISE EXCEPTION 'p_full_name must be non-blank' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.set_config('ngk.audit_actor_email', 'system:cli-bootstrap', true);
  PERFORM pg_catalog.set_config('ngk.internal_admin_rpc', '1', true);
  PERFORM public.lock_super_admin_guard();

  SELECT r.id
    INTO v_super_admin_role_id
    FROM public.roles r
   WHERE r.slug = 'super_admin'
     AND r.is_active = true;

  IF v_super_admin_role_id IS NULL THEN
    RAISE EXCEPTION 'Active super_admin role not found; ensure RBAC seed migration ran'
      USING ERRCODE = 'P0001';
  END IF;

  IF public.internal_has_active_super_admin() THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.profiles p
      INNER JOIN public.user_roles ur ON ur.user_id = p.id
      WHERE p.id = p_user_id
        AND p.email = v_email
        AND p.account_type = 'staff'
        AND p.status = 'active'
        AND ur.role_id = v_super_admin_role_id
    )
    INTO v_already_same_super_admin;

    IF v_already_same_super_admin THEN
      RETURN jsonb_build_object(
        'status', 'already_bootstrapped',
        'user_id', p_user_id,
        'email', v_email
      );
    END IF;

    RAISE EXCEPTION 'BOOTSTRAP_ALREADY_COMPLETED: An active Super Admin already exists'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT pg_catalog.lower(pg_catalog.btrim(COALESCE(u.email, '')))
    INTO v_auth_email
    FROM auth.users u
   WHERE u.id = p_user_id;

  IF NOT FOUND OR v_auth_email IS DISTINCT FROM v_email THEN
    RAISE EXCEPTION 'Target auth.users record not found or email mismatch for %', p_user_id
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, account_type, status)
  VALUES (p_user_id, v_email, v_full_name, 'staff', 'active')
  ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        account_type = 'staff',
        status = 'active';

  INSERT INTO public.user_roles (user_id, role_id, assigned_by)
  VALUES (p_user_id, v_super_admin_role_id, NULL)
  ON CONFLICT (user_id, role_id) DO NOTHING;

  PERFORM public.internal_write_audit_log(
    NULL,
    'system:cli-bootstrap',
    'super_admin.bootstrapped',
    'profile',
    p_user_id::text,
    jsonb_build_object(
      'email', v_email,
      'full_name', v_full_name,
      'role_slug', 'super_admin'
    )
  );

  RETURN jsonb_build_object(
    'status', 'bootstrapped',
    'user_id', p_user_id,
    'email', v_email
  );
END;
$$;

-- Phase 3 Migration 06: Atomic CMS/TMS User & RBAC RPCs and Dual-Portal RLS Alignment
-- Fixes:
--   1. Atomic transactional writes for user provisioning, user updates, role creation,
--      and role permission reconciliation (zero orphaned rows on partial failure).
--   2. Aligns profiles/roles/user_roles RLS & triggers to support TMS B2B Agent
--      profiles (account_type = 'agent') and agent-scoped TMS roles while strictly
--      enforcing staff/agent scope isolation and Super Admin hierarchy protection.

-- ============================================================================
-- 1. Align Directory Read Policies for Staff + B2B Agents
-- ============================================================================

DROP POLICY IF EXISTS profiles_select_staff_directory ON public.profiles;
CREATE POLICY profiles_select_staff_directory
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_has_permission('users.read')
      OR public.current_user_has_permission('users.manage')
    )
    AND account_type IN ('staff', 'agent')
  );

CREATE OR REPLACE FUNCTION public.current_user_can_view_staff_user_roles(p_target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (
    public.current_user_has_permission('users.read')
    OR public.current_user_has_permission('users.manage')
  )
  AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_target_user_id
      AND p.account_type IN ('staff', 'agent')
  );
$$;

-- ============================================================================
-- 2. Align Guard Triggers for Dual-Portal (Staff + Agent) & Trusted Admin RPCs
-- ============================================================================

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

  -- Normalize email formatting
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

  -- Enforce authenticated-session column and hierarchy rules for direct table writes.
  IF auth.uid() IS NOT NULL THEN
    IF NEW.account_type IS DISTINCT FROM OLD.account_type THEN
      RAISE EXCEPTION 'Direct modification of profiles.account_type is prohibited'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.last_login_at IS DISTINCT FROM OLD.last_login_at THEN
      RAISE EXCEPTION 'Direct modification of profiles.last_login_at is prohibited'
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

CREATE OR REPLACE FUNCTION public.guard_role_mutations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_internal_admin_rpc boolean;
BEGIN
  v_is_internal_admin_rpc := (
    CURRENT_USER = 'postgres'
    AND pg_catalog.current_setting('ngk.internal_admin_rpc', true) = '1'
  );

  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL AND NOT v_is_internal_admin_rpc THEN
      IF NOT public.current_user_is_super_admin() THEN
        RAISE EXCEPTION 'Only Super Admin may create roles directly' USING ERRCODE = '42501';
      END IF;
    END IF;

    IF auth.uid() IS NOT NULL THEN
      IF NEW.is_system IS DISTINCT FROM false THEN
        RAISE EXCEPTION 'Custom roles must have is_system = false' USING ERRCODE = '42501';
      END IF;
      IF NEW.portal = 'cms' AND NEW.scope IS DISTINCT FROM 'staff' THEN
        RAISE EXCEPTION 'CMS custom roles must use staff scope' USING ERRCODE = '42501';
      END IF;
      IF NEW.portal = 'tms' AND NEW.scope NOT IN ('staff', 'agent') THEN
        RAISE EXCEPTION 'TMS custom roles must use staff or agent scope' USING ERRCODE = '42501';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Immutable role metadata cannot be modified' USING ERRCODE = '42501';
    END IF;

    IF OLD.is_system THEN
      IF NEW.slug IS DISTINCT FROM OLD.slug
         OR NEW.scope IS DISTINCT FROM OLD.scope
         OR NEW.is_system IS DISTINCT FROM OLD.is_system THEN
        RAISE EXCEPTION 'System role identity attributes cannot be modified'
          USING ERRCODE = '42501';
      END IF;

      IF OLD.slug = 'super_admin' AND NEW.is_active IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'The super_admin role cannot be deactivated'
          USING ERRCODE = 'P0001';
      END IF;
    ELSE
      IF auth.uid() IS NOT NULL AND (NEW.is_system IS DISTINCT FROM false OR NEW.scope NOT IN ('staff', 'agent')) THEN
        RAISE EXCEPTION 'Custom roles cannot be promoted to system roles'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF auth.uid() IS NOT NULL AND NOT v_is_internal_admin_rpc AND NOT public.current_user_is_super_admin() THEN
      RAISE EXCEPTION 'Only Super Admin may modify roles' USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.is_system THEN
      RAISE EXCEPTION 'System roles cannot be deleted' USING ERRCODE = '42501';
    END IF;

    IF auth.uid() IS NOT NULL AND NOT v_is_internal_admin_rpc AND NOT public.current_user_is_super_admin() THEN
      RAISE EXCEPTION 'Only Super Admin may delete roles' USING ERRCODE = '42501';
    END IF;

    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_role_permissions_mutations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role_slug text;
  v_perm_code text;
  v_is_internal_admin_rpc boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Updating role_permissions rows is prohibited; use INSERT or DELETE'
      USING ERRCODE = '42501';
  END IF;

  v_is_internal_admin_rpc := (
    CURRENT_USER = 'postgres'
    AND pg_catalog.current_setting('ngk.internal_admin_rpc', true) = '1'
  );

  IF auth.uid() IS NOT NULL AND NOT v_is_internal_admin_rpc AND NOT public.current_user_is_super_admin() THEN
    RAISE EXCEPTION 'Only Super Admin may modify role permissions' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN
    SELECT r.slug INTO v_role_slug FROM public.roles r WHERE r.id = OLD.role_id;
    SELECT p.code INTO v_perm_code FROM public.permissions p WHERE p.id = OLD.permission_id;

    IF v_role_slug = 'super_admin'
       AND v_perm_code IN (
         'dashboard.view',
         'users.read',
         'users.manage',
         'roles.read',
         'roles.manage',
         'audit.read'
       ) THEN
      RAISE EXCEPTION 'Core governance permissions cannot be removed from super_admin'
        USING ERRCODE = 'P0001';
    END IF;

    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL THEN
    NEW.granted_by := auth.uid();
  END IF;

  RETURN NEW;
END;
$$;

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
    CURRENT_USER = 'postgres'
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

    IF v_role_scope IS DISTINCT FROM v_target_account_type THEN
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

-- ============================================================================
-- 3. Atomic Transactional RPCs for CMS User & RBAC Administration
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_provision_portal_user(
  p_user_id uuid,
  p_full_name text,
  p_account_type text,
  p_status text,
  p_role_ids uuid[]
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
  v_role_id uuid;
  v_role_slug text;
  v_role_scope text;
  v_role_active boolean;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_has_cms_access()
    AND public.current_user_has_permission('users.manage')
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to provision portal users' USING ERRCODE = '42501';
  END IF;

  v_is_super_admin := public.current_user_is_super_admin();
  v_clean_name := pg_catalog.btrim(COALESCE(p_full_name, ''));

  IF pg_catalog.char_length(v_clean_name) < 2 OR pg_catalog.char_length(v_clean_name) > 120 THEN
    RAISE EXCEPTION 'Full name must be between 2 and 120 characters' USING ERRCODE = '22023';
  END IF;

  IF p_account_type NOT IN ('staff', 'agent') THEN
    RAISE EXCEPTION 'Portal users must be staff or agent accounts' USING ERRCODE = '22023';
  END IF;

  IF p_status NOT IN ('invited', 'active', 'suspended', 'deactivated') THEN
    RAISE EXCEPTION 'Invalid account status' USING ERRCODE = '22023';
  END IF;

  IF p_role_ids IS NULL OR pg_catalog.array_length(p_role_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'At least one role must be assigned' USING ERRCODE = '22023';
  END IF;

  -- Validate every role before performing any write
  FOREACH v_role_id IN ARRAY p_role_ids LOOP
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
    IF v_role_scope IS DISTINCT FROM p_account_type THEN
      RAISE EXCEPTION 'Role scope must match target account type' USING ERRCODE = 'P0001';
    END IF;
    IF v_role_slug = 'super_admin' AND NOT v_is_super_admin THEN
      RAISE EXCEPTION 'Only Super Admin may assign the super_admin role' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  -- Transaction-local trusted RPC flag
  PERFORM pg_catalog.set_config('ngk.internal_admin_rpc', '1', true);

  UPDATE public.profiles
     SET full_name = v_clean_name,
         account_type = p_account_type,
         status = p_status
   WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target profile does not exist' USING ERRCODE = '23503';
  END IF;

  INSERT INTO public.user_roles (user_id, role_id, assigned_by)
  SELECT p_user_id, rid, v_actor_id
  FROM unnest(p_role_ids) AS rid
  ON CONFLICT (user_id, role_id) DO NOTHING;

  RETURN jsonb_build_object(
    'user_id', p_user_id,
    'account_type', p_account_type,
    'status', p_status
  );
END;
$$;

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

  IF pg_catalog.char_length(v_clean_name) < 2 OR pg_catalog.char_length(v_clean_name) > 120 THEN
    RAISE EXCEPTION 'Full name must be between 2 and 120 characters' USING ERRCODE = '22023';
  END IF;

  IF p_status NOT IN ('invited', 'active', 'suspended', 'deactivated') THEN
    RAISE EXCEPTION 'Invalid account status' USING ERRCODE = '22023';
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
    IF v_role_scope IS DISTINCT FROM v_target_account_type THEN
      RAISE EXCEPTION 'Role scope must match target account type' USING ERRCODE = 'P0001';
    END IF;
    IF v_role_slug = 'super_admin' AND NOT v_is_super_admin THEN
      RAISE EXCEPTION 'Only Super Admin may assign the super_admin role' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  PERFORM pg_catalog.set_config('ngk.internal_admin_rpc', '1', true);

  UPDATE public.profiles
     SET full_name = v_clean_name,
         status = p_status
   WHERE id = p_user_id;

  -- Insert newly added roles
  INSERT INTO public.user_roles (user_id, role_id, assigned_by)
  SELECT p_user_id, rid, v_actor_id
  FROM unnest(v_desired_ids) AS rid
  ON CONFLICT (user_id, role_id) DO NOTHING;

  -- Remove unselected roles
  DELETE FROM public.user_roles
   WHERE user_id = p_user_id
     AND NOT (role_id = ANY(v_desired_ids));

  RETURN jsonb_build_object(
    'user_id', p_user_id,
    'status', p_status
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_create_portal_role(
  p_name text,
  p_slug text,
  p_description text,
  p_portal text,
  p_scope text,
  p_permission_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_clean_name text;
  v_clean_slug text;
  v_clean_desc text;
  v_role_id uuid;
  v_perm_ids uuid[];
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_has_cms_access()
    AND (
      public.current_user_is_super_admin()
      OR public.current_user_has_permission('roles.manage')
    )
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to create roles' USING ERRCODE = '42501';
  END IF;

  v_clean_name := pg_catalog.btrim(COALESCE(p_name, ''));
  v_clean_slug := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_slug, '')));
  v_clean_desc := pg_catalog.btrim(COALESCE(p_description, ''));
  v_perm_ids := COALESCE(p_permission_ids, ARRAY[]::uuid[]);

  IF pg_catalog.char_length(v_clean_name) < 2 OR pg_catalog.char_length(v_clean_name) > 80 THEN
    RAISE EXCEPTION 'Role name must be between 2 and 80 characters' USING ERRCODE = '22023';
  END IF;

  IF v_clean_slug !~ '^[a-z][a-z0-9_]{1,62}$' THEN
    RAISE EXCEPTION 'Invalid role slug format' USING ERRCODE = '22023';
  END IF;

  IF p_portal NOT IN ('cms', 'tms') THEN
    RAISE EXCEPTION 'Invalid portal specified' USING ERRCODE = '22023';
  END IF;

  IF (p_portal = 'cms' AND p_scope IS DISTINCT FROM 'staff')
     OR (p_portal = 'tms' AND p_scope NOT IN ('staff', 'agent')) THEN
    RAISE EXCEPTION 'Invalid role scope for selected portal' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.set_config('ngk.internal_admin_rpc', '1', true);

  INSERT INTO public.roles (name, slug, description, scope, portal, is_system, is_active)
  VALUES (v_clean_name, v_clean_slug, v_clean_desc, p_scope, p_portal, false, true)
  RETURNING id INTO v_role_id;

  IF pg_catalog.array_length(v_perm_ids, 1) IS NOT NULL THEN
    INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
    SELECT v_role_id, pid, v_actor_id
    FROM unnest(v_perm_ids) AS pid
    ON CONFLICT (role_id, permission_id) DO NOTHING;
  END IF;

  RETURN v_role_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_replace_role_permissions(
  p_role_id uuid,
  p_permission_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_role_slug text;
  v_perm_ids uuid[];
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_has_cms_access()
    AND (
      public.current_user_is_super_admin()
      OR public.current_user_has_permission('roles.manage')
    )
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to update role permissions' USING ERRCODE = '42501';
  END IF;

  SELECT r.slug INTO v_role_slug FROM public.roles r WHERE r.id = p_role_id;
  IF v_role_slug IS NULL THEN
    RAISE EXCEPTION 'Role not found' USING ERRCODE = '23503';
  END IF;

  IF v_role_slug = 'super_admin' AND NOT public.current_user_is_super_admin() THEN
    RAISE EXCEPTION 'Only Super Admin may modify super_admin permissions' USING ERRCODE = '42501';
  END IF;

  v_perm_ids := COALESCE(p_permission_ids, ARRAY[]::uuid[]);

  PERFORM pg_catalog.set_config('ngk.internal_admin_rpc', '1', true);

  INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
  SELECT p_role_id, pid, v_actor_id
  FROM unnest(v_perm_ids) AS pid
  ON CONFLICT (role_id, permission_id) DO NOTHING;

  DELETE FROM public.role_permissions
   WHERE role_id = p_role_id
     AND NOT (permission_id = ANY(v_perm_ids));

  RETURN jsonb_build_object('role_id', p_role_id);
END;
$$;

-- ============================================================================
-- 4. Least-Privilege Function Execute Grants
-- ============================================================================

REVOKE ALL ON FUNCTION
  public.admin_provision_portal_user(uuid, text, text, text, uuid[]),
  public.admin_update_portal_user(uuid, text, text, uuid[]),
  public.admin_create_portal_role(text, text, text, text, text, uuid[]),
  public.admin_replace_role_permissions(uuid, uuid[])
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
  public.admin_provision_portal_user(uuid, text, text, text, uuid[]),
  public.admin_update_portal_user(uuid, text, text, uuid[]),
  public.admin_create_portal_role(text, text, text, text, text, uuid[]),
  public.admin_replace_role_permissions(uuid, uuid[])
TO authenticated;

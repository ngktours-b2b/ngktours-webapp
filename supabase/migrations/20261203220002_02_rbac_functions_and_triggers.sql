-- Phase 2 Migration 02: Authorization Helpers, Guards, Triggers, and Atomic RPCs
-- All SECURITY DEFINER functions use SET search_path = '' and fully qualified identifiers.

-- ============================================================================
-- 1. Timestamp Utility
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. Internal Concurrency Lock & Super Admin Invariant Helpers
-- ============================================================================

CREATE OR REPLACE FUNCTION public.lock_super_admin_guard()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ngk_super_admin_guard'));
END;
$$;

CREATE OR REPLACE FUNCTION public.internal_has_active_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    INNER JOIN public.user_roles ur ON ur.user_id = p.id
    INNER JOIN public.roles r ON r.id = ur.role_id
    WHERE p.account_type = 'staff'
      AND p.status = 'active'
      AND r.slug = 'super_admin'
      AND r.is_active = true
  );
$$;

-- ============================================================================
-- 3. Internal Audit Writer (Never Directly Callable by Authenticated Users)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.internal_write_audit_log(
  p_actor_user_id uuid,
  p_actor_email text,
  p_action text,
  p_resource_type text,
  p_resource_id text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_email text;
BEGIN
  v_actor_id := COALESCE(p_actor_user_id, auth.uid());
  v_actor_email := NULLIF(pg_catalog.btrim(COALESCE(p_actor_email, '')), '');

  IF v_actor_email IS NULL AND v_actor_id IS NOT NULL THEN
    SELECT p.email
      INTO v_actor_email
      FROM public.profiles p
     WHERE p.id = v_actor_id;
  END IF;

  IF v_actor_email IS NULL THEN
    v_actor_email := NULLIF(
      pg_catalog.btrim(COALESCE(pg_catalog.current_setting('ngk.audit_actor_email', true), '')),
      ''
    );
  END IF;

  IF v_actor_email IS NULL THEN
    v_actor_email := 'system:' || CURRENT_USER;
  END IF;

  INSERT INTO public.audit_logs (
    actor_user_id,
    actor_email,
    action,
    resource_type,
    resource_id,
    metadata
  )
  VALUES (
    v_actor_id,
    v_actor_email,
    p_action,
    p_resource_type,
    p_resource_id,
    COALESCE(p_metadata, '{}'::jsonb)
  );
END;
$$;

-- ============================================================================
-- 4. Authenticated-Callable Non-Recursive Authorization Helpers (Exact 8)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_user_is_active_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.account_type = 'staff'
      AND p.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    INNER JOIN public.user_roles ur ON ur.user_id = p.id
    INNER JOIN public.roles r ON r.id = ur.role_id
    WHERE p.id = auth.uid()
      AND p.account_type = 'staff'
      AND p.status = 'active'
      AND r.slug = 'super_admin'
      AND r.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_has_permission(p_permission_code text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    INNER JOIN public.user_roles ur ON ur.user_id = p.id
    INNER JOIN public.roles r ON r.id = ur.role_id
    INNER JOIN public.role_permissions rp ON rp.role_id = r.id
    INNER JOIN public.permissions perm ON perm.id = rp.permission_id
    WHERE p.id = auth.uid()
      AND p.account_type = 'staff'
      AND p.status = 'active'
      AND r.is_active = true
      AND perm.code = p_permission_code
  );
$$;

CREATE OR REPLACE FUNCTION public.get_current_user_permissions()
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    ARRAY(
      SELECT DISTINCT perm.code
      FROM public.profiles p
      INNER JOIN public.user_roles ur ON ur.user_id = p.id
      INNER JOIN public.roles r ON r.id = ur.role_id
      INNER JOIN public.role_permissions rp ON rp.role_id = r.id
      INNER JOIN public.permissions perm ON perm.id = rp.permission_id
      WHERE p.id = auth.uid()
        AND p.account_type = 'staff'
        AND p.status = 'active'
        AND r.is_active = true
      ORDER BY perm.code
    ),
    ARRAY[]::text[]
  );
$$;

-- Permission-checked staff-directory user_roles visibility helper.
-- Returns false unconditionally for customers and staff lacking users.read/users.manage
-- so ordinary users cannot enumerate staff UUIDs.
CREATE OR REPLACE FUNCTION public.current_user_can_view_staff_user_roles(p_target_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_target_user_id IS NULL OR auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF NOT (
    public.current_user_has_permission('users.read')
    OR public.current_user_has_permission('users.manage')
  ) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_target_user_id
      AND p.account_type = 'staff'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.current_user_can_manage_staff_profile(p_target_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target_account_type text;
  v_target_is_elevated boolean;
BEGIN
  IF p_target_user_id IS NULL OR auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF NOT public.current_user_has_permission('users.manage') THEN
    RETURN false;
  END IF;

  SELECT p.account_type
    INTO v_target_account_type
    FROM public.profiles p
   WHERE p.id = p_target_user_id;

  IF v_target_account_type IS DISTINCT FROM 'staff' THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    INNER JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = p_target_user_id
      AND r.slug IN ('super_admin', 'admin')
  )
  INTO v_target_is_elevated;

  IF v_target_is_elevated AND NOT public.current_user_is_super_admin() THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

-- Internal-only role allowlist + permission-subset check for caller.
CREATE OR REPLACE FUNCTION public.internal_role_allowed_for_caller(p_role_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role_slug text;
  v_role_scope text;
  v_role_is_system boolean;
  v_caller_perms text[];
BEGIN
  IF p_role_id IS NULL OR auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  SELECT r.slug, r.scope, r.is_system
    INTO v_role_slug, v_role_scope, v_role_is_system
    FROM public.roles r
   WHERE r.id = p_role_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF public.current_user_is_super_admin() THEN
    RETURN true;
  END IF;

  IF NOT public.current_user_has_permission('users.manage') THEN
    RETURN false;
  END IF;

  IF v_role_is_system THEN
    IF v_role_slug NOT IN ('content_manager', 'operations_staff', 'agent_manager') THEN
      RETURN false;
    END IF;
  ELSE
    IF v_role_scope IS DISTINCT FROM 'staff' THEN
      RETURN false;
    END IF;
  END IF;

  v_caller_perms := public.get_current_user_permissions();

  -- Every permission attached to the target role must be a subset of caller's permissions.
  RETURN NOT EXISTS (
    SELECT 1
    FROM public.role_permissions rp
    INNER JOIN public.permissions perm ON perm.id = rp.permission_id
    WHERE rp.role_id = p_role_id
      AND NOT (perm.code = ANY(v_caller_perms))
  );
END;
$$;

-- Separate Assignment Helper: requires active/invited staff target AND active role.
CREATE OR REPLACE FUNCTION public.current_user_can_assign_user_role(
  p_target_user_id uuid,
  p_role_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target_status text;
  v_role_is_active boolean;
BEGIN
  IF p_target_user_id IS NULL OR p_role_id IS NULL OR auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF p_target_user_id = auth.uid() THEN
    RETURN false;
  END IF;

  IF NOT public.current_user_can_manage_staff_profile(p_target_user_id) THEN
    RETURN false;
  END IF;

  SELECT p.status
    INTO v_target_status
    FROM public.profiles p
   WHERE p.id = p_target_user_id
     AND p.account_type = 'staff';

  IF v_target_status NOT IN ('invited', 'active') THEN
    RETURN false;
  END IF;

  SELECT r.is_active
    INTO v_role_is_active
    FROM public.roles r
   WHERE r.id = p_role_id;

  IF v_role_is_active IS DISTINCT FROM true THEN
    RETURN false;
  END IF;

  RETURN public.internal_role_allowed_for_caller(p_role_id);
END;
$$;

-- Separate Revocation Helper: permits revoking roles from suspended/deactivated staff
-- and revoking disabled (is_active = false) roles.
CREATE OR REPLACE FUNCTION public.current_user_can_revoke_user_role(
  p_target_user_id uuid,
  p_role_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_target_user_id IS NULL OR p_role_id IS NULL OR auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF p_target_user_id = auth.uid() THEN
    RETURN false;
  END IF;

  IF NOT public.current_user_can_manage_staff_profile(p_target_user_id) THEN
    RETURN false;
  END IF;

  RETURN public.internal_role_allowed_for_caller(p_role_id);
END;
$$;

-- ============================================================================
-- 5. Auth User Lifecycle & Trusted Email Sync Triggers
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
BEGIN
  v_email := pg_catalog.lower(pg_catalog.btrim(COALESCE(NEW.email, '')));

  IF v_email = '' THEN
    RAISE EXCEPTION 'Accounts require a non-blank email address'
      USING ERRCODE = '22023';
  END IF;

  -- Ignore client-writable raw_user_meta_data; all self-signups begin as customer.
  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    account_type,
    status
  )
  VALUES (
    NEW.id,
    v_email,
    '',
    NULL,
    'customer',
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_auth_user_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
BEGIN
  IF NEW.email IS NOT DISTINCT FROM OLD.email THEN
    RETURN NEW;
  END IF;

  v_email := pg_catalog.lower(pg_catalog.btrim(COALESCE(NEW.email, '')));

  IF v_email = '' THEN
    RAISE EXCEPTION 'Auth email cannot be blank'
      USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.set_config('ngk.internal_email_sync', '1', true);
  BEGIN
    UPDATE public.profiles
       SET email = v_email
     WHERE id = NEW.id;
  EXCEPTION
    WHEN OTHERS THEN
      PERFORM pg_catalog.set_config('ngk.internal_email_sync', '0', true);
      RAISE;
  END;
  PERFORM pg_catalog.set_config('ngk.internal_email_sync', '0', true);

  RETURN NEW;
END;
$$;

-- ============================================================================
-- 6. Table Mutation Guard Triggers
-- ============================================================================

CREATE OR REPLACE FUNCTION public.guard_profile_mutations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_auth_email_matches boolean;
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
    -- Permitted ONLY from trusted postgres-owned sync_auth_user_email() trigger on auth.users.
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

  -- Enforce authenticated-session column and hierarchy rules.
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
        RAISE EXCEPTION 'Staff managers may only manage staff profiles'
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
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      IF NOT public.current_user_is_super_admin() THEN
        RAISE EXCEPTION 'Only Super Admin may create roles' USING ERRCODE = '42501';
      END IF;
      IF NEW.is_system IS DISTINCT FROM false OR NEW.scope IS DISTINCT FROM 'staff' THEN
        RAISE EXCEPTION 'Custom roles must have is_system = false and scope = staff'
          USING ERRCODE = '42501';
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
      IF auth.uid() IS NOT NULL AND (NEW.is_system IS DISTINCT FROM false OR NEW.scope IS DISTINCT FROM 'staff') THEN
        RAISE EXCEPTION 'Custom roles cannot be promoted to system roles or non-staff scope'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF auth.uid() IS NOT NULL AND NOT public.current_user_is_super_admin() THEN
      RAISE EXCEPTION 'Only Super Admin may modify roles' USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.is_system THEN
      RAISE EXCEPTION 'System roles cannot be deleted' USING ERRCODE = '42501';
    END IF;

    IF auth.uid() IS NOT NULL AND NOT public.current_user_is_super_admin() THEN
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
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Updating role_permissions rows is prohibited; use INSERT or DELETE'
      USING ERRCODE = '42501';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.current_user_is_super_admin() THEN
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
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Updating user_roles rows is prohibited; use INSERT or DELETE'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT p.account_type
      INTO v_target_account_type
      FROM public.profiles p
     WHERE p.id = NEW.user_id;

    IF v_target_account_type IS DISTINCT FROM 'staff' THEN
      RAISE EXCEPTION 'Roles may only be assigned to staff profiles'
        USING ERRCODE = '42501';
    END IF;

    SELECT r.is_active
      INTO v_role_is_active
      FROM public.roles r
     WHERE r.id = NEW.role_id;

    IF v_role_is_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Inactive roles cannot be assigned'
        USING ERRCODE = '42501';
    END IF;

    IF auth.uid() IS NOT NULL THEN
      IF NOT public.current_user_can_assign_user_role(NEW.user_id, NEW.role_id) THEN
        RAISE EXCEPTION 'Insufficient permissions to assign this role'
          USING ERRCODE = '42501';
      END IF;
      NEW.assigned_by := auth.uid();
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF auth.uid() IS NOT NULL THEN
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
-- 7. Statement-Level Last Active Super Admin Guard & TRUNCATE Protection
-- ============================================================================

CREATE OR REPLACE FUNCTION public.guard_super_admin_before_statement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.lock_super_admin_guard();

  IF public.internal_has_active_super_admin() THEN
    PERFORM pg_catalog.set_config('ngk.require_active_super_admin', '1', true);
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_super_admin_after_statement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF pg_catalog.current_setting('ngk.require_active_super_admin', true) = '1'
     AND NOT public.internal_has_active_super_admin() THEN
    RAISE EXCEPTION 'Operation would leave the system without an active Super Admin'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_protected_table_truncate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'TRUNCATE is prohibited on protected RBAC and audit tables'
    USING ERRCODE = '42501';
END;
$$;

-- ============================================================================
-- 8. Atomic AFTER Audit Triggers & Audit Immutability Trigger
-- ============================================================================

CREATE OR REPLACE FUNCTION public.audit_profile_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_changes jsonb := '{}'::jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.internal_write_audit_log(
      NULL,
      NULL,
      'profile.deleted',
      'profile',
      OLD.id::text,
      jsonb_build_object(
        'email', OLD.email,
        'account_type', OLD.account_type,
        'status', OLD.status
      )
    );
    RETURN NULL;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      v_changes := v_changes || jsonb_build_object('email', jsonb_build_object('from', OLD.email, 'to', NEW.email));
    END IF;
    IF NEW.account_type IS DISTINCT FROM OLD.account_type THEN
      v_changes := v_changes || jsonb_build_object('account_type', jsonb_build_object('from', OLD.account_type, 'to', NEW.account_type));
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      v_changes := v_changes || jsonb_build_object('status', jsonb_build_object('from', OLD.status, 'to', NEW.status));
    END IF;
    IF NEW.full_name IS DISTINCT FROM OLD.full_name THEN
      v_changes := v_changes || jsonb_build_object('full_name_changed', true);
    END IF;
    IF NEW.avatar_url IS DISTINCT FROM OLD.avatar_url THEN
      v_changes := v_changes || jsonb_build_object('avatar_url_changed', true);
    END IF;

    IF v_changes <> '{}'::jsonb THEN
      PERFORM public.internal_write_audit_log(
        NULL,
        NULL,
        'profile.updated',
        'profile',
        NEW.id::text,
        jsonb_build_object(
          'target_email', NEW.email,
          'changes', v_changes
        )
      );
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_user_role_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target_email text;
  v_role_slug text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT p.email INTO v_target_email FROM public.profiles p WHERE p.id = NEW.user_id;
    SELECT r.slug INTO v_role_slug FROM public.roles r WHERE r.id = NEW.role_id;

    PERFORM public.internal_write_audit_log(
      NULL,
      NULL,
      'user_role.assigned',
      'user_role',
      NEW.user_id::text || ':' || NEW.role_id::text,
      jsonb_build_object(
        'target_user_id', NEW.user_id,
        'target_email', v_target_email,
        'role_id', NEW.role_id,
        'role_slug', v_role_slug
      )
    );
  ELSIF TG_OP = 'DELETE' THEN
    SELECT p.email INTO v_target_email FROM public.profiles p WHERE p.id = OLD.user_id;
    SELECT r.slug INTO v_role_slug FROM public.roles r WHERE r.id = OLD.role_id;

    PERFORM public.internal_write_audit_log(
      NULL,
      NULL,
      'user_role.revoked',
      'user_role',
      OLD.user_id::text || ':' || OLD.role_id::text,
      jsonb_build_object(
        'target_user_id', OLD.user_id,
        'target_email', v_target_email,
        'role_id', OLD.role_id,
        'role_slug', v_role_slug
      )
    );
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_role_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.internal_write_audit_log(
      NULL,
      NULL,
      'role.created',
      'role',
      NEW.id::text,
      jsonb_build_object('slug', NEW.slug, 'name', NEW.name, 'scope', NEW.scope, 'is_system', NEW.is_system)
    );
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.name IS DISTINCT FROM OLD.name
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      PERFORM public.internal_write_audit_log(
        NULL,
        NULL,
        'role.updated',
        'role',
        NEW.id::text,
        jsonb_build_object(
          'slug', NEW.slug,
          'is_active_from', OLD.is_active,
          'is_active_to', NEW.is_active,
          'name_changed', (NEW.name IS DISTINCT FROM OLD.name)
        )
      );
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.internal_write_audit_log(
      NULL,
      NULL,
      'role.deleted',
      'role',
      OLD.id::text,
      jsonb_build_object('slug', OLD.slug, 'name', OLD.name)
    );
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_role_permission_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role_slug text;
  v_perm_code text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT r.slug INTO v_role_slug FROM public.roles r WHERE r.id = NEW.role_id;
    SELECT p.code INTO v_perm_code FROM public.permissions p WHERE p.id = NEW.permission_id;

    PERFORM public.internal_write_audit_log(
      NULL,
      NULL,
      'role_permission.granted',
      'role_permission',
      NEW.role_id::text || ':' || NEW.permission_id::text,
      jsonb_build_object('role_slug', v_role_slug, 'permission_code', v_perm_code)
    );
  ELSIF TG_OP = 'DELETE' THEN
    SELECT r.slug INTO v_role_slug FROM public.roles r WHERE r.id = OLD.role_id;
    SELECT p.code INTO v_perm_code FROM public.permissions p WHERE p.id = OLD.permission_id;

    PERFORM public.internal_write_audit_log(
      NULL,
      NULL,
      'role_permission.revoked',
      'role_permission',
      OLD.role_id::text || ':' || OLD.permission_id::text,
      jsonb_build_object('role_slug', v_role_slug, 'permission_code', v_perm_code)
    );
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs records are immutable and cannot be updated or deleted'
    USING ERRCODE = '42501';
END;
$$;

-- ============================================================================
-- 9. Service-Role-Only Atomic Bootstrap & Recovery RPCs
-- ============================================================================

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

CREATE OR REPLACE FUNCTION public.recover_super_admin(
  p_new_user_id uuid,
  p_new_email text,
  p_new_full_name text,
  p_revoke_user_id uuid DEFAULT NULL,
  p_revoke_status text DEFAULT 'suspended',
  p_reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_email text;
  v_new_full_name text;
  v_reason text;
  v_auth_email text;
  v_super_admin_role_id uuid;
  v_revoked_email text;
BEGIN
  IF p_new_user_id IS NULL THEN
    RAISE EXCEPTION 'p_new_user_id is required' USING ERRCODE = '22023';
  END IF;

  v_new_email := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_new_email, '')));
  v_new_full_name := pg_catalog.btrim(COALESCE(p_new_full_name, ''));
  v_reason := pg_catalog.btrim(COALESCE(p_reason, ''));

  IF v_new_email = '' THEN
    RAISE EXCEPTION 'p_new_email must be non-blank' USING ERRCODE = '22023';
  END IF;

  IF v_new_full_name = '' THEN
    RAISE EXCEPTION 'p_new_full_name must be non-blank' USING ERRCODE = '22023';
  END IF;

  IF v_reason = '' THEN
    RAISE EXCEPTION 'p_reason must be non-blank for Super Admin recovery' USING ERRCODE = '22023';
  END IF;

  IF p_revoke_status NOT IN ('suspended', 'deactivated') THEN
    RAISE EXCEPTION 'p_revoke_status must be suspended or deactivated' USING ERRCODE = '22023';
  END IF;

  IF p_revoke_user_id IS NOT NULL AND p_revoke_user_id = p_new_user_id THEN
    RAISE EXCEPTION 'Replacement and revoked Super Admin user IDs cannot be identical'
      USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.set_config('ngk.audit_actor_email', 'system:cli-recovery', true);
  PERFORM public.lock_super_admin_guard();

  SELECT r.id
    INTO v_super_admin_role_id
    FROM public.roles r
   WHERE r.slug = 'super_admin'
     AND r.is_active = true;

  IF v_super_admin_role_id IS NULL THEN
    RAISE EXCEPTION 'Active super_admin role not found' USING ERRCODE = 'P0001';
  END IF;

  SELECT pg_catalog.lower(pg_catalog.btrim(COALESCE(u.email, '')))
    INTO v_auth_email
    FROM auth.users u
   WHERE u.id = p_new_user_id;

  IF NOT FOUND OR v_auth_email IS DISTINCT FROM v_new_email THEN
    RAISE EXCEPTION 'Replacement auth.users record not found or email mismatch for %', p_new_user_id
      USING ERRCODE = 'P0001';
  END IF;

  -- Step 1: Provision and activate replacement Super Admin FIRST so invariant never hits 0.
  INSERT INTO public.profiles (id, email, full_name, account_type, status)
  VALUES (p_new_user_id, v_new_email, v_new_full_name, 'staff', 'active')
  ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        account_type = 'staff',
        status = 'active';

  INSERT INTO public.user_roles (user_id, role_id, assigned_by)
  VALUES (p_new_user_id, v_super_admin_role_id, NULL)
  ON CONFLICT (user_id, role_id) DO NOTHING;

  -- Step 2: Revoke compromised/lost Super Admin SECOND (immediate DB/RLS revocation).
  IF p_revoke_user_id IS NOT NULL THEN
    SELECT p.email
      INTO v_revoked_email
      FROM public.profiles p
     WHERE p.id = p_revoke_user_id;

    DELETE FROM public.user_roles
     WHERE user_id = p_revoke_user_id
       AND role_id = v_super_admin_role_id;

    UPDATE public.profiles
       SET status = p_revoke_status
     WHERE id = p_revoke_user_id;
  END IF;

  PERFORM public.internal_write_audit_log(
    NULL,
    'system:cli-recovery',
    'super_admin.recovered',
    'profile',
    p_new_user_id::text,
    jsonb_build_object(
      'new_email', v_new_email,
      'revoked_user_id', p_revoke_user_id,
      'revoked_email', v_revoked_email,
      'revoked_status', CASE WHEN p_revoke_user_id IS NOT NULL THEN p_revoke_status ELSE NULL END,
      'reason', v_reason
    )
  );

  RETURN jsonb_build_object(
    'status', 'recovered',
    'new_user_id', p_new_user_id,
    'new_email', v_new_email,
    'revoked_user_id', p_revoke_user_id,
    'revoked_status', CASE WHEN p_revoke_user_id IS NOT NULL THEN p_revoke_status ELSE NULL END
  );
END;
$$;

-- ============================================================================
-- 10. Trigger Attachments
-- ============================================================================

-- Updated-at timestamps
DROP TRIGGER IF EXISTS profiles_set_updated_at ON public.profiles;
CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS roles_set_updated_at ON public.roles;
CREATE TRIGGER roles_set_updated_at
  BEFORE UPDATE ON public.roles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Auth user lifecycle triggers on auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

DROP TRIGGER IF EXISTS on_auth_user_email_updated ON auth.users;
CREATE TRIGGER on_auth_user_email_updated
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_auth_user_email();

-- Row-level mutation guards
DROP TRIGGER IF EXISTS profiles_guard_mutations ON public.profiles;
CREATE TRIGGER profiles_guard_mutations
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_mutations();

DROP TRIGGER IF EXISTS roles_guard_mutations ON public.roles;
CREATE TRIGGER roles_guard_mutations
  BEFORE INSERT OR UPDATE OR DELETE ON public.roles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_role_mutations();

DROP TRIGGER IF EXISTS role_permissions_guard_mutations ON public.role_permissions;
CREATE TRIGGER role_permissions_guard_mutations
  BEFORE INSERT OR UPDATE OR DELETE ON public.role_permissions
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_role_permissions_mutations();

DROP TRIGGER IF EXISTS user_roles_guard_mutations ON public.user_roles;
CREATE TRIGGER user_roles_guard_mutations
  BEFORE INSERT OR UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_user_roles_mutations();

-- Statement-level Last Active Super Admin concurrency guards (advisory lock BEFORE row locks)
DROP TRIGGER IF EXISTS profiles_guard_super_admin_before_stmt ON public.profiles;
CREATE TRIGGER profiles_guard_super_admin_before_stmt
  BEFORE UPDATE OR DELETE ON public.profiles
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.guard_super_admin_before_statement();

DROP TRIGGER IF EXISTS profiles_guard_super_admin_after_stmt ON public.profiles;
CREATE TRIGGER profiles_guard_super_admin_after_stmt
  AFTER UPDATE OR DELETE ON public.profiles
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.guard_super_admin_after_statement();

DROP TRIGGER IF EXISTS user_roles_guard_super_admin_before_stmt ON public.user_roles;
CREATE TRIGGER user_roles_guard_super_admin_before_stmt
  BEFORE UPDATE OR DELETE ON public.user_roles
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.guard_super_admin_before_statement();

DROP TRIGGER IF EXISTS user_roles_guard_super_admin_after_stmt ON public.user_roles;
CREATE TRIGGER user_roles_guard_super_admin_after_stmt
  AFTER UPDATE OR DELETE ON public.user_roles
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.guard_super_admin_after_statement();

DROP TRIGGER IF EXISTS roles_guard_super_admin_before_stmt ON public.roles;
CREATE TRIGGER roles_guard_super_admin_before_stmt
  BEFORE UPDATE OR DELETE ON public.roles
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.guard_super_admin_before_statement();

DROP TRIGGER IF EXISTS roles_guard_super_admin_after_stmt ON public.roles;
CREATE TRIGGER roles_guard_super_admin_after_stmt
  AFTER UPDATE OR DELETE ON public.roles
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.guard_super_admin_after_statement();

-- Defense-in-depth BEFORE TRUNCATE guards on all 6 foundational tables
DROP TRIGGER IF EXISTS profiles_prevent_truncate ON public.profiles;
CREATE TRIGGER profiles_prevent_truncate
  BEFORE TRUNCATE ON public.profiles
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_protected_table_truncate();

DROP TRIGGER IF EXISTS roles_prevent_truncate ON public.roles;
CREATE TRIGGER roles_prevent_truncate
  BEFORE TRUNCATE ON public.roles
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_protected_table_truncate();

DROP TRIGGER IF EXISTS permissions_prevent_truncate ON public.permissions;
CREATE TRIGGER permissions_prevent_truncate
  BEFORE TRUNCATE ON public.permissions
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_protected_table_truncate();

DROP TRIGGER IF EXISTS role_permissions_prevent_truncate ON public.role_permissions;
CREATE TRIGGER role_permissions_prevent_truncate
  BEFORE TRUNCATE ON public.role_permissions
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_protected_table_truncate();

DROP TRIGGER IF EXISTS user_roles_prevent_truncate ON public.user_roles;
CREATE TRIGGER user_roles_prevent_truncate
  BEFORE TRUNCATE ON public.user_roles
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_protected_table_truncate();

DROP TRIGGER IF EXISTS audit_logs_prevent_truncate ON public.audit_logs;
CREATE TRIGGER audit_logs_prevent_truncate
  BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_protected_table_truncate();

-- Atomic AFTER audit triggers
DROP TRIGGER IF EXISTS profiles_audit_changes ON public.profiles;
CREATE TRIGGER profiles_audit_changes
  AFTER UPDATE OR DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_profile_changes();

DROP TRIGGER IF EXISTS user_roles_audit_changes ON public.user_roles;
CREATE TRIGGER user_roles_audit_changes
  AFTER INSERT OR DELETE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_user_role_changes();

DROP TRIGGER IF EXISTS roles_audit_changes ON public.roles;
CREATE TRIGGER roles_audit_changes
  AFTER INSERT OR UPDATE OR DELETE ON public.roles
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_role_changes();

DROP TRIGGER IF EXISTS role_permissions_audit_changes ON public.role_permissions;
CREATE TRIGGER role_permissions_audit_changes
  AFTER INSERT OR DELETE ON public.role_permissions
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_role_permission_changes();

-- Immutable audit_logs protection
DROP TRIGGER IF EXISTS audit_logs_prevent_mutation ON public.audit_logs;
CREATE TRIGGER audit_logs_prevent_mutation
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_audit_log_mutation();

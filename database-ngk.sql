-- ============================================================================
-- NGK Tours - Canonical FULL Database Schema (database-ngk.sql)
-- ============================================================================
-- PURPOSE: Complete consolidated schema (source of truth for new/empty databases).
-- THREE-FILE WORKFLOW (always update ALL THREE on DB changes):
--   1) database-ngk.sql                              = FULL schema (this file)
--   2) database-ngk-patch.sql                        = SMALL latest incremental patch only
--   3) supabase/migrations/<timestamp>_<nn>_<name>.sql = versioned patch copy (always add)
-- STEPS:
--   1. When a feature needs DB changes (add/change/remove), update THIS file.
--   2. Replace database-ngk-patch.sql with that feature's incremental SQL.
--   3. Always add the same patch under supabase/migrations/ (never skip).
--   4. For new/changed objects: use idempotent create/alter SQL.
--   5. For removed features: add guarded DROP statements so orphaned tables and
--      related objects (policies, functions, grants, seeds, storage) are deleted.
--   6. Operator applies database-ngk-patch.sql in the Supabase SQL Editor
--      (existing DB). Use this full file only to bootstrap a new empty database.
-- NOTES:
--   - Target: Supabase PostgreSQL
--   - Prefer non-destructive create/alter for additive work.
--   - Deliberate guarded drops are required when retiring a feature.
--   - Contains zero credentials, API keys, or passwords.
--   - supabase/migrations/ is required versioned history, not the primary apply path.
--   - Agents must notify in the task result whenever a schema update is required.
-- ============================================================================

-- ============================================================================
-- SECTION 1 OF 4: PROFILES AND RBAC TABLES
-- Source: supabase/migrations/20261203220001_01_init_profiles_and_rbac_tables.sql
-- ============================================================================

-- Phase 2 Migration 01: Core Identity, RBAC, and Audit Tables
-- Scope: 6 foundational tables in public schema (profiles, roles, permissions, role_permissions, user_roles, audit_logs)

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL
    CONSTRAINT profiles_email_normalized_chk
      CHECK (length(btrim(email)) > 0 AND email = lower(btrim(email))),
  full_name text NOT NULL DEFAULT '',
  avatar_url text,
  account_type text NOT NULL DEFAULT 'customer'
    CONSTRAINT profiles_account_type_chk
      CHECK (account_type IN ('staff', 'agent', 'customer')),
  status text NOT NULL DEFAULT 'active'
    CONSTRAINT profiles_status_chk
      CHECK (status IN ('invited', 'active', 'suspended', 'deactivated')),
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_lower_uidx
  ON public.profiles (lower(email));

CREATE INDEX IF NOT EXISTS profiles_account_type_status_idx
  ON public.profiles (account_type, status);

CREATE TABLE IF NOT EXISTS public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE
    CONSTRAINT roles_slug_format_chk
      CHECK (slug ~ '^[a-z][a-z0-9_]{1,62}$'),
  name text NOT NULL
    CONSTRAINT roles_name_non_blank_chk
      CHECK (length(btrim(name)) > 0),
  description text NOT NULL DEFAULT '',
  scope text NOT NULL DEFAULT 'staff'
    CONSTRAINT roles_scope_chk
      CHECK (scope IN ('staff', 'agent', 'system')),
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS roles_scope_is_active_idx
  ON public.roles (scope, is_active);

CREATE TABLE IF NOT EXISTS public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE
    CONSTRAINT permissions_code_format_chk
      CHECK (code ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  module text NOT NULL
    CONSTRAINT permissions_module_non_blank_chk
      CHECK (length(btrim(module)) > 0),
  name text NOT NULL
    CONSTRAINT permissions_name_non_blank_chk
      CHECK (length(btrim(name)) > 0),
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS permissions_module_idx
  ON public.permissions (module);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS role_permissions_permission_id_idx
  ON public.role_permissions (permission_id);

CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS user_roles_role_id_idx
  ON public.user_roles (role_id);

-- Immutable historical audit trail: intentionally NO FK on actor_user_id so
-- profile/user deletions never attempt ON DELETE SET NULL updates on audit_logs.
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid,
  actor_email text,
  action text NOT NULL
    CONSTRAINT audit_logs_action_non_blank_chk
      CHECK (length(btrim(action)) > 0),
  resource_type text NOT NULL
    CONSTRAINT audit_logs_resource_type_non_blank_chk
      CHECK (length(btrim(resource_type)) > 0),
  resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx
  ON public.audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS audit_logs_actor_created_at_idx
  ON public.audit_logs (actor_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS audit_logs_resource_idx
  ON public.audit_logs (resource_type, resource_id);

-- ============================================================================
-- SECTION 2 OF 4: RBAC FUNCTIONS AND TRIGGERS
-- Source: supabase/migrations/20261203220002_02_rbac_functions_and_triggers.sql
-- ============================================================================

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

-- ============================================================================
-- SECTION 3 OF 4: SCHEMA GRANTS, DEFAULT PRIVILEGES, AND RLS
-- Source: supabase/migrations/20261203220003_03_schema_grants_defaults_and_rls.sql
-- ============================================================================

-- Phase 2 Migration 03: Schema Privileges, Default Privileges, Table/Function Grants, and RLS
-- Strict least-privilege: zero TRUNCATE for any non-owner role; service_role has SELECT-only on
-- foundational tables and performs privileged writes strictly via SECURITY DEFINER RPCs.

-- ============================================================================
-- 1. Schema Privileges on public
-- ============================================================================

REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
REVOKE USAGE ON SCHEMA public FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- ============================================================================
-- 2. Default Privileges for Future Objects Created by Migration Owner (postgres)
-- ============================================================================

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================================
-- 3. Explicit Table & Column Privileges (All 6 Foundational Tables)
-- ============================================================================

REVOKE ALL ON TABLE
  public.profiles,
  public.roles,
  public.permissions,
  public.role_permissions,
  public.user_roles,
  public.audit_logs
FROM PUBLIC, anon, authenticated, service_role;

-- Authenticated role: least-privilege table & column grants (no email UPDATE, no audit_logs writes)
GRANT SELECT, UPDATE (full_name, avatar_url, status) ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE (name, description, is_active), DELETE ON public.roles TO authenticated;
GRANT SELECT ON public.permissions TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.role_permissions TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.user_roles TO authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;

-- Service role: read-only on foundational tables; writes execute strictly via audited RPCs
GRANT SELECT ON TABLE
  public.profiles,
  public.roles,
  public.permissions,
  public.role_permissions,
  public.user_roles,
  public.audit_logs
TO service_role;

-- ============================================================================
-- 4. Explicit Function Execute Privileges
-- ============================================================================

-- Revoke ALL from every function created in Migration 02 first
REVOKE ALL ON FUNCTION
  public.set_updated_at(),
  public.lock_super_admin_guard(),
  public.internal_has_active_super_admin(),
  public.internal_write_audit_log(uuid, text, text, text, text, jsonb),
  public.current_user_is_active_staff(),
  public.current_user_is_super_admin(),
  public.current_user_has_permission(text),
  public.get_current_user_permissions(),
  public.current_user_can_view_staff_user_roles(uuid),
  public.current_user_can_manage_staff_profile(uuid),
  public.internal_role_allowed_for_caller(uuid),
  public.current_user_can_assign_user_role(uuid, uuid),
  public.current_user_can_revoke_user_role(uuid, uuid),
  public.handle_new_auth_user(),
  public.sync_auth_user_email(),
  public.guard_profile_mutations(),
  public.guard_role_mutations(),
  public.guard_role_permissions_mutations(),
  public.guard_user_roles_mutations(),
  public.guard_super_admin_before_statement(),
  public.guard_super_admin_after_statement(),
  public.prevent_protected_table_truncate(),
  public.audit_profile_changes(),
  public.audit_user_role_changes(),
  public.audit_role_changes(),
  public.audit_role_permission_changes(),
  public.prevent_audit_log_mutation(),
  public.bootstrap_first_super_admin(uuid, text, text),
  public.recover_super_admin(uuid, text, text, uuid, text, text)
FROM PUBLIC, anon, authenticated, service_role;

-- Grant EXECUTE to authenticated on ONLY the 8 approved helper functions
GRANT EXECUTE ON FUNCTION
  public.current_user_is_active_staff(),
  public.current_user_is_super_admin(),
  public.current_user_has_permission(text),
  public.get_current_user_permissions(),
  public.current_user_can_view_staff_user_roles(uuid),
  public.current_user_can_manage_staff_profile(uuid),
  public.current_user_can_assign_user_role(uuid, uuid),
  public.current_user_can_revoke_user_role(uuid, uuid)
TO authenticated;

-- Grant EXECUTE to service_role on ONLY the 2 atomic CLI orchestration RPCs
GRANT EXECUTE ON FUNCTION
  public.bootstrap_first_super_admin(uuid, text, text),
  public.recover_super_admin(uuid, text, text, uuid, text, text)
TO service_role;

-- ============================================================================
-- 5. Enable Row Level Security & Define Policies
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- public.profiles
DROP POLICY IF EXISTS profiles_select_self ON public.profiles;
CREATE POLICY profiles_select_self
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid());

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
    AND account_type = 'staff'
  );

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid() AND status = 'active')
  WITH CHECK (id = auth.uid() AND status = 'active');

DROP POLICY IF EXISTS profiles_update_staff_manager ON public.profiles;
CREATE POLICY profiles_update_staff_manager
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (public.current_user_can_manage_staff_profile(id))
  WITH CHECK (
    account_type = 'staff'
    AND public.current_user_can_manage_staff_profile(id)
  );

-- public.roles
DROP POLICY IF EXISTS roles_select_staff ON public.roles;
CREATE POLICY roles_select_staff
  ON public.roles
  FOR SELECT
  TO authenticated
  USING (public.current_user_is_active_staff());

DROP POLICY IF EXISTS roles_insert_super_admin ON public.roles;
CREATE POLICY roles_insert_super_admin
  ON public.roles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_is_super_admin()
    AND is_system = false
    AND scope = 'staff'
  );

DROP POLICY IF EXISTS roles_update_super_admin ON public.roles;
CREATE POLICY roles_update_super_admin
  ON public.roles
  FOR UPDATE
  TO authenticated
  USING (public.current_user_is_super_admin())
  WITH CHECK (public.current_user_is_super_admin());

DROP POLICY IF EXISTS roles_delete_super_admin ON public.roles;
CREATE POLICY roles_delete_super_admin
  ON public.roles
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    AND is_system = false
  );

-- public.permissions
DROP POLICY IF EXISTS permissions_select_staff ON public.permissions;
CREATE POLICY permissions_select_staff
  ON public.permissions
  FOR SELECT
  TO authenticated
  USING (public.current_user_is_active_staff());

-- public.role_permissions
DROP POLICY IF EXISTS role_permissions_select_staff ON public.role_permissions;
CREATE POLICY role_permissions_select_staff
  ON public.role_permissions
  FOR SELECT
  TO authenticated
  USING (public.current_user_is_active_staff());

DROP POLICY IF EXISTS role_permissions_insert_super_admin ON public.role_permissions;
CREATE POLICY role_permissions_insert_super_admin
  ON public.role_permissions
  FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_is_super_admin());

DROP POLICY IF EXISTS role_permissions_delete_super_admin ON public.role_permissions;
CREATE POLICY role_permissions_delete_super_admin
  ON public.role_permissions
  FOR DELETE
  TO authenticated
  USING (public.current_user_is_super_admin());

-- public.user_roles
DROP POLICY IF EXISTS user_roles_select_self ON public.user_roles;
CREATE POLICY user_roles_select_self
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS user_roles_select_staff_directory ON public.user_roles;
CREATE POLICY user_roles_select_staff_directory
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (public.current_user_can_view_staff_user_roles(user_id));

DROP POLICY IF EXISTS user_roles_insert_manager ON public.user_roles;
CREATE POLICY user_roles_insert_manager
  ON public.user_roles
  FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_can_assign_user_role(user_id, role_id));

DROP POLICY IF EXISTS user_roles_delete_manager ON public.user_roles;
CREATE POLICY user_roles_delete_manager
  ON public.user_roles
  FOR DELETE
  TO authenticated
  USING (public.current_user_can_revoke_user_role(user_id, role_id));

-- public.audit_logs
DROP POLICY IF EXISTS audit_logs_select_auditor ON public.audit_logs;
CREATE POLICY audit_logs_select_auditor
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.current_user_has_permission('audit.read'));

-- ============================================================================
-- SECTION 4 OF 4: INITIAL ROLES, PERMISSIONS, AND ROLE-PERMISSION MAPPINGS
-- Source: supabase/migrations/20261203220004_04_seed_roles_and_permissions.sql
-- ============================================================================

-- Phase 2 Migration 04: Idempotent RBAC Seed (6 Initial Roles, 19 Initial Permissions)

INSERT INTO public.roles (slug, name, description, scope, is_system, is_active)
VALUES
  ('super_admin', 'Super Admin', 'Unrestricted system governance, RBAC, and operations access.', 'system', true, true),
  ('admin', 'Admin', 'Staff administration, CMS, TMS, B2B agents, and ERP reporting.', 'staff', true, true),
  ('content_manager', 'Content Manager', 'CMS pages, content, media, SEO, navigation, and blog management.', 'staff', true, true),
  ('operations_staff', 'Operations Staff', 'TMS catalog management for tours, packages, hotels, and transfers.', 'staff', true, true),
  ('finance_staff', 'Finance Staff', 'ERP financial reports and accounting records management.', 'staff', true, true),
  ('agent_manager', 'Agent Manager', 'B2B travel agency partner onboarding and management.', 'staff', true, true)
ON CONFLICT (slug) DO UPDATE
  SET name = EXCLUDED.name,
      description = EXCLUDED.description,
      scope = EXCLUDED.scope,
      is_system = EXCLUDED.is_system,
      is_active = EXCLUDED.is_active;

INSERT INTO public.permissions (code, module, name, description)
VALUES
  ('dashboard.view', 'dashboard', 'View Dashboard', 'Access the internal admin dashboard.'),
  ('users.read', 'users', 'Read Staff Users', 'View internal staff user directory and assigned roles.'),
  ('users.manage', 'users', 'Manage Staff Users', 'Manage eligible internal staff profiles and role assignments.'),
  ('roles.read', 'roles', 'Read Roles & Permissions', 'View roles and permission mappings.'),
  ('roles.manage', 'roles', 'Manage Roles & Permissions', 'Create, modify, and delete custom roles and manage role permissions.'),
  ('audit.read', 'audit', 'Read Audit Logs', 'Inspect immutable administrative audit trail records.'),
  ('cms.pages.manage', 'cms', 'Manage CMS Pages', 'Create and update CMS landing and static pages.'),
  ('cms.content.manage', 'cms', 'Manage CMS Content', 'Manage structured site content blocks and banners.'),
  ('cms.media.manage', 'cms', 'Manage CMS Media', 'Upload, organize, and manage media assets.'),
  ('cms.seo.manage', 'cms', 'Manage SEO Metadata', 'Configure SEO metadata, canonical URLs, and OpenGraph tags.'),
  ('cms.navigation.manage', 'cms', 'Manage Navigation', 'Manage header, footer, and category navigation menus.'),
  ('cms.blog.manage', 'cms', 'Manage Blog', 'Author, publish, and moderate travel blog articles.'),
  ('tms.tours.manage', 'tms', 'Manage Tours', 'Manage tour catalog items, schedules, and pricing.'),
  ('tms.packages.manage', 'tms', 'Manage Packages', 'Manage travel package catalog items and itineraries.'),
  ('tms.hotels.manage', 'tms', 'Manage Hotels', 'Manage NGK Hotels inventory, rooms, and policies.'),
  ('tms.transfers.manage', 'tms', 'Manage Transfers', 'Manage transfer routes, vehicles, and rates.'),
  ('agents.manage', 'agents', 'Manage B2B Agents', 'Manage B2B travel agencies and partner accounts.'),
  ('erp.reports.read', 'erp', 'Read ERP Reports', 'View financial summaries and accounting reports.'),
  ('erp.records.manage', 'erp', 'Manage ERP Records', 'Create and reconcile financial ledger and ERP records.')
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

-- Seed role_permissions mappings idempotently
WITH desired_mappings (role_slug, permission_code) AS (
  VALUES
    -- super_admin (all 19 permissions)
    ('super_admin', 'dashboard.view'),
    ('super_admin', 'users.read'),
    ('super_admin', 'users.manage'),
    ('super_admin', 'roles.read'),
    ('super_admin', 'roles.manage'),
    ('super_admin', 'audit.read'),
    ('super_admin', 'cms.pages.manage'),
    ('super_admin', 'cms.content.manage'),
    ('super_admin', 'cms.media.manage'),
    ('super_admin', 'cms.seo.manage'),
    ('super_admin', 'cms.navigation.manage'),
    ('super_admin', 'cms.blog.manage'),
    ('super_admin', 'tms.tours.manage'),
    ('super_admin', 'tms.packages.manage'),
    ('super_admin', 'tms.hotels.manage'),
    ('super_admin', 'tms.transfers.manage'),
    ('super_admin', 'agents.manage'),
    ('super_admin', 'erp.reports.read'),
    ('super_admin', 'erp.records.manage'),

    -- admin (17 permissions: excludes roles.manage and erp.records.manage)
    ('admin', 'dashboard.view'),
    ('admin', 'users.read'),
    ('admin', 'users.manage'),
    ('admin', 'roles.read'),
    ('admin', 'audit.read'),
    ('admin', 'cms.pages.manage'),
    ('admin', 'cms.content.manage'),
    ('admin', 'cms.media.manage'),
    ('admin', 'cms.seo.manage'),
    ('admin', 'cms.navigation.manage'),
    ('admin', 'cms.blog.manage'),
    ('admin', 'tms.tours.manage'),
    ('admin', 'tms.packages.manage'),
    ('admin', 'tms.hotels.manage'),
    ('admin', 'tms.transfers.manage'),
    ('admin', 'agents.manage'),
    ('admin', 'erp.reports.read'),

    -- content_manager (7 permissions)
    ('content_manager', 'dashboard.view'),
    ('content_manager', 'cms.pages.manage'),
    ('content_manager', 'cms.content.manage'),
    ('content_manager', 'cms.media.manage'),
    ('content_manager', 'cms.seo.manage'),
    ('content_manager', 'cms.navigation.manage'),
    ('content_manager', 'cms.blog.manage'),

    -- operations_staff (5 permissions)
    ('operations_staff', 'dashboard.view'),
    ('operations_staff', 'tms.tours.manage'),
    ('operations_staff', 'tms.packages.manage'),
    ('operations_staff', 'tms.hotels.manage'),
    ('operations_staff', 'tms.transfers.manage'),

    -- finance_staff (3 permissions)
    ('finance_staff', 'dashboard.view'),
    ('finance_staff', 'erp.reports.read'),
    ('finance_staff', 'erp.records.manage'),

    -- agent_manager (2 permissions)
    ('agent_manager', 'dashboard.view'),
    ('agent_manager', 'agents.manage')
)
INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
SELECT r.id, p.id, NULL
FROM desired_mappings dm
INNER JOIN public.roles r ON r.slug = dm.role_slug
INNER JOIN public.permissions p ON p.code = dm.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;


-- ============================================================================
-- SECTION: CMS BRANDING SETTINGS (Migration 09)
-- Source: supabase/migrations/20261205000003_09_cms_branding_settings.sql
-- ============================================================================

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

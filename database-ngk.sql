-- ============================================================================
-- NGK Tours - Canonical FULL Database Schema (database-ngk.sql)
-- ============================================================================
-- PURPOSE: Complete consolidated schema (source of truth for new/empty databases).
-- TWO-FILE WORKFLOW (always update BOTH on DB changes — no third copy):
--   1) database-ngk.sql       = FULL schema (this file)
--   2) database-ngk-patch.sql = SMALL latest incremental patch only (replace each time)
-- STEPS:
--   1. When a feature needs DB changes (add/change/remove), update THIS file.
--   2. Replace database-ngk-patch.sql with that feature's incremental SQL.
--   3. Do NOT create a matching file under supabase/migrations/ for new work
--      (that folder is legacy history only).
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
  mfa_enabled boolean NOT NULL DEFAULT true,
  mfa_bypass boolean NOT NULL DEFAULT false,
  company_name text NOT NULL DEFAULT ''
    CONSTRAINT profiles_company_name_len_chk
      CHECK (char_length(company_name) <= 160),
  phone_country_code text NOT NULL DEFAULT ''
    CONSTRAINT profiles_phone_country_code_chk
      CHECK (phone_country_code = '' OR phone_country_code ~ '^\+[0-9]{1,4}$'),
  phone_number text NOT NULL DEFAULT ''
    CONSTRAINT profiles_phone_number_chk
      CHECK (phone_number = '' OR phone_number ~ '^[0-9]{5,15}$'),
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotent upgrade path for existing databases
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS mfa_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS mfa_bypass boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS company_name text NOT NULL DEFAULT '';
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone_country_code text NOT NULL DEFAULT '';
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone_number text NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_lower_uidx
  ON public.profiles (lower(email));

CREATE INDEX IF NOT EXISTS profiles_account_type_status_idx
  ON public.profiles (account_type, status);

-- CMS users directory: staff/agent listing ordered by created_at DESC, id DESC
CREATE INDEX IF NOT EXISTS profiles_account_type_created_id_idx
  ON public.profiles (account_type, created_at DESC, id DESC)
  WHERE account_type IN ('staff', 'agent');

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
  portal text NOT NULL DEFAULT 'cms'
    CONSTRAINT roles_portal_chk
      CHECK (portal IN ('cms', 'tms')),
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS roles_scope_is_active_idx
  ON public.roles (scope, is_active);

CREATE INDEX IF NOT EXISTS roles_portal_is_active_idx
  ON public.roles (portal, is_active);

CREATE TABLE IF NOT EXISTS public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE
    CONSTRAINT permissions_code_format_chk
      CHECK (code ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  module text NOT NULL
    CONSTRAINT permissions_module_non_blank_chk
      CHECK (length(btrim(module)) > 0),
  portal text NOT NULL DEFAULT 'cms'
    CONSTRAINT permissions_portal_chk
      CHECK (portal IN ('cms', 'tms')),
  name text NOT NULL
    CONSTRAINT permissions_name_non_blank_chk
      CHECK (length(btrim(name)) > 0),
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS permissions_module_idx
  ON public.permissions (module);

CREATE INDEX IF NOT EXISTS permissions_portal_module_idx
  ON public.permissions (portal, module);

-- Idempotent upgrade path when tables already exist from an older schema dump.
ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS portal text NOT NULL DEFAULT 'cms';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'roles_portal_chk'
  ) THEN
    ALTER TABLE public.roles
      ADD CONSTRAINT roles_portal_chk CHECK (portal IN ('cms', 'tms'));
  END IF;
END
$$;

ALTER TABLE public.permissions
  ADD COLUMN IF NOT EXISTS portal text NOT NULL DEFAULT 'cms';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'permissions_portal_chk'
  ) THEN
    ALTER TABLE public.permissions
      ADD CONSTRAINT permissions_portal_chk CHECK (portal IN ('cms', 'tms'));
  END IF;
END
$$;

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
         'users.delete',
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
  -- Trusted CLI/bootstrap path: allow system-scoped Super Admin assignment triggers.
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
-- anon needs SCHEMA USAGE so PostgREST can read public-read tables (e.g. cms_branding_settings).
-- Table-level GRANTs / RLS still decide which rows/tables are visible.
REVOKE USAGE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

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

INSERT INTO public.roles (slug, name, description, scope, portal, is_system, is_active)
VALUES
  ('super_admin', 'Super Admin', 'Unrestricted system governance, RBAC, and operations access.', 'system', 'cms', true, true),
  ('admin', 'Admin', 'Staff administration, CMS, TMS, B2B agents, and ERP reporting.', 'staff', 'cms', true, true),
  ('content_manager', 'Content Manager', 'CMS pages, content, media, SEO, navigation, and blog management.', 'staff', 'cms', true, true),
  ('operations_staff', 'Operations Staff', 'TMS catalog management for tours, packages, hotels, and transfers.', 'staff', 'tms', true, true),
  ('finance_staff', 'Finance Staff', 'ERP financial reports and accounting records management.', 'staff', 'tms', true, true),
  ('agent_manager', 'Agent Manager', 'B2B travel agency partner onboarding and management.', 'staff', 'tms', true, true)
ON CONFLICT (slug) DO UPDATE
  SET name = EXCLUDED.name,
      description = EXCLUDED.description,
      scope = EXCLUDED.scope,
      portal = EXCLUDED.portal,
      is_system = EXCLUDED.is_system,
      is_active = EXCLUDED.is_active;

INSERT INTO public.permissions (code, module, portal, name, description)
VALUES
  ('dashboard.view', 'dashboard', 'cms', 'View Dashboard', 'Access the internal admin dashboard.'),
  ('users.read', 'users', 'cms', 'Read Staff Users', 'View internal staff user directory and assigned roles.'),
  ('users.manage', 'users', 'cms', 'Manage Staff Users', 'Manage eligible internal staff profiles and role assignments.'),
  ('users.delete', 'users', 'cms', 'Delete Portal Users', 'Permanently delete CMS/TMS staff and B2B agent accounts. Soft-delete may replace this later.'),
  ('roles.read', 'roles', 'cms', 'Read Roles & Permissions', 'View roles and permission mappings.'),
  ('roles.manage', 'roles', 'cms', 'Manage Roles & Permissions', 'Create, modify, and delete custom roles and manage role permissions.'),
  ('audit.read', 'audit', 'cms', 'Read Audit Logs', 'Inspect immutable administrative audit trail records.'),
  ('cms.pages.manage', 'cms', 'cms', 'Manage CMS Pages', 'Create and update CMS landing and static pages.'),
  ('cms.content.manage', 'cms', 'cms', 'Manage CMS Content', 'Manage structured site content blocks and banners.'),
  ('cms.media.manage', 'cms', 'cms', 'Manage CMS Media', 'Upload, organize, and manage media assets.'),
  ('cms.destinations.manage', 'cms', 'cms', 'Manage Destinations', 'Create, update, and delete CMS destination reference records used by media and catalog filters.'),
  ('cms.smtp.manage', 'cms', 'cms', 'Manage SMTP / Email', 'Configure Resend and Postmark credentials, default provider, and travel email category routing.'),
  ('cms.upstash.manage', 'cms', 'cms', 'Manage Upstash Redis', 'View Upstash Redis environment status and run connection tests for distributed rate limiting.'),
  ('cms.seo.manage', 'cms', 'cms', 'Manage SEO Metadata', 'Configure SEO metadata, canonical URLs, and OpenGraph tags.'),
  ('cms.navigation.manage', 'cms', 'cms', 'Manage Navigation', 'Manage header, footer, and category navigation menus.'),
  ('cms.blog.manage', 'cms', 'cms', 'Manage Blog', 'Author, publish, and moderate travel blog articles.'),
  ('tms.tours.manage', 'tms', 'tms', 'Manage Tours', 'Manage tour catalog items, schedules, and pricing.'),
  ('tms.packages.manage', 'tms', 'tms', 'Manage Packages', 'Manage travel package catalog items and itineraries.'),
  ('tms.hotels.manage', 'tms', 'tms', 'Manage Hotels', 'Manage NGK Hotels inventory, rooms, and policies.'),
  ('tms.transfers.manage', 'tms', 'tms', 'Manage Transfers', 'Manage transfer routes, vehicles, and rates.'),
  ('agents.manage', 'agents', 'tms', 'Manage B2B Agents', 'Manage B2B travel agencies and partner accounts.'),
  ('erp.reports.read', 'erp', 'tms', 'Read ERP Reports', 'View financial summaries and accounting reports.'),
  ('erp.records.manage', 'erp', 'tms', 'Manage ERP Records', 'Create and reconcile financial ledger and ERP records.')
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      portal = EXCLUDED.portal,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

-- Seed role_permissions mappings idempotently
WITH desired_mappings (role_slug, permission_code) AS (
  VALUES
    -- super_admin (all 19 permissions)
    ('super_admin', 'dashboard.view'),
    ('super_admin', 'users.read'),
    ('super_admin', 'users.manage'),
    ('super_admin', 'users.delete'),
    ('super_admin', 'roles.read'),
    ('super_admin', 'roles.manage'),
    ('super_admin', 'audit.read'),
    ('super_admin', 'cms.pages.manage'),
    ('super_admin', 'cms.content.manage'),
    ('super_admin', 'cms.media.manage'),
    ('super_admin', 'cms.destinations.manage'),
    ('super_admin', 'cms.smtp.manage'),
    ('super_admin', 'cms.upstash.manage'),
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

    -- admin (excludes roles.manage, erp.records.manage, and cms.destinations.manage)
    ('admin', 'dashboard.view'),
    ('admin', 'users.read'),
    ('admin', 'users.manage'),
    ('admin', 'roles.read'),
    ('admin', 'audit.read'),
    ('admin', 'cms.pages.manage'),
    ('admin', 'cms.content.manage'),
    ('admin', 'cms.media.manage'),
    ('admin', 'cms.smtp.manage'),
    ('admin', 'cms.upstash.manage'),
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
-- SECTION: 05_DUAL_PORTAL_RBAC_CMS_TMS
-- Source: supabase/migrations/20261204000001_05_dual_portal_rbac_cms_tms.sql
-- ============================================================================

-- Phase 3 Migration 05: Dual-Portal RBAC (CMS vs. TMS)
-- Adds explicit `portal` ('cms' | 'tms') separation to roles and permissions,
-- seeds dedicated TMS office staff roles (tms_admin, tms_accounts, tms_reservation)
-- and B2B agent role (b2b_agent) with granular TMS permissions, and adds a
-- SECURITY DEFINER helper `current_user_has_cms_access()`.

-- 1. Add portal column to roles and permissions
ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS portal text NOT NULL DEFAULT 'cms';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'roles_portal_chk'
  ) THEN
    ALTER TABLE public.roles
      ADD CONSTRAINT roles_portal_chk CHECK (portal IN ('cms', 'tms'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS roles_portal_is_active_idx
  ON public.roles (portal, is_active);

ALTER TABLE public.permissions
  ADD COLUMN IF NOT EXISTS portal text NOT NULL DEFAULT 'cms';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'permissions_portal_chk'
  ) THEN
    ALTER TABLE public.permissions
      ADD CONSTRAINT permissions_portal_chk CHECK (portal IN ('cms', 'tms'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS permissions_portal_module_idx
  ON public.permissions (portal, module);

-- 2. Tag existing roles with their portal ('cms' vs 'tms')
UPDATE public.roles
SET portal = 'cms'
WHERE slug IN ('super_admin', 'admin', 'content_manager');

UPDATE public.roles
SET portal = 'tms'
WHERE slug IN ('operations_staff', 'finance_staff', 'agent_manager');

-- 3. Tag existing permissions with their portal ('cms' vs 'tms')
UPDATE public.permissions
SET portal = 'cms'
WHERE code IN (
  'dashboard.view',
  'users.read',
  'users.manage',
  'users.delete',
  'roles.read',
  'roles.manage',
  'audit.read',
  'cms.pages.manage',
  'cms.content.manage',
  'cms.media.manage',
  'cms.seo.manage',
  'cms.navigation.manage',
  'cms.blog.manage'
);

UPDATE public.permissions
SET portal = 'tms'
WHERE code IN (
  'tms.tours.manage',
  'tms.packages.manage',
  'tms.hotels.manage',
  'tms.transfers.manage',
  'agents.manage',
  'erp.reports.read',
  'erp.records.manage'
);

-- 4. Seed dedicated TMS roles (Office Staff + B2B Agents) idempotently
INSERT INTO public.roles (slug, name, description, scope, portal, is_system, is_active)
VALUES
  ('tms_admin', 'TMS Admin', 'Full TMS office administration across reservations, inventory, accounts, and B2B agents.', 'staff', 'tms', true, true),
  ('tms_accounts', 'TMS Accounts', 'Office accounts and finance staff managing invoices, payments, and ERP reports.', 'staff', 'tms', true, true),
  ('tms_reservation', 'TMS Reservation', 'Office reservation team managing customer and agency bookings, tours, hotels, and transfers.', 'staff', 'tms', true, true),
  ('b2b_agent', 'B2B Agent', 'External B2B travel agency user with access to agent portal, net rates, and own bookings.', 'agent', 'tms', true, true)
ON CONFLICT (slug) DO UPDATE
  SET name = EXCLUDED.name,
      description = EXCLUDED.description,
      scope = EXCLUDED.scope,
      portal = EXCLUDED.portal,
      is_system = EXCLUDED.is_system,
      is_active = EXCLUDED.is_active;

-- 5. Seed granular TMS permissions idempotently
INSERT INTO public.permissions (code, module, portal, name, description)
VALUES
  ('tms.dashboard.view', 'tms', 'tms', 'View TMS Dashboard', 'Access the TMS portal workspace and overview.'),
  ('tms.bookings.read', 'tms', 'tms', 'View TMS Bookings', 'View customer and B2B agency reservations.'),
  ('tms.bookings.manage', 'tms', 'tms', 'Manage TMS Bookings', 'Create, update, confirm, and cancel reservations.'),
  ('tms.accounts.read', 'accounts', 'tms', 'View Accounts & Invoices', 'View invoices, receipts, and agency statements.'),
  ('tms.accounts.manage', 'accounts', 'tms', 'Manage Accounts & Payments', 'Record payments, adjust credit limits, and reconcile accounts.'),
  ('tms.agent.portal', 'agents', 'tms', 'Access B2B Agent Portal', 'Log into the B2B Agent portal to view net rates and manage own bookings.')
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      portal = EXCLUDED.portal,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

-- 6. Seed role_permissions mappings for new TMS roles & super_admin idempotently
WITH desired_mappings (role_slug, permission_code) AS (
  VALUES
    -- super_admin gets all new TMS permissions as well
    ('super_admin', 'tms.dashboard.view'),
    ('super_admin', 'tms.bookings.read'),
    ('super_admin', 'tms.bookings.manage'),
    ('super_admin', 'tms.accounts.read'),
    ('super_admin', 'tms.accounts.manage'),
    ('super_admin', 'tms.agent.portal'),

    -- tms_admin (all TMS office permissions)
    ('tms_admin', 'tms.dashboard.view'),
    ('tms_admin', 'tms.bookings.read'),
    ('tms_admin', 'tms.bookings.manage'),
    ('tms_admin', 'tms.tours.manage'),
    ('tms_admin', 'tms.packages.manage'),
    ('tms_admin', 'tms.hotels.manage'),
    ('tms_admin', 'tms.transfers.manage'),
    ('tms_admin', 'agents.manage'),
    ('tms_admin', 'tms.accounts.read'),
    ('tms_admin', 'tms.accounts.manage'),
    ('tms_admin', 'erp.reports.read'),
    ('tms_admin', 'erp.records.manage'),

    -- tms_accounts (accounts & finance permissions)
    ('tms_accounts', 'tms.dashboard.view'),
    ('tms_accounts', 'tms.bookings.read'),
    ('tms_accounts', 'tms.accounts.read'),
    ('tms_accounts', 'tms.accounts.manage'),
    ('tms_accounts', 'erp.reports.read'),
    ('tms_accounts', 'erp.records.manage'),

    -- tms_reservation (reservations & catalog operations)
    ('tms_reservation', 'tms.dashboard.view'),
    ('tms_reservation', 'tms.bookings.read'),
    ('tms_reservation', 'tms.bookings.manage'),
    ('tms_reservation', 'tms.tours.manage'),
    ('tms_reservation', 'tms.packages.manage'),
    ('tms_reservation', 'tms.hotels.manage'),
    ('tms_reservation', 'tms.transfers.manage'),

    -- b2b_agent (B2B agent portal permissions only)
    ('b2b_agent', 'tms.dashboard.view'),
    ('b2b_agent', 'tms.agent.portal'),
    ('b2b_agent', 'tms.bookings.read'),
    ('b2b_agent', 'tms.accounts.read')
)
INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
SELECT r.id, p.id, NULL
FROM desired_mappings dm
INNER JOIN public.roles r ON r.slug = dm.role_slug
INNER JOIN public.permissions p ON p.code = dm.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 7. Non-recursive SECURITY DEFINER helper for CMS portal access
CREATE OR REPLACE FUNCTION public.current_user_has_cms_access()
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
      AND r.is_active = true
      AND (r.slug = 'super_admin' OR r.portal = 'cms')
  )
  AND public.current_user_has_permission('dashboard.view');
$$;

REVOKE ALL ON FUNCTION public.current_user_has_cms_access() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_has_cms_access() TO authenticated;

-- ============================================================================
-- SECTION: 06_CMS_RBAC_TRANSACTIONAL_RPCS
-- Source: supabase/migrations/20261204000002_06_cms_rbac_transactional_rpcs.sql
-- ============================================================================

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
         'users.delete',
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
    IF v_role_scope IS DISTINCT FROM p_account_type
       AND NOT (v_role_scope = 'system' AND p_account_type = 'staff') THEN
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

  -- Insert newly added roles
  INSERT INTO public.user_roles (user_id, role_id, assigned_by)
  SELECT p_user_id, rid, v_actor_id
  FROM unnest(v_desired_ids) AS rid
  ON CONFLICT (user_id, role_id) DO NOTHING;

  -- Remove unselected roles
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

CREATE OR REPLACE FUNCTION public.admin_delete_portal_user(
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_target public.profiles%ROWTYPE;
  v_target_is_super_admin boolean := false;
  v_active_super_admin_count integer := 0;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_has_cms_access()
    AND public.current_user_has_permission('users.delete')
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to delete portal users' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'User id is required' USING ERRCODE = '22023';
  END IF;

  IF p_user_id = v_actor_id THEN
    RAISE EXCEPTION 'You cannot delete your own account' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
    INTO v_target
    FROM public.profiles p
   WHERE p.id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target portal user not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.account_type NOT IN ('staff', 'agent') THEN
    RAISE EXCEPTION 'Only CMS/TMS staff or B2B agent accounts can be deleted' USING ERRCODE = 'P0001';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    INNER JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = p_user_id
      AND r.slug = 'super_admin'
  ) INTO v_target_is_super_admin;

  IF v_target_is_super_admin THEN
    SELECT COUNT(*)::integer
      INTO v_active_super_admin_count
      FROM public.user_roles ur
      INNER JOIN public.roles r ON r.id = ur.role_id
      INNER JOIN public.profiles p ON p.id = ur.user_id
     WHERE r.slug = 'super_admin'
       AND p.status = 'active'
       AND p.account_type = 'staff';

    IF v_active_super_admin_count <= 1 THEN
      RAISE EXCEPTION 'Cannot delete the last active Super Admin'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.users.delete',
    'profiles',
    p_user_id::text,
    pg_catalog.jsonb_build_object(
      'email', v_target.email,
      'full_name', v_target.full_name,
      'account_type', v_target.account_type,
      'status', v_target.status,
      'was_super_admin', v_target_is_super_admin,
      'mode', 'permanent'
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'user_id', p_user_id,
    'email', v_target.email,
    'account_type', v_target.account_type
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

-- Compatibility overload for callers that omit MFA args (defaults: MFA on, no bypass).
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

-- ============================================================================
-- 4. Least-Privilege Function Execute Grants
-- ============================================================================

-- Phase 2 performance: paginated CMS/TMS users directory (authorized readers).
CREATE OR REPLACE FUNCTION public.admin_list_portal_users(
  p_portal text DEFAULT 'cms',
  p_tms_subfilter text DEFAULT 'all',
  p_status text DEFAULT 'all',
  p_search text DEFAULT NULL,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_portal text := lower(COALESCE(NULLIF(pg_catalog.btrim(p_portal), ''), 'cms'));
  v_tms_sub text := lower(COALESCE(NULLIF(pg_catalog.btrim(p_tms_subfilter), ''), 'all'));
  v_status text := lower(COALESCE(NULLIF(pg_catalog.btrim(p_status), ''), 'all'));
  v_search text := NULLIF(pg_catalog.btrim(COALESCE(p_search, '')), '');
  v_page integer := GREATEST(1, COALESCE(p_page, 1));
  v_page_size integer := LEAST(100, GREATEST(1, COALESCE(p_page_size, 25)));
  v_offset integer;
  v_total bigint := 0;
  v_total_pages integer := 0;
  v_cms_count bigint := 0;
  v_tms_office_count bigint := 0;
  v_tms_agent_count bigint := 0;
  v_users jsonb := '[]'::jsonb;
  v_like text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('users.read')
    OR public.current_user_has_permission('users.manage')
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to list portal users'
      USING ERRCODE = '42501';
  END IF;

  IF v_portal NOT IN ('cms', 'tms') THEN
    RAISE EXCEPTION 'invalid_portal' USING ERRCODE = '22023';
  END IF;

  IF v_tms_sub NOT IN ('all', 'office_staff', 'b2b_agent') THEN
    RAISE EXCEPTION 'invalid_tms_subfilter' USING ERRCODE = '22023';
  END IF;

  IF v_status NOT IN ('all', 'active', 'invited', 'suspended', 'deactivated') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;

  IF v_search IS NOT NULL THEN
    v_search := pg_catalog.left(v_search, 120);
    v_like := '%' || pg_catalog.replace(
      pg_catalog.replace(pg_catalog.replace(v_search, '\', ''), '%', ''),
      '_',
      ''
    ) || '%';
  END IF;

  v_offset := (v_page - 1) * v_page_size;

  SELECT
    COALESCE(pg_catalog.count(*) FILTER (
      WHERE p.account_type = 'staff'
        AND (
          EXISTS (
            SELECT 1
            FROM public.user_roles ur
            INNER JOIN public.roles r ON r.id = ur.role_id
            WHERE ur.user_id = p.id AND r.portal = 'cms'
          )
          OR NOT EXISTS (
            SELECT 1
            FROM public.user_roles ur
            INNER JOIN public.roles r ON r.id = ur.role_id
            WHERE ur.user_id = p.id AND r.portal = 'tms'
          )
        )
    ), 0),
    COALESCE(pg_catalog.count(*) FILTER (
      WHERE p.account_type = 'staff'
        AND EXISTS (
          SELECT 1
          FROM public.user_roles ur
          INNER JOIN public.roles r ON r.id = ur.role_id
          WHERE ur.user_id = p.id AND r.portal = 'tms'
        )
    ), 0),
    COALESCE(pg_catalog.count(*) FILTER (
      WHERE p.account_type = 'agent'
    ), 0)
  INTO v_cms_count, v_tms_office_count, v_tms_agent_count
  FROM public.profiles p
  WHERE p.account_type IN ('staff', 'agent');

  WITH matched AS (
    SELECT p.id
    FROM public.profiles p
    WHERE p.account_type IN ('staff', 'agent')
      AND (
        CASE
          WHEN v_portal = 'cms' THEN
            p.account_type = 'staff'
            AND (
              EXISTS (
                SELECT 1
                FROM public.user_roles ur
                INNER JOIN public.roles r ON r.id = ur.role_id
                WHERE ur.user_id = p.id AND r.portal = 'cms'
              )
              OR NOT EXISTS (
                SELECT 1
                FROM public.user_roles ur
                INNER JOIN public.roles r ON r.id = ur.role_id
                WHERE ur.user_id = p.id AND r.portal = 'tms'
              )
            )
          ELSE
            p.account_type = 'agent'
            OR EXISTS (
              SELECT 1
              FROM public.user_roles ur
              INNER JOIN public.roles r ON r.id = ur.role_id
              WHERE ur.user_id = p.id AND r.portal = 'tms'
            )
        END
      )
      AND (
        v_portal <> 'tms'
        OR v_tms_sub = 'all'
        OR (v_tms_sub = 'office_staff' AND p.account_type = 'staff')
        OR (v_tms_sub = 'b2b_agent' AND p.account_type = 'agent')
      )
      AND (v_status = 'all' OR p.status = v_status)
      AND (
        v_like IS NULL
        OR p.full_name ILIKE v_like
        OR p.email ILIKE v_like
        OR EXISTS (
          SELECT 1
          FROM public.user_roles ur
          INNER JOIN public.roles r ON r.id = ur.role_id
          WHERE ur.user_id = p.id
            AND r.name ILIKE v_like
        )
      )
  )
  SELECT COALESCE(pg_catalog.count(*), 0)
  INTO v_total
  FROM matched;

  v_total_pages := CASE
    WHEN v_total = 0 THEN 0
    ELSE pg_catalog.ceil(v_total::numeric / v_page_size::numeric)::integer
  END;

  WITH matched AS (
    SELECT
      p.id,
      p.email,
      p.full_name,
      p.account_type,
      p.status,
      p.mfa_enabled,
      p.mfa_bypass,
      p.last_login_at,
      p.created_at
    FROM public.profiles p
    WHERE p.account_type IN ('staff', 'agent')
      AND (
        CASE
          WHEN v_portal = 'cms' THEN
            p.account_type = 'staff'
            AND (
              EXISTS (
                SELECT 1
                FROM public.user_roles ur
                INNER JOIN public.roles r ON r.id = ur.role_id
                WHERE ur.user_id = p.id AND r.portal = 'cms'
              )
              OR NOT EXISTS (
                SELECT 1
                FROM public.user_roles ur
                INNER JOIN public.roles r ON r.id = ur.role_id
                WHERE ur.user_id = p.id AND r.portal = 'tms'
              )
            )
          ELSE
            p.account_type = 'agent'
            OR EXISTS (
              SELECT 1
              FROM public.user_roles ur
              INNER JOIN public.roles r ON r.id = ur.role_id
              WHERE ur.user_id = p.id AND r.portal = 'tms'
            )
        END
      )
      AND (
        v_portal <> 'tms'
        OR v_tms_sub = 'all'
        OR (v_tms_sub = 'office_staff' AND p.account_type = 'staff')
        OR (v_tms_sub = 'b2b_agent' AND p.account_type = 'agent')
      )
      AND (v_status = 'all' OR p.status = v_status)
      AND (
        v_like IS NULL
        OR p.full_name ILIKE v_like
        OR p.email ILIKE v_like
        OR EXISTS (
          SELECT 1
          FROM public.user_roles ur
          INNER JOIN public.roles r ON r.id = ur.role_id
          WHERE ur.user_id = p.id
            AND r.name ILIKE v_like
        )
      )
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT v_page_size
    OFFSET v_offset
  )
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', m.id,
        'email', m.email,
        'full_name', m.full_name,
        'account_type', m.account_type,
        'status', m.status,
        'mfa_enabled', m.mfa_enabled,
        'mfa_bypass', m.mfa_bypass,
        'last_login_at', m.last_login_at,
        'created_at', m.created_at,
        'roles', COALESCE((
          SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'id', r.id,
              'slug', r.slug,
              'name', r.name,
              'portal', r.portal,
              'scope', r.scope
            )
            ORDER BY r.name
          )
          FROM public.user_roles ur
          INNER JOIN public.roles r ON r.id = ur.role_id
          WHERE ur.user_id = m.id
        ), '[]'::jsonb)
      )
      ORDER BY m.created_at DESC, m.id DESC
    ),
    '[]'::jsonb
  )
  INTO v_users
  FROM matched m;

  RETURN pg_catalog.jsonb_build_object(
    'users', COALESCE(v_users, '[]'::jsonb),
    'total', v_total,
    'page', v_page,
    'page_size', v_page_size,
    'total_pages', v_total_pages,
    'summary', pg_catalog.jsonb_build_object(
      'cms_count', v_cms_count,
      'tms_office_count', v_tms_office_count,
      'tms_agent_count', v_tms_agent_count,
      'tms_count', v_tms_office_count + v_tms_agent_count
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.admin_provision_portal_user(uuid, text, text, text, uuid[]),
  public.admin_update_portal_user(uuid, text, text, uuid[]),
  public.admin_update_portal_user(uuid, text, text, uuid[], boolean, boolean),
  public.admin_delete_portal_user(uuid),
  public.admin_create_portal_role(text, text, text, text, text, uuid[]),
  public.admin_replace_role_permissions(uuid, uuid[]),
  public.admin_list_portal_users(text, text, text, text, integer, integer)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
  public.admin_provision_portal_user(uuid, text, text, text, uuid[]),
  public.admin_update_portal_user(uuid, text, text, uuid[]),
  public.admin_update_portal_user(uuid, text, text, uuid[], boolean, boolean),
  public.admin_delete_portal_user(uuid),
  public.admin_create_portal_role(text, text, text, text, text, uuid[]),
  public.admin_replace_role_permissions(uuid, uuid[]),
  public.admin_list_portal_users(text, text, text, text, integer, integer)
TO authenticated;

-- ============================================================================
-- SECTION: 07_STOREFRONT_TMS_AUTH_CONTEXT
-- Source: supabase/migrations/20261205000001_07_storefront_tms_auth_context.sql
-- ============================================================================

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

-- ============================================================================
-- SECTION: 13_CMS_AUTH_CONTEXT
-- Latest incremental operator patch: database-ngk-patch.sql
-- ============================================================================

-- Single-roundtrip CMS auth gate used by /cmsadmin/dashboard layout + pages.
CREATE OR REPLACE FUNCTION public.get_cms_auth_context()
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
  v_has_cms_access boolean;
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

  IF v_profile.account_type IS DISTINCT FROM 'staff' THEN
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

  IF NOT ('dashboard.view' = ANY (COALESCE(v_permissions, ARRAY[]::text[]))) THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    INNER JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = v_profile.id
      AND r.is_active = true
      AND (r.slug = 'super_admin' OR r.portal = 'cms')
  )
  INTO v_has_cms_access;

  IF NOT v_has_cms_access THEN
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

REVOKE ALL ON FUNCTION public.get_cms_auth_context() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_cms_auth_context() TO authenticated;

-- ============================================================================
-- SECTION: 08_SELF_REGISTER_B2B_AGENT
-- Source: supabase/migrations/20261205000002_08_self_register_b2b_agent.sql
-- ============================================================================

-- Phase 3 Migration 08: Public B2B Agent self-registration RPC
-- Used by storefront /login Register form via the server-only admin client
-- after email OTP verification. Creates an invited agent profile (pending
-- admin activation) and assigns the system `b2b_agent` role.

DROP FUNCTION IF EXISTS public.self_register_b2b_agent(uuid, text);
DROP FUNCTION IF EXISTS public.self_register_b2b_agent(uuid, text, text, text, text);

CREATE OR REPLACE FUNCTION public.self_register_b2b_agent(
  p_user_id uuid,
  p_full_name text,
  p_company_name text,
  p_phone_country_code text,
  p_phone_number text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_name text;
  v_company text;
  v_phone_cc text;
  v_phone text;
  v_role_id uuid;
BEGIN
  v_clean_name := pg_catalog.btrim(COALESCE(p_full_name, ''));
  v_company := pg_catalog.btrim(COALESCE(p_company_name, ''));
  v_phone_cc := pg_catalog.btrim(COALESCE(p_phone_country_code, ''));
  v_phone := pg_catalog.regexp_replace(COALESCE(p_phone_number, ''), '[^0-9]', '', 'g');

  IF pg_catalog.char_length(v_clean_name) < 2 OR pg_catalog.char_length(v_clean_name) > 120 THEN
    RAISE EXCEPTION 'Full name must be between 2 and 120 characters' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.char_length(v_company) < 2 OR pg_catalog.char_length(v_company) > 160 THEN
    RAISE EXCEPTION 'Company name must be between 2 and 160 characters' USING ERRCODE = '22023';
  END IF;

  IF v_phone_cc !~ '^\+[0-9]{1,4}$' THEN
    RAISE EXCEPTION 'Invalid phone country code' USING ERRCODE = '22023';
  END IF;

  IF v_phone !~ '^[0-9]{5,15}$' THEN
    RAISE EXCEPTION 'Invalid phone number' USING ERRCODE = '22023';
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

  -- Trusted admin RPC flag so profile guard allows account_type change.
  PERFORM pg_catalog.set_config('ngk.internal_admin_rpc', '1', true);

  UPDATE public.profiles
     SET full_name = v_clean_name,
         company_name = v_company,
         phone_country_code = v_phone_cc,
         phone_number = v_phone,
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
    pg_catalog.jsonb_build_object(
      'account_type', 'agent',
      'status', 'invited',
      'role_slug', 'b2b_agent',
      'company_name', v_company,
      'phone_country_code', v_phone_cc,
      'phone_number', v_phone
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'user_id', p_user_id,
    'account_type', 'agent',
    'status', 'invited',
    'role_slug', 'b2b_agent',
    'company_name', v_company,
    'mfa_enabled', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.self_register_b2b_agent(uuid, text, text, text, text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.self_register_b2b_agent(uuid, text, text, text, text)
TO service_role;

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
  logo_header_overlay_path text NOT NULL DEFAULT '/brand/logo-inverted.svg'
    CONSTRAINT cms_branding_settings_logo_header_overlay_chk
      CHECK (char_length(btrim(logo_header_overlay_path)) BETWEEN 1 AND 500),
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
  logo_header_overlay_size text NOT NULL DEFAULT 'md'
    CONSTRAINT cms_branding_settings_logo_header_overlay_size_chk
      CHECK (logo_header_overlay_size IN ('sm', 'md', 'lg', 'free')),
  logo_header_overlay_free_height_px integer NULL
    CONSTRAINT cms_branding_settings_logo_header_overlay_free_height_chk
      CHECK (
        logo_header_overlay_free_height_px IS NULL
        OR logo_header_overlay_free_height_px BETWEEN 16 AND 120
      ),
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

-- Idempotent columns for databases created before this revision.
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_header_overlay_path text NOT NULL DEFAULT '/brand/logo-inverted.svg';
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_header_size text NOT NULL DEFAULT 'md';
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_header_free_height_px integer NULL;
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_header_overlay_size text NOT NULL DEFAULT 'md';
ALTER TABLE public.cms_branding_settings
  ADD COLUMN IF NOT EXISTS logo_header_overlay_free_height_px integer NULL;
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
GRANT SELECT, UPDATE ON public.cms_branding_settings TO service_role;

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

-- Drop prior RPC signatures (17-arg legacy, 25-arg sizes, 26-arg overlay, 28-arg overlay sizes).
DROP FUNCTION IF EXISTS public.admin_update_cms_branding(
  text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text
);
DROP FUNCTION IF EXISTS public.admin_update_cms_branding(
  text, text, text, text, text, text, text, text, text, integer, text, integer, text, integer, text, integer, text, text, text, text, text, text, text, text, text
);
DROP FUNCTION IF EXISTS public.admin_update_cms_branding(
  text, text, text, text, text, text, text, text, text, text, integer, text, integer, text, integer, text, integer, text, text, text, text, text, text, text, text, text
);
DROP FUNCTION IF EXISTS public.admin_update_cms_branding(
  text, text, text, text, text, text, text, text, text, text, integer, text, integer, text, integer, text, integer, text, integer, text, text, text, text, text, text, text, text, text
);

CREATE OR REPLACE FUNCTION public.admin_update_cms_branding(
  p_brand_name text,
  p_brand_tagline text,
  p_brand_domain text,
  p_logo_header_path text,
  p_logo_header_overlay_path text,
  p_logo_footer_path text,
  p_logo_cms_path text,
  p_logo_mark_path text,
  p_favicon_path text,
  p_logo_header_size text,
  p_logo_header_free_height_px integer,
  p_logo_header_overlay_size text,
  p_logo_header_overlay_free_height_px integer,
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
         logo_header_overlay_path = btrim(p_logo_header_overlay_path),
         logo_footer_path = btrim(p_logo_footer_path),
         logo_cms_path = btrim(p_logo_cms_path),
         logo_mark_path = btrim(p_logo_mark_path),
         favicon_path = btrim(p_favicon_path),
         logo_header_size = lower(btrim(p_logo_header_size)),
         logo_header_free_height_px = p_logo_header_free_height_px,
         logo_header_overlay_size = lower(btrim(p_logo_header_overlay_size)),
         logo_header_overlay_free_height_px = p_logo_header_overlay_free_height_px,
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
  text, text, text, text, text, text, text, text, text, text, integer, text, integer, text, integer, text, integer, text, integer, text, text, text, text, text, text, text, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_branding(
  text, text, text, text, text, text, text, text, text, text, integer, text, integer, text, integer, text, integer, text, integer, text, text, text, text, text, text, text, text, text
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
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_destinations TO service_role;

ALTER TABLE public.cms_destinations ENABLE ROW LEVEL SECURITY;

-- Dedicated destination-management permission.
-- Seeded for super_admin only — admin/content/media roles do NOT receive it
-- automatically. Super admins may grant it explicitly via CMS RBAC.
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

-- Public/storefront SELECT: active destinations only.
-- Must NOT call privileged auth helpers — anon has no EXECUTE on them, and a
-- combined OR expression can deny anonymous reads of active rows.
DROP POLICY IF EXISTS cms_destinations_select_public ON public.cms_destinations;
CREATE POLICY cms_destinations_select_public
  ON public.cms_destinations
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

-- Destination managers / super-admins: read inactive destinations as well.
DROP POLICY IF EXISTS cms_destinations_select_managers ON public.cms_destinations;
CREATE POLICY cms_destinations_select_managers
  ON public.cms_destinations
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.destinations.manage')
  );

-- Replace legacy FOR ALL write policy that incorrectly allowed cms.media.manage /
-- cms.content.manage to mutate destinations.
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
REVOKE UPDATE ON public.cms_media_storage_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.cms_media_storage_settings TO service_role;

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

-- Substring / ILIKE '%term%' search requires pg_trgm GIN (not B-tree).
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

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
CREATE INDEX IF NOT EXISTS cms_media_assets_status_kind_idx
  ON public.cms_media_assets (status, media_kind);
-- Real GIN trigram indexes for Media Library OR search
-- (original_filename / content_title / alt_text / object_key ILIKE %term%).
DROP INDEX IF EXISTS public.cms_media_assets_filename_trgm_idx;
CREATE INDEX IF NOT EXISTS cms_media_assets_filename_trgm_idx
  ON public.cms_media_assets
  USING gin (original_filename extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS cms_media_assets_content_title_trgm_idx
  ON public.cms_media_assets
  USING gin (content_title extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS cms_media_assets_object_key_trgm_idx
  ON public.cms_media_assets
  USING gin (object_key extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS cms_media_assets_alt_text_trgm_idx
  ON public.cms_media_assets
  USING gin (alt_text extensions.gin_trgm_ops);

DROP TRIGGER IF EXISTS cms_media_assets_set_updated_at ON public.cms_media_assets;
CREATE TRIGGER cms_media_assets_set_updated_at
  BEFORE UPDATE ON public.cms_media_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Same-transaction media mutation audit. Actor comes from auth.uid() only.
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

GRANT SELECT ON public.cms_media_assets TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.cms_media_assets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_media_assets TO service_role;

ALTER TABLE public.cms_media_assets ENABLE ROW LEVEL SECURITY;

-- Public/storefront SELECT: ready assets only.
-- Must NOT call privileged auth helpers — anon has no EXECUTE on them, and a
-- combined OR expression would deny anonymous reads of ready media.
DROP POLICY IF EXISTS cms_media_assets_select_ready_public ON public.cms_media_assets;
CREATE POLICY cms_media_assets_select_ready_public
  ON public.cms_media_assets
  FOR SELECT
  TO anon, authenticated
  USING (status = 'ready');

-- CMS managers/super-admins: read pending/orphaned/failed (and ready) rows.
DROP POLICY IF EXISTS cms_media_assets_select_managers ON public.cms_media_assets;
CREATE POLICY cms_media_assets_select_managers
  ON public.cms_media_assets
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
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

  IF p_max_upload_bytes IS NULL
     OR p_max_upload_bytes < 102400
     OR p_max_upload_bytes > 52428800 THEN
    RAISE EXCEPTION 'invalid_max_upload_bytes' USING ERRCODE = '22023';
  END IF;

  IF p_allowed_mime_types IS NULL
     OR pg_catalog.cardinality(p_allowed_mime_types) < 1 THEN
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
    pg_catalog.jsonb_build_object(
      'max_upload_bytes', p_max_upload_bytes,
      'allowed_mime_types', pg_catalog.to_jsonb(p_allowed_mime_types)
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', v_row.id,
    'max_upload_bytes', v_row.max_upload_bytes,
    'allowed_mime_types', pg_catalog.to_jsonb(v_row.allowed_mime_types),
    'updated_at', v_row.updated_at
  );
END;
$$;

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
  SET last_upload_at = pg_catalog.now(),
      updated_by = auth.uid()
  WHERE id = 1;
END;
$$;

-- Client-callable media audit RPC removed. cms_media_assets mutations are
-- audited by public.audit_cms_media_asset_changes() in the same transaction.
DROP FUNCTION IF EXISTS public.admin_write_cms_media_audit_log(text, text, jsonb);

REVOKE ALL ON FUNCTION public.admin_update_cms_media_storage_settings(integer, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_media_storage_settings(integer, text[]) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_record_cms_media_connection_test(uuid, text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_record_cms_media_connection_test(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.admin_touch_cms_media_last_upload() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_touch_cms_media_last_upload() TO authenticated;

-- Phase 2 performance: aggregate media stats in PostgreSQL (authorized CMS managers).
CREATE OR REPLACE FUNCTION public.admin_get_cms_media_library_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_total_records bigint := 0;
  v_total_bytes numeric := 0;
  v_image_count bigint := 0;
  v_counts_by_kind jsonb := '{}'::jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.media.manage')
    OR public.current_user_has_permission('cms.content.manage')
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to view media library statistics'
      USING ERRCODE = '42501';
  END IF;

  WITH ready AS (
    SELECT a.file_size, a.media_kind
    FROM public.cms_media_assets a
    WHERE a.status = 'ready'
  ),
  totals AS (
    SELECT
      COALESCE(pg_catalog.count(*), 0)::bigint AS total_records,
      COALESCE(pg_catalog.sum(r.file_size), 0) AS total_bytes,
      COALESCE(
        pg_catalog.count(*) FILTER (WHERE r.media_kind = 'image'),
        0
      )::bigint AS image_count
    FROM ready r
  ),
  by_kind AS (
    SELECT COALESCE(
      pg_catalog.jsonb_object_agg(k.media_kind, k.kind_count),
      '{}'::jsonb
    ) AS counts_by_kind
    FROM (
      SELECT r.media_kind, pg_catalog.count(*)::bigint AS kind_count
      FROM ready r
      GROUP BY r.media_kind
    ) k
  )
  SELECT t.total_records, t.total_bytes, t.image_count, b.counts_by_kind
  INTO v_total_records, v_total_bytes, v_image_count, v_counts_by_kind
  FROM totals t
  CROSS JOIN by_kind b;

  RETURN pg_catalog.jsonb_build_object(
    'total_records', COALESCE(v_total_records, 0),
    'total_bytes', COALESCE(v_total_bytes, 0),
    'image_count', COALESCE(v_image_count, 0),
    'counts_by_kind', COALESCE(v_counts_by_kind, '{}'::jsonb),
    'source', 'database_metadata'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_cms_media_library_stats()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_cms_media_library_stats() TO authenticated;

-- ============================================================================

-- ============================================================================
-- SECTION: CMS SMTP SETTINGS (Resend + Postmark + 7-category routing)
-- Latest incremental operator patch: database-ngk-patch.sql
-- ============================================================================

-- Phase 3: CMS SMTP / email provider settings with travel category routing.
-- Secrets are RLS-restricted to cms.smtp.manage.

-- ============================================================================
-- 1. Ensure cms.smtp.manage permission mappings exist
-- ============================================================================

INSERT INTO public.permissions (code, module, portal, name, description)
VALUES (
  'cms.smtp.manage',
  'cms',
  'cms',
  'Manage SMTP / Email',
  'Configure Resend and Postmark credentials, default provider, and travel email category routing.'
)
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      portal = EXCLUDED.portal,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

WITH desired_mappings (role_slug, permission_code) AS (
  VALUES
    ('super_admin', 'cms.smtp.manage'),
    ('admin', 'cms.smtp.manage')
)
INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
SELECT r.id, p.id, NULL
FROM desired_mappings dm
INNER JOIN public.roles r ON r.slug = dm.role_slug
INNER JOIN public.permissions p ON p.code = dm.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- ============================================================================
-- 2. Singleton SMTP settings table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cms_smtp_settings (
  id smallint PRIMARY KEY DEFAULT 1
    CONSTRAINT cms_smtp_settings_singleton_chk CHECK (id = 1),

  resend_enabled boolean NOT NULL DEFAULT false,
  resend_api_key text NOT NULL DEFAULT ''
    CONSTRAINT cms_smtp_settings_resend_api_key_chk
      CHECK (char_length(resend_api_key) <= 500),
  resend_from_email text NOT NULL DEFAULT ''
    CONSTRAINT cms_smtp_settings_resend_from_email_chk
      CHECK (char_length(resend_from_email) <= 254),
  resend_from_name text NOT NULL DEFAULT ''
    CONSTRAINT cms_smtp_settings_resend_from_name_chk
      CHECK (char_length(resend_from_name) <= 120),
  resend_reply_to text NOT NULL DEFAULT ''
    CONSTRAINT cms_smtp_settings_resend_reply_to_chk
      CHECK (char_length(resend_reply_to) <= 254),
  resend_last_test_at timestamptz,
  resend_last_test_ok boolean,
  resend_last_test_message text
    CONSTRAINT cms_smtp_settings_resend_test_msg_chk
      CHECK (resend_last_test_message IS NULL OR char_length(resend_last_test_message) <= 500),

  postmark_enabled boolean NOT NULL DEFAULT false,
  postmark_server_token text NOT NULL DEFAULT ''
    CONSTRAINT cms_smtp_settings_postmark_token_chk
      CHECK (char_length(postmark_server_token) <= 500),
  postmark_from_email text NOT NULL DEFAULT ''
    CONSTRAINT cms_smtp_settings_postmark_from_email_chk
      CHECK (char_length(postmark_from_email) <= 254),
  postmark_from_name text NOT NULL DEFAULT ''
    CONSTRAINT cms_smtp_settings_postmark_from_name_chk
      CHECK (char_length(postmark_from_name) <= 120),
  postmark_reply_to text NOT NULL DEFAULT ''
    CONSTRAINT cms_smtp_settings_postmark_reply_to_chk
      CHECK (char_length(postmark_reply_to) <= 254),
  postmark_message_stream text NOT NULL DEFAULT 'outbound'
    CONSTRAINT cms_smtp_settings_postmark_stream_chk
      CHECK (char_length(btrim(postmark_message_stream)) BETWEEN 1 AND 80),
  postmark_last_test_at timestamptz,
  postmark_last_test_ok boolean,
  postmark_last_test_message text
    CONSTRAINT cms_smtp_settings_postmark_test_msg_chk
      CHECK (postmark_last_test_message IS NULL OR char_length(postmark_last_test_message) <= 500),

  default_provider text NOT NULL DEFAULT 'resend'
    CONSTRAINT cms_smtp_settings_default_provider_chk
      CHECK (default_provider IN ('resend', 'postmark')),
  fallback_enabled boolean NOT NULL DEFAULT true,
  category_routing jsonb NOT NULL DEFAULT '{
    "otp_security":{"provider":"postmark","fromEmail":"","fromName":"","replyTo":""},
    "booking_payment":{"provider":"resend","fromEmail":"","fromName":"","replyTo":""},
    "visa_documents":{"provider":"resend","fromEmail":"","fromName":"","replyTo":""},
    "trip_concierge":{"provider":"resend","fromEmail":"","fromName":"","replyTo":""},
    "post_trip":{"provider":"resend","fromEmail":"","fromName":"","replyTo":""},
    "marketing":{"provider":"postmark","fromEmail":"","fromName":"","replyTo":""},
    "internal_ops":{"provider":"resend","fromEmail":"","fromName":"","replyTo":""}
  }'::jsonb,

  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS cms_smtp_settings_set_updated_at ON public.cms_smtp_settings;
CREATE TRIGGER cms_smtp_settings_set_updated_at
  BEFORE UPDATE ON public.cms_smtp_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.cms_smtp_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

GRANT SELECT ON public.cms_smtp_settings TO authenticated;
GRANT UPDATE ON public.cms_smtp_settings TO authenticated;
GRANT SELECT, UPDATE ON public.cms_smtp_settings TO service_role;

ALTER TABLE public.cms_smtp_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_smtp_settings_select_managers ON public.cms_smtp_settings;
CREATE POLICY cms_smtp_settings_select_managers
  ON public.cms_smtp_settings
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  );

DROP POLICY IF EXISTS cms_smtp_settings_update_managers ON public.cms_smtp_settings;
CREATE POLICY cms_smtp_settings_update_managers
  ON public.cms_smtp_settings
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  )
  WITH CHECK (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  );

-- ============================================================================
-- 3. Helper RPCs
-- ============================================================================

DROP FUNCTION IF EXISTS public.admin_update_cms_smtp_provider(text, boolean, text, text, text, text, boolean, boolean);

CREATE OR REPLACE FUNCTION public.admin_update_cms_smtp_provider(
  p_provider text,
  p_enabled boolean,
  p_api_key text,
  p_from_email text,
  p_from_name text,
  p_reply_to text,
  p_message_stream text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_smtp_settings%ROWTYPE;
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_from_email text := lower(btrim(coalesce(p_from_email, '')));
  v_from_name text := btrim(coalesce(p_from_name, ''));
  v_reply_to text := lower(btrim(coalesce(p_reply_to, '')));
  v_stream text := btrim(coalesce(NULLIF(p_message_stream, ''), 'outbound'));
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_provider NOT IN ('resend', 'postmark') THEN
    RAISE EXCEPTION 'invalid_provider' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_from_email) > 254 OR char_length(v_reply_to) > 254 THEN
    RAISE EXCEPTION 'invalid_email' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_from_name) > 120 THEN
    RAISE EXCEPTION 'invalid_from_name' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_stream) < 1 OR char_length(v_stream) > 80 THEN
    RAISE EXCEPTION 'invalid_message_stream' USING ERRCODE = '22023';
  END IF;

  IF p_api_key IS NOT NULL AND char_length(p_api_key) > 500 THEN
    RAISE EXCEPTION 'invalid_api_key' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.cms_smtp_settings WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.cms_smtp_settings (id) VALUES (1);
    SELECT * INTO v_row FROM public.cms_smtp_settings WHERE id = 1 FOR UPDATE;
  END IF;

  IF v_provider = 'resend' THEN
    UPDATE public.cms_smtp_settings
    SET resend_enabled = coalesce(p_enabled, false),
        resend_api_key = CASE WHEN p_api_key IS NULL THEN resend_api_key ELSE p_api_key END,
        resend_from_email = v_from_email,
        resend_from_name = v_from_name,
        resend_reply_to = v_reply_to,
        updated_by = auth.uid()
    WHERE id = 1
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.cms_smtp_settings
    SET postmark_enabled = coalesce(p_enabled, false),
        postmark_server_token = CASE WHEN p_api_key IS NULL THEN postmark_server_token ELSE p_api_key END,
        postmark_from_email = v_from_email,
        postmark_from_name = v_from_name,
        postmark_reply_to = v_reply_to,
        postmark_message_stream = v_stream,
        updated_by = auth.uid()
    WHERE id = 1
    RETURNING * INTO v_row;
  END IF;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_email, action, resource_type, resource_id, metadata
  )
  VALUES (
    auth.uid(),
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
    'cms.smtp.provider.update',
    'cms_smtp_settings',
    '1',
    jsonb_build_object(
      'provider', v_provider,
      'enabled', coalesce(p_enabled, false),
      'from_email', v_from_email,
      'from_name', v_from_name,
      'reply_to', v_reply_to,
      'message_stream', CASE WHEN v_provider = 'postmark' THEN v_stream ELSE NULL END,
      'api_key_updated', p_api_key IS NOT NULL
    )
  );

  RETURN jsonb_build_object(
    'provider', v_provider,
    'default_provider', v_row.default_provider,
    'updated_at', v_row.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_assign_all_cms_smtp_categories(
  p_provider text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_smtp_settings%ROWTYPE;
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_routing jsonb;
  v_key text;
  v_entry jsonb;
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_provider NOT IN ('resend', 'postmark') THEN
    RAISE EXCEPTION 'invalid_provider' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.cms_smtp_settings WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.cms_smtp_settings (id) VALUES (1);
    SELECT * INTO v_row FROM public.cms_smtp_settings WHERE id = 1 FOR UPDATE;
  END IF;

  v_routing := coalesce(v_row.category_routing, '{}'::jsonb);

  FOREACH v_key IN ARRAY ARRAY[
    'otp_security', 'booking_payment', 'visa_documents', 'trip_concierge',
    'post_trip', 'marketing', 'internal_ops'
  ]
  LOOP
    v_entry := coalesce(
      v_routing -> v_key,
      '{"provider":"resend","fromEmail":"","fromName":"","replyTo":""}'::jsonb
    );
    v_routing := jsonb_set(
      v_routing,
      ARRAY[v_key],
      jsonb_build_object(
        'provider', v_provider,
        'fromEmail', coalesce(v_entry ->> 'fromEmail', ''),
        'fromName', coalesce(v_entry ->> 'fromName', ''),
        'replyTo', coalesce(v_entry ->> 'replyTo', '')
      ),
      true
    );
  END LOOP;

  UPDATE public.cms_smtp_settings
  SET category_routing = v_routing,
      updated_by = auth.uid()
  WHERE id = 1
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_email, action, resource_type, resource_id, metadata
  )
  VALUES (
    auth.uid(),
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
    'cms.smtp.category_routing.assign_all',
    'cms_smtp_settings',
    '1',
    jsonb_build_object('provider', v_provider)
  );

  RETURN jsonb_build_object(
    'provider', v_provider,
    'category_routing', v_row.category_routing,
    'updated_at', v_row.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_cms_smtp_category_routing(
  p_routing jsonb,
  p_fallback_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_smtp_settings%ROWTYPE;
  v_required text[] := ARRAY[
    'otp_security', 'booking_payment', 'visa_documents', 'trip_concierge',
    'post_trip', 'marketing', 'internal_ops'
  ];
  v_key text;
  v_entry jsonb;
  v_provider text;
  v_from_email text;
  v_from_name text;
  v_reply_to text;
  v_normalized jsonb := '{}'::jsonb;
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_routing IS NULL OR jsonb_typeof(p_routing) <> 'object' THEN
    RAISE EXCEPTION 'invalid_routing' USING ERRCODE = '22023';
  END IF;

  FOREACH v_key IN ARRAY v_required
  LOOP
    v_entry := p_routing -> v_key;
    IF v_entry IS NULL OR jsonb_typeof(v_entry) <> 'object' THEN
      RAISE EXCEPTION 'invalid_routing_category' USING ERRCODE = '22023';
    END IF;

    v_provider := lower(btrim(coalesce(v_entry ->> 'provider', 'default')));
    IF v_provider NOT IN ('resend', 'postmark') THEN
      RAISE EXCEPTION 'invalid_routing_provider' USING ERRCODE = '22023';
    END IF;

    v_from_email := lower(btrim(coalesce(v_entry ->> 'fromEmail', '')));
    v_from_name := btrim(coalesce(v_entry ->> 'fromName', ''));
    v_reply_to := lower(btrim(coalesce(v_entry ->> 'replyTo', '')));

    IF char_length(v_from_email) > 254 OR char_length(v_reply_to) > 254 THEN
      RAISE EXCEPTION 'invalid_routing_email' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_from_name) > 120 THEN
      RAISE EXCEPTION 'invalid_routing_from_name' USING ERRCODE = '22023';
    END IF;

    v_normalized := v_normalized || jsonb_build_object(
      v_key,
      jsonb_build_object(
        'provider', v_provider,
        'fromEmail', v_from_email,
        'fromName', v_from_name,
        'replyTo', v_reply_to
      )
    );
  END LOOP;

  UPDATE public.cms_smtp_settings
  SET category_routing = v_normalized,
      fallback_enabled = coalesce(p_fallback_enabled, true),
      updated_by = auth.uid()
  WHERE id = 1
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'smtp_settings_missing' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_email, action, resource_type, resource_id, metadata
  )
  VALUES (
    auth.uid(),
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
    'cms.smtp.category_routing.update',
    'cms_smtp_settings',
    '1',
    jsonb_build_object(
      'fallback_enabled', coalesce(p_fallback_enabled, true),
      'category_routing', v_normalized
    )
  );

  RETURN jsonb_build_object(
    'fallback_enabled', v_row.fallback_enabled,
    'category_routing', v_row.category_routing,
    'updated_at', v_row.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_record_cms_smtp_connection_test(
  p_provider text,
  p_ok boolean,
  p_message text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_smtp_settings%ROWTYPE;
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_message text := left(coalesce(p_message, ''), 500);
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_provider NOT IN ('resend', 'postmark') THEN
    RAISE EXCEPTION 'invalid_provider' USING ERRCODE = '22023';
  END IF;

  IF v_provider = 'resend' THEN
    UPDATE public.cms_smtp_settings
    SET resend_last_test_at = now(),
        resend_last_test_ok = p_ok,
        resend_last_test_message = NULLIF(v_message, ''),
        updated_by = auth.uid()
    WHERE id = 1
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.cms_smtp_settings
    SET postmark_last_test_at = now(),
        postmark_last_test_ok = p_ok,
        postmark_last_test_message = NULLIF(v_message, ''),
        updated_by = auth.uid()
    WHERE id = 1
    RETURNING * INTO v_row;
  END IF;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_email, action, resource_type, resource_id, metadata
  )
  VALUES (
    auth.uid(),
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
    'cms.smtp.connection_test',
    'cms_smtp_settings',
    '1',
    jsonb_build_object('provider', v_provider, 'ok', p_ok, 'message', v_message)
  );

  RETURN jsonb_build_object(
    'provider', v_provider,
    'ok', p_ok,
    'message', v_message
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_cms_smtp_provider(text, boolean, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_smtp_provider(text, boolean, text, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_assign_all_cms_smtp_categories(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_assign_all_cms_smtp_categories(text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_cms_smtp_category_routing(jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_smtp_category_routing(jsonb, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_record_cms_smtp_connection_test(text, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_record_cms_smtp_connection_test(text, boolean, text) TO authenticated;

-- ============================================================================
-- SECTION: CMS EMAIL TEMPLATES (per SMTP category operations)
-- Latest incremental operator patch: database-ngk-patch.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cms_email_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL
    CONSTRAINT cms_email_templates_category_chk
      CHECK (category IN (
        'otp_security',
        'booking_payment',
        'visa_documents',
        'trip_concierge',
        'post_trip',
        'marketing',
        'internal_ops'
      )),
  template_key text NOT NULL
    CONSTRAINT cms_email_templates_key_chk
      CHECK (
        template_key ~ '^[a-z][a-z0-9_]{1,62}$'
        AND char_length(template_key) BETWEEN 2 AND 64
      ),
  name text NOT NULL
    CONSTRAINT cms_email_templates_name_chk
      CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  subject text NOT NULL
    CONSTRAINT cms_email_templates_subject_chk
      CHECK (char_length(btrim(subject)) BETWEEN 1 AND 300),
  html_body text NOT NULL
    CONSTRAINT cms_email_templates_html_chk
      CHECK (char_length(html_body) BETWEEN 1 AND 200000),
  text_body text NOT NULL DEFAULT ''
    CONSTRAINT cms_email_templates_text_chk
      CHECK (char_length(text_body) <= 100000),
  is_active boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cms_email_templates_category_key_uq UNIQUE (category, template_key)
);

CREATE INDEX IF NOT EXISTS cms_email_templates_category_idx
  ON public.cms_email_templates (category, is_active);

DROP TRIGGER IF EXISTS cms_email_templates_set_updated_at ON public.cms_email_templates;
CREATE TRIGGER cms_email_templates_set_updated_at
  BEFORE UPDATE ON public.cms_email_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

GRANT SELECT ON public.cms_email_templates TO authenticated;
GRANT INSERT, UPDATE ON public.cms_email_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_email_templates TO service_role;

ALTER TABLE public.cms_email_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_email_templates_select_managers ON public.cms_email_templates;
CREATE POLICY cms_email_templates_select_managers
  ON public.cms_email_templates
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  );

DROP POLICY IF EXISTS cms_email_templates_write_managers ON public.cms_email_templates;
CREATE POLICY cms_email_templates_write_managers
  ON public.cms_email_templates
  FOR ALL
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  )
  WITH CHECK (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  );

CREATE OR REPLACE FUNCTION public.admin_upsert_cms_email_template(
  p_category text,
  p_template_key text,
  p_name text,
  p_subject text,
  p_html_body text,
  p_text_body text,
  p_is_active boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_email_templates%ROWTYPE;
  v_category text := lower(btrim(coalesce(p_category, '')));
  v_key text := lower(btrim(coalesce(p_template_key, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_subject text := btrim(coalesce(p_subject, ''));
  v_html text := coalesce(p_html_body, '');
  v_text text := coalesce(p_text_body, '');
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_category NOT IN (
    'otp_security', 'booking_payment', 'visa_documents', 'trip_concierge',
    'post_trip', 'marketing', 'internal_ops'
  ) THEN
    RAISE EXCEPTION 'invalid_category' USING ERRCODE = '22023';
  END IF;

  IF v_key !~ '^[a-z][a-z0-9_]{1,62}$' THEN
    RAISE EXCEPTION 'invalid_template_key' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_name) < 2 OR char_length(v_name) > 120 THEN
    RAISE EXCEPTION 'invalid_name' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_subject) < 1 OR char_length(v_subject) > 300 THEN
    RAISE EXCEPTION 'invalid_subject' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_html) < 1 OR char_length(v_html) > 200000 THEN
    RAISE EXCEPTION 'invalid_html_body' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_text) > 100000 THEN
    RAISE EXCEPTION 'invalid_text_body' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.cms_email_templates (
    category, template_key, name, subject, html_body, text_body, is_active, updated_by
  )
  VALUES (
    v_category, v_key, v_name, v_subject, v_html, v_text, coalesce(p_is_active, true), auth.uid()
  )
  ON CONFLICT (category, template_key) DO UPDATE
    SET name = EXCLUDED.name,
        subject = EXCLUDED.subject,
        html_body = EXCLUDED.html_body,
        text_body = EXCLUDED.text_body,
        is_active = EXCLUDED.is_active,
        updated_by = auth.uid()
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_email, action, resource_type, resource_id, metadata
  )
  VALUES (
    auth.uid(),
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
    'cms.smtp.email_template.upsert',
    'cms_email_templates',
    v_row.id::text,
    jsonb_build_object(
      'category', v_category,
      'template_key', v_key,
      'name', v_name,
      'is_active', coalesce(p_is_active, true)
    )
  );

  RETURN jsonb_build_object(
    'id', v_row.id,
    'category', v_row.category,
    'template_key', v_row.template_key,
    'updated_at', v_row.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_cms_email_template(
  p_category text,
  p_template_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_category text := lower(btrim(coalesce(p_category, '')));
  v_key text := lower(btrim(coalesce(p_template_key, '')));
  v_deleted integer := 0;
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.smtp.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.cms_email_templates
  WHERE category = v_category
    AND template_key = v_key;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_email, action, resource_type, resource_id, metadata
  )
  VALUES (
    auth.uid(),
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
    'cms.smtp.email_template.reset',
    'cms_email_templates',
    v_category || ':' || v_key,
    jsonb_build_object(
      'category', v_category,
      'template_key', v_key,
      'deleted', v_deleted > 0
    )
  );

  RETURN jsonb_build_object(
    'category', v_category,
    'template_key', v_key,
    'reset', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_email_template(text, text, text, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_email_template(text, text, text, text, text, text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_reset_cms_email_template(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reset_cms_email_template(text, text) TO authenticated;

-- ============================================================================
-- B2B agent registration email template seeds
-- (also in database-ngk-patch.sql for existing DBs)
-- ============================================================================

DELETE FROM public.cms_email_templates
WHERE category = 'otp_security'
  AND template_key = 'b2b_agent_verify_email';

INSERT INTO public.cms_email_templates (
  category, template_key, name, subject, html_body, text_body, is_active
)
VALUES
(
  'otp_security',
  'b2b_agent_registration_otp',
  'B2B Agent — Registration OTP',
  'Your NGK Tours B2B registration code',
  $html$<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Your NGK Tours B2B registration code</title>
</head>
<body style="margin:0;padding:0;background:#ffffff;">
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f1f1f;max-width:560px;padding:24px;">
    <p style="margin:0 0 16px;">Hi {{agent_name}},</p>
    <p style="margin:0 0 8px;">Your NGK Tours B2B registration code is:</p>
    <p style="margin:12px 0 20px;font-size:28px;font-weight:700;font-family:Arial,Helvetica,sans-serif;color:#1f1f1f;">{{otp_code}}</p>
    <p style="margin:0;color:#4b5563;font-size:14px;">This code expires in {{expires_minutes}} minutes and can be used once. If you did not request it, you can safely ignore this email.</p>
  </div>
</body>
</html>$html$,
  $text$Hi {{agent_name}},

Your NGK Tours B2B registration code is:

{{otp_code}}

This code expires in {{expires_minutes}} minutes and can be used once.$text$,
  true
),
(
  'otp_security',
  'b2b_agent_registration_received',
  'B2B Agent — Registration Received',
  'NGK Tours received your B2B agent registration',
  $html$<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>Registration received</title></head>
<body style="margin:0;padding:0;background:#f4f7fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f7fb;padding:32px 16px;"><tr><td align="center">
  <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr><td style="background:#0b3a6e;padding:20px 28px;"><p style="margin:0;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;">NGK Tours</p><h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#ffffff;">Registration received</h1></td></tr>
    <tr><td style="padding:28px;">
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{agent_name}},</p>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Thanks for registering <strong>{{company_name}}</strong> as a B2B agent with NGK Tours. Your email is verified and your application is now waiting for NGK admin review.</p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">We will email you when your account is approved. Questions? Contact {{support_email}}.</p>
    </td></tr>
  </table></td></tr></table>
</body></html>$html$,
  $text$Hi {{agent_name}},

Thanks for registering {{company_name}}. Your email is verified and your application is waiting for NGK admin review.
Support: {{support_email}}$text$,
  true
),
(
  'otp_security',
  'b2b_agent_approved',
  'B2B Agent — Account Approved',
  'Your NGK Tours B2B agent account is approved',
  $html$<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>Account approved</title></head>
<body style="margin:0;padding:0;background:#f4f7fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f7fb;padding:32px 16px;"><tr><td align="center">
  <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr><td style="background:#0b3a6e;padding:20px 28px;"><p style="margin:0;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;">NGK Tours</p><h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#ffffff;">Account approved</h1></td></tr>
    <tr><td style="padding:28px;">
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{agent_name}},</p>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Good news — your B2B agent account (<strong>{{agent_email}}</strong>) has been approved by {{approver_name}}. You can now sign in to the agent portal.</p>
      <p style="margin:0 0 16px;"><a href="{{login_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Sign in</a></p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">Need help? Contact {{support_email}}.</p>
    </td></tr>
  </table></td></tr></table>
</body></html>$html$,
  $text$Hi {{agent_name}},

Your B2B agent account ({{agent_email}}) has been approved by {{approver_name}}.
Sign in: {{login_url}}
Support: {{support_email}}$text$,
  true
),
(
  'otp_security',
  'b2b_agent_rejected',
  'B2B Agent — Access Declined / Suspended',
  'Update on your NGK Tours B2B agent account',
  $html$<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>Account status update</title></head>
<body style="margin:0;padding:0;background:#f4f7fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f7fb;padding:32px 16px;"><tr><td align="center">
  <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr><td style="background:#0b3a6e;padding:20px 28px;"><p style="margin:0;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;">NGK Tours</p><h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#ffffff;">Account status update</h1></td></tr>
    <tr><td style="padding:28px;">
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{agent_name}},</p>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Your B2B agent account (<strong>{{agent_email}}</strong>) is now <strong>{{status_label}}</strong> and cannot sign in.</p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">If you believe this is a mistake, contact {{support_email}}.</p>
    </td></tr>
  </table></td></tr></table>
</body></html>$html$,
  $text$Hi {{agent_name}},

Your B2B agent account ({{agent_email}}) is now {{status_label}} and cannot sign in.
Contact: {{support_email}}$text$,
  true
),
(
  'internal_ops',
  'b2b_agent_registration_alert',
  'B2B Agent — New Registration Alert',
  '[Ops] New B2B agent registration · {{agent_email}}',
  $html$<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>New B2B agent registration</title></head>
<body style="margin:0;padding:0;background:#f4f7fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f7fb;padding:32px 16px;"><tr><td align="center">
  <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr><td style="background:#0b3a6e;padding:20px 28px;"><p style="margin:0;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;">NGK Tours</p><h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#ffffff;">New B2B agent registration</h1></td></tr>
    <tr><td style="padding:28px;">
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">A new B2B agent has registered and is waiting for activation.</p>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.8;"><strong>Name:</strong> {{agent_name}}<br/><strong>Company:</strong> {{company_name}}<br/><strong>Email:</strong> {{agent_email}}<br/><strong>Phone:</strong> {{phone_display}}<br/><strong>Registered:</strong> {{registered_at}}<br/><strong>Status:</strong> invited (pending approval)</p>
      <p style="margin:0;"><a href="{{users_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Review in CMS Users</a></p>
    </td></tr>
  </table></td></tr></table>
</body></html>$html$,
  $text$New B2B agent registration

Name: {{agent_name}}
Company: {{company_name}}
Email: {{agent_email}}
Phone: {{phone_display}}
Registered: {{registered_at}}
Status: invited

Review: {{users_url}}$text$,
  true
),
(
  'internal_ops',
  'b2b_agent_approved_admin',
  'B2B Agent — Approval Confirmation (Admin)',
  '[Ops] B2B agent approved · {{agent_email}}',
  $html$<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>B2B agent approved</title></head>
<body style="margin:0;padding:0;background:#f4f7fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f7fb;padding:32px 16px;"><tr><td align="center">
  <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr><td style="background:#0b3a6e;padding:20px 28px;"><p style="margin:0;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;">NGK Tours</p><h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#ffffff;">B2B agent approved</h1></td></tr>
    <tr><td style="padding:28px;">
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">The following B2B agent account is now active.</p>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.8;"><strong>Agent:</strong> {{agent_name}} ({{agent_email}})<br/><strong>Approved by:</strong> {{approver_name}} ({{approver_email}})<br/><strong>When:</strong> {{approved_at}}</p>
      <p style="margin:0;"><a href="{{users_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Open CMS Users</a></p>
    </td></tr>
  </table></td></tr></table>
</body></html>$html$,
  $text$B2B agent approved

Agent: {{agent_name}} ({{agent_email}})
Approved by: {{approver_name}} ({{approver_email}})
When: {{approved_at}}

{{users_url}}$text$,
  true
)
ON CONFLICT (category, template_key) DO UPDATE
SET name = EXCLUDED.name,
    subject = EXCLUDED.subject,
    html_body = EXCLUDED.html_body,
    text_body = EXCLUDED.text_body,
    is_active = EXCLUDED.is_active,
    updated_at = now();

-- ============================================================================
-- CMS Upstash Redis settings permission (env-managed; CMS page + connection test)
-- ============================================================================

INSERT INTO public.permissions (code, module, portal, name, description)
VALUES (
  'cms.upstash.manage',
  'cms',
  'cms',
  'Manage Upstash Redis',
  'View Upstash Redis environment status and run connection tests for distributed rate limiting.'
)
ON CONFLICT (code) DO UPDATE
SET module = EXCLUDED.module,
    portal = EXCLUDED.portal,
    name = EXCLUDED.name,
    description = EXCLUDED.description;

WITH desired_mappings (role_slug, permission_code) AS (
  VALUES
    ('super_admin', 'cms.upstash.manage'),
    ('admin', 'cms.upstash.manage')
)
INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
SELECT r.id, p.id, NULL
FROM desired_mappings dm
INNER JOIN public.roles r ON r.slug = dm.role_slug
INNER JOIN public.permissions p ON p.code = dm.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

NOTIFY pgrst, 'reload schema';

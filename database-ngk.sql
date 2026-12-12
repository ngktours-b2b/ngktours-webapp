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

  SELECT p.account_type
    INTO v_target_account_type
    FROM public.profiles p
   WHERE p.id = p_user_id;

  IF v_target_account_type IS NULL OR v_target_account_type NOT IN ('staff', 'agent') THEN
    RAISE EXCEPTION 'Target portal user not found' USING ERRCODE = '23503';
  END IF;

  -- Agents must always keep email OTP enabled and may never use MFA bypass.
  IF v_target_account_type = 'agent' THEN
    IF v_mfa_enabled IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Email OTP MFA is mandatory for agent accounts and cannot be disabled' USING ERRCODE = '42501';
    END IF;
    IF v_mfa_bypass THEN
      RAISE EXCEPTION 'MFA bypass is not permitted for agent accounts' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_mfa_bypass AND NOT v_is_super_admin THEN
    RAISE EXCEPTION 'Only Super Admin may enable MFA bypass' USING ERRCODE = '42501';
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

  IF v_mfa_bypass AND NOT EXISTS (
    SELECT 1
      FROM public.roles r
     WHERE r.id = ANY(v_desired_ids)
       AND r.is_active = true
       AND r.scope IN ('system', 'staff')
  ) THEN
    RAISE EXCEPTION 'MFA bypass requires at least one active authorized staff role' USING ERRCODE = '42501';
  END IF;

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
  FROM pg_catalog.unnest(v_desired_ids) AS rid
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

-- ============================================================================
-- CMS Pages — template catalogue, page editor storage, admin + public RPCs
-- ============================================================================

-- --------------------------------------------------------------------------
-- Template key catalogue
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cms_page_template_keys (
  key text PRIMARY KEY
);

INSERT INTO public.cms_page_template_keys (key)
VALUES
  ('hero_banner'),
  ('tour_cards'),
  ('package_cards'),
  ('destination_cards'),
  ('text_content'),
  ('promo_banner'),
  ('car_cards'),
  ('flight_cards'),
  ('stay_cards'),
  ('umrah_cards'),
  ('esim_cards'),
  ('blog_cards'),
  ('smart_reads'),
  ('mobile_apps')
ON CONFLICT (key) DO NOTHING;

GRANT SELECT ON public.cms_page_template_keys TO authenticated;
GRANT SELECT ON public.cms_page_template_keys TO service_role;

ALTER TABLE public.cms_page_template_keys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_page_template_keys_select_managers ON public.cms_page_template_keys;
CREATE POLICY cms_page_template_keys_select_managers
  ON public.cms_page_template_keys
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.pages.manage')
  );

-- --------------------------------------------------------------------------
-- CMS pages (mutations via RPC only)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cms_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL
    CONSTRAINT cms_pages_slug_chk
      CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)* AND char_length(slug) BETWEEN 2 AND 80),
  title text NOT NULL
    CONSTRAINT cms_pages_title_chk
      CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  page_kind text NOT NULL
    CONSTRAINT cms_pages_page_kind_chk
      CHECK (page_kind IN ('standard', 'dynamic_template')),
  context_type text
    CONSTRAINT cms_pages_context_type_chk
      CHECK (context_type IS NULL OR context_type IN ('destination')),
  status text NOT NULL DEFAULT 'draft'
    CONSTRAINT cms_pages_status_chk
      CHECK (status IN ('draft', 'published')),
  draft_sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  published_sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cms_pages_slug_key UNIQUE (slug),
  CONSTRAINT cms_pages_context_presence_chk CHECK (
    (
      page_kind = 'standard'
      AND context_type IS NULL
    )
    OR (
      page_kind = 'dynamic_template'
      AND context_type IS NOT NULL
    )
  )
);

CREATE INDEX IF NOT EXISTS cms_pages_status_slug_idx
  ON public.cms_pages (status, slug);

DROP TRIGGER IF EXISTS cms_pages_set_updated_at ON public.cms_pages;
CREATE TRIGGER cms_pages_set_updated_at
  BEFORE UPDATE ON public.cms_pages
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

GRANT SELECT ON public.cms_pages TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.cms_pages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_pages TO service_role;

ALTER TABLE public.cms_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_pages_select_managers ON public.cms_pages;
CREATE POLICY cms_pages_select_managers
  ON public.cms_pages
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.pages.manage')
  );

-- --------------------------------------------------------------------------
-- Section JSON validator (internal helper)
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cms_validate_page_sections(p_sections jsonb)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_elem jsonb;
  v_idx integer := 0;
  v_id text;
  v_template_key text;
BEGIN
  IF p_sections IS NULL OR jsonb_typeof(p_sections) <> 'array' THEN
    RAISE EXCEPTION 'Page sections must be a JSON array.' USING ERRCODE = 'P0001';
  END IF;

  FOR v_elem IN
    SELECT value
      FROM jsonb_array_elements(p_sections)
  LOOP
    IF jsonb_typeof(v_elem) <> 'object' THEN
      RAISE EXCEPTION 'Page section at index % must be an object.', v_idx USING ERRCODE = 'P0001';
    END IF;

    v_id := v_elem ->> 'id';
    IF v_id IS NULL OR v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Page section at index % has invalid id.', v_idx USING ERRCODE = 'P0001';
    END IF;

    v_template_key := v_elem ->> 'templateKey';
    IF v_template_key IS NULL OR NOT EXISTS (
      SELECT 1
        FROM public.cms_page_template_keys k
       WHERE k.key = v_template_key
    ) THEN
      RAISE EXCEPTION 'Page section at index % has invalid templateKey.', v_idx USING ERRCODE = 'P0001';
    END IF;

    IF jsonb_typeof(v_elem -> 'enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'Page section at index % must include boolean enabled.', v_idx USING ERRCODE = 'P0001';
    END IF;

    IF jsonb_typeof(v_elem -> 'settings') <> 'object' THEN
      RAISE EXCEPTION 'Page section at index % must include object settings.', v_idx USING ERRCODE = 'P0001';
    END IF;

    v_idx := v_idx + 1;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.cms_validate_page_sections(jsonb) FROM PUBLIC;

-- --------------------------------------------------------------------------
-- Admin + public RPCs
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_cms_pages()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.pages.manage')
  ) THEN
    RAISE EXCEPTION 'Missing CMS pages management permission.' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'slug', p.slug,
          'title', p.title,
          'page_kind', p.page_kind,
          'context_type', p.context_type,
          'status', p.status,
          'updated_at', p.updated_at,
          'published_at', p.published_at
        )
        ORDER BY p.updated_at DESC, p.slug ASC
      )
      FROM public.cms_pages p
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_cms_pages() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_cms_pages() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_cms_page_editor(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_slug text := lower(btrim(p_slug));
  v_row public.cms_pages%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.pages.manage')
  ) THEN
    RAISE EXCEPTION 'Missing CMS pages management permission.' USING ERRCODE = '42501';
  END IF;

  IF v_slug IS NULL OR char_length(v_slug) < 2 THEN
    RAISE EXCEPTION 'Invalid page slug.' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
    INTO v_row
    FROM public.cms_pages p
   WHERE p.slug = v_slug;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'slug', v_row.slug,
    'title', v_row.title,
    'page_kind', v_row.page_kind,
    'context_type', v_row.context_type,
    'status', v_row.status,
    'draft_sections', v_row.draft_sections,
    'published_sections', v_row.published_sections,
    'published_at', v_row.published_at,
    'created_at', v_row.created_at,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_cms_page_editor(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_cms_page_editor(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_create_cms_page(
  p_slug text,
  p_title text,
  p_page_kind text,
  p_context_type text,
  p_initial_sections jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_slug text := lower(btrim(p_slug));
  v_title text := btrim(p_title);
  v_page_kind text := lower(btrim(p_page_kind));
  v_context_type text := NULLIF(lower(btrim(COALESCE(p_context_type, ''))), '');
  v_sections jsonb := COALESCE(p_initial_sections, '[]'::jsonb);
  v_row public.cms_pages%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.pages.manage')
  ) THEN
    RAISE EXCEPTION 'Missing CMS pages management permission.' USING ERRCODE = '42501';
  END IF;

  IF v_slug IS NULL OR v_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)* OR char_length(v_slug) > 80 THEN
    RAISE EXCEPTION 'Invalid page slug.' USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_title) < 1 OR char_length(v_title) > 200 THEN
    RAISE EXCEPTION 'Invalid page title.' USING ERRCODE = 'P0001';
  END IF;

  IF v_page_kind NOT IN ('standard', 'dynamic_template') THEN
    RAISE EXCEPTION 'Invalid page kind.' USING ERRCODE = 'P0001';
  END IF;

  IF v_page_kind = 'standard' THEN
    v_context_type := NULL;
  ELSIF v_context_type IS NULL OR v_context_type NOT IN ('destination') THEN
    RAISE EXCEPTION 'Dynamic template pages require a valid context type.' USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.cms_validate_page_sections(v_sections);

  SELECT p.email
    INTO v_actor_email
    FROM public.profiles p
   WHERE p.id = v_actor_id;

  INSERT INTO public.cms_pages (
    slug,
    title,
    page_kind,
    context_type,
    status,
    draft_sections,
    published_sections
  )
  VALUES (
    v_slug,
    v_title,
    v_page_kind,
    v_context_type,
    'draft',
    v_sections,
    v_sections
  )
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.pages.create',
    'cms_pages',
    v_row.id::text,
    jsonb_build_object(
      'slug', v_row.slug,
      'page_kind', v_row.page_kind,
      'context_type', v_row.context_type
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'slug', v_row.slug
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_cms_page(text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_create_cms_page(text, text, text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_cms_page_draft(
  p_slug text,
  p_sections jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_slug text := lower(btrim(p_slug));
  v_row public.cms_pages%ROWTYPE;
  v_section_count integer;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.pages.manage')
  ) THEN
    RAISE EXCEPTION 'Missing CMS pages management permission.' USING ERRCODE = '42501';
  END IF;

  IF v_slug IS NULL OR char_length(v_slug) < 2 THEN
    RAISE EXCEPTION 'Invalid page slug.' USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.cms_validate_page_sections(p_sections);
  v_section_count := jsonb_array_length(p_sections);

  SELECT p.email
    INTO v_actor_email
    FROM public.profiles p
   WHERE p.id = v_actor_id;

  UPDATE public.cms_pages
     SET draft_sections = p_sections
   WHERE slug = v_slug
   RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CMS page not found.' USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.pages.draft_save',
    'cms_pages',
    v_row.id::text,
    jsonb_build_object(
      'slug', v_row.slug,
      'section_count', v_section_count
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'slug', v_row.slug,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_cms_page_draft(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_cms_page_draft(text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_publish_cms_page(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_slug text := lower(btrim(p_slug));
  v_row public.cms_pages%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.pages.manage')
  ) THEN
    RAISE EXCEPTION 'Missing CMS pages management permission.' USING ERRCODE = '42501';
  END IF;

  IF v_slug IS NULL OR char_length(v_slug) < 2 THEN
    RAISE EXCEPTION 'Invalid page slug.' USING ERRCODE = 'P0001';
  END IF;

  SELECT p.email
    INTO v_actor_email
    FROM public.profiles p
   WHERE p.id = v_actor_id;

  UPDATE public.cms_pages
     SET published_sections = draft_sections,
         status = 'published',
         published_at = now()
   WHERE slug = v_slug
   RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CMS page not found.' USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.pages.publish',
    'cms_pages',
    v_row.id::text,
    jsonb_build_object(
      'slug', v_row.slug,
      'section_count', jsonb_array_length(v_row.published_sections)
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'slug', v_row.slug,
    'published_at', v_row.published_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_publish_cms_page(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_publish_cms_page(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.public_get_published_page_layout(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_slug text := lower(btrim(p_slug));
  v_row public.cms_pages%ROWTYPE;
BEGIN
  IF v_slug IS NULL OR char_length(v_slug) < 2 THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  SELECT *
    INTO v_row
    FROM public.cms_pages p
   WHERE p.slug = v_slug
     AND p.status = 'published';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  RETURN jsonb_build_object(
    'slug', v_row.slug,
    'title', v_row.title,
    'page_kind', v_row.page_kind,
    'context_type', v_row.context_type,
    'published_sections', v_row.published_sections
  );
END;
$$;

REVOKE ALL ON FUNCTION public.public_get_published_page_layout(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_get_published_page_layout(text) TO anon, authenticated;

-- --------------------------------------------------------------------------
-- Seed pages (first insert only — preserves operator draft/published data)
-- --------------------------------------------------------------------------

INSERT INTO public.cms_pages (
  slug,
  title,
  page_kind,
  context_type,
  status,
  draft_sections,
  published_sections
)
SELECT
  'home',
  'Home',
  'standard',
  NULL,
  'published',
  $home_sections$[{"id":"00000000-0000-4000-8000-000000000001","templateKey":"hero_banner","enabled":true,"settings":{"title":"Discover the World with NGK Travel","subtitle":"Tours, packages, stays, and more — curated for travellers and agents.","ctaText":"Explore Destinations","ctaHref":"/destinations"}},{"id":"00000000-0000-4000-8000-000000000002","templateKey":"tour_cards","enabled":true,"settings":{"title":"Featured Tours","subtitle":"","limit":8,"layout":"slider","columns":3,"destinationSlug":"","sortBy":"popular","viewAllHref":"/tours/search"}},{"id":"00000000-0000-4000-8000-000000000003","templateKey":"package_cards","enabled":true,"settings":{"title":"Featured Packages","subtitle":"","limit":8,"layout":"slider","columns":3,"destinationSlug":"","sortBy":"popular","viewAllHref":"/packages/search"}},{"id":"00000000-0000-4000-8000-000000000004","templateKey":"car_cards","enabled":true,"settings":{"title":"Featured Cars / Transfers"}},{"id":"00000000-0000-4000-8000-000000000005","templateKey":"flight_cards","enabled":true,"settings":{"title":"Featured Flights"}},{"id":"00000000-0000-4000-8000-000000000006","templateKey":"stay_cards","enabled":true,"settings":{"title":"Featured Stays"}},{"id":"00000000-0000-4000-8000-000000000007","templateKey":"umrah_cards","enabled":true,"settings":{"title":"Featured Umrah Packages"}},{"id":"00000000-0000-4000-8000-000000000008","templateKey":"esim_cards","enabled":true,"settings":{"title":"eSIM"}},{"id":"00000000-0000-4000-8000-000000000009","templateKey":"blog_cards","enabled":true,"settings":{"title":"Travel Blog"}},{"id":"00000000-0000-4000-8000-00000000000a","templateKey":"smart_reads","enabled":true,"settings":{"title":"Smart Reads Before You Go"}},{"id":"00000000-0000-4000-8000-00000000000b","templateKey":"mobile_apps","enabled":true,"settings":{"title":"Get the NGK App"}}]$home_sections$::jsonb,
  $home_sections$[{"id":"00000000-0000-4000-8000-000000000001","templateKey":"hero_banner","enabled":true,"settings":{"title":"Discover the World with NGK Travel","subtitle":"Tours, packages, stays, and more — curated for travellers and agents.","ctaText":"Explore Destinations","ctaHref":"/destinations"}},{"id":"00000000-0000-4000-8000-000000000002","templateKey":"tour_cards","enabled":true,"settings":{"title":"Featured Tours","subtitle":"","limit":8,"layout":"slider","columns":3,"destinationSlug":"","sortBy":"popular","viewAllHref":"/tours/search"}},{"id":"00000000-0000-4000-8000-000000000003","templateKey":"package_cards","enabled":true,"settings":{"title":"Featured Packages","subtitle":"","limit":8,"layout":"slider","columns":3,"destinationSlug":"","sortBy":"popular","viewAllHref":"/packages/search"}},{"id":"00000000-0000-4000-8000-000000000004","templateKey":"car_cards","enabled":true,"settings":{"title":"Featured Cars / Transfers"}},{"id":"00000000-0000-4000-8000-000000000005","templateKey":"flight_cards","enabled":true,"settings":{"title":"Featured Flights"}},{"id":"00000000-0000-4000-8000-000000000006","templateKey":"stay_cards","enabled":true,"settings":{"title":"Featured Stays"}},{"id":"00000000-0000-4000-8000-000000000007","templateKey":"umrah_cards","enabled":true,"settings":{"title":"Featured Umrah Packages"}},{"id":"00000000-0000-4000-8000-000000000008","templateKey":"esim_cards","enabled":true,"settings":{"title":"eSIM"}},{"id":"00000000-0000-4000-8000-000000000009","templateKey":"blog_cards","enabled":true,"settings":{"title":"Travel Blog"}},{"id":"00000000-0000-4000-8000-00000000000a","templateKey":"smart_reads","enabled":true,"settings":{"title":"Smart Reads Before You Go"}},{"id":"00000000-0000-4000-8000-00000000000b","templateKey":"mobile_apps","enabled":true,"settings":{"title":"Get the NGK App"}}]$home_sections$::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM public.cms_pages cp WHERE cp.slug = 'home'
);

INSERT INTO public.cms_pages (
  slug,
  title,
  page_kind,
  context_type,
  status,
  draft_sections,
  published_sections
)
SELECT
  'all-destinations',
  'All Destinations',
  'standard',
  NULL,
  'published',
  $all_dest_sections$[{"id":"10000000-0000-4000-8000-000000000001","templateKey":"hero_banner","enabled":true,"settings":{"title":"Explore Destinations","subtitle":"Find places to visit with NGK Tours.","ctaText":"Browse Tours","ctaHref":"/tours"}},{"id":"10000000-0000-4000-8000-000000000002","templateKey":"destination_cards","enabled":true,"settings":{"title":"All Destinations","subtitle":"Active destinations from the CMS catalogue.","limit":24,"layout":"grid","columns":3,"destinationIds":[]}}]$all_dest_sections$::jsonb,
  $all_dest_sections$[{"id":"10000000-0000-4000-8000-000000000001","templateKey":"hero_banner","enabled":true,"settings":{"title":"Explore Destinations","subtitle":"Find places to visit with NGK Tours.","ctaText":"Browse Tours","ctaHref":"/tours"}},{"id":"10000000-0000-4000-8000-000000000002","templateKey":"destination_cards","enabled":true,"settings":{"title":"All Destinations","subtitle":"Active destinations from the CMS catalogue.","limit":24,"layout":"grid","columns":3,"destinationIds":[]}}]$all_dest_sections$::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM public.cms_pages cp WHERE cp.slug = 'all-destinations'
);

INSERT INTO public.cms_pages (
  slug,
  title,
  page_kind,
  context_type,
  status,
  draft_sections,
  published_sections
)
SELECT
  'destination-detail',
  'Destination Detail',
  'dynamic_template',
  'destination',
  'published',
  $dest_detail_sections$[{"id":"20000000-0000-4000-8000-000000000001","templateKey":"hero_banner","enabled":true,"settings":{"title":"","subtitle":"Discover tours and packages for this destination.","ctaText":"View Tours","ctaHref":"/tours/search","useDestinationNameAsTitle":true}},{"id":"20000000-0000-4000-8000-000000000002","templateKey":"tour_cards","enabled":true,"settings":{"title":"Tours","subtitle":"","limit":8,"layout":"slider","columns":3,"destinationSlug":"","usePageDestination":true,"sortBy":"popular","viewAllHref":"/tours/search"}},{"id":"20000000-0000-4000-8000-000000000003","templateKey":"package_cards","enabled":true,"settings":{"title":"Packages","subtitle":"","limit":8,"layout":"slider","columns":3,"destinationSlug":"","usePageDestination":true,"sortBy":"popular","viewAllHref":"/packages/search"}}]$dest_detail_sections$::jsonb,
  $dest_detail_sections$[{"id":"20000000-0000-4000-8000-000000000001","templateKey":"hero_banner","enabled":true,"settings":{"title":"","subtitle":"Discover tours and packages for this destination.","ctaText":"View Tours","ctaHref":"/tours/search","useDestinationNameAsTitle":true}},{"id":"20000000-0000-4000-8000-000000000002","templateKey":"tour_cards","enabled":true,"settings":{"title":"Tours","subtitle":"","limit":8,"layout":"slider","columns":3,"destinationSlug":"","usePageDestination":true,"sortBy":"popular","viewAllHref":"/tours/search"}},{"id":"20000000-0000-4000-8000-000000000003","templateKey":"package_cards","enabled":true,"settings":{"title":"Packages","subtitle":"","limit":8,"layout":"slider","columns":3,"destinationSlug":"","usePageDestination":true,"sortBy":"popular","viewAllHref":"/packages/search"}}]$dest_detail_sections$::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM public.cms_pages cp WHERE cp.slug = 'destination-detail'
);

NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- Phase CMS Locales — languages, currencies, exchange rates
--
-- Purpose:
--   1. cms_languages / cms_currencies / cms_exchange_rates catalogue tables.
--   2. Transaction-end exactly-one enabled default language + currency.
--   3. Exactly one base currency (USD) — immutable.
--   4. Admin RPCs for upsert, transactional default switch / disable-with-
--      replacement, and append-only exchange-rate inserts.
--   5. Public read RPCs for enabled catalogues + current rates (rate as text).
--   6. Permission cms.locales.manage (super_admin + admin).
--
-- Notes:
--   - Seed only USD→USD identity rate = 1. No invented AED/EUR/GBP rates.
--   - Language codes validated as BCP-47 tags (not arbitrary strings).
--   - Default invariants use DEFERRABLE constraint triggers + RPC checks.
-- ============================================================================

-- --------------------------------------------------------------------------
-- Permission catalogue + role mappings
-- --------------------------------------------------------------------------

INSERT INTO public.permissions (code, module, portal, name, description)
VALUES (
  'cms.locales.manage',
  'cms',
  'cms',
  'Manage Languages & Currencies',
  'Configure storefront languages, display currencies, defaults, and manual exchange rates.'
)
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      portal = EXCLUDED.portal,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

WITH desired_locales_manage_mappings (role_slug, permission_code) AS (
  VALUES
    ('super_admin', 'cms.locales.manage'),
    ('admin', 'cms.locales.manage')
)
INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
SELECT r.id, p.id, NULL
FROM desired_locales_manage_mappings dm
INNER JOIN public.roles r ON r.slug = dm.role_slug
INNER JOIN public.permissions p ON p.code = dm.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- --------------------------------------------------------------------------
-- Validation helpers
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_valid_bcp47_language_tag(p_code text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT
    p_code IS NOT NULL
    AND char_length(p_code) BETWEEN 2 AND 35
    AND p_code ~ '^[a-z]{2,3}(-[A-Za-z]{4})?(-([A-Za-z]{2}|[0-9]{3}))?(-([A-Za-z0-9]{5,8}|[0-9][A-Za-z0-9]{3}))*$';
$$;

REVOKE ALL ON FUNCTION public.is_valid_bcp47_language_tag(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_valid_bcp47_language_tag(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_valid_iso4217_currency_code(p_code text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT
    p_code IS NOT NULL
    AND char_length(p_code) = 3
    AND p_code ~ '^[A-Z]{3}$';
$$;

REVOKE ALL ON FUNCTION public.is_valid_iso4217_currency_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_valid_iso4217_currency_code(text) TO authenticated, service_role;

-- --------------------------------------------------------------------------
-- Tables
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cms_languages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  name text NOT NULL,
  native_name text NOT NULL,
  direction text NOT NULL DEFAULT 'ltr',
  is_enabled boolean NOT NULL DEFAULT false,
  is_default boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cms_languages_code_key UNIQUE (code),
  CONSTRAINT cms_languages_code_bcp47_chk
    CHECK (public.is_valid_bcp47_language_tag(code)),
  CONSTRAINT cms_languages_name_chk
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  CONSTRAINT cms_languages_native_name_chk
    CHECK (char_length(btrim(native_name)) BETWEEN 1 AND 80),
  CONSTRAINT cms_languages_direction_chk
    CHECK (direction IN ('ltr', 'rtl')),
  CONSTRAINT cms_languages_default_requires_enabled_chk
    CHECK (NOT is_default OR is_enabled),
  CONSTRAINT cms_languages_sort_order_chk
    CHECK (sort_order BETWEEN 0 AND 100000)
);

CREATE TABLE IF NOT EXISTS public.cms_currencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  name text NOT NULL,
  symbol text NOT NULL,
  decimal_places integer NOT NULL DEFAULT 2,
  is_enabled boolean NOT NULL DEFAULT false,
  is_default boolean NOT NULL DEFAULT false,
  is_base boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cms_currencies_code_key UNIQUE (code),
  CONSTRAINT cms_currencies_code_iso4217_chk
    CHECK (public.is_valid_iso4217_currency_code(code)),
  CONSTRAINT cms_currencies_name_chk
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  CONSTRAINT cms_currencies_symbol_chk
    CHECK (char_length(btrim(symbol)) BETWEEN 1 AND 8),
  CONSTRAINT cms_currencies_decimal_places_chk
    CHECK (decimal_places BETWEEN 0 AND 4),
  CONSTRAINT cms_currencies_default_requires_enabled_chk
    CHECK (NOT is_default OR is_enabled),
  CONSTRAINT cms_currencies_base_requires_enabled_chk
    CHECK (NOT is_base OR is_enabled),
  CONSTRAINT cms_currencies_base_must_be_usd_chk
    CHECK (NOT is_base OR code = 'USD'),
  CONSTRAINT cms_currencies_sort_order_chk
    CHECK (sort_order BETWEEN 0 AND 100000)
);

CREATE TABLE IF NOT EXISTS public.cms_exchange_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  base_currency text NOT NULL DEFAULT 'USD',
  target_currency text NOT NULL,
  rate numeric(24, 12) NOT NULL,
  source text NOT NULL DEFAULT 'manual',
  effective_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  CONSTRAINT cms_exchange_rates_base_usd_chk
    CHECK (base_currency = 'USD'),
  CONSTRAINT cms_exchange_rates_base_iso_chk
    CHECK (public.is_valid_iso4217_currency_code(base_currency)),
  CONSTRAINT cms_exchange_rates_target_iso_chk
    CHECK (public.is_valid_iso4217_currency_code(target_currency)),
  CONSTRAINT cms_exchange_rates_rate_positive_chk
    CHECK (rate > 0::numeric),
  CONSTRAINT cms_exchange_rates_source_chk
    CHECK (
      source IN ('manual', 'system', 'provider')
      AND char_length(source) BETWEEN 1 AND 40
    ),
  CONSTRAINT cms_exchange_rates_pair_effective_key
    UNIQUE (base_currency, target_currency, effective_at)
);

CREATE INDEX IF NOT EXISTS cms_languages_enabled_sort_idx
  ON public.cms_languages (is_enabled, sort_order, code);

CREATE INDEX IF NOT EXISTS cms_currencies_enabled_sort_idx
  ON public.cms_currencies (is_enabled, sort_order, code);

CREATE INDEX IF NOT EXISTS cms_exchange_rates_target_effective_idx
  ON public.cms_exchange_rates (target_currency, effective_at DESC);

DROP TRIGGER IF EXISTS cms_languages_set_updated_at ON public.cms_languages;
CREATE TRIGGER cms_languages_set_updated_at
  BEFORE UPDATE ON public.cms_languages
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS cms_currencies_set_updated_at ON public.cms_currencies;
CREATE TRIGGER cms_currencies_set_updated_at
  BEFORE UPDATE ON public.cms_currencies
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS cms_exchange_rates_set_updated_at ON public.cms_exchange_rates;
CREATE TRIGGER cms_exchange_rates_set_updated_at
  BEFORE UPDATE ON public.cms_exchange_rates
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- --------------------------------------------------------------------------
-- Grants + RLS
-- --------------------------------------------------------------------------
-- NOTE: ENABLE ROW LEVEL SECURITY must run BEFORE seed inserts when
-- deferred constraint triggers exist in the same transaction (else 55006).


GRANT SELECT ON public.cms_languages TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.cms_languages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_languages TO service_role;

GRANT SELECT ON public.cms_currencies TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.cms_currencies FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_currencies TO service_role;

GRANT SELECT ON public.cms_exchange_rates TO authenticated;
REVOKE SELECT ON public.cms_exchange_rates FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.cms_exchange_rates FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_exchange_rates TO service_role;

ALTER TABLE public.cms_languages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_currencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_exchange_rates ENABLE ROW LEVEL SECURITY;

-- Public SELECT: enabled rows only. Must NOT call privileged auth helpers —
-- anon has no EXECUTE on them, and OR expressions can deny anonymous reads.
DROP POLICY IF EXISTS cms_languages_select_public_enabled ON public.cms_languages;
CREATE POLICY cms_languages_select_public_enabled
  ON public.cms_languages
  FOR SELECT
  TO anon, authenticated
  USING (is_enabled = true);

DROP POLICY IF EXISTS cms_languages_select_managers ON public.cms_languages;
CREATE POLICY cms_languages_select_managers
  ON public.cms_languages
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.locales.manage')
  );

DROP POLICY IF EXISTS cms_currencies_select_public_enabled ON public.cms_currencies;
CREATE POLICY cms_currencies_select_public_enabled
  ON public.cms_currencies
  FOR SELECT
  TO anon, authenticated
  USING (is_enabled = true);

DROP POLICY IF EXISTS cms_currencies_select_managers ON public.cms_currencies;
CREATE POLICY cms_currencies_select_managers
  ON public.cms_currencies
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.locales.manage')
  );

-- Exchange-rate history is manager-readable via RLS; anon uses public RPC only.
DROP POLICY IF EXISTS cms_exchange_rates_select_managers ON public.cms_exchange_rates;
CREATE POLICY cms_exchange_rates_select_managers
  ON public.cms_exchange_rates
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.locales.manage')
  );

-- --------------------------------------------------------------------------
-- Transaction-end invariants (deferred constraint triggers)
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cms_languages_assert_exactly_one_enabled_default()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer;
BEGIN
  SELECT COUNT(*)::integer INTO v_count
  FROM public.cms_languages l
  WHERE l.is_default = true
    AND l.is_enabled = true;

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'cms_languages requires exactly one enabled default (found %)', v_count
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.cms_languages l
    WHERE l.is_default = true
      AND l.is_enabled = false
  ) THEN
    RAISE EXCEPTION 'cms_languages default row must remain enabled'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS cms_languages_exactly_one_default_trg ON public.cms_languages;
CREATE CONSTRAINT TRIGGER cms_languages_exactly_one_default_trg
  AFTER INSERT OR UPDATE OR DELETE ON public.cms_languages
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.cms_languages_assert_exactly_one_enabled_default();

CREATE OR REPLACE FUNCTION public.cms_currencies_assert_exactly_one_enabled_default_and_base()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_default_count integer;
  v_base_count integer;
  v_base_code text;
BEGIN
  SELECT COUNT(*)::integer INTO v_default_count
  FROM public.cms_currencies c
  WHERE c.is_default = true
    AND c.is_enabled = true;

  IF v_default_count <> 1 THEN
    RAISE EXCEPTION 'cms_currencies requires exactly one enabled default (found %)', v_default_count
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.cms_currencies c
    WHERE c.is_default = true
      AND c.is_enabled = false
  ) THEN
    RAISE EXCEPTION 'cms_currencies default row must remain enabled'
      USING ERRCODE = '23514';
  END IF;

  SELECT COUNT(*)::integer, MIN(c.code) INTO v_base_count, v_base_code
  FROM public.cms_currencies c
  WHERE c.is_base = true;

  IF v_base_count <> 1 THEN
    RAISE EXCEPTION 'cms_currencies requires exactly one base currency (found %)', v_base_count
      USING ERRCODE = '23514';
  END IF;

  IF v_base_code IS DISTINCT FROM 'USD' THEN
    RAISE EXCEPTION 'cms_currencies base currency must be USD'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.cms_currencies c
    WHERE c.is_base = true
      AND c.is_enabled = false
  ) THEN
    RAISE EXCEPTION 'cms_currencies base currency must remain enabled'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS cms_currencies_exactly_one_default_base_trg ON public.cms_currencies;
CREATE CONSTRAINT TRIGGER cms_currencies_exactly_one_default_base_trg
  AFTER INSERT OR UPDATE OR DELETE ON public.cms_currencies
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.cms_currencies_assert_exactly_one_enabled_default_and_base();

REVOKE ALL ON FUNCTION public.cms_languages_assert_exactly_one_enabled_default() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cms_currencies_assert_exactly_one_enabled_default_and_base() FROM PUBLIC;

-- --------------------------------------------------------------------------
-- Seeds (idempotent)
-- --------------------------------------------------------------------------

INSERT INTO public.cms_languages (
  code, name, native_name, direction, is_enabled, is_default, sort_order
)
VALUES
  ('en', 'English', 'English', 'ltr', true, true, 10),
  ('es', 'Spanish', 'Español', 'ltr', true, false, 20),
  ('ar', 'Arabic', 'العربية', 'rtl', true, false, 30)
ON CONFLICT (code) DO UPDATE
  SET name = EXCLUDED.name,
      native_name = EXCLUDED.native_name,
      direction = EXCLUDED.direction,
      is_enabled = EXCLUDED.is_enabled,
      sort_order = EXCLUDED.sort_order;

INSERT INTO public.cms_currencies (
  code, name, symbol, decimal_places, is_enabled, is_default, is_base, sort_order
)
VALUES
  ('USD', 'US Dollar', '$', 2, true, true, true, 10),
  ('AED', 'UAE Dirham', 'AED', 2, true, false, false, 20),
  ('EUR', 'Euro', '€', 2, false, false, false, 30),
  ('GBP', 'British Pound', '£', 2, false, false, false, 40)
ON CONFLICT (code) DO UPDATE
  SET name = EXCLUDED.name,
      symbol = EXCLUDED.symbol,
      decimal_places = EXCLUDED.decimal_places,
      sort_order = EXCLUDED.sort_order;

-- Identity rate only — do not invent non-USD rates.
INSERT INTO public.cms_exchange_rates (
  base_currency, target_currency, rate, source, effective_at
)
SELECT 'USD', 'USD', 1::numeric(24, 12), 'system', timestamptz '1970-01-01 00:00:00+00'
WHERE NOT EXISTS (
  SELECT 1
  FROM public.cms_exchange_rates r
  WHERE r.base_currency = 'USD'
    AND r.target_currency = 'USD'
);

-- Flush deferred default/base invariants before later statements.
SET CONSTRAINTS ALL IMMEDIATE;

-- --------------------------------------------------------------------------
-- Internal authz helper for locales admin RPCs
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cms_locales_require_manager()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.locales.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN v_actor_id;
END;
$$;

REVOKE ALL ON FUNCTION public.cms_locales_require_manager() FROM PUBLIC;

-- --------------------------------------------------------------------------
-- Admin RPCs — languages
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_cms_languages()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.cms_locales_require_manager();

  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', l.id,
          'code', l.code,
          'name', l.name,
          'native_name', l.native_name,
          'direction', l.direction,
          'is_enabled', l.is_enabled,
          'is_default', l.is_default,
          'sort_order', l.sort_order,
          'created_at', l.created_at,
          'updated_at', l.updated_at
        )
        ORDER BY l.sort_order, l.code
      )
      FROM public.cms_languages l
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_cms_languages() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_cms_languages() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_default_language(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_email text;
  v_code text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_code, '')));
  v_target public.cms_languages%ROWTYPE;
BEGIN
  v_actor_id := public.cms_locales_require_manager();

  IF NOT public.is_valid_bcp47_language_tag(v_code) THEN
    RAISE EXCEPTION 'invalid_language_code' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_target
  FROM public.cms_languages l
  WHERE l.code = v_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'language_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.is_enabled IS NOT TRUE THEN
    RAISE EXCEPTION 'default_language_must_be_enabled' USING ERRCODE = '22023';
  END IF;

  UPDATE public.cms_languages
  SET is_default = false
  WHERE is_default = true
    AND code IS DISTINCT FROM v_code;

  UPDATE public.cms_languages
  SET is_default = true,
      is_enabled = true
  WHERE code = v_code
  RETURNING * INTO v_target;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.locales.language.set_default',
    'cms_languages',
    v_target.id::text,
    pg_catalog.jsonb_build_object('code', v_target.code)
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', v_target.id,
    'code', v_target.code,
    'is_default', v_target.is_default,
    'is_enabled', v_target.is_enabled
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_default_language(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_default_language(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_cms_language(
  p_id uuid,
  p_code text,
  p_name text,
  p_native_name text,
  p_direction text,
  p_is_enabled boolean,
  p_sort_order integer,
  p_make_default boolean DEFAULT false,
  p_new_default_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_email text;
  v_code text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_code, '')));
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_native_name text := pg_catalog.btrim(COALESCE(p_native_name, ''));
  v_direction text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_direction, '')));
  v_new_default text := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_new_default_code, ''))), '');
  v_existing public.cms_languages%ROWTYPE;
  v_row public.cms_languages%ROWTYPE;
  v_was_default boolean := false;
  v_action text;
BEGIN
  v_actor_id := public.cms_locales_require_manager();

  IF NOT public.is_valid_bcp47_language_tag(v_code) THEN
    RAISE EXCEPTION 'invalid_language_code' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_name) < 1 OR char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'invalid_language_name' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_native_name) < 1 OR char_length(v_native_name) > 80 THEN
    RAISE EXCEPTION 'invalid_language_native_name' USING ERRCODE = '22023';
  END IF;

  IF v_direction NOT IN ('ltr', 'rtl') THEN
    RAISE EXCEPTION 'invalid_language_direction' USING ERRCODE = '22023';
  END IF;

  IF p_is_enabled IS NULL THEN
    RAISE EXCEPTION 'invalid_language_enabled' USING ERRCODE = '22023';
  END IF;

  IF p_sort_order IS NULL OR p_sort_order < 0 OR p_sort_order > 100000 THEN
    RAISE EXCEPTION 'invalid_language_sort_order' USING ERRCODE = '22023';
  END IF;

  IF p_make_default IS TRUE AND p_is_enabled IS NOT TRUE THEN
    RAISE EXCEPTION 'default_language_must_be_enabled' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.cms_languages l
    WHERE l.id = p_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'language_not_found' USING ERRCODE = 'P0002';
    END IF;

    v_was_default := v_existing.is_default;
  END IF;

  -- Disabling the current default requires a replacement in the same transaction.
  IF v_was_default AND p_is_enabled IS NOT TRUE THEN
    IF v_new_default IS NULL OR v_new_default = v_code THEN
      RAISE EXCEPTION 'replacement_default_required' USING ERRCODE = '22023';
    END IF;

    IF NOT public.is_valid_bcp47_language_tag(v_new_default) THEN
      RAISE EXCEPTION 'invalid_replacement_language_code' USING ERRCODE = '22023';
    END IF;

    UPDATE public.cms_languages
    SET is_default = true,
        is_enabled = true
    WHERE code = v_new_default
      AND id IS DISTINCT FROM p_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'replacement_language_not_found' USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.cms_languages
    SET is_default = false,
        is_enabled = false,
        name = v_name,
        native_name = v_native_name,
        direction = v_direction,
        sort_order = p_sort_order,
        code = v_code
    WHERE id = p_id
    RETURNING * INTO v_row;

    v_action := 'cms.locales.language.disable_with_replacement';
  ELSE
    IF p_id IS NULL THEN
      INSERT INTO public.cms_languages (
        code, name, native_name, direction, is_enabled, is_default, sort_order
      )
      VALUES (
        v_code, v_name, v_native_name, v_direction, p_is_enabled, false, p_sort_order
      )
      RETURNING * INTO v_row;
      v_action := 'cms.locales.language.create';
    ELSE
      UPDATE public.cms_languages
      SET code = v_code,
          name = v_name,
          native_name = v_native_name,
          direction = v_direction,
          is_enabled = p_is_enabled,
          sort_order = p_sort_order
      WHERE id = p_id
      RETURNING * INTO v_row;
      v_action := 'cms.locales.language.update';
    END IF;

    IF p_make_default IS TRUE THEN
      UPDATE public.cms_languages
      SET is_default = false
      WHERE is_default = true
        AND id IS DISTINCT FROM v_row.id;

      UPDATE public.cms_languages
      SET is_default = true,
          is_enabled = true
      WHERE id = v_row.id
      RETURNING * INTO v_row;
    END IF;
  END IF;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    v_action,
    'cms_languages',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'code', v_row.code,
      'is_enabled', v_row.is_enabled,
      'is_default', v_row.is_default,
      'new_default_code', v_new_default
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', v_row.id,
    'code', v_row.code,
    'name', v_row.name,
    'native_name', v_row.native_name,
    'direction', v_row.direction,
    'is_enabled', v_row.is_enabled,
    'is_default', v_row.is_default,
    'sort_order', v_row.sort_order,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_language(uuid, text, text, text, text, boolean, integer, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_language(uuid, text, text, text, text, boolean, integer, boolean, text) TO authenticated;

-- --------------------------------------------------------------------------
-- Admin RPCs — currencies
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_cms_currencies()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.cms_locales_require_manager();

  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', c.id,
          'code', c.code,
          'name', c.name,
          'symbol', c.symbol,
          'decimal_places', c.decimal_places,
          'is_enabled', c.is_enabled,
          'is_default', c.is_default,
          'is_base', c.is_base,
          'sort_order', c.sort_order,
          'created_at', c.created_at,
          'updated_at', c.updated_at,
          'latest_rate', (
            SELECT pg_catalog.jsonb_build_object(
              'rate', r.rate::text,
              'source', r.source,
              'effective_at', r.effective_at,
              'updated_at', r.updated_at
            )
            FROM public.cms_exchange_rates r
            WHERE r.base_currency = 'USD'
              AND r.target_currency = c.code
            ORDER BY r.effective_at DESC
            LIMIT 1
          )
        )
        ORDER BY c.sort_order, c.code
      )
      FROM public.cms_currencies c
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_cms_currencies() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_cms_currencies() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_default_currency(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_email text;
  v_code text := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_code, '')));
  v_target public.cms_currencies%ROWTYPE;
BEGIN
  v_actor_id := public.cms_locales_require_manager();

  IF NOT public.is_valid_iso4217_currency_code(v_code) THEN
    RAISE EXCEPTION 'invalid_currency_code' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_target
  FROM public.cms_currencies c
  WHERE c.code = v_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'currency_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.is_enabled IS NOT TRUE THEN
    RAISE EXCEPTION 'default_currency_must_be_enabled' USING ERRCODE = '22023';
  END IF;

  UPDATE public.cms_currencies
  SET is_default = false
  WHERE is_default = true
    AND code IS DISTINCT FROM v_code;

  UPDATE public.cms_currencies
  SET is_default = true,
      is_enabled = true
  WHERE code = v_code
  RETURNING * INTO v_target;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.locales.currency.set_default',
    'cms_currencies',
    v_target.id::text,
    pg_catalog.jsonb_build_object('code', v_target.code)
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', v_target.id,
    'code', v_target.code,
    'is_default', v_target.is_default,
    'is_enabled', v_target.is_enabled,
    'is_base', v_target.is_base
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_default_currency(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_default_currency(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_cms_currency(
  p_id uuid,
  p_code text,
  p_name text,
  p_symbol text,
  p_decimal_places integer,
  p_is_enabled boolean,
  p_sort_order integer,
  p_make_default boolean DEFAULT false,
  p_new_default_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_email text;
  v_code text := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_code, '')));
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_symbol text := pg_catalog.btrim(COALESCE(p_symbol, ''));
  v_new_default text := NULLIF(pg_catalog.upper(pg_catalog.btrim(COALESCE(p_new_default_code, ''))), '');
  v_existing public.cms_currencies%ROWTYPE;
  v_row public.cms_currencies%ROWTYPE;
  v_was_default boolean := false;
  v_was_base boolean := false;
  v_action text;
BEGIN
  v_actor_id := public.cms_locales_require_manager();

  IF NOT public.is_valid_iso4217_currency_code(v_code) THEN
    RAISE EXCEPTION 'invalid_currency_code' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_name) < 1 OR char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'invalid_currency_name' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_symbol) < 1 OR char_length(v_symbol) > 8 THEN
    RAISE EXCEPTION 'invalid_currency_symbol' USING ERRCODE = '22023';
  END IF;

  IF p_decimal_places IS NULL OR p_decimal_places < 0 OR p_decimal_places > 4 THEN
    RAISE EXCEPTION 'invalid_decimal_places' USING ERRCODE = '22023';
  END IF;

  IF p_is_enabled IS NULL THEN
    RAISE EXCEPTION 'invalid_currency_enabled' USING ERRCODE = '22023';
  END IF;

  IF p_sort_order IS NULL OR p_sort_order < 0 OR p_sort_order > 100000 THEN
    RAISE EXCEPTION 'invalid_currency_sort_order' USING ERRCODE = '22023';
  END IF;

  IF p_make_default IS TRUE AND p_is_enabled IS NOT TRUE THEN
    RAISE EXCEPTION 'default_currency_must_be_enabled' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.cms_currencies c
    WHERE c.id = p_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'currency_not_found' USING ERRCODE = 'P0002';
    END IF;

    v_was_default := v_existing.is_default;
    v_was_base := v_existing.is_base;

    -- Base USD code and base flag are immutable.
    IF v_was_base AND v_code IS DISTINCT FROM 'USD' THEN
      RAISE EXCEPTION 'base_currency_code_immutable' USING ERRCODE = '22023';
    END IF;

    IF v_was_base AND p_is_enabled IS NOT TRUE THEN
      RAISE EXCEPTION 'base_currency_cannot_be_disabled' USING ERRCODE = '22023';
    END IF;
  ELSIF v_code = 'USD' THEN
    -- Creating a second USD row is blocked by UNIQUE(code); creating non-base USD is fine only once.
    NULL;
  END IF;

  IF v_was_default AND p_is_enabled IS NOT TRUE THEN
    IF v_new_default IS NULL OR v_new_default = v_code THEN
      RAISE EXCEPTION 'replacement_default_required' USING ERRCODE = '22023';
    END IF;

    IF NOT public.is_valid_iso4217_currency_code(v_new_default) THEN
      RAISE EXCEPTION 'invalid_replacement_currency_code' USING ERRCODE = '22023';
    END IF;

    UPDATE public.cms_currencies
    SET is_default = true,
        is_enabled = true
    WHERE code = v_new_default
      AND id IS DISTINCT FROM p_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'replacement_currency_not_found' USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.cms_currencies
    SET is_default = false,
        is_enabled = false,
        name = v_name,
        symbol = v_symbol,
        decimal_places = p_decimal_places,
        sort_order = p_sort_order,
        code = v_code
    WHERE id = p_id
    RETURNING * INTO v_row;

    v_action := 'cms.locales.currency.disable_with_replacement';
  ELSE
    IF p_id IS NULL THEN
      INSERT INTO public.cms_currencies (
        code, name, symbol, decimal_places, is_enabled, is_default, is_base, sort_order
      )
      VALUES (
        v_code, v_name, v_symbol, p_decimal_places, p_is_enabled, false, false, p_sort_order
      )
      RETURNING * INTO v_row;
      v_action := 'cms.locales.currency.create';
    ELSE
      UPDATE public.cms_currencies
      SET code = v_code,
          name = v_name,
          symbol = v_symbol,
          decimal_places = p_decimal_places,
          is_enabled = p_is_enabled,
          sort_order = p_sort_order
      WHERE id = p_id
      RETURNING * INTO v_row;
      v_action := 'cms.locales.currency.update';
    END IF;

    IF p_make_default IS TRUE THEN
      UPDATE public.cms_currencies
      SET is_default = false
      WHERE is_default = true
        AND id IS DISTINCT FROM v_row.id;

      UPDATE public.cms_currencies
      SET is_default = true,
          is_enabled = true
      WHERE id = v_row.id
      RETURNING * INTO v_row;
    END IF;
  END IF;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    v_action,
    'cms_currencies',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'code', v_row.code,
      'is_enabled', v_row.is_enabled,
      'is_default', v_row.is_default,
      'is_base', v_row.is_base,
      'new_default_code', v_new_default
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', v_row.id,
    'code', v_row.code,
    'name', v_row.name,
    'symbol', v_row.symbol,
    'decimal_places', v_row.decimal_places,
    'is_enabled', v_row.is_enabled,
    'is_default', v_row.is_default,
    'is_base', v_row.is_base,
    'sort_order', v_row.sort_order,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_currency(uuid, text, text, text, integer, boolean, integer, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_currency(uuid, text, text, text, integer, boolean, integer, boolean, text) TO authenticated;

-- --------------------------------------------------------------------------
-- Admin RPCs — exchange rates (append-only)
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_set_exchange_rate(
  p_target_currency text,
  p_rate text,
  p_source text DEFAULT 'manual',
  p_effective_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_email text;
  v_target text := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_target_currency, '')));
  v_source text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_source, 'manual')));
  v_rate_text text := pg_catalog.btrim(COALESCE(p_rate, ''));
  v_rate numeric(24, 12);
  v_effective timestamptz := COALESCE(p_effective_at, now());
  v_row public.cms_exchange_rates%ROWTYPE;
BEGIN
  v_actor_id := public.cms_locales_require_manager();

  IF NOT public.is_valid_iso4217_currency_code(v_target) THEN
    RAISE EXCEPTION 'invalid_currency_code' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.cms_currencies c WHERE c.code = v_target
  ) THEN
    RAISE EXCEPTION 'currency_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_source NOT IN ('manual', 'system', 'provider') THEN
    RAISE EXCEPTION 'invalid_rate_source' USING ERRCODE = '22023';
  END IF;

  -- Accept precise decimal strings only (no scientific notation).
  IF v_rate_text !~ '^[0-9]+(\.[0-9]+)?$' THEN
    RAISE EXCEPTION 'invalid_exchange_rate' USING ERRCODE = '22023';
  END IF;

  BEGIN
    v_rate := v_rate_text::numeric(24, 12);
  EXCEPTION
    WHEN OTHERS THEN
      RAISE EXCEPTION 'invalid_exchange_rate' USING ERRCODE = '22023';
  END;

  IF v_rate <= 0::numeric THEN
    RAISE EXCEPTION 'invalid_exchange_rate' USING ERRCODE = '22023';
  END IF;

  IF v_target = 'USD' AND v_rate <> 1::numeric THEN
    RAISE EXCEPTION 'usd_identity_rate_must_be_one' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.cms_exchange_rates (
    base_currency,
    target_currency,
    rate,
    source,
    effective_at,
    updated_by
  )
  VALUES (
    'USD',
    v_target,
    v_rate,
    v_source,
    v_effective,
    v_actor_id
  )
  RETURNING * INTO v_row;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.locales.exchange_rate.set',
    'cms_exchange_rates',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'target_currency', v_row.target_currency,
      'rate', v_row.rate::text,
      'source', v_row.source,
      'effective_at', v_row.effective_at
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', v_row.id,
    'base_currency', v_row.base_currency,
    'target_currency', v_row.target_currency,
    'rate', v_row.rate::text,
    'source', v_row.source,
    'effective_at', v_row.effective_at,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_exchange_rate(text, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_exchange_rate(text, text, text, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_cms_exchange_rates(
  p_target_currency text DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target text := NULLIF(pg_catalog.upper(pg_catalog.btrim(COALESCE(p_target_currency, ''))), '');
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 50), 200));
BEGIN
  PERFORM public.cms_locales_require_manager();

  IF v_target IS NOT NULL AND NOT public.is_valid_iso4217_currency_code(v_target) THEN
    RAISE EXCEPTION 'invalid_currency_code' USING ERRCODE = '22023';
  END IF;

  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(row_json ORDER BY sort_effective DESC)
      FROM (
        SELECT
          pg_catalog.jsonb_build_object(
            'id', r.id,
            'base_currency', r.base_currency,
            'target_currency', r.target_currency,
            'rate', r.rate::text,
            'source', r.source,
            'effective_at', r.effective_at,
            'updated_at', r.updated_at,
            'updated_by', r.updated_by
          ) AS row_json,
          r.effective_at AS sort_effective
        FROM public.cms_exchange_rates r
        WHERE v_target IS NULL OR r.target_currency = v_target
        ORDER BY r.effective_at DESC
        LIMIT v_limit
      ) ranked
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_cms_exchange_rates(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_cms_exchange_rates(text, integer) TO authenticated;

-- --------------------------------------------------------------------------
-- Public / storefront RPCs
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.public_list_enabled_languages()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'code', l.code,
          'name', l.name,
          'native_name', l.native_name,
          'direction', l.direction,
          'is_default', l.is_default,
          'sort_order', l.sort_order
        )
        ORDER BY l.sort_order, l.code
      )
      FROM public.cms_languages l
      WHERE l.is_enabled = true
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.public_list_enabled_languages() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_list_enabled_languages() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.public_list_enabled_currencies()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'code', c.code,
          'name', c.name,
          'symbol', c.symbol,
          'decimal_places', c.decimal_places,
          'is_default', c.is_default,
          'is_base', c.is_base,
          'sort_order', c.sort_order
        )
        ORDER BY c.sort_order, c.code
      )
      FROM public.cms_currencies c
      WHERE c.is_enabled = true
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.public_list_enabled_currencies() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_list_enabled_currencies() TO anon, authenticated;

-- Latest rates only; rate returned as text to avoid client float coercion.
-- Missing targets are omitted (never fabricated).
CREATE OR REPLACE FUNCTION public.public_get_current_exchange_rates()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'base_currency', latest.base_currency,
          'target_currency', latest.target_currency,
          'rate', latest.rate::text,
          'source', latest.source,
          'effective_at', latest.effective_at
        )
        ORDER BY latest.target_currency
      )
      FROM (
        SELECT DISTINCT ON (r.target_currency)
          r.base_currency,
          r.target_currency,
          r.rate,
          r.source,
          r.effective_at
        FROM public.cms_exchange_rates r
        INNER JOIN public.cms_currencies c
          ON c.code = r.target_currency
         AND c.is_enabled = true
        WHERE r.base_currency = 'USD'
        ORDER BY r.target_currency, r.effective_at DESC
      ) latest
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.public_get_current_exchange_rates() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_get_current_exchange_rates() TO anon, authenticated;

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
  public.cms_validate_search_filter_config($ngk_search_cfg${"version":1,"hero":{"defaultTab":"tours","showAiTripPlanner":true,"tabs":[{"id":"flights","enabled":true,"label":{"en":"Flights"},"icon":"flight_takeoff","sortOrder":10},{"id":"stays","enabled":true,"label":{"en":"Stays"},"icon":"apartment","sortOrder":20},{"id":"tours","enabled":true,"label":{"en":"Tours"},"icon":"explore","sortOrder":30},{"id":"packages","enabled":true,"label":{"en":"Packages"},"icon":"package_2","sortOrder":40},{"id":"cars","enabled":true,"label":{"en":"Cars"},"icon":"directions_car","sortOrder":50},{"id":"cruises","enabled":true,"label":{"en":"Cruises"},"icon":"directions_boat","sortOrder":60},{"id":"bus","enabled":true,"label":{"en":"Bus"},"icon":"directions_bus","sortOrder":70},{"id":"ferries","enabled":true,"label":{"en":"Ferries"},"icon":"directions_boat","sortOrder":80},{"id":"rail","enabled":true,"label":{"en":"Rail"},"icon":"train","sortOrder":90}]},"services":{"flights":{"heroFields":[],"resultsFilters":[]},"stays":{"heroFields":[],"resultsFilters":[]},"tours":{"heroFields":[{"key":"destination","enabled":true,"sortOrder":10,"label":{"en":"Destination"},"options":[{"value":"Dubai","label":{"en":"Dubai"}},{"value":"Abu Dhabi","label":{"en":"Abu Dhabi"}},{"value":"Istanbul","label":{"en":"Istanbul"}},{"value":"Cairo","label":{"en":"Cairo"}},{"value":"Bali","label":{"en":"Bali"}},{"value":"Maldives","label":{"en":"Maldives"}},{"value":"Paris","label":{"en":"Paris"}},{"value":"London","label":{"en":"London"}},{"value":"Bangkok","label":{"en":"Bangkok"}},{"value":"Singapore","label":{"en":"Singapore"}}]},{"key":"date","enabled":true,"sortOrder":20,"label":{"en":"Date"}},{"key":"duration","enabled":true,"sortOrder":30,"label":{"en":"Duration"},"options":[{"value":"","label":{"en":"Any Duration"}},{"value":"1","label":{"en":"1 Day"}},{"value":"2-3","label":{"en":"2–3 Days"}},{"value":"4-7","label":{"en":"4–7 Days"}},{"value":"8-14","label":{"en":"8–14 Days"}},{"value":"15+","label":{"en":"15+ Days"}}]},{"key":"type","enabled":true,"sortOrder":40,"label":{"en":"Tour type"},"options":[{"value":"","label":{"en":"Any Type"}},{"value":"adventure","label":{"en":"Adventure"}},{"value":"cultural","label":{"en":"Cultural"}},{"value":"beach","label":{"en":"Beach & Relax"}},{"value":"city","label":{"en":"City Tours"}},{"value":"wildlife","label":{"en":"Wildlife"}},{"value":"cruise","label":{"en":"Cruise"}}]},{"key":"guests","enabled":true,"sortOrder":50,"label":{"en":"Guests"}}],"resultsFilters":[{"key":"nameSearch","enabled":true,"sortOrder":10,"label":{"en":"Search by name"}},{"key":"price","enabled":true,"sortOrder":20,"label":{"en":"Price range"}},{"key":"ratings","enabled":true,"sortOrder":30,"label":{"en":"Star rating"}},{"key":"durations","enabled":true,"sortOrder":40,"label":{"en":"Duration"}},{"key":"inclusions","enabled":true,"sortOrder":50,"label":{"en":"Inclusions"},"options":[{"value":"Complimentary Breakfast","label":{"en":"Complimentary Breakfast"}},{"value":"Lunch","label":{"en":"Lunch"}},{"value":"Dinner","label":{"en":"Dinner"}},{"value":"Transportation","label":{"en":"Transportation"}},{"value":"Professional Tour Guide","label":{"en":"Professional Tour Guide"}},{"value":"Hotel Pickup and Drop-off","label":{"en":"Hotel Pickup and Drop-off"}},{"value":"Entrance Fees","label":{"en":"Entrance Fees"}},{"value":"WiFi Access","label":{"en":"WiFi Access"}},{"value":"Air Conditioning","label":{"en":"Air Conditioning"}},{"value":"Parking","label":{"en":"Parking"}}]},{"key":"exclusions","enabled":true,"sortOrder":60,"label":{"en":"Exclusions"},"options":[{"value":"Food and drinks","label":{"en":"Food and drinks"}},{"value":"Hotel pickup and drop-off","label":{"en":"Hotel pickup and drop-off"}},{"value":"Gratuities","label":{"en":"Gratuities"}},{"value":"Personal expenses","label":{"en":"Personal expenses"}},{"value":"Travel insurance","label":{"en":"Travel insurance"}},{"value":"Alcoholic beverages","label":{"en":"Alcoholic beverages"}}]}]},"packages":{"heroFields":[{"key":"destination","enabled":true,"sortOrder":10,"label":{"en":"Destination"},"options":[{"value":"Dubai","label":{"en":"Dubai"}},{"value":"Abu Dhabi","label":{"en":"Abu Dhabi"}},{"value":"Istanbul","label":{"en":"Istanbul"}},{"value":"Cairo","label":{"en":"Cairo"}},{"value":"Bali","label":{"en":"Bali"}},{"value":"Maldives","label":{"en":"Maldives"}},{"value":"Paris","label":{"en":"Paris"}},{"value":"London","label":{"en":"London"}},{"value":"Bangkok","label":{"en":"Bangkok"}},{"value":"Singapore","label":{"en":"Singapore"}}]},{"key":"date","enabled":true,"sortOrder":20,"label":{"en":"Date"}},{"key":"duration","enabled":true,"sortOrder":30,"label":{"en":"Duration"},"options":[{"value":"","label":{"en":"Any Duration"}},{"value":"1","label":{"en":"1 Day"}},{"value":"2-3","label":{"en":"2–3 Days"}},{"value":"4-7","label":{"en":"4–7 Days"}},{"value":"8-14","label":{"en":"8–14 Days"}},{"value":"15+","label":{"en":"15+ Days"}}]},{"key":"type","enabled":true,"sortOrder":40,"label":{"en":"Package type"},"options":[{"value":"","label":{"en":"Any Type"}},{"value":"adventure","label":{"en":"Adventure"}},{"value":"cultural","label":{"en":"Cultural"}},{"value":"beach","label":{"en":"Beach & Relax"}},{"value":"city","label":{"en":"City Tours"}},{"value":"wildlife","label":{"en":"Wildlife"}},{"value":"cruise","label":{"en":"Cruise"}}]},{"key":"guests","enabled":true,"sortOrder":50,"label":{"en":"Guests"}}],"resultsFilters":[{"key":"nameSearch","enabled":true,"sortOrder":10,"label":{"en":"Search by name"}},{"key":"price","enabled":true,"sortOrder":20,"label":{"en":"Price range"}},{"key":"ratings","enabled":true,"sortOrder":30,"label":{"en":"Star rating"}},{"key":"durations","enabled":true,"sortOrder":40,"label":{"en":"Duration"}},{"key":"inclusions","enabled":true,"sortOrder":50,"label":{"en":"Inclusions"},"options":[{"value":"Complimentary Breakfast","label":{"en":"Complimentary Breakfast"}},{"value":"Lunch","label":{"en":"Lunch"}},{"value":"Dinner","label":{"en":"Dinner"}},{"value":"Transportation","label":{"en":"Transportation"}},{"value":"Professional Tour Guide","label":{"en":"Professional Tour Guide"}},{"value":"Hotel Pickup and Drop-off","label":{"en":"Hotel Pickup and Drop-off"}},{"value":"Entrance Fees","label":{"en":"Entrance Fees"}},{"value":"WiFi Access","label":{"en":"WiFi Access"}},{"value":"Air Conditioning","label":{"en":"Air Conditioning"}},{"value":"Parking","label":{"en":"Parking"}}]},{"key":"exclusions","enabled":true,"sortOrder":60,"label":{"en":"Exclusions"},"options":[{"value":"Food and drinks","label":{"en":"Food and drinks"}},{"value":"Hotel pickup and drop-off","label":{"en":"Hotel pickup and drop-off"}},{"value":"Gratuities","label":{"en":"Gratuities"}},{"value":"Personal expenses","label":{"en":"Personal expenses"}},{"value":"Travel insurance","label":{"en":"Travel insurance"}},{"value":"Alcoholic beverages","label":{"en":"Alcoholic beverages"}}]}]},"cars":{"heroFields":[],"resultsFilters":[]},"cruises":{"heroFields":[],"resultsFilters":[]},"bus":{"heroFields":[],"resultsFilters":[]},"ferries":{"heroFields":[],"resultsFilters":[]},"rail":{"heroFields":[],"resultsFilters":[]}}}$ngk_search_cfg$::jsonb),
  public.cms_validate_search_filter_config($ngk_search_cfg${"version":1,"hero":{"defaultTab":"tours","showAiTripPlanner":true,"tabs":[{"id":"flights","enabled":true,"label":{"en":"Flights"},"icon":"flight_takeoff","sortOrder":10},{"id":"stays","enabled":true,"label":{"en":"Stays"},"icon":"apartment","sortOrder":20},{"id":"tours","enabled":true,"label":{"en":"Tours"},"icon":"explore","sortOrder":30},{"id":"packages","enabled":true,"label":{"en":"Packages"},"icon":"package_2","sortOrder":40},{"id":"cars","enabled":true,"label":{"en":"Cars"},"icon":"directions_car","sortOrder":50},{"id":"cruises","enabled":true,"label":{"en":"Cruises"},"icon":"directions_boat","sortOrder":60},{"id":"bus","enabled":true,"label":{"en":"Bus"},"icon":"directions_bus","sortOrder":70},{"id":"ferries","enabled":true,"label":{"en":"Ferries"},"icon":"directions_boat","sortOrder":80},{"id":"rail","enabled":true,"label":{"en":"Rail"},"icon":"train","sortOrder":90}]},"services":{"flights":{"heroFields":[],"resultsFilters":[]},"stays":{"heroFields":[],"resultsFilters":[]},"tours":{"heroFields":[{"key":"destination","enabled":true,"sortOrder":10,"label":{"en":"Destination"},"options":[{"value":"Dubai","label":{"en":"Dubai"}},{"value":"Abu Dhabi","label":{"en":"Abu Dhabi"}},{"value":"Istanbul","label":{"en":"Istanbul"}},{"value":"Cairo","label":{"en":"Cairo"}},{"value":"Bali","label":{"en":"Bali"}},{"value":"Maldives","label":{"en":"Maldives"}},{"value":"Paris","label":{"en":"Paris"}},{"value":"London","label":{"en":"London"}},{"value":"Bangkok","label":{"en":"Bangkok"}},{"value":"Singapore","label":{"en":"Singapore"}}]},{"key":"date","enabled":true,"sortOrder":20,"label":{"en":"Date"}},{"key":"duration","enabled":true,"sortOrder":30,"label":{"en":"Duration"},"options":[{"value":"","label":{"en":"Any Duration"}},{"value":"1","label":{"en":"1 Day"}},{"value":"2-3","label":{"en":"2–3 Days"}},{"value":"4-7","label":{"en":"4–7 Days"}},{"value":"8-14","label":{"en":"8–14 Days"}},{"value":"15+","label":{"en":"15+ Days"}}]},{"key":"type","enabled":true,"sortOrder":40,"label":{"en":"Tour type"},"options":[{"value":"","label":{"en":"Any Type"}},{"value":"adventure","label":{"en":"Adventure"}},{"value":"cultural","label":{"en":"Cultural"}},{"value":"beach","label":{"en":"Beach & Relax"}},{"value":"city","label":{"en":"City Tours"}},{"value":"wildlife","label":{"en":"Wildlife"}},{"value":"cruise","label":{"en":"Cruise"}}]},{"key":"guests","enabled":true,"sortOrder":50,"label":{"en":"Guests"}}],"resultsFilters":[{"key":"nameSearch","enabled":true,"sortOrder":10,"label":{"en":"Search by name"}},{"key":"price","enabled":true,"sortOrder":20,"label":{"en":"Price range"}},{"key":"ratings","enabled":true,"sortOrder":30,"label":{"en":"Star rating"}},{"key":"durations","enabled":true,"sortOrder":40,"label":{"en":"Duration"}},{"key":"inclusions","enabled":true,"sortOrder":50,"label":{"en":"Inclusions"},"options":[{"value":"Complimentary Breakfast","label":{"en":"Complimentary Breakfast"}},{"value":"Lunch","label":{"en":"Lunch"}},{"value":"Dinner","label":{"en":"Dinner"}},{"value":"Transportation","label":{"en":"Transportation"}},{"value":"Professional Tour Guide","label":{"en":"Professional Tour Guide"}},{"value":"Hotel Pickup and Drop-off","label":{"en":"Hotel Pickup and Drop-off"}},{"value":"Entrance Fees","label":{"en":"Entrance Fees"}},{"value":"WiFi Access","label":{"en":"WiFi Access"}},{"value":"Air Conditioning","label":{"en":"Air Conditioning"}},{"value":"Parking","label":{"en":"Parking"}}]},{"key":"exclusions","enabled":true,"sortOrder":60,"label":{"en":"Exclusions"},"options":[{"value":"Food and drinks","label":{"en":"Food and drinks"}},{"value":"Hotel pickup and drop-off","label":{"en":"Hotel pickup and drop-off"}},{"value":"Gratuities","label":{"en":"Gratuities"}},{"value":"Personal expenses","label":{"en":"Personal expenses"}},{"value":"Travel insurance","label":{"en":"Travel insurance"}},{"value":"Alcoholic beverages","label":{"en":"Alcoholic beverages"}}]}]},"packages":{"heroFields":[{"key":"destination","enabled":true,"sortOrder":10,"label":{"en":"Destination"},"options":[{"value":"Dubai","label":{"en":"Dubai"}},{"value":"Abu Dhabi","label":{"en":"Abu Dhabi"}},{"value":"Istanbul","label":{"en":"Istanbul"}},{"value":"Cairo","label":{"en":"Cairo"}},{"value":"Bali","label":{"en":"Bali"}},{"value":"Maldives","label":{"en":"Maldives"}},{"value":"Paris","label":{"en":"Paris"}},{"value":"London","label":{"en":"London"}},{"value":"Bangkok","label":{"en":"Bangkok"}},{"value":"Singapore","label":{"en":"Singapore"}}]},{"key":"date","enabled":true,"sortOrder":20,"label":{"en":"Date"}},{"key":"duration","enabled":true,"sortOrder":30,"label":{"en":"Duration"},"options":[{"value":"","label":{"en":"Any Duration"}},{"value":"1","label":{"en":"1 Day"}},{"value":"2-3","label":{"en":"2–3 Days"}},{"value":"4-7","label":{"en":"4–7 Days"}},{"value":"8-14","label":{"en":"8–14 Days"}},{"value":"15+","label":{"en":"15+ Days"}}]},{"key":"type","enabled":true,"sortOrder":40,"label":{"en":"Package type"},"options":[{"value":"","label":{"en":"Any Type"}},{"value":"adventure","label":{"en":"Adventure"}},{"value":"cultural","label":{"en":"Cultural"}},{"value":"beach","label":{"en":"Beach & Relax"}},{"value":"city","label":{"en":"City Tours"}},{"value":"wildlife","label":{"en":"Wildlife"}},{"value":"cruise","label":{"en":"Cruise"}}]},{"key":"guests","enabled":true,"sortOrder":50,"label":{"en":"Guests"}}],"resultsFilters":[{"key":"nameSearch","enabled":true,"sortOrder":10,"label":{"en":"Search by name"}},{"key":"price","enabled":true,"sortOrder":20,"label":{"en":"Price range"}},{"key":"ratings","enabled":true,"sortOrder":30,"label":{"en":"Star rating"}},{"key":"durations","enabled":true,"sortOrder":40,"label":{"en":"Duration"}},{"key":"inclusions","enabled":true,"sortOrder":50,"label":{"en":"Inclusions"},"options":[{"value":"Complimentary Breakfast","label":{"en":"Complimentary Breakfast"}},{"value":"Lunch","label":{"en":"Lunch"}},{"value":"Dinner","label":{"en":"Dinner"}},{"value":"Transportation","label":{"en":"Transportation"}},{"value":"Professional Tour Guide","label":{"en":"Professional Tour Guide"}},{"value":"Hotel Pickup and Drop-off","label":{"en":"Hotel Pickup and Drop-off"}},{"value":"Entrance Fees","label":{"en":"Entrance Fees"}},{"value":"WiFi Access","label":{"en":"WiFi Access"}},{"value":"Air Conditioning","label":{"en":"Air Conditioning"}},{"value":"Parking","label":{"en":"Parking"}}]},{"key":"exclusions","enabled":true,"sortOrder":60,"label":{"en":"Exclusions"},"options":[{"value":"Food and drinks","label":{"en":"Food and drinks"}},{"value":"Hotel pickup and drop-off","label":{"en":"Hotel pickup and drop-off"}},{"value":"Gratuities","label":{"en":"Gratuities"}},{"value":"Personal expenses","label":{"en":"Personal expenses"}},{"value":"Travel insurance","label":{"en":"Travel insurance"}},{"value":"Alcoholic beverages","label":{"en":"Alcoholic beverages"}}]}]},"cars":{"heroFields":[],"resultsFilters":[]},"cruises":{"heroFields":[],"resultsFilters":[]},"bus":{"heroFields":[],"resultsFilters":[]},"ferries":{"heroFields":[],"resultsFilters":[]},"rail":{"heroFields":[],"resultsFilters":[]}}}$ngk_search_cfg$::jsonb),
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

-- ============================================================================
-- CMS Global Items — Countries (centralized master data)
-- ============================================================================
-- Purpose:
--   1. Seed permission cms.global_items.manage (super_admin + admin).
--   2. Create public.cms_global_countries with ISO 3166-1 alpha-2 / alpha-3
--      uniqueness and format constraints, flag_asset key, sort_order, and
--      audit/actor columns.
--   3. Enforce RLS + least-privilege grants (authenticated/anon SELECT only;
--      mutations via SECURITY DEFINER RPCs with audit logging).
--   4. Seed complete standard ISO 3166-1 country dataset (249 entries).
--
-- Prerequisites:
--   - public.permissions / public.role_permissions / public.roles
--   - public.set_updated_at(), public.internal_write_audit_log(...)
--   - public.current_user_is_super_admin(), public.current_user_has_permission(text)
--
-- Safe / idempotent: CREATE TABLE IF NOT EXISTS, ON CONFLICT DO NOTHING,
-- CREATE OR REPLACE FUNCTION, DROP POLICY IF EXISTS + CREATE POLICY.
-- ============================================================================

-- --------------------------------------------------------------------------
-- Permission catalogue + role mappings (super_admin, admin)
-- --------------------------------------------------------------------------

INSERT INTO public.permissions (code, module, portal, name, description)
VALUES (
  'cms.global_items.manage',
  'cms',
  'cms',
  'Manage Global Items',
  'Manage centralized reusable master data categories such as Countries.'
)
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      portal = EXCLUDED.portal,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

WITH desired_global_items_mappings (role_slug, permission_code) AS (
  VALUES
    ('super_admin', 'cms.global_items.manage'),
    ('admin', 'cms.global_items.manage')
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM desired_global_items_mappings m
INNER JOIN public.roles r ON r.slug = m.role_slug
INNER JOIN public.permissions p ON p.code = m.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- --------------------------------------------------------------------------
-- Table: public.cms_global_countries
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cms_global_countries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_alpha2 text NOT NULL,
  code_alpha3 text NULL,
  name text NOT NULL,
  flag_asset text NULL,
  is_enabled boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT cms_global_countries_code_alpha2_key UNIQUE (code_alpha2),
  CONSTRAINT cms_global_countries_code_alpha2_chk
    CHECK (code_alpha2 ~ '^[A-Z]{2}$'),
  CONSTRAINT cms_global_countries_code_alpha3_chk
    CHECK (code_alpha3 IS NULL OR code_alpha3 ~ '^[A-Z]{3}$'),
  CONSTRAINT cms_global_countries_name_chk
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  CONSTRAINT cms_global_countries_flag_asset_chk
    CHECK (flag_asset IS NULL OR flag_asset ~ '^[a-z0-9/_.-]{1,120}$'),
  CONSTRAINT cms_global_countries_sort_order_chk
    CHECK (sort_order BETWEEN 0 AND 100000)
);

CREATE UNIQUE INDEX IF NOT EXISTS cms_global_countries_code_alpha3_uidx
  ON public.cms_global_countries (code_alpha3)
  WHERE code_alpha3 IS NOT NULL;

CREATE INDEX IF NOT EXISTS cms_global_countries_enabled_sort_idx
  ON public.cms_global_countries (is_enabled, sort_order, name);

DROP TRIGGER IF EXISTS cms_global_countries_set_updated_at ON public.cms_global_countries;
CREATE TRIGGER cms_global_countries_set_updated_at
  BEFORE UPDATE ON public.cms_global_countries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- --------------------------------------------------------------------------
-- Grants & RLS (least privilege: SELECT only for anon/authenticated)
-- --------------------------------------------------------------------------

ALTER TABLE public.cms_global_countries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cms_global_countries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.cms_global_countries TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cms_global_countries TO service_role;

DROP POLICY IF EXISTS cms_global_countries_select_public_enabled ON public.cms_global_countries;
CREATE POLICY cms_global_countries_select_public_enabled
  ON public.cms_global_countries
  FOR SELECT
  TO anon, authenticated
  USING (is_enabled = true);

DROP POLICY IF EXISTS cms_global_countries_select_managers ON public.cms_global_countries;
CREATE POLICY cms_global_countries_select_managers
  ON public.cms_global_countries
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.global_items.manage')
  );

-- --------------------------------------------------------------------------
-- Internal manager authorization helper
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cms_global_items_require_manager()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.global_items.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN v_actor_id;
END;
$$;

REVOKE ALL ON FUNCTION public.cms_global_items_require_manager() FROM PUBLIC;

-- --------------------------------------------------------------------------
-- Public RPC — enabled countries only
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.public_list_enabled_global_countries()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', c.id,
          'code_alpha2', c.code_alpha2,
          'code_alpha3', c.code_alpha3,
          'name', c.name,
          'flag_asset', c.flag_asset,
          'sort_order', c.sort_order
        )
        ORDER BY c.sort_order, c.name, c.code_alpha2
      )
      FROM public.cms_global_countries c
      WHERE c.is_enabled = true
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.public_list_enabled_global_countries() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_list_enabled_global_countries() TO anon, authenticated;

-- --------------------------------------------------------------------------
-- Admin RPCs — Countries CRUD & reorder
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_cms_global_countries()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.cms_global_items_require_manager();

  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', c.id,
          'code_alpha2', c.code_alpha2,
          'code_alpha3', c.code_alpha3,
          'name', c.name,
          'flag_asset', c.flag_asset,
          'is_enabled', c.is_enabled,
          'sort_order', c.sort_order,
          'created_at', c.created_at,
          'updated_at', c.updated_at,
          'created_by', c.created_by,
          'updated_by', c.updated_by
        )
        ORDER BY c.sort_order, c.name, c.code_alpha2
      )
      FROM public.cms_global_countries c
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_cms_global_countries() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_cms_global_countries() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_cms_global_country(
  p_id uuid,
  p_code_alpha2 text,
  p_code_alpha3 text,
  p_name text,
  p_flag_asset text,
  p_is_enabled boolean,
  p_sort_order integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_alpha2 text := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_code_alpha2, '')));
  v_alpha3 text := NULLIF(pg_catalog.upper(pg_catalog.btrim(COALESCE(p_code_alpha3, ''))), '');
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_flag text := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_flag_asset, ''))), '');
  v_enabled boolean := COALESCE(p_is_enabled, true);
  v_sort integer := COALESCE(p_sort_order, 1000);
  v_row public.cms_global_countries%ROWTYPE;
  v_action text;
BEGIN
  v_actor_id := public.cms_global_items_require_manager();

  IF v_alpha2 !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'invalid_country_code_alpha2' USING ERRCODE = '22023';
  END IF;

  IF v_alpha3 IS NOT NULL AND v_alpha3 !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'invalid_country_code_alpha3' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.char_length(v_name) < 1 OR pg_catalog.char_length(v_name) > 120 THEN
    RAISE EXCEPTION 'invalid_country_name' USING ERRCODE = '22023';
  END IF;

  IF v_flag IS NULL THEN
    v_flag := pg_catalog.lower(v_alpha2);
  ELSIF v_flag !~ '^[a-z0-9/_.-]{1,120}$' OR pg_catalog.strpos(v_flag, '..') > 0 THEN
    RAISE EXCEPTION 'invalid_flag_asset' USING ERRCODE = '22023';
  END IF;

  IF v_sort < 0 OR v_sort > 100000 THEN
    RAISE EXCEPTION 'invalid_sort_order' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.cms_global_countries (
      code_alpha2,
      code_alpha3,
      name,
      flag_asset,
      is_enabled,
      sort_order,
      created_by,
      updated_by
    )
    VALUES (
      v_alpha2,
      v_alpha3,
      v_name,
      v_flag,
      v_enabled,
      v_sort,
      v_actor_id,
      v_actor_id
    )
    RETURNING * INTO v_row;

    v_action := 'cms.global_countries.create';
  ELSE
    UPDATE public.cms_global_countries
    SET code_alpha2 = v_alpha2,
        code_alpha3 = v_alpha3,
        name = v_name,
        flag_asset = v_flag,
        is_enabled = v_enabled,
        sort_order = v_sort,
        updated_by = v_actor_id
    WHERE id = p_id
    RETURNING * INTO v_row;

    IF v_row.id IS NULL THEN
      RAISE EXCEPTION 'country_not_found' USING ERRCODE = 'P0002';
    END IF;

    v_action := 'cms.global_countries.update';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_action,
    'cms_global_countries',
    v_row.id::text,
    'cms',
    pg_catalog.jsonb_build_object(
      'code_alpha2', v_row.code_alpha2,
      'code_alpha3', v_row.code_alpha3,
      'is_enabled', v_row.is_enabled,
      'sort_order', v_row.sort_order
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', v_row.id,
    'code_alpha2', v_row.code_alpha2,
    'code_alpha3', v_row.code_alpha3,
    'name', v_row.name,
    'flag_asset', v_row.flag_asset,
    'is_enabled', v_row.is_enabled,
    'sort_order', v_row.sort_order,
    'created_at', v_row.created_at,
    'updated_at', v_row.updated_at,
    'created_by', v_row.created_by,
    'updated_by', v_row.updated_by
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_global_country(uuid, text, text, text, text, boolean, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_global_country(uuid, text, text, text, text, boolean, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_cms_global_country_enabled(
  p_id uuid,
  p_is_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_row public.cms_global_countries%ROWTYPE;
BEGIN
  v_actor_id := public.cms_global_items_require_manager();

  IF p_id IS NULL THEN
    RAISE EXCEPTION 'country_not_found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.cms_global_countries
  SET is_enabled = COALESCE(p_is_enabled, false),
      updated_by = v_actor_id
  WHERE id = p_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'country_not_found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    'cms.global_countries.toggle',
    'cms_global_countries',
    v_row.id::text,
    'cms',
    pg_catalog.jsonb_build_object(
      'code_alpha2', v_row.code_alpha2,
      'is_enabled', v_row.is_enabled
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', v_row.id,
    'code_alpha2', v_row.code_alpha2,
    'is_enabled', v_row.is_enabled,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_cms_global_country_enabled(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_cms_global_country_enabled(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reorder_cms_global_countries(
  p_ordered_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_len integer := COALESCE(pg_catalog.array_length(p_ordered_ids, 1), 0);
  v_updated integer := 0;
BEGIN
  v_actor_id := public.cms_global_items_require_manager();

  IF v_len < 1 OR v_len > 500 THEN
    RAISE EXCEPTION 'invalid_reorder_payload' USING ERRCODE = '22023';
  END IF;

  WITH ordered AS (
    SELECT elem AS id, (ord * 10)::integer AS next_sort
    FROM pg_catalog.unnest(p_ordered_ids) WITH ORDINALITY AS t(elem, ord)
  )
  UPDATE public.cms_global_countries c
  SET sort_order = ordered.next_sort,
      updated_by = v_actor_id
  FROM ordered
  WHERE c.id = ordered.id;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    'cms.global_countries.reorder',
    'cms_global_countries',
    'batch',
    'cms',
    pg_catalog.jsonb_build_object('updated_count', v_updated)
  );

  RETURN pg_catalog.jsonb_build_object('ok', true, 'updated_count', v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reorder_cms_global_countries(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reorder_cms_global_countries(uuid[]) TO authenticated;

-- --------------------------------------------------------------------------
-- Seed: Complete ISO 3166-1 Countries (249 entries, idempotent)
-- --------------------------------------------------------------------------

INSERT INTO public.cms_global_countries (
  code_alpha2,
  code_alpha3,
  name,
  flag_asset,
  is_enabled,
  sort_order
)
VALUES
  ('AE', 'ARE', 'United Arab Emirates', 'ae', true, 10),
  ('SA', 'SAU', 'Saudi Arabia', 'sa', true, 20),
  ('QA', 'QAT', 'Qatar', 'qa', true, 30),
  ('KW', 'KWT', 'Kuwait', 'kw', true, 40),
  ('OM', 'OMN', 'Oman', 'om', true, 50),
  ('BH', 'BHR', 'Bahrain', 'bh', true, 60),
  ('GB', 'GBR', 'United Kingdom', 'gb', true, 70),
  ('US', 'USA', 'United States', 'us', true, 80),
  ('IN', 'IND', 'India', 'in', true, 90),
  ('PK', 'PAK', 'Pakistan', 'pk', true, 100),
  ('AF', 'AFG', 'Afghanistan', 'af', true, 1010),
  ('AX', 'ALA', 'Åland Islands', 'ax', true, 1020),
  ('AL', 'ALB', 'Albania', 'al', true, 1030),
  ('DZ', 'DZA', 'Algeria', 'dz', true, 1040),
  ('AS', 'ASM', 'American Samoa', 'as', true, 1050),
  ('AD', 'AND', 'Andorra', 'ad', true, 1060),
  ('AO', 'AGO', 'Angola', 'ao', true, 1070),
  ('AI', 'AIA', 'Anguilla', 'ai', true, 1080),
  ('AQ', 'ATA', 'Antarctica', 'aq', true, 1090),
  ('AG', 'ATG', 'Antigua and Barbuda', 'ag', true, 1100),
  ('AR', 'ARG', 'Argentina', 'ar', true, 1110),
  ('AM', 'ARM', 'Armenia', 'am', true, 1120),
  ('AW', 'ABW', 'Aruba', 'aw', true, 1130),
  ('AU', 'AUS', 'Australia', 'au', true, 1140),
  ('AT', 'AUT', 'Austria', 'at', true, 1150),
  ('AZ', 'AZE', 'Azerbaijan', 'az', true, 1160),
  ('BS', 'BHS', 'Bahamas', 'bs', true, 1170),
  ('BD', 'BGD', 'Bangladesh', 'bd', true, 1180),
  ('BB', 'BRB', 'Barbados', 'bb', true, 1190),
  ('BY', 'BLR', 'Belarus', 'by', true, 1200),
  ('BE', 'BEL', 'Belgium', 'be', true, 1210),
  ('BZ', 'BLZ', 'Belize', 'bz', true, 1220),
  ('BJ', 'BEN', 'Benin', 'bj', true, 1230),
  ('BM', 'BMU', 'Bermuda', 'bm', true, 1240),
  ('BT', 'BTN', 'Bhutan', 'bt', true, 1250),
  ('BO', 'BOL', 'Bolivia', 'bo', true, 1260),
  ('BQ', 'BES', 'Bonaire, Sint Eustatius and Saba', 'bq', true, 1270),
  ('BA', 'BIH', 'Bosnia and Herzegovina', 'ba', true, 1280),
  ('BW', 'BWA', 'Botswana', 'bw', true, 1290),
  ('BV', 'BVT', 'Bouvet Island', 'bv', true, 1300),
  ('BR', 'BRA', 'Brazil', 'br', true, 1310),
  ('IO', 'IOT', 'British Indian Ocean Territory', 'io', true, 1320),
  ('VG', 'VGB', 'British Virgin Islands', 'vg', true, 1330),
  ('BN', 'BRN', 'Brunei', 'bn', true, 1340),
  ('BG', 'BGR', 'Bulgaria', 'bg', true, 1350),
  ('BF', 'BFA', 'Burkina Faso', 'bf', true, 1360),
  ('BI', 'BDI', 'Burundi', 'bi', true, 1370),
  ('CV', 'CPV', 'Cabo Verde', 'cv', true, 1380),
  ('KH', 'KHM', 'Cambodia', 'kh', true, 1390),
  ('CM', 'CMR', 'Cameroon', 'cm', true, 1400),
  ('CA', 'CAN', 'Canada', 'ca', true, 1410),
  ('KY', 'CYM', 'Cayman Islands', 'ky', true, 1420),
  ('CF', 'CAF', 'Central African Republic', 'cf', true, 1430),
  ('TD', 'TCD', 'Chad', 'td', true, 1440),
  ('CL', 'CHL', 'Chile', 'cl', true, 1450),
  ('CN', 'CHN', 'China', 'cn', true, 1460),
  ('CX', 'CXR', 'Christmas Island', 'cx', true, 1470),
  ('CC', 'CCK', 'Cocos (Keeling) Islands', 'cc', true, 1480),
  ('CO', 'COL', 'Colombia', 'co', true, 1490),
  ('KM', 'COM', 'Comoros', 'km', true, 1500),
  ('CG', 'COG', 'Congo', 'cg', true, 1510),
  ('CD', 'COD', 'Congo (Democratic Republic)', 'cd', true, 1520),
  ('CK', 'COK', 'Cook Islands', 'ck', true, 1530),
  ('CR', 'CRI', 'Costa Rica', 'cr', true, 1540),
  ('CI', 'CIV', 'Côte d''Ivoire', 'ci', true, 1550),
  ('HR', 'HRV', 'Croatia', 'hr', true, 1560),
  ('CU', 'CUB', 'Cuba', 'cu', true, 1570),
  ('CW', 'CUW', 'Curaçao', 'cw', true, 1580),
  ('CY', 'CYP', 'Cyprus', 'cy', true, 1590),
  ('CZ', 'CZE', 'Czechia', 'cz', true, 1600),
  ('DK', 'DNK', 'Denmark', 'dk', true, 1610),
  ('DJ', 'DJI', 'Djibouti', 'dj', true, 1620),
  ('DM', 'DMA', 'Dominica', 'dm', true, 1630),
  ('DO', 'DOM', 'Dominican Republic', 'do', true, 1640),
  ('EC', 'ECU', 'Ecuador', 'ec', true, 1650),
  ('EG', 'EGY', 'Egypt', 'eg', true, 1660),
  ('SV', 'SLV', 'El Salvador', 'sv', true, 1670),
  ('GQ', 'GNQ', 'Equatorial Guinea', 'gq', true, 1680),
  ('ER', 'ERI', 'Eritrea', 'er', true, 1690),
  ('EE', 'EST', 'Estonia', 'ee', true, 1700),
  ('SZ', 'SWZ', 'Eswatini', 'sz', true, 1710),
  ('ET', 'ETH', 'Ethiopia', 'et', true, 1720),
  ('FK', 'FLK', 'Falkland Islands', 'fk', true, 1730),
  ('FO', 'FRO', 'Faroe Islands', 'fo', true, 1740),
  ('FJ', 'FJI', 'Fiji', 'fj', true, 1750),
  ('FI', 'FIN', 'Finland', 'fi', true, 1760),
  ('FR', 'FRA', 'France', 'fr', true, 1770),
  ('GF', 'GUF', 'French Guiana', 'gf', true, 1780),
  ('PF', 'PYF', 'French Polynesia', 'pf', true, 1790),
  ('TF', 'ATF', 'French Southern Territories', 'tf', true, 1800),
  ('GA', 'GAB', 'Gabon', 'ga', true, 1810),
  ('GM', 'GMB', 'Gambia', 'gm', true, 1820),
  ('GE', 'GEO', 'Georgia', 'ge', true, 1830),
  ('DE', 'DEU', 'Germany', 'de', true, 1840),
  ('GH', 'GHA', 'Ghana', 'gh', true, 1850),
  ('GI', 'GIB', 'Gibraltar', 'gi', true, 1860),
  ('GR', 'GRC', 'Greece', 'gr', true, 1870),
  ('GL', 'GRL', 'Greenland', 'gl', true, 1880),
  ('GD', 'GRD', 'Grenada', 'gd', true, 1890),
  ('GP', 'GLP', 'Guadeloupe', 'gp', true, 1900),
  ('GU', 'GUM', 'Guam', 'gu', true, 1910),
  ('GT', 'GTM', 'Guatemala', 'gt', true, 1920),
  ('GG', 'GGY', 'Guernsey', 'gg', true, 1930),
  ('GN', 'GIN', 'Guinea', 'gn', true, 1940),
  ('GW', 'GNB', 'Guinea-Bissau', 'gw', true, 1950),
  ('GY', 'GUY', 'Guyana', 'gy', true, 1960),
  ('HT', 'HTI', 'Haiti', 'ht', true, 1970),
  ('HM', 'HMD', 'Heard Island and McDonald Islands', 'hm', true, 1980),
  ('HN', 'HND', 'Honduras', 'hn', true, 1990),
  ('HK', 'HKG', 'Hong Kong', 'hk', true, 2000),
  ('HU', 'HUN', 'Hungary', 'hu', true, 2010),
  ('IS', 'ISL', 'Iceland', 'is', true, 2020),
  ('ID', 'IDN', 'Indonesia', 'id', true, 2030),
  ('IR', 'IRN', 'Iran', 'ir', true, 2040),
  ('IQ', 'IRQ', 'Iraq', 'iq', true, 2050),
  ('IE', 'IRL', 'Ireland', 'ie', true, 2060),
  ('IM', 'IMN', 'Isle of Man', 'im', true, 2070),
  ('IL', 'ISR', 'Israel', 'il', true, 2080),
  ('IT', 'ITA', 'Italy', 'it', true, 2090),
  ('JM', 'JAM', 'Jamaica', 'jm', true, 2100),
  ('JP', 'JPN', 'Japan', 'jp', true, 2110),
  ('JE', 'JEY', 'Jersey', 'je', true, 2120),
  ('JO', 'JOR', 'Jordan', 'jo', true, 2130),
  ('KZ', 'KAZ', 'Kazakhstan', 'kz', true, 2140),
  ('KE', 'KEN', 'Kenya', 'ke', true, 2150),
  ('KI', 'KIR', 'Kiribati', 'ki', true, 2160),
  ('KG', 'KGZ', 'Kyrgyzstan', 'kg', true, 2170),
  ('LA', 'LAO', 'Laos', 'la', true, 2180),
  ('LV', 'LVA', 'Latvia', 'lv', true, 2190),
  ('LB', 'LBN', 'Lebanon', 'lb', true, 2200),
  ('LS', 'LSO', 'Lesotho', 'ls', true, 2210),
  ('LR', 'LBR', 'Liberia', 'lr', true, 2220),
  ('LY', 'LBY', 'Libya', 'ly', true, 2230),
  ('LI', 'LIE', 'Liechtenstein', 'li', true, 2240),
  ('LT', 'LTU', 'Lithuania', 'lt', true, 2250),
  ('LU', 'LUX', 'Luxembourg', 'lu', true, 2260),
  ('MO', 'MAC', 'Macao', 'mo', true, 2270),
  ('MG', 'MDG', 'Madagascar', 'mg', true, 2280),
  ('MW', 'MWI', 'Malawi', 'mw', true, 2290),
  ('MY', 'MYS', 'Malaysia', 'my', true, 2300),
  ('MV', 'MDV', 'Maldives', 'mv', true, 2310),
  ('ML', 'MLI', 'Mali', 'ml', true, 2320),
  ('MT', 'MLT', 'Malta', 'mt', true, 2330),
  ('MH', 'MHL', 'Marshall Islands', 'mh', true, 2340),
  ('MQ', 'MTQ', 'Martinique', 'mq', true, 2350),
  ('MR', 'MRT', 'Mauritania', 'mr', true, 2360),
  ('MU', 'MUS', 'Mauritius', 'mu', true, 2370),
  ('YT', 'MYT', 'Mayotte', 'yt', true, 2380),
  ('MX', 'MEX', 'Mexico', 'mx', true, 2390),
  ('FM', 'FSM', 'Micronesia', 'fm', true, 2400),
  ('MD', 'MDA', 'Moldova', 'md', true, 2410),
  ('MC', 'MCO', 'Monaco', 'mc', true, 2420),
  ('MN', 'MNG', 'Mongolia', 'mn', true, 2430),
  ('ME', 'MNE', 'Montenegro', 'me', true, 2440),
  ('MS', 'MSR', 'Montserrat', 'ms', true, 2450),
  ('MA', 'MAR', 'Morocco', 'ma', true, 2460),
  ('MZ', 'MOZ', 'Mozambique', 'mz', true, 2470),
  ('MM', 'MMR', 'Myanmar', 'mm', true, 2480),
  ('NA', 'NAM', 'Namibia', 'na', true, 2490),
  ('NR', 'NRU', 'Nauru', 'nr', true, 2500),
  ('NP', 'NPL', 'Nepal', 'np', true, 2510),
  ('NL', 'NLD', 'Netherlands', 'nl', true, 2520),
  ('NC', 'NCL', 'New Caledonia', 'nc', true, 2530),
  ('NZ', 'NZL', 'New Zealand', 'nz', true, 2540),
  ('NI', 'NIC', 'Nicaragua', 'ni', true, 2550),
  ('NE', 'NER', 'Niger', 'ne', true, 2560),
  ('NG', 'NGA', 'Nigeria', 'ng', true, 2570),
  ('NU', 'NIU', 'Niue', 'nu', true, 2580),
  ('NF', 'NFK', 'Norfolk Island', 'nf', true, 2590),
  ('KP', 'PRK', 'North Korea', 'kp', true, 2600),
  ('MK', 'MKD', 'North Macedonia', 'mk', true, 2610),
  ('MP', 'MNP', 'Northern Mariana Islands', 'mp', true, 2620),
  ('NO', 'NOR', 'Norway', 'no', true, 2630),
  ('PW', 'PLW', 'Palau', 'pw', true, 2640),
  ('PS', 'PSE', 'Palestine', 'ps', true, 2650),
  ('PA', 'PAN', 'Panama', 'pa', true, 2660),
  ('PG', 'PNG', 'Papua New Guinea', 'pg', true, 2670),
  ('PY', 'PRY', 'Paraguay', 'py', true, 2680),
  ('PE', 'PER', 'Peru', 'pe', true, 2690),
  ('PH', 'PHL', 'Philippines', 'ph', true, 2700),
  ('PN', 'PCN', 'Pitcairn Islands', 'pn', true, 2710),
  ('PL', 'POL', 'Poland', 'pl', true, 2720),
  ('PT', 'PRT', 'Portugal', 'pt', true, 2730),
  ('PR', 'PRI', 'Puerto Rico', 'pr', true, 2740),
  ('RE', 'REU', 'Réunion', 're', true, 2750),
  ('RO', 'ROU', 'Romania', 'ro', true, 2760),
  ('RU', 'RUS', 'Russia', 'ru', true, 2770),
  ('RW', 'RWA', 'Rwanda', 'rw', true, 2780),
  ('BL', 'BLM', 'Saint Barthélemy', 'bl', true, 2790),
  ('SH', 'SHN', 'Saint Helena, Ascension and Tristan da Cunha', 'sh', true, 2800),
  ('KN', 'KNA', 'Saint Kitts and Nevis', 'kn', true, 2810),
  ('LC', 'LCA', 'Saint Lucia', 'lc', true, 2820),
  ('MF', 'MAF', 'Saint Martin', 'mf', true, 2830),
  ('PM', 'SPM', 'Saint Pierre and Miquelon', 'pm', true, 2840),
  ('VC', 'VCT', 'Saint Vincent and the Grenadines', 'vc', true, 2850),
  ('WS', 'WSM', 'Samoa', 'ws', true, 2860),
  ('SM', 'SMR', 'San Marino', 'sm', true, 2870),
  ('ST', 'STP', 'São Tomé and Príncipe', 'st', true, 2880),
  ('SN', 'SEN', 'Senegal', 'sn', true, 2890),
  ('RS', 'SRB', 'Serbia', 'rs', true, 2900),
  ('SC', 'SYC', 'Seychelles', 'sc', true, 2910),
  ('SL', 'SLE', 'Sierra Leone', 'sl', true, 2920),
  ('SG', 'SGP', 'Singapore', 'sg', true, 2930),
  ('SX', 'SXM', 'Sint Maarten', 'sx', true, 2940),
  ('SK', 'SVK', 'Slovakia', 'sk', true, 2950),
  ('SI', 'SVN', 'Slovenia', 'si', true, 2960),
  ('SB', 'SLB', 'Solomon Islands', 'sb', true, 2970),
  ('SO', 'SOM', 'Somalia', 'so', true, 2980),
  ('ZA', 'ZAF', 'South Africa', 'za', true, 2990),
  ('GS', 'SGS', 'South Georgia and the South Sandwich Islands', 'gs', true, 3000),
  ('KR', 'KOR', 'South Korea', 'kr', true, 3010),
  ('SS', 'SSD', 'South Sudan', 'ss', true, 3020),
  ('ES', 'ESP', 'Spain', 'es', true, 3030),
  ('LK', 'LKA', 'Sri Lanka', 'lk', true, 3040),
  ('SD', 'SDN', 'Sudan', 'sd', true, 3050),
  ('SR', 'SUR', 'Suriname', 'sr', true, 3060),
  ('SJ', 'SJM', 'Svalbard and Jan Mayen', 'sj', true, 3070),
  ('SE', 'SWE', 'Sweden', 'se', true, 3080),
  ('CH', 'CHE', 'Switzerland', 'ch', true, 3090),
  ('SY', 'SYR', 'Syria', 'sy', true, 3100),
  ('TW', 'TWN', 'Taiwan', 'tw', true, 3110),
  ('TJ', 'TJK', 'Tajikistan', 'tj', true, 3120),
  ('TZ', 'TZA', 'Tanzania', 'tz', true, 3130),
  ('TH', 'THA', 'Thailand', 'th', true, 3140),
  ('TL', 'TLS', 'Timor-Leste', 'tl', true, 3150),
  ('TG', 'TGO', 'Togo', 'tg', true, 3160),
  ('TK', 'TKL', 'Tokelau', 'tk', true, 3170),
  ('TO', 'TON', 'Tonga', 'to', true, 3180),
  ('TT', 'TTO', 'Trinidad and Tobago', 'tt', true, 3190),
  ('TN', 'TUN', 'Tunisia', 'tn', true, 3200),
  ('TR', 'TUR', 'Turkey', 'tr', true, 3210),
  ('TM', 'TKM', 'Turkmenistan', 'tm', true, 3220),
  ('TC', 'TCA', 'Turks and Caicos Islands', 'tc', true, 3230),
  ('TV', 'TUV', 'Tuvalu', 'tv', true, 3240),
  ('VI', 'VIR', 'U.S. Virgin Islands', 'vi', true, 3250),
  ('UG', 'UGA', 'Uganda', 'ug', true, 3260),
  ('UA', 'UKR', 'Ukraine', 'ua', true, 3270),
  ('UM', 'UMI', 'United States Minor Outlying Islands', 'um', true, 3280),
  ('UY', 'URY', 'Uruguay', 'uy', true, 3290),
  ('UZ', 'UZB', 'Uzbekistan', 'uz', true, 3300),
  ('VU', 'VUT', 'Vanuatu', 'vu', true, 3310),
  ('VA', 'VAT', 'Vatican City', 'va', true, 3320),
  ('VE', 'VEN', 'Venezuela', 've', true, 3330),
  ('VN', 'VNM', 'Vietnam', 'vn', true, 3340),
  ('WF', 'WLF', 'Wallis and Futuna', 'wf', true, 3350),
  ('EH', 'ESH', 'Western Sahara', 'eh', true, 3360),
  ('YE', 'YEM', 'Yemen', 'ye', true, 3370),
  ('ZM', 'ZMB', 'Zambia', 'zm', true, 3380),
  ('ZW', 'ZWE', 'Zimbabwe', 'zw', true, 3390)
ON CONFLICT (code_alpha2) DO NOTHING;

NOTIFY pgrst, 'reload schema';

-- --------------------------------------------------------------------------
-- CMS Global Items — Countries verification queries (run after apply)
-- --------------------------------------------------------------------------
-- 1) Seed count & enabled count.
-- SELECT count(*) AS total_countries, count(*) FILTER (WHERE is_enabled) AS enabled_countries
-- FROM public.cms_global_countries;
-- Expected: 249 | 249
--
-- 2) Permission mappings.
-- SELECT p.code, r.slug FROM public.permissions p
-- INNER JOIN public.role_permissions rp ON rp.permission_id = p.id
-- INNER JOIN public.roles r ON r.id = rp.role_id
-- WHERE p.code = 'cms.global_items.manage' ORDER BY r.slug;
-- Expected: admin, super_admin
--
-- 3) Table grants — anon & authenticated SELECT only; no INSERT/UPDATE/DELETE.
-- SELECT
--   pg_catalog.has_table_privilege('authenticated','public.cms_global_countries','SELECT') AS auth_sel,
--   pg_catalog.has_table_privilege('authenticated','public.cms_global_countries','INSERT') AS auth_ins,
--   pg_catalog.has_table_privilege('authenticated','public.cms_global_countries','UPDATE') AS auth_upd,
--   pg_catalog.has_table_privilege('authenticated','public.cms_global_countries','DELETE') AS auth_del,
--   pg_catalog.has_table_privilege('anon','public.cms_global_countries','SELECT') AS anon_sel;
-- Expected: true / false / false / false / true
--
-- 4) RPC execute matrix.
-- SELECT p.proname,
--   pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
--   pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
-- FROM pg_catalog.pg_proc p
-- INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public' AND p.proname IN (
--   'public_list_enabled_global_countries',
--   'admin_list_cms_global_countries',
--   'admin_upsert_cms_global_country',
--   'admin_set_cms_global_country_enabled',
--   'admin_reorder_cms_global_countries'
-- ) ORDER BY p.proname;
-- Expected: public_list_enabled_global_countries anon+auth true; admin_* anon false auth true

-- ============================================================================
-- Phase 2 — Tours Database Foundation & Master Data
-- ============================================================================
-- Additive, idempotent migration:
--   1. Extends public.cms_destinations with parent_id hierarchy, destination_type,
--      translations JSONB, cover_media_asset_id, cycle guard, and audit trigger.
--      Preserves existing IDs, rows, grants, and cms.destinations.manage RLS.
--   2. Creates reusable & tour master tables:
--      - public.cms_tour_categories
--      - public.cms_tour_types
--      - public.cms_tour_themes
--      - public.cms_service_features (inclusion | exclusion | amenity)
--      - public.cms_cancellation_policies
--      - public.cms_guide_languages
--      - public.cms_pickup_locations
--   3. Creates minimal content-only public.tours parent table and relationship
--      join tables (no pricing, availability, inventory, cost, or booking cols).
--   4. Enforces RLS (public active/published SELECT only; no auth helpers in
--      anon policies), SELECT-only client grants on new tables, and audited
--      SECURITY DEFINER RPCs gated on super_admin or CMS cms.content.manage.
-- ============================================================================

-- --------------------------------------------------------------------------
-- 1. Merge-safe translation JSONB helper (preserves untouched sibling locales)
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cms_merge_translations(
  p_existing jsonb,
  p_patch jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_result jsonb := COALESCE(p_existing, '{}'::jsonb);
  v_locale text;
  v_payload jsonb;
  v_current jsonb;
BEGIN
  IF p_patch IS NULL OR pg_catalog.jsonb_typeof(p_patch) <> 'object' THEN
    RETURN v_result;
  END IF;

  IF pg_catalog.jsonb_typeof(v_result) <> 'object' THEN
    v_result := '{}'::jsonb;
  END IF;

  FOR v_locale, v_payload IN
    SELECT key, value FROM pg_catalog.jsonb_each(p_patch)
  LOOP
    v_locale := pg_catalog.lower(pg_catalog.btrim(v_locale));
    IF v_locale = '' OR v_locale = 'en' THEN
      CONTINUE;
    END IF;
    IF pg_catalog.jsonb_typeof(v_payload) <> 'object' THEN
      CONTINUE;
    END IF;
    v_current := COALESCE(v_result -> v_locale, '{}'::jsonb);
    IF pg_catalog.jsonb_typeof(v_current) <> 'object' THEN
      v_current := '{}'::jsonb;
    END IF;
    v_result := pg_catalog.jsonb_set(
      v_result,
      ARRAY[v_locale],
      v_current || v_payload,
      true
    );
  END LOOP;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.cms_merge_translations(jsonb, jsonb)
FROM PUBLIC, anon, authenticated, service_role;

-- --------------------------------------------------------------------------
-- 2. Additive upgrade to public.cms_destinations
-- --------------------------------------------------------------------------

ALTER TABLE public.cms_destinations
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.cms_destinations(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS destination_type text NOT NULL DEFAULT 'city',
  ADD COLUMN IF NOT EXISTS translations jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS cover_media_asset_id uuid REFERENCES public.cms_media_assets(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cms_destinations_type_chk'
      AND conrelid = 'public.cms_destinations'::regclass
  ) THEN
    ALTER TABLE public.cms_destinations
      ADD CONSTRAINT cms_destinations_type_chk
      CHECK (destination_type IN ('country', 'region', 'city', 'area'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cms_destinations_parent_not_self_chk'
      AND conrelid = 'public.cms_destinations'::regclass
  ) THEN
    ALTER TABLE public.cms_destinations
      ADD CONSTRAINT cms_destinations_parent_not_self_chk
      CHECK (parent_id IS NULL OR parent_id <> id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cms_destinations_translations_obj_chk'
      AND conrelid = 'public.cms_destinations'::regclass
  ) THEN
    ALTER TABLE public.cms_destinations
      ADD CONSTRAINT cms_destinations_translations_obj_chk
      CHECK (pg_catalog.jsonb_typeof(translations) = 'object');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS cms_destinations_parent_idx
  ON public.cms_destinations (parent_id, sort_order, name);

UPDATE public.cms_destinations
SET destination_type = 'country'
WHERE slug IN ('uae', 'egypt')
  AND parent_id IS NULL
  AND destination_type = 'city';

-- Prevent circular destination hierarchies (A -> B -> A)
CREATE OR REPLACE FUNCTION public.guard_cms_destinations_hierarchy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cursor uuid;
  v_depth integer := 0;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS NOT NULL AND NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'destination_parent_cycle' USING ERRCODE = '22023';
  END IF;

  v_cursor := NEW.parent_id;
  WHILE v_cursor IS NOT NULL LOOP
    v_depth := v_depth + 1;
    IF v_depth > 16 THEN
      RAISE EXCEPTION 'destination_hierarchy_too_deep' USING ERRCODE = '22023';
    END IF;
    IF NEW.id IS NOT NULL AND v_cursor = NEW.id THEN
      RAISE EXCEPTION 'destination_parent_cycle' USING ERRCODE = '22023';
    END IF;
    SELECT d.parent_id INTO v_cursor
    FROM public.cms_destinations d
    WHERE d.id = v_cursor;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_cms_destinations_hierarchy()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS cms_destinations_guard_hierarchy ON public.cms_destinations;
CREATE TRIGGER cms_destinations_guard_hierarchy
  BEFORE INSERT OR UPDATE OF parent_id ON public.cms_destinations
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_cms_destinations_hierarchy();

-- Same-transaction audit trail for cms_destinations mutations
CREATE OR REPLACE FUNCTION public.audit_cms_destinations_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_destinations%ROWTYPE;
  v_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_row := NEW;
    v_action := 'cms.destinations.create';
  ELSIF TG_OP = 'UPDATE' THEN
    v_row := NEW;
    v_action := 'cms.destinations.update';
  ELSIF TG_OP = 'DELETE' THEN
    v_row := OLD;
    v_action := 'cms.destinations.delete';
  ELSE
    RAISE EXCEPTION 'unsupported_destination_audit_operation' USING ERRCODE = '22023';
  END IF;

  PERFORM public.internal_write_audit_log(
    auth.uid(),
    NULL,
    v_action,
    'cms_destinations',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'slug', v_row.slug,
      'name', v_row.name,
      'destination_type', v_row.destination_type,
      'parent_id', v_row.parent_id,
      'is_active', v_row.is_active,
      'operation', pg_catalog.lower(TG_OP)
    )
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_cms_destinations_changes()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS cms_destinations_audit_changes ON public.cms_destinations;
CREATE TRIGGER cms_destinations_audit_changes
  AFTER INSERT OR UPDATE OR DELETE ON public.cms_destinations
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_cms_destinations_changes();

-- --------------------------------------------------------------------------
-- 3. Tour Categories (product classification)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cms_tour_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL
    CONSTRAINT cms_tour_categories_slug_chk
      CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 80),
  name text NOT NULL
    CONSTRAINT cms_tour_categories_name_chk
      CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  icon text NOT NULL DEFAULT 'category'
    CONSTRAINT cms_tour_categories_icon_chk
      CHECK (icon ~ '^[a-z0-9_]{2,64}$'),
  translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT cms_tour_categories_translations_chk
      CHECK (pg_catalog.jsonb_typeof(translations) = 'object'),
  is_enabled boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100
    CONSTRAINT cms_tour_categories_sort_chk
      CHECK (sort_order BETWEEN 0 AND 100000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT cms_tour_categories_slug_key UNIQUE (slug)
);

CREATE INDEX IF NOT EXISTS cms_tour_categories_enabled_sort_idx
  ON public.cms_tour_categories (is_enabled, sort_order, name);

DROP TRIGGER IF EXISTS cms_tour_categories_set_updated_at ON public.cms_tour_categories;
CREATE TRIGGER cms_tour_categories_set_updated_at
  BEFORE UPDATE ON public.cms_tour_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.cms_tour_categories FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_tour_categories TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_tour_categories TO service_role;

ALTER TABLE public.cms_tour_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_tour_categories_select_public ON public.cms_tour_categories;
CREATE POLICY cms_tour_categories_select_public
  ON public.cms_tour_categories
  FOR SELECT
  TO anon, authenticated
  USING (is_enabled = true);

DROP POLICY IF EXISTS cms_tour_categories_select_managers ON public.cms_tour_categories;
CREATE POLICY cms_tour_categories_select_managers
  ON public.cms_tour_categories
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- --------------------------------------------------------------------------
-- 4. Tour Types (delivery format — separate from categories)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cms_tour_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL
    CONSTRAINT cms_tour_types_slug_chk
      CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 80),
  name text NOT NULL
    CONSTRAINT cms_tour_types_name_chk
      CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  icon text NOT NULL DEFAULT 'tour'
    CONSTRAINT cms_tour_types_icon_chk
      CHECK (icon ~ '^[a-z0-9_]{2,64}$'),
  translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT cms_tour_types_translations_chk
      CHECK (pg_catalog.jsonb_typeof(translations) = 'object'),
  is_enabled boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100
    CONSTRAINT cms_tour_types_sort_chk
      CHECK (sort_order BETWEEN 0 AND 100000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT cms_tour_types_slug_key UNIQUE (slug)
);

CREATE INDEX IF NOT EXISTS cms_tour_types_enabled_sort_idx
  ON public.cms_tour_types (is_enabled, sort_order, name);

DROP TRIGGER IF EXISTS cms_tour_types_set_updated_at ON public.cms_tour_types;
CREATE TRIGGER cms_tour_types_set_updated_at
  BEFORE UPDATE ON public.cms_tour_types
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.cms_tour_types FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_tour_types TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_tour_types TO service_role;

ALTER TABLE public.cms_tour_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_tour_types_select_public ON public.cms_tour_types;
CREATE POLICY cms_tour_types_select_public
  ON public.cms_tour_types
  FOR SELECT
  TO anon, authenticated
  USING (is_enabled = true);

DROP POLICY IF EXISTS cms_tour_types_select_managers ON public.cms_tour_types;
CREATE POLICY cms_tour_types_select_managers
  ON public.cms_tour_types
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- --------------------------------------------------------------------------
-- 5. Tour Themes (many-to-many thematic tags)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cms_tour_themes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL
    CONSTRAINT cms_tour_themes_slug_chk
      CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 80),
  name text NOT NULL
    CONSTRAINT cms_tour_themes_name_chk
      CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  icon text NOT NULL DEFAULT 'auto_awesome'
    CONSTRAINT cms_tour_themes_icon_chk
      CHECK (icon ~ '^[a-z0-9_]{2,64}$'),
  translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT cms_tour_themes_translations_chk
      CHECK (pg_catalog.jsonb_typeof(translations) = 'object'),
  is_enabled boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100
    CONSTRAINT cms_tour_themes_sort_chk
      CHECK (sort_order BETWEEN 0 AND 100000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT cms_tour_themes_slug_key UNIQUE (slug)
);

CREATE INDEX IF NOT EXISTS cms_tour_themes_enabled_sort_idx
  ON public.cms_tour_themes (is_enabled, sort_order, name);

DROP TRIGGER IF EXISTS cms_tour_themes_set_updated_at ON public.cms_tour_themes;
CREATE TRIGGER cms_tour_themes_set_updated_at
  BEFORE UPDATE ON public.cms_tour_themes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.cms_tour_themes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_tour_themes TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_tour_themes TO service_role;

ALTER TABLE public.cms_tour_themes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_tour_themes_select_public ON public.cms_tour_themes;
CREATE POLICY cms_tour_themes_select_public
  ON public.cms_tour_themes
  FOR SELECT
  TO anon, authenticated
  USING (is_enabled = true);

DROP POLICY IF EXISTS cms_tour_themes_select_managers ON public.cms_tour_themes;
CREATE POLICY cms_tour_themes_select_managers
  ON public.cms_tour_themes
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- --------------------------------------------------------------------------
-- 6. Reusable Service Features (inclusions | exclusions | amenities)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cms_service_features (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL
    CONSTRAINT cms_service_features_kind_chk
      CHECK (kind IN ('inclusion', 'exclusion', 'amenity')),
  slug text NOT NULL
    CONSTRAINT cms_service_features_slug_chk
      CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 80),
  name text NOT NULL
    CONSTRAINT cms_service_features_name_chk
      CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  icon text NOT NULL DEFAULT 'check_circle'
    CONSTRAINT cms_service_features_icon_chk
      CHECK (icon ~ '^[a-z0-9_]{2,64}$'),
  translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT cms_service_features_translations_chk
      CHECK (pg_catalog.jsonb_typeof(translations) = 'object'),
  is_enabled boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100
    CONSTRAINT cms_service_features_sort_chk
      CHECK (sort_order BETWEEN 0 AND 100000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT cms_service_features_kind_slug_key UNIQUE (kind, slug)
);

CREATE INDEX IF NOT EXISTS cms_service_features_kind_enabled_sort_idx
  ON public.cms_service_features (kind, is_enabled, sort_order, name);

DROP TRIGGER IF EXISTS cms_service_features_set_updated_at ON public.cms_service_features;
CREATE TRIGGER cms_service_features_set_updated_at
  BEFORE UPDATE ON public.cms_service_features
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.cms_service_features FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_service_features TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_service_features TO service_role;

ALTER TABLE public.cms_service_features ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_service_features_select_public ON public.cms_service_features;
CREATE POLICY cms_service_features_select_public
  ON public.cms_service_features
  FOR SELECT
  TO anon, authenticated
  USING (is_enabled = true);

DROP POLICY IF EXISTS cms_service_features_select_managers ON public.cms_service_features;
CREATE POLICY cms_service_features_select_managers
  ON public.cms_service_features
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- --------------------------------------------------------------------------
-- 7. Reusable Cancellation Policies
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cms_cancellation_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL
    CONSTRAINT cms_cancellation_policies_slug_chk
      CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 80),
  name text NOT NULL
    CONSTRAINT cms_cancellation_policies_name_chk
      CHECK (char_length(btrim(name)) BETWEEN 2 AND 140),
  free_cancel_hours integer NULL
    CONSTRAINT cms_cancellation_policies_hours_chk
      CHECK (free_cancel_hours IS NULL OR free_cancel_hours BETWEEN 0 AND 8760),
  is_refundable boolean NOT NULL DEFAULT true,
  summary text NOT NULL DEFAULT ''
    CONSTRAINT cms_cancellation_policies_summary_chk
      CHECK (char_length(summary) <= 600),
  translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT cms_cancellation_policies_translations_chk
      CHECK (pg_catalog.jsonb_typeof(translations) = 'object'),
  is_enabled boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100
    CONSTRAINT cms_cancellation_policies_sort_chk
      CHECK (sort_order BETWEEN 0 AND 100000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT cms_cancellation_policies_slug_key UNIQUE (slug)
);

CREATE INDEX IF NOT EXISTS cms_cancellation_policies_enabled_sort_idx
  ON public.cms_cancellation_policies (is_enabled, sort_order, name);

DROP TRIGGER IF EXISTS cms_cancellation_policies_set_updated_at ON public.cms_cancellation_policies;
CREATE TRIGGER cms_cancellation_policies_set_updated_at
  BEFORE UPDATE ON public.cms_cancellation_policies
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.cms_cancellation_policies FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_cancellation_policies TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_cancellation_policies TO service_role;

ALTER TABLE public.cms_cancellation_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_cancellation_policies_select_public ON public.cms_cancellation_policies;
CREATE POLICY cms_cancellation_policies_select_public
  ON public.cms_cancellation_policies
  FOR SELECT
  TO anon, authenticated
  USING (is_enabled = true);

DROP POLICY IF EXISTS cms_cancellation_policies_select_managers ON public.cms_cancellation_policies;
CREATE POLICY cms_cancellation_policies_select_managers
  ON public.cms_cancellation_policies
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- --------------------------------------------------------------------------
-- 8. Guide Languages (independent from CMS translation UI languages)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cms_guide_languages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL
    CONSTRAINT cms_guide_languages_code_chk
      CHECK (code ~ '^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$'),
  name text NOT NULL
    CONSTRAINT cms_guide_languages_name_chk
      CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  native_name text NOT NULL DEFAULT ''
    CONSTRAINT cms_guide_languages_native_chk
      CHECK (char_length(native_name) <= 100),
  translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT cms_guide_languages_translations_chk
      CHECK (pg_catalog.jsonb_typeof(translations) = 'object'),
  is_enabled boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100
    CONSTRAINT cms_guide_languages_sort_chk
      CHECK (sort_order BETWEEN 0 AND 100000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT cms_guide_languages_code_key UNIQUE (code)
);

CREATE INDEX IF NOT EXISTS cms_guide_languages_enabled_sort_idx
  ON public.cms_guide_languages (is_enabled, sort_order, name);

DROP TRIGGER IF EXISTS cms_guide_languages_set_updated_at ON public.cms_guide_languages;
CREATE TRIGGER cms_guide_languages_set_updated_at
  BEFORE UPDATE ON public.cms_guide_languages
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.cms_guide_languages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_guide_languages TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_guide_languages TO service_role;

ALTER TABLE public.cms_guide_languages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_guide_languages_select_public ON public.cms_guide_languages;
CREATE POLICY cms_guide_languages_select_public
  ON public.cms_guide_languages
  FOR SELECT
  TO anon, authenticated
  USING (is_enabled = true);

DROP POLICY IF EXISTS cms_guide_languages_select_managers ON public.cms_guide_languages;
CREATE POLICY cms_guide_languages_select_managers
  ON public.cms_guide_languages
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- --------------------------------------------------------------------------
-- 9. Reusable Pickup Locations
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cms_pickup_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL
    CONSTRAINT cms_pickup_locations_slug_chk
      CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 80),
  name text NOT NULL
    CONSTRAINT cms_pickup_locations_name_chk
      CHECK (char_length(btrim(name)) BETWEEN 2 AND 160),
  destination_id uuid NULL REFERENCES public.cms_destinations(id) ON DELETE SET NULL,
  address text NOT NULL DEFAULT ''
    CONSTRAINT cms_pickup_locations_address_chk
      CHECK (char_length(address) <= 300),
  instructions text NOT NULL DEFAULT ''
    CONSTRAINT cms_pickup_locations_instructions_chk
      CHECK (char_length(instructions) <= 600),
  translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT cms_pickup_locations_translations_chk
      CHECK (pg_catalog.jsonb_typeof(translations) = 'object'),
  is_enabled boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100
    CONSTRAINT cms_pickup_locations_sort_chk
      CHECK (sort_order BETWEEN 0 AND 100000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT cms_pickup_locations_slug_key UNIQUE (slug)
);

CREATE INDEX IF NOT EXISTS cms_pickup_locations_dest_enabled_sort_idx
  ON public.cms_pickup_locations (destination_id, is_enabled, sort_order, name);

DROP TRIGGER IF EXISTS cms_pickup_locations_set_updated_at ON public.cms_pickup_locations;
CREATE TRIGGER cms_pickup_locations_set_updated_at
  BEFORE UPDATE ON public.cms_pickup_locations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.cms_pickup_locations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_pickup_locations TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_pickup_locations TO service_role;

ALTER TABLE public.cms_pickup_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cms_pickup_locations_select_public ON public.cms_pickup_locations;
CREATE POLICY cms_pickup_locations_select_public
  ON public.cms_pickup_locations
  FOR SELECT
  TO anon, authenticated
  USING (is_enabled = true);

DROP POLICY IF EXISTS cms_pickup_locations_select_managers ON public.cms_pickup_locations;
CREATE POLICY cms_pickup_locations_select_managers
  ON public.cms_pickup_locations
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- --------------------------------------------------------------------------
-- 10. Minimal Tours Content Foundation & Relationship Tables
--     (Content-only: NO pricing, availability, inventory, cost, or booking cols)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL
    CONSTRAINT tours_slug_chk
      CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 120),
  title text NOT NULL
    CONSTRAINT tours_title_chk
      CHECK (char_length(btrim(title)) BETWEEN 2 AND 200),
  status text NOT NULL DEFAULT 'draft'
    CONSTRAINT tours_status_chk
      CHECK (status IN ('draft', 'published', 'archived')),
  destination_id uuid NULL REFERENCES public.cms_destinations(id) ON DELETE RESTRICT,
  category_id uuid NULL REFERENCES public.cms_tour_categories(id) ON DELETE RESTRICT,
  tour_type_id uuid NULL REFERENCES public.cms_tour_types(id) ON DELETE RESTRICT,
  cancellation_policy_id uuid NULL REFERENCES public.cms_cancellation_policies(id) ON DELETE SET NULL,
  translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT tours_translations_chk
      CHECK (pg_catalog.jsonb_typeof(translations) = 'object'),
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT tours_slug_key UNIQUE (slug)
);

CREATE INDEX IF NOT EXISTS tours_status_dest_idx
  ON public.tours (status, destination_id);
CREATE INDEX IF NOT EXISTS tours_status_cat_type_idx
  ON public.tours (status, category_id, tour_type_id);

DROP TRIGGER IF EXISTS tours_set_updated_at ON public.tours;
CREATE TRIGGER tours_set_updated_at
  BEFORE UPDATE ON public.tours
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.tours FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tours TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tours TO service_role;

ALTER TABLE public.tours ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tours_select_published_public ON public.tours;
CREATE POLICY tours_select_published_public
  ON public.tours
  FOR SELECT
  TO anon, authenticated
  USING (status = 'published');

DROP POLICY IF EXISTS tours_select_managers ON public.tours;
CREATE POLICY tours_select_managers
  ON public.tours
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- Join: Tour <-> Destinations (multi-destination support)
CREATE TABLE IF NOT EXISTS public.tour_destinations (
  tour_id uuid NOT NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  destination_id uuid NOT NULL REFERENCES public.cms_destinations(id) ON DELETE RESTRICT,
  is_primary boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  PRIMARY KEY (tour_id, destination_id)
);

CREATE INDEX IF NOT EXISTS tour_destinations_dest_idx
  ON public.tour_destinations (destination_id, tour_id);

REVOKE ALL ON public.tour_destinations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tour_destinations TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_destinations TO service_role;
ALTER TABLE public.tour_destinations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_destinations_select_published ON public.tour_destinations;
CREATE POLICY tour_destinations_select_published
  ON public.tour_destinations
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tours t
      WHERE t.id = tour_destinations.tour_id AND t.status = 'published'
    )
  );

DROP POLICY IF EXISTS tour_destinations_select_managers ON public.tour_destinations;
CREATE POLICY tour_destinations_select_managers
  ON public.tour_destinations
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- Join: Tour <-> Themes
CREATE TABLE IF NOT EXISTS public.tour_themes (
  tour_id uuid NOT NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  theme_id uuid NOT NULL REFERENCES public.cms_tour_themes(id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 100,
  PRIMARY KEY (tour_id, theme_id)
);

CREATE INDEX IF NOT EXISTS tour_themes_theme_idx
  ON public.tour_themes (theme_id, tour_id);

REVOKE ALL ON public.tour_themes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tour_themes TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_themes TO service_role;
ALTER TABLE public.tour_themes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_themes_select_published ON public.tour_themes;
CREATE POLICY tour_themes_select_published
  ON public.tour_themes
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tours t
      WHERE t.id = tour_themes.tour_id AND t.status = 'published'
    )
  );

DROP POLICY IF EXISTS tour_themes_select_managers ON public.tour_themes;
CREATE POLICY tour_themes_select_managers
  ON public.tour_themes
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- Join: Tour <-> Service Features (inclusions / exclusions / amenities)
CREATE TABLE IF NOT EXISTS public.tour_features (
  tour_id uuid NOT NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  feature_id uuid NOT NULL REFERENCES public.cms_service_features(id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 100,
  PRIMARY KEY (tour_id, feature_id)
);

CREATE INDEX IF NOT EXISTS tour_features_feature_idx
  ON public.tour_features (feature_id, tour_id);

REVOKE ALL ON public.tour_features FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tour_features TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_features TO service_role;
ALTER TABLE public.tour_features ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_features_select_published ON public.tour_features;
CREATE POLICY tour_features_select_published
  ON public.tour_features
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tours t
      WHERE t.id = tour_features.tour_id AND t.status = 'published'
    )
  );

DROP POLICY IF EXISTS tour_features_select_managers ON public.tour_features;
CREATE POLICY tour_features_select_managers
  ON public.tour_features
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- Join: Tour <-> Guide Languages
CREATE TABLE IF NOT EXISTS public.tour_guide_languages (
  tour_id uuid NOT NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  guide_language_id uuid NOT NULL REFERENCES public.cms_guide_languages(id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 100,
  PRIMARY KEY (tour_id, guide_language_id)
);

CREATE INDEX IF NOT EXISTS tour_guide_languages_lang_idx
  ON public.tour_guide_languages (guide_language_id, tour_id);

REVOKE ALL ON public.tour_guide_languages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tour_guide_languages TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_guide_languages TO service_role;
ALTER TABLE public.tour_guide_languages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_guide_languages_select_published ON public.tour_guide_languages;
CREATE POLICY tour_guide_languages_select_published
  ON public.tour_guide_languages
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tours t
      WHERE t.id = tour_guide_languages.tour_id AND t.status = 'published'
    )
  );

DROP POLICY IF EXISTS tour_guide_languages_select_managers ON public.tour_guide_languages;
CREATE POLICY tour_guide_languages_select_managers
  ON public.tour_guide_languages
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- Join: Tour <-> Pickup Locations
CREATE TABLE IF NOT EXISTS public.tour_pickup_locations (
  tour_id uuid NOT NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  pickup_location_id uuid NOT NULL REFERENCES public.cms_pickup_locations(id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 100,
  PRIMARY KEY (tour_id, pickup_location_id)
);

CREATE INDEX IF NOT EXISTS tour_pickup_locations_loc_idx
  ON public.tour_pickup_locations (pickup_location_id, tour_id);

REVOKE ALL ON public.tour_pickup_locations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tour_pickup_locations TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_pickup_locations TO service_role;
ALTER TABLE public.tour_pickup_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_pickup_locations_select_published ON public.tour_pickup_locations;
CREATE POLICY tour_pickup_locations_select_published
  ON public.tour_pickup_locations
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tours t
      WHERE t.id = tour_pickup_locations.tour_id AND t.status = 'published'
    )
  );

DROP POLICY IF EXISTS tour_pickup_locations_select_managers ON public.tour_pickup_locations;
CREATE POLICY tour_pickup_locations_select_managers
  ON public.tour_pickup_locations
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- --------------------------------------------------------------------------
-- 11. Audited SECURITY DEFINER RPCs for Tour Master Data
--     Authorization: super_admin OR (CMS access + cms.content.manage)
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_cms_tour_master_data()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'categories', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c) ORDER BY c.sort_order, c.name)
      FROM public.cms_tour_categories c
    ), '[]'::jsonb),
    'types', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) ORDER BY t.sort_order, t.name)
      FROM public.cms_tour_types t
    ), '[]'::jsonb),
    'themes', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(th) ORDER BY th.sort_order, th.name)
      FROM public.cms_tour_themes th
    ), '[]'::jsonb),
    'features', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(f) ORDER BY f.kind, f.sort_order, f.name)
      FROM public.cms_service_features f
    ), '[]'::jsonb),
    'cancellationPolicies', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(cp) ORDER BY cp.sort_order, cp.name)
      FROM public.cms_cancellation_policies cp
    ), '[]'::jsonb),
    'guideLanguages', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(gl) ORDER BY gl.sort_order, gl.name)
      FROM public.cms_guide_languages gl
    ), '[]'::jsonb),
    'pickupLocations', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(pl) ORDER BY pl.sort_order, pl.name)
      FROM public.cms_pickup_locations pl
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_cms_tour_master_data()
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_cms_tour_master_data() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_cms_tour_taxonomy(
  p_entity text,
  p_id uuid,
  p_slug text,
  p_name text,
  p_icon text,
  p_translations jsonb,
  p_is_enabled boolean,
  p_sort_order integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_slug text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_slug, '')));
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_icon text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_icon, '')));
  v_sort integer := COALESCE(p_sort_order, 100);
  v_enabled boolean := COALESCE(p_is_enabled, true);
  v_row jsonb;
  v_target_id uuid;
  v_table_name text;
  v_action text;
BEGIN
  IF v_actor_id IS NULL OR NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_entity NOT IN ('category', 'type', 'theme') THEN
    RAISE EXCEPTION 'invalid_entity' USING ERRCODE = '22023';
  END IF;
  IF v_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR pg_catalog.char_length(v_slug) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'invalid_slug' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.char_length(v_name) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'invalid_name' USING ERRCODE = '22023';
  END IF;
  IF v_icon !~ '^[a-z0-9_]{2,64}$' THEN
    RAISE EXCEPTION 'invalid_icon' USING ERRCODE = '22023';
  END IF;
  IF v_sort < 0 OR v_sort > 100000 THEN
    RAISE EXCEPTION 'invalid_sort_order' USING ERRCODE = '22023';
  END IF;

  IF p_entity = 'category' THEN
    v_table_name := 'cms_tour_categories';
    IF p_id IS NULL THEN
      INSERT INTO public.cms_tour_categories (slug, name, icon, translations, is_enabled, sort_order, created_by, updated_by)
      VALUES (v_slug, v_name, v_icon, public.cms_merge_translations('{}'::jsonb, p_translations), v_enabled, v_sort, v_actor_id, v_actor_id)
      RETURNING id, pg_catalog.to_jsonb(cms_tour_categories.*) INTO v_target_id, v_row;
      v_action := 'cms.tour_categories.create';
    ELSE
      UPDATE public.cms_tour_categories
      SET slug = v_slug,
          name = v_name,
          icon = v_icon,
          translations = public.cms_merge_translations(translations, p_translations),
          is_enabled = v_enabled,
          sort_order = v_sort,
          updated_by = v_actor_id
      WHERE id = p_id
      RETURNING id, pg_catalog.to_jsonb(cms_tour_categories.*) INTO v_target_id, v_row;
      IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
      v_action := 'cms.tour_categories.update';
    END IF;
  ELSIF p_entity = 'type' THEN
    v_table_name := 'cms_tour_types';
    IF p_id IS NULL THEN
      INSERT INTO public.cms_tour_types (slug, name, icon, translations, is_enabled, sort_order, created_by, updated_by)
      VALUES (v_slug, v_name, v_icon, public.cms_merge_translations('{}'::jsonb, p_translations), v_enabled, v_sort, v_actor_id, v_actor_id)
      RETURNING id, pg_catalog.to_jsonb(cms_tour_types.*) INTO v_target_id, v_row;
      v_action := 'cms.tour_types.create';
    ELSE
      UPDATE public.cms_tour_types
      SET slug = v_slug,
          name = v_name,
          icon = v_icon,
          translations = public.cms_merge_translations(translations, p_translations),
          is_enabled = v_enabled,
          sort_order = v_sort,
          updated_by = v_actor_id
      WHERE id = p_id
      RETURNING id, pg_catalog.to_jsonb(cms_tour_types.*) INTO v_target_id, v_row;
      IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
      v_action := 'cms.tour_types.update';
    END IF;
  ELSE
    v_table_name := 'cms_tour_themes';
    IF p_id IS NULL THEN
      INSERT INTO public.cms_tour_themes (slug, name, icon, translations, is_enabled, sort_order, created_by, updated_by)
      VALUES (v_slug, v_name, v_icon, public.cms_merge_translations('{}'::jsonb, p_translations), v_enabled, v_sort, v_actor_id, v_actor_id)
      RETURNING id, pg_catalog.to_jsonb(cms_tour_themes.*) INTO v_target_id, v_row;
      v_action := 'cms.tour_themes.create';
    ELSE
      UPDATE public.cms_tour_themes
      SET slug = v_slug,
          name = v_name,
          icon = v_icon,
          translations = public.cms_merge_translations(translations, p_translations),
          is_enabled = v_enabled,
          sort_order = v_sort,
          updated_by = v_actor_id
      WHERE id = p_id
      RETURNING id, pg_catalog.to_jsonb(cms_tour_themes.*) INTO v_target_id, v_row;
      IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
      v_action := 'cms.tour_themes.update';
    END IF;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    v_action,
    v_table_name,
    v_target_id::text,
    pg_catalog.jsonb_build_object('slug', v_slug, 'name', v_name, 'is_enabled', v_enabled)
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_tour_taxonomy(text, uuid, text, text, text, jsonb, boolean, integer)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_tour_taxonomy(text, uuid, text, text, text, jsonb, boolean, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_cms_service_feature(
  p_id uuid,
  p_kind text,
  p_slug text,
  p_name text,
  p_icon text,
  p_translations jsonb,
  p_is_enabled boolean,
  p_sort_order integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_kind text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_kind, '')));
  v_slug text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_slug, '')));
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_icon text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_icon, '')));
  v_sort integer := COALESCE(p_sort_order, 100);
  v_enabled boolean := COALESCE(p_is_enabled, true);
  v_row jsonb;
  v_target_id uuid;
  v_action text;
BEGIN
  IF v_actor_id IS NULL OR NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_kind NOT IN ('inclusion', 'exclusion', 'amenity') THEN
    RAISE EXCEPTION 'invalid_kind' USING ERRCODE = '22023';
  END IF;
  IF v_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR pg_catalog.char_length(v_slug) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'invalid_slug' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.char_length(v_name) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'invalid_name' USING ERRCODE = '22023';
  END IF;
  IF v_icon !~ '^[a-z0-9_]{2,64}$' THEN
    RAISE EXCEPTION 'invalid_icon' USING ERRCODE = '22023';
  END IF;
  IF v_sort < 0 OR v_sort > 100000 THEN
    RAISE EXCEPTION 'invalid_sort_order' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.cms_service_features (kind, slug, name, icon, translations, is_enabled, sort_order, created_by, updated_by)
    VALUES (v_kind, v_slug, v_name, v_icon, public.cms_merge_translations('{}'::jsonb, p_translations), v_enabled, v_sort, v_actor_id, v_actor_id)
    RETURNING id, pg_catalog.to_jsonb(cms_service_features.*) INTO v_target_id, v_row;
    v_action := 'cms.service_features.create';
  ELSE
    UPDATE public.cms_service_features
    SET kind = v_kind,
        slug = v_slug,
        name = v_name,
        icon = v_icon,
        translations = public.cms_merge_translations(translations, p_translations),
        is_enabled = v_enabled,
        sort_order = v_sort,
        updated_by = v_actor_id
    WHERE id = p_id
    RETURNING id, pg_catalog.to_jsonb(cms_service_features.*) INTO v_target_id, v_row;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
    v_action := 'cms.service_features.update';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    v_action,
    'cms_service_features',
    v_target_id::text,
    pg_catalog.jsonb_build_object('kind', v_kind, 'slug', v_slug, 'name', v_name, 'is_enabled', v_enabled)
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_service_feature(uuid, text, text, text, text, jsonb, boolean, integer)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_service_feature(uuid, text, text, text, text, jsonb, boolean, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_cms_cancellation_policy(
  p_id uuid,
  p_slug text,
  p_name text,
  p_free_cancel_hours integer,
  p_is_refundable boolean,
  p_summary text,
  p_translations jsonb,
  p_is_enabled boolean,
  p_sort_order integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_slug text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_slug, '')));
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_summary text := pg_catalog.btrim(COALESCE(p_summary, ''));
  v_refundable boolean := COALESCE(p_is_refundable, true);
  v_hours integer := CASE WHEN v_refundable THEN p_free_cancel_hours ELSE NULL END;
  v_sort integer := COALESCE(p_sort_order, 100);
  v_enabled boolean := COALESCE(p_is_enabled, true);
  v_row jsonb;
  v_target_id uuid;
  v_action text;
BEGIN
  IF v_actor_id IS NULL OR NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR pg_catalog.char_length(v_slug) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'invalid_slug' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.char_length(v_name) NOT BETWEEN 2 AND 140 THEN
    RAISE EXCEPTION 'invalid_name' USING ERRCODE = '22023';
  END IF;
  IF v_hours IS NOT NULL AND (v_hours < 0 OR v_hours > 8760) THEN
    RAISE EXCEPTION 'invalid_free_cancel_hours' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.char_length(v_summary) > 600 THEN
    RAISE EXCEPTION 'invalid_summary' USING ERRCODE = '22023';
  END IF;
  IF v_sort < 0 OR v_sort > 100000 THEN
    RAISE EXCEPTION 'invalid_sort_order' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.cms_cancellation_policies (
      slug, name, free_cancel_hours, is_refundable, summary, translations, is_enabled, sort_order, created_by, updated_by
    )
    VALUES (
      v_slug, v_name, v_hours, v_refundable, v_summary,
      public.cms_merge_translations('{}'::jsonb, p_translations),
      v_enabled, v_sort, v_actor_id, v_actor_id
    )
    RETURNING id, pg_catalog.to_jsonb(cms_cancellation_policies.*) INTO v_target_id, v_row;
    v_action := 'cms.cancellation_policies.create';
  ELSE
    UPDATE public.cms_cancellation_policies
    SET slug = v_slug,
        name = v_name,
        free_cancel_hours = v_hours,
        is_refundable = v_refundable,
        summary = v_summary,
        translations = public.cms_merge_translations(translations, p_translations),
        is_enabled = v_enabled,
        sort_order = v_sort,
        updated_by = v_actor_id
    WHERE id = p_id
    RETURNING id, pg_catalog.to_jsonb(cms_cancellation_policies.*) INTO v_target_id, v_row;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
    v_action := 'cms.cancellation_policies.update';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    v_action,
    'cms_cancellation_policies',
    v_target_id::text,
    pg_catalog.jsonb_build_object('slug', v_slug, 'name', v_name, 'is_refundable', v_refundable, 'is_enabled', v_enabled)
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_cancellation_policy(uuid, text, text, integer, boolean, text, jsonb, boolean, integer)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_cancellation_policy(uuid, text, text, integer, boolean, text, jsonb, boolean, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_cms_guide_language(
  p_id uuid,
  p_code text,
  p_name text,
  p_native_name text,
  p_translations jsonb,
  p_is_enabled boolean,
  p_sort_order integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_code text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_code, '')));
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_native text := pg_catalog.btrim(COALESCE(p_native_name, ''));
  v_sort integer := COALESCE(p_sort_order, 100);
  v_enabled boolean := COALESCE(p_is_enabled, true);
  v_row jsonb;
  v_target_id uuid;
  v_action text;
BEGIN
  IF v_actor_id IS NULL OR NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_code !~ '^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$' THEN
    RAISE EXCEPTION 'invalid_code' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.char_length(v_name) NOT BETWEEN 2 AND 100 THEN
    RAISE EXCEPTION 'invalid_name' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.char_length(v_native) > 100 THEN
    RAISE EXCEPTION 'invalid_native_name' USING ERRCODE = '22023';
  END IF;
  IF v_sort < 0 OR v_sort > 100000 THEN
    RAISE EXCEPTION 'invalid_sort_order' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.cms_guide_languages (code, name, native_name, translations, is_enabled, sort_order, created_by, updated_by)
    VALUES (v_code, v_name, v_native, public.cms_merge_translations('{}'::jsonb, p_translations), v_enabled, v_sort, v_actor_id, v_actor_id)
    RETURNING id, pg_catalog.to_jsonb(cms_guide_languages.*) INTO v_target_id, v_row;
    v_action := 'cms.guide_languages.create';
  ELSE
    UPDATE public.cms_guide_languages
    SET code = v_code,
        name = v_name,
        native_name = v_native,
        translations = public.cms_merge_translations(translations, p_translations),
        is_enabled = v_enabled,
        sort_order = v_sort,
        updated_by = v_actor_id
    WHERE id = p_id
    RETURNING id, pg_catalog.to_jsonb(cms_guide_languages.*) INTO v_target_id, v_row;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
    v_action := 'cms.guide_languages.update';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    v_action,
    'cms_guide_languages',
    v_target_id::text,
    pg_catalog.jsonb_build_object('code', v_code, 'name', v_name, 'is_enabled', v_enabled)
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_guide_language(uuid, text, text, text, jsonb, boolean, integer)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_guide_language(uuid, text, text, text, jsonb, boolean, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_cms_pickup_location(
  p_id uuid,
  p_slug text,
  p_name text,
  p_destination_id uuid,
  p_address text,
  p_instructions text,
  p_translations jsonb,
  p_is_enabled boolean,
  p_sort_order integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_slug text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_slug, '')));
  v_name text := pg_catalog.btrim(COALESCE(p_name, ''));
  v_address text := pg_catalog.btrim(COALESCE(p_address, ''));
  v_instructions text := pg_catalog.btrim(COALESCE(p_instructions, ''));
  v_sort integer := COALESCE(p_sort_order, 100);
  v_enabled boolean := COALESCE(p_is_enabled, true);
  v_row jsonb;
  v_target_id uuid;
  v_action text;
BEGIN
  IF v_actor_id IS NULL OR NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR pg_catalog.char_length(v_slug) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'invalid_slug' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.char_length(v_name) NOT BETWEEN 2 AND 160 THEN
    RAISE EXCEPTION 'invalid_name' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.char_length(v_address) > 300 THEN
    RAISE EXCEPTION 'invalid_address' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.char_length(v_instructions) > 600 THEN
    RAISE EXCEPTION 'invalid_instructions' USING ERRCODE = '22023';
  END IF;
  IF v_sort < 0 OR v_sort > 100000 THEN
    RAISE EXCEPTION 'invalid_sort_order' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.cms_pickup_locations (
      slug, name, destination_id, address, instructions, translations, is_enabled, sort_order, created_by, updated_by
    )
    VALUES (
      v_slug, v_name, p_destination_id, v_address, v_instructions,
      public.cms_merge_translations('{}'::jsonb, p_translations),
      v_enabled, v_sort, v_actor_id, v_actor_id
    )
    RETURNING id, pg_catalog.to_jsonb(cms_pickup_locations.*) INTO v_target_id, v_row;
    v_action := 'cms.pickup_locations.create';
  ELSE
    UPDATE public.cms_pickup_locations
    SET slug = v_slug,
        name = v_name,
        destination_id = p_destination_id,
        address = v_address,
        instructions = v_instructions,
        translations = public.cms_merge_translations(translations, p_translations),
        is_enabled = v_enabled,
        sort_order = v_sort,
        updated_by = v_actor_id
    WHERE id = p_id
    RETURNING id, pg_catalog.to_jsonb(cms_pickup_locations.*) INTO v_target_id, v_row;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
    v_action := 'cms.pickup_locations.update';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    v_action,
    'cms_pickup_locations',
    v_target_id::text,
    pg_catalog.jsonb_build_object('slug', v_slug, 'name', v_name, 'destination_id', p_destination_id, 'is_enabled', v_enabled)
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_pickup_location(uuid, text, text, uuid, text, text, jsonb, boolean, integer)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_pickup_location(uuid, text, text, uuid, text, text, jsonb, boolean, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_cms_tour_master_enabled(
  p_entity text,
  p_id uuid,
  p_is_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_table_name text;
  v_updated integer := 0;
BEGIN
  IF v_actor_id IS NULL OR NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_id IS NULL OR p_is_enabled IS NULL THEN
    RAISE EXCEPTION 'invalid_arguments' USING ERRCODE = '22023';
  END IF;

  CASE p_entity
    WHEN 'category' THEN
      v_table_name := 'cms_tour_categories';
      UPDATE public.cms_tour_categories SET is_enabled = p_is_enabled, updated_by = v_actor_id WHERE id = p_id;
    WHEN 'type' THEN
      v_table_name := 'cms_tour_types';
      UPDATE public.cms_tour_types SET is_enabled = p_is_enabled, updated_by = v_actor_id WHERE id = p_id;
    WHEN 'theme' THEN
      v_table_name := 'cms_tour_themes';
      UPDATE public.cms_tour_themes SET is_enabled = p_is_enabled, updated_by = v_actor_id WHERE id = p_id;
    WHEN 'feature' THEN
      v_table_name := 'cms_service_features';
      UPDATE public.cms_service_features SET is_enabled = p_is_enabled, updated_by = v_actor_id WHERE id = p_id;
    WHEN 'cancellation_policy' THEN
      v_table_name := 'cms_cancellation_policies';
      UPDATE public.cms_cancellation_policies SET is_enabled = p_is_enabled, updated_by = v_actor_id WHERE id = p_id;
    WHEN 'guide_language' THEN
      v_table_name := 'cms_guide_languages';
      UPDATE public.cms_guide_languages SET is_enabled = p_is_enabled, updated_by = v_actor_id WHERE id = p_id;
    WHEN 'pickup_location' THEN
      v_table_name := 'cms_pickup_locations';
      UPDATE public.cms_pickup_locations SET is_enabled = p_is_enabled, updated_by = v_actor_id WHERE id = p_id;
    ELSE
      RAISE EXCEPTION 'invalid_entity' USING ERRCODE = '22023';
  END CASE;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'cms.tour_master.toggle_enabled',
    v_table_name,
    p_id::text,
    pg_catalog.jsonb_build_object('entity', p_entity, 'is_enabled', p_is_enabled)
  );

  RETURN pg_catalog.jsonb_build_object('id', p_id, 'is_enabled', p_is_enabled);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_cms_tour_master_enabled(text, uuid, boolean)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_cms_tour_master_enabled(text, uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_cms_tour_master(
  p_entity text,
  p_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_table_name text;
  v_deleted integer := 0;
BEGIN
  IF v_actor_id IS NULL OR NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_id IS NULL THEN
    RAISE EXCEPTION 'invalid_arguments' USING ERRCODE = '22023';
  END IF;

  CASE p_entity
    WHEN 'category' THEN
      v_table_name := 'cms_tour_categories';
      DELETE FROM public.cms_tour_categories WHERE id = p_id;
    WHEN 'type' THEN
      v_table_name := 'cms_tour_types';
      DELETE FROM public.cms_tour_types WHERE id = p_id;
    WHEN 'theme' THEN
      v_table_name := 'cms_tour_themes';
      DELETE FROM public.cms_tour_themes WHERE id = p_id;
    WHEN 'feature' THEN
      v_table_name := 'cms_service_features';
      DELETE FROM public.cms_service_features WHERE id = p_id;
    WHEN 'cancellation_policy' THEN
      v_table_name := 'cms_cancellation_policies';
      DELETE FROM public.cms_cancellation_policies WHERE id = p_id;
    WHEN 'guide_language' THEN
      v_table_name := 'cms_guide_languages';
      DELETE FROM public.cms_guide_languages WHERE id = p_id;
    WHEN 'pickup_location' THEN
      v_table_name := 'cms_pickup_locations';
      DELETE FROM public.cms_pickup_locations WHERE id = p_id;
    ELSE
      RAISE EXCEPTION 'invalid_entity' USING ERRCODE = '22023';
  END CASE;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  IF v_deleted = 0 THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'cms.tour_master.delete',
    v_table_name,
    p_id::text,
    pg_catalog.jsonb_build_object('entity', p_entity)
  );

  RETURN pg_catalog.jsonb_build_object('id', p_id, 'deleted', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_cms_tour_master(text, uuid)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_cms_tour_master(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reorder_cms_tour_master(
  p_entity text,
  p_ordered_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_table_name text;
  v_idx integer;
  v_id uuid;
  v_count integer := 0;
BEGIN
  IF v_actor_id IS NULL OR NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_ordered_ids IS NULL OR pg_catalog.array_length(p_ordered_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'invalid_arguments' USING ERRCODE = '22023';
  END IF;

  v_table_name := CASE p_entity
    WHEN 'category' THEN 'cms_tour_categories'
    WHEN 'type' THEN 'cms_tour_types'
    WHEN 'theme' THEN 'cms_tour_themes'
    WHEN 'feature' THEN 'cms_service_features'
    WHEN 'cancellation_policy' THEN 'cms_cancellation_policies'
    WHEN 'guide_language' THEN 'cms_guide_languages'
    WHEN 'pickup_location' THEN 'cms_pickup_locations'
    ELSE NULL
  END;

  IF v_table_name IS NULL THEN
    RAISE EXCEPTION 'invalid_entity' USING ERRCODE = '22023';
  END IF;

  FOR v_idx IN 1..pg_catalog.array_length(p_ordered_ids, 1) LOOP
    v_id := p_ordered_ids[v_idx];
    IF p_entity = 'category' THEN
      UPDATE public.cms_tour_categories SET sort_order = v_idx * 10, updated_by = v_actor_id WHERE id = v_id;
    ELSIF p_entity = 'type' THEN
      UPDATE public.cms_tour_types SET sort_order = v_idx * 10, updated_by = v_actor_id WHERE id = v_id;
    ELSIF p_entity = 'theme' THEN
      UPDATE public.cms_tour_themes SET sort_order = v_idx * 10, updated_by = v_actor_id WHERE id = v_id;
    ELSIF p_entity = 'feature' THEN
      UPDATE public.cms_service_features SET sort_order = v_idx * 10, updated_by = v_actor_id WHERE id = v_id;
    ELSIF p_entity = 'cancellation_policy' THEN
      UPDATE public.cms_cancellation_policies SET sort_order = v_idx * 10, updated_by = v_actor_id WHERE id = v_id;
    ELSIF p_entity = 'guide_language' THEN
      UPDATE public.cms_guide_languages SET sort_order = v_idx * 10, updated_by = v_actor_id WHERE id = v_id;
    ELSIF p_entity = 'pickup_location' THEN
      UPDATE public.cms_pickup_locations SET sort_order = v_idx * 10, updated_by = v_actor_id WHERE id = v_id;
    END IF;
    v_count := v_count + 1;
  END LOOP;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'cms.tour_master.reorder',
    v_table_name,
    p_entity,
    pg_catalog.jsonb_build_object('count', v_count)
  );

  RETURN pg_catalog.jsonb_build_object('updated', v_count);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reorder_cms_tour_master(text, uuid[])
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_reorder_cms_tour_master(text, uuid[]) TO authenticated;

-- --------------------------------------------------------------------------
-- 12. Idempotent Initial Seeds (matching existing project terminology)
-- --------------------------------------------------------------------------

INSERT INTO public.cms_tour_categories (slug, name, icon, is_enabled, sort_order)
VALUES
  ('adventure', 'Adventure', 'hiking', true, 10),
  ('cultural', 'Cultural', 'museum', true, 20),
  ('beach', 'Beach & Relax', 'beach_access', true, 30),
  ('city', 'City Tours', 'location_city', true, 40),
  ('wildlife', 'Wildlife', 'pets', true, 50),
  ('cruise', 'Cruise', 'directions_boat', true, 60),
  ('desert', 'Desert & Safari', 'landscape', true, 70),
  ('food-drink', 'Food & Drink', 'restaurant', true, 80)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.cms_tour_types (slug, name, icon, is_enabled, sort_order)
VALUES
  ('day-trip', 'Day Trip', 'today', true, 10),
  ('multi-day', 'Multi-Day Experience', 'date_range', true, 20),
  ('private', 'Private Tour', 'person', true, 30),
  ('shared', 'Shared Tour', 'groups', true, 40),
  ('guided', 'Guided Tour', 'record_voice_over', true, 50),
  ('self-guided', 'Self-Guided', 'directions_walk', true, 60),
  ('activity-ticket', 'Activity & Ticket', 'confirmation_number', true, 70)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.cms_tour_themes (slug, name, icon, is_enabled, sort_order)
VALUES
  ('family', 'Family Friendly', 'family_restroom', true, 10),
  ('adventure', 'Adventure', 'hiking', true, 20),
  ('cultural', 'Cultural & Heritage', 'account_balance', true, 30),
  ('luxury', 'Luxury', 'diamond', true, 40),
  ('romantic', 'Romantic', 'favorite', true, 50),
  ('photography', 'Photography', 'photo_camera', true, 60)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.cms_service_features (kind, slug, name, icon, is_enabled, sort_order)
VALUES
  -- Inclusions
  ('inclusion', 'complimentary-breakfast', 'Complimentary Breakfast', 'restaurant', true, 10),
  ('inclusion', 'lunch', 'Lunch', 'lunch_dining', true, 20),
  ('inclusion', 'dinner', 'Dinner', 'dinner_dining', true, 30),
  ('inclusion', 'transportation', 'Transportation', 'airport_shuttle', true, 40),
  ('inclusion', 'professional-tour-guide', 'Professional Tour Guide', 'person', true, 50),
  ('inclusion', 'hotel-pickup-dropoff', 'Hotel Pickup and Drop-off', 'hotel', true, 60),
  ('inclusion', 'entrance-fees', 'Entrance Fees', 'confirmation_number', true, 70),
  ('inclusion', 'wifi-access', 'WiFi Access', 'wifi', true, 80),
  ('inclusion', 'air-conditioning', 'Air Conditioning', 'ac_unit', true, 90),
  ('inclusion', 'parking', 'Parking', 'local_parking', true, 100),
  -- Exclusions
  ('exclusion', 'food-and-drinks', 'Food and drinks', 'no_meals', true, 10),
  ('exclusion', 'hotel-pickup-dropoff', 'Hotel pickup and drop-off', 'airport_shuttle', true, 20),
  ('exclusion', 'gratuities', 'Gratuities', 'payments', true, 30),
  ('exclusion', 'personal-expenses', 'Personal expenses', 'shopping_bag', true, 40),
  ('exclusion', 'travel-insurance', 'Travel insurance', 'health_and_safety', true, 50),
  ('exclusion', 'alcoholic-beverages', 'Alcoholic beverages', 'local_bar', true, 60),
  -- Amenities
  ('amenity', 'fast-track', 'Skip the Line / Fast Track', 'bolt', true, 10),
  ('amenity', 'wheelchair-accessible', 'Wheelchair Accessible', 'accessible', true, 20),
  ('amenity', 'audio-guide', 'Audio Guide', 'headphones', true, 30),
  ('amenity', 'bottled-water', 'Bottled Water', 'water_drop', true, 40)
ON CONFLICT (kind, slug) DO NOTHING;

INSERT INTO public.cms_cancellation_policies (slug, name, free_cancel_hours, is_refundable, summary, is_enabled, sort_order)
VALUES
  ('free-24h', 'Free Cancellation (24 Hours)', 24, true, 'Free cancellation up to 24 hours before the tour start time.', true, 10),
  ('free-48h', 'Free Cancellation (48 Hours)', 48, true, 'Free cancellation up to 48 hours before departure.', true, 20),
  ('free-72h', 'Free Cancellation (72 Hours)', 72, true, 'Free cancellation up to 72 hours before departure.', true, 30),
  ('free-7d', 'Free Cancellation (7 Days)', 168, true, 'Free cancellation up to 7 days before arrival.', true, 40),
  ('non-refundable', 'Non-Refundable', NULL, false, 'This experience is non-refundable and cannot be changed for any reason.', true, 50)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.cms_guide_languages (code, name, native_name, is_enabled, sort_order)
VALUES
  ('en', 'English', 'English', true, 10),
  ('ar', 'Arabic', 'العربية', true, 20),
  ('fr', 'French', 'Français', true, 30),
  ('es', 'Spanish', 'Español', true, 40),
  ('de', 'German', 'Deutsch', true, 50),
  ('ru', 'Russian', 'Русский', true, 60),
  ('it', 'Italian', 'Italiano', true, 70),
  ('zh', 'Chinese', '中文', true, 80)
ON CONFLICT (code) DO NOTHING;

NOTIFY pgrst, 'reload schema';

-- --------------------------------------------------------------------------
-- Phase 2 Tours Database Foundation & Master Data verification queries
-- --------------------------------------------------------------------------
-- 1) Master seed counts:
-- SELECT
--   (SELECT count(*) FROM public.cms_tour_categories) AS categories,
--   (SELECT count(*) FROM public.cms_tour_types) AS types,
--   (SELECT count(*) FROM public.cms_tour_themes) AS themes,
--   (SELECT count(*) FROM public.cms_service_features) AS features,
--   (SELECT count(*) FROM public.cms_cancellation_policies) AS policies,
--   (SELECT count(*) FROM public.cms_guide_languages) AS guide_languages;
-- Expected: 8 | 7 | 6 | 20 | 5 | 8
--
-- 2) Table grants — SELECT only for anon & authenticated on all new tables:
-- SELECT t,
--   pg_catalog.has_table_privilege('authenticated', t, 'SELECT') AS auth_sel,
--   pg_catalog.has_table_privilege('authenticated', t, 'INSERT') AS auth_ins,
--   pg_catalog.has_table_privilege('authenticated', t, 'UPDATE') AS auth_upd,
--   pg_catalog.has_table_privilege('authenticated', t, 'DELETE') AS auth_del,
--   pg_catalog.has_table_privilege('anon', t, 'SELECT') AS anon_sel
-- FROM unnest(ARRAY[
--   'public.cms_tour_categories','public.cms_tour_types','public.cms_tour_themes',
--   'public.cms_service_features','public.cms_cancellation_policies',
--   'public.cms_guide_languages','public.cms_pickup_locations','public.tours',
--   'public.tour_destinations','public.tour_themes','public.tour_features',
--   'public.tour_guide_languages','public.tour_pickup_locations'
-- ]) AS t;
-- Expected: true / false / false / false / true for every row
--
-- 3) RPC execute matrix — admin_* anon=false, authenticated=true:
-- SELECT p.proname,
--   pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
--   pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
-- FROM pg_catalog.pg_proc p
-- INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public' AND p.proname IN (
--   'admin_list_cms_tour_master_data',
--   'admin_upsert_cms_tour_taxonomy',
--   'admin_upsert_cms_service_feature',
--   'admin_upsert_cms_cancellation_policy',
--   'admin_upsert_cms_guide_language',
--   'admin_upsert_cms_pickup_location',
--   'admin_set_cms_tour_master_enabled',
--   'admin_delete_cms_tour_master',
--   'admin_reorder_cms_tour_master'
-- ) ORDER BY p.proname;
-- Expected: anon_exec = false, auth_exec = true for all rows

-- ============================================================================
-- Phase 3 — Tour Content Editor (Content-Only Schema & Audited RPCs)
-- ============================================================================
-- Additive, idempotent migration building on Phase 2:
--   1. Adds content-only fields to public.tours (descriptions, highlights,
--      duration, important/additional info, SEO). ZERO pricing, availability,
--      inventory, supplier-cost, or booking columns.
--   2. Enforces single primary destination rule on public.tour_destinations
--      via partial unique index (tours.destination_id = canonical primary).
--   3. Creates public.tour_itinerary_days (flat per-day translations JSONB).
--   4. Creates public.tour_media (tour-specific R2 gallery, primary image
--      constraint, flat per-image alt-text translations JSONB).
--   5. Enforces RLS (public read strictly published tours only; SELECT-only
--      client grants) and audited SECURITY DEFINER RPCs gated on super_admin
--      or CMS cms.content.manage.
-- ============================================================================

-- --------------------------------------------------------------------------
-- 1. Additive content-only columns on public.tours
-- --------------------------------------------------------------------------

ALTER TABLE public.tours
  ADD COLUMN IF NOT EXISTS short_description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS full_description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS highlights jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS duration_value integer NULL,
  ADD COLUMN IF NOT EXISTS duration_unit text NOT NULL DEFAULT 'hours',
  ADD COLUMN IF NOT EXISTS important_info text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS additional_info text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seo_title text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seo_description text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tours_short_description_chk'
      AND conrelid = 'public.tours'::regclass
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_short_description_chk
      CHECK (char_length(short_description) <= 500);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tours_full_description_chk'
      AND conrelid = 'public.tours'::regclass
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_full_description_chk
      CHECK (char_length(full_description) <= 20000);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tours_highlights_arr_chk'
      AND conrelid = 'public.tours'::regclass
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_highlights_arr_chk
      CHECK (pg_catalog.jsonb_typeof(highlights) = 'array');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tours_duration_value_chk'
      AND conrelid = 'public.tours'::regclass
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_duration_value_chk
      CHECK (duration_value IS NULL OR duration_value BETWEEN 1 AND 3650);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tours_duration_unit_chk'
      AND conrelid = 'public.tours'::regclass
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_duration_unit_chk
      CHECK (duration_unit IN ('minutes', 'hours', 'days', 'nights'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tours_important_info_chk'
      AND conrelid = 'public.tours'::regclass
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_important_info_chk
      CHECK (char_length(important_info) <= 8000);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tours_additional_info_chk'
      AND conrelid = 'public.tours'::regclass
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_additional_info_chk
      CHECK (char_length(additional_info) <= 8000);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tours_seo_title_chk'
      AND conrelid = 'public.tours'::regclass
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_seo_title_chk
      CHECK (char_length(seo_title) <= 160);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tours_seo_description_chk'
      AND conrelid = 'public.tours'::regclass
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_seo_description_chk
      CHECK (char_length(seo_description) <= 320);
  END IF;
END $$;

-- --------------------------------------------------------------------------
-- 2. Primary destination consistency constraint on public.tour_destinations
-- --------------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS tour_destinations_one_primary_idx
  ON public.tour_destinations (tour_id)
  WHERE is_primary = true;

-- --------------------------------------------------------------------------
-- 3. Tour Itinerary Days (flat per-day translations JSONB)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tour_itinerary_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  day_number integer NOT NULL
    CONSTRAINT tour_itinerary_days_number_chk
      CHECK (day_number BETWEEN 1 AND 365),
  title text NOT NULL
    CONSTRAINT tour_itinerary_days_title_chk
      CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  description text NOT NULL DEFAULT ''
    CONSTRAINT tour_itinerary_days_description_chk
      CHECK (char_length(description) <= 8000),
  activities jsonb NOT NULL DEFAULT '[]'::jsonb
    CONSTRAINT tour_itinerary_days_activities_chk
      CHECK (pg_catalog.jsonb_typeof(activities) = 'array'),
  translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT tour_itinerary_days_translations_chk
      CHECK (pg_catalog.jsonb_typeof(translations) = 'object'),
  sort_order integer NOT NULL DEFAULT 100
    CONSTRAINT tour_itinerary_days_sort_chk
      CHECK (sort_order BETWEEN 0 AND 100000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tour_itinerary_days_tour_day_key UNIQUE (tour_id, day_number) DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX IF NOT EXISTS tour_itinerary_days_tour_order_idx
  ON public.tour_itinerary_days (tour_id, sort_order, day_number);

DROP TRIGGER IF EXISTS tour_itinerary_days_set_updated_at ON public.tour_itinerary_days;
CREATE TRIGGER tour_itinerary_days_set_updated_at
  BEFORE UPDATE ON public.tour_itinerary_days
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.tour_itinerary_days FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tour_itinerary_days TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_itinerary_days TO service_role;

ALTER TABLE public.tour_itinerary_days ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_itinerary_days_select_published ON public.tour_itinerary_days;
CREATE POLICY tour_itinerary_days_select_published
  ON public.tour_itinerary_days
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tours t
      WHERE t.id = tour_itinerary_days.tour_id AND t.status = 'published'
    )
  );

DROP POLICY IF EXISTS tour_itinerary_days_select_managers ON public.tour_itinerary_days;
CREATE POLICY tour_itinerary_days_select_managers
  ON public.tour_itinerary_days
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- --------------------------------------------------------------------------
-- 4. Tour Media (tour-specific R2 gallery, primary image & alt translations)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tour_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  media_asset_id uuid NOT NULL REFERENCES public.cms_media_assets(id) ON DELETE RESTRICT,
  is_primary boolean NOT NULL DEFAULT false,
  alt_text text NOT NULL DEFAULT ''
    CONSTRAINT tour_media_alt_text_chk
      CHECK (char_length(alt_text) <= 240),
  translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT tour_media_translations_chk
      CHECK (pg_catalog.jsonb_typeof(translations) = 'object'),
  sort_order integer NOT NULL DEFAULT 100
    CONSTRAINT tour_media_sort_chk
      CHECK (sort_order BETWEEN 0 AND 100000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tour_media_tour_asset_key UNIQUE (tour_id, media_asset_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS tour_media_one_primary_idx
  ON public.tour_media (tour_id)
  WHERE is_primary = true;

CREATE INDEX IF NOT EXISTS tour_media_tour_order_idx
  ON public.tour_media (tour_id, is_primary DESC, sort_order, created_at);

DROP TRIGGER IF EXISTS tour_media_set_updated_at ON public.tour_media;
CREATE TRIGGER tour_media_set_updated_at
  BEFORE UPDATE ON public.tour_media
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.tour_media FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tour_media TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_media TO service_role;

ALTER TABLE public.tour_media ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_media_select_published ON public.tour_media;
CREATE POLICY tour_media_select_published
  ON public.tour_media
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tours t
      WHERE t.id = tour_media.tour_id AND t.status = 'published'
    )
  );

DROP POLICY IF EXISTS tour_media_select_managers ON public.tour_media;
CREATE POLICY tour_media_select_managers
  ON public.tour_media
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

-- --------------------------------------------------------------------------
-- 5. Audited SECURITY DEFINER RPCs for Tour Content Management
--    Authorization: super_admin OR (CMS access + cms.content.manage)
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_cms_tours(
  p_search text DEFAULT NULL,
  p_status text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_search text := NULLIF(pg_catalog.btrim(COALESCE(p_search, '')), '');
  v_status text := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_status, ''))), '');
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_status IS NOT NULL AND v_status NOT IN ('draft', 'published', 'archived') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;

  RETURN COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', t.id,
        'slug', t.slug,
        'title', t.title,
        'status', t.status,
        'destination_id', t.destination_id,
        'destination_name', d.name,
        'category_id', t.category_id,
        'category_name', c.name,
        'tour_type_id', t.tour_type_id,
        'tour_type_name', tt.name,
        'duration_value', t.duration_value,
        'duration_unit', t.duration_unit,
        'primary_media_object_key', pm.object_key,
        'translations', t.translations,
        'published_at', t.published_at,
        'created_at', t.created_at,
        'updated_at', t.updated_at
      )
      ORDER BY t.updated_at DESC, t.title ASC
    )
    FROM public.tours t
    LEFT JOIN public.cms_destinations d ON d.id = t.destination_id
    LEFT JOIN public.cms_tour_categories c ON c.id = t.category_id
    LEFT JOIN public.cms_tour_types tt ON tt.id = t.tour_type_id
    LEFT JOIN LATERAL (
      SELECT ma.object_key
      FROM public.tour_media tm
      INNER JOIN public.cms_media_assets ma ON ma.id = tm.media_asset_id
      WHERE tm.tour_id = t.id
      ORDER BY tm.is_primary DESC, tm.sort_order ASC, tm.created_at ASC
      LIMIT 1
    ) pm ON true
    WHERE (v_status IS NULL OR t.status = v_status)
      AND (
        v_search IS NULL
        OR t.title ILIKE '%' || v_search || '%'
        OR t.slug ILIKE '%' || v_search || '%'
      )
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_cms_tours(text, text)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_cms_tours(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_cms_tour(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tour public.tours%ROWTYPE;
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_id IS NULL THEN
    RAISE EXCEPTION 'invalid_id' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_tour FROM public.tours WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'tour', pg_catalog.to_jsonb(v_tour),
    'additionalDestinationIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(td.destination_id ORDER BY td.sort_order ASC, td.destination_id ASC)
      FROM public.tour_destinations td
      WHERE td.tour_id = v_tour.id
        AND td.is_primary = false
        AND (v_tour.destination_id IS NULL OR td.destination_id <> v_tour.destination_id)
    ), '[]'::jsonb),
    'themeIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(th.theme_id ORDER BY th.sort_order ASC, th.theme_id ASC)
      FROM public.tour_themes th
      WHERE th.tour_id = v_tour.id
    ), '[]'::jsonb),
    'featureIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(tf.feature_id ORDER BY tf.sort_order ASC, tf.feature_id ASC)
      FROM public.tour_features tf
      WHERE tf.tour_id = v_tour.id
    ), '[]'::jsonb),
    'guideLanguageIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(tgl.guide_language_id ORDER BY tgl.sort_order ASC, tgl.guide_language_id ASC)
      FROM public.tour_guide_languages tgl
      WHERE tgl.tour_id = v_tour.id
    ), '[]'::jsonb),
    'pickupLocationIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(tpl.pickup_location_id ORDER BY tpl.sort_order ASC, tpl.pickup_location_id ASC)
      FROM public.tour_pickup_locations tpl
      WHERE tpl.tour_id = v_tour.id
    ), '[]'::jsonb),
    'itineraryDays', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.to_jsonb(tid)
        ORDER BY tid.sort_order ASC, tid.day_number ASC
      )
      FROM public.tour_itinerary_days tid
      WHERE tid.tour_id = v_tour.id
    ), '[]'::jsonb),
    'media', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', tm.id,
          'tour_id', tm.tour_id,
          'media_asset_id', tm.media_asset_id,
          'is_primary', tm.is_primary,
          'alt_text', tm.alt_text,
          'translations', tm.translations,
          'sort_order', tm.sort_order,
          'object_key', ma.object_key,
          'original_filename', ma.original_filename
        )
        ORDER BY tm.is_primary DESC, tm.sort_order ASC, tm.created_at ASC
      )
      FROM public.tour_media tm
      INNER JOIN public.cms_media_assets ma ON ma.id = tm.media_asset_id
      WHERE tm.tour_id = v_tour.id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_cms_tour(uuid)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_cms_tour(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_cms_tour(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_id uuid;
  v_is_new boolean := false;
  v_slug text;
  v_service_code text;
  v_existing_service_code text;
  v_title text;
  v_short_desc text;
  v_full_desc text;
  v_highlights jsonb;
  v_duration_val integer;
  v_duration_unit text;
  v_important_info text;
  v_additional_info text;
  v_seo_title text;
  v_seo_desc text;
  v_dest_id uuid;
  v_cat_id uuid;
  v_type_id uuid;
  v_policy_id uuid;
  v_translations jsonb;
  v_idx integer;
  v_uuid uuid;
  v_item jsonb;
  v_day_id uuid;
  v_existing_day_tr jsonb;
  v_media_id uuid;
  v_media_asset_id uuid;
  v_existing_media_tr jsonb;
  v_primary_assigned boolean := false;
  v_has_media boolean := false;
  v_kept_day_ids uuid[] := ARRAY[]::uuid[];
  v_kept_asset_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF v_actor_id IS NULL OR NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_payload IS NULL OR pg_catalog.jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;

  v_id := NULLIF(pg_catalog.btrim(COALESCE(p_payload ->> 'id', '')), '')::uuid;
  v_slug := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_payload ->> 'slug', '')));
  v_service_code := NULLIF(pg_catalog.btrim(COALESCE(p_payload ->> 'service_code', '')), '');
  v_title := pg_catalog.btrim(COALESCE(p_payload ->> 'title', ''));
  v_short_desc := pg_catalog.btrim(COALESCE(p_payload ->> 'short_description', ''));
  v_full_desc := pg_catalog.btrim(COALESCE(p_payload ->> 'full_description', ''));
  v_highlights := COALESCE(p_payload -> 'highlights', '[]'::jsonb);
  v_duration_val := CASE
    WHEN NULLIF(pg_catalog.btrim(COALESCE(p_payload ->> 'duration_value', '')), '') IS NULL THEN NULL
    ELSE (p_payload ->> 'duration_value')::integer
  END;
  v_duration_unit := pg_catalog.lower(pg_catalog.btrim(COALESCE(NULLIF(p_payload ->> 'duration_unit', ''), 'hours')));
  v_important_info := pg_catalog.btrim(COALESCE(p_payload ->> 'important_info', ''));
  v_additional_info := pg_catalog.btrim(COALESCE(p_payload ->> 'additional_info', ''));
  v_seo_title := pg_catalog.btrim(COALESCE(p_payload ->> 'seo_title', ''));
  v_seo_desc := pg_catalog.btrim(COALESCE(p_payload ->> 'seo_description', ''));
  v_dest_id := NULLIF(pg_catalog.btrim(COALESCE(p_payload ->> 'destination_id', '')), '')::uuid;
  v_cat_id := NULLIF(pg_catalog.btrim(COALESCE(p_payload ->> 'category_id', '')), '')::uuid;
  v_type_id := NULLIF(pg_catalog.btrim(COALESCE(p_payload ->> 'tour_type_id', '')), '')::uuid;
  v_policy_id := NULLIF(pg_catalog.btrim(COALESCE(p_payload ->> 'cancellation_policy_id', '')), '')::uuid;
  v_translations := COALESCE(p_payload -> 'translations', '{}'::jsonb);

  IF v_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR pg_catalog.char_length(v_slug) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'invalid_slug' USING ERRCODE = '22023';
  END IF;
  IF v_service_code IS NOT NULL AND (
    pg_catalog.char_length(v_service_code) NOT BETWEEN 2 AND 80
    OR v_service_code !~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$'
  ) THEN
    RAISE EXCEPTION 'invalid_service_code' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.char_length(v_title) NOT BETWEEN 2 AND 200 THEN
    RAISE EXCEPTION 'invalid_title' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.jsonb_typeof(v_highlights) <> 'array' THEN
    RAISE EXCEPTION 'invalid_highlights' USING ERRCODE = '22023';
  END IF;
  IF v_duration_unit NOT IN ('minutes', 'hours', 'days', 'nights') THEN
    RAISE EXCEPTION 'invalid_duration_unit' USING ERRCODE = '22023';
  END IF;
  IF v_duration_val IS NOT NULL AND (v_duration_val < 1 OR v_duration_val > 3650) THEN
    RAISE EXCEPTION 'invalid_duration_value' USING ERRCODE = '22023';
  END IF;

  IF v_id IS NULL THEN
    v_is_new := true;
    INSERT INTO public.tours (
      slug, title, status, destination_id, category_id, tour_type_id,
      cancellation_policy_id, short_description, full_description, highlights,
      duration_value, duration_unit, important_info, additional_info,
      seo_title, seo_description, translations, created_by, updated_by
    )
    VALUES (
      v_slug, v_title, 'draft', v_dest_id, v_cat_id, v_type_id,
      v_policy_id, v_short_desc, v_full_desc, v_highlights,
      v_duration_val, v_duration_unit, v_important_info, v_additional_info,
      v_seo_title, v_seo_desc,
      public.cms_merge_translations('{}'::jsonb, v_translations),
      v_actor_id, v_actor_id
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.tours
    SET slug = v_slug,
        title = v_title,
        destination_id = v_dest_id,
        category_id = v_cat_id,
        tour_type_id = v_type_id,
        cancellation_policy_id = v_policy_id,
        short_description = v_short_desc,
        full_description = v_full_desc,
        highlights = v_highlights,
        duration_value = v_duration_val,
        duration_unit = v_duration_unit,
        important_info = v_important_info,
        additional_info = v_additional_info,
        seo_title = v_seo_title,
        seo_description = v_seo_desc,
        translations = public.cms_merge_translations(translations, v_translations),
        updated_by = v_actor_id
    WHERE id = v_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  -- Synchronize tour_destinations with canonical primary tours.destination_id
  DELETE FROM public.tour_destinations WHERE tour_id = v_id;
  IF v_dest_id IS NOT NULL THEN
    INSERT INTO public.tour_destinations (tour_id, destination_id, is_primary, sort_order)
    VALUES (v_id, v_dest_id, true, 10);
  END IF;
  IF pg_catalog.jsonb_typeof(p_payload -> 'additional_destination_ids') = 'array' THEN
    v_idx := 20;
    FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_payload -> 'additional_destination_ids') LOOP
      v_uuid := NULLIF(pg_catalog.btrim(COALESCE(v_item #>> '{}', '')), '')::uuid;
      IF v_uuid IS NOT NULL AND (v_dest_id IS NULL OR v_uuid <> v_dest_id) THEN
        INSERT INTO public.tour_destinations (tour_id, destination_id, is_primary, sort_order)
        VALUES (v_id, v_uuid, false, v_idx)
        ON CONFLICT (tour_id, destination_id) DO NOTHING;
        v_idx := v_idx + 10;
      END IF;
    END LOOP;
  END IF;

  -- Synchronize tour_themes
  DELETE FROM public.tour_themes WHERE tour_id = v_id;
  IF pg_catalog.jsonb_typeof(p_payload -> 'theme_ids') = 'array' THEN
    v_idx := 10;
    FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_payload -> 'theme_ids') LOOP
      v_uuid := NULLIF(pg_catalog.btrim(COALESCE(v_item #>> '{}', '')), '')::uuid;
      IF v_uuid IS NOT NULL THEN
        INSERT INTO public.tour_themes (tour_id, theme_id, sort_order)
        VALUES (v_id, v_uuid, v_idx)
        ON CONFLICT (tour_id, theme_id) DO NOTHING;
        v_idx := v_idx + 10;
      END IF;
    END LOOP;
  END IF;

  -- Synchronize tour_features (inclusions / exclusions / amenities)
  DELETE FROM public.tour_features WHERE tour_id = v_id;
  IF pg_catalog.jsonb_typeof(p_payload -> 'feature_ids') = 'array' THEN
    v_idx := 10;
    FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_payload -> 'feature_ids') LOOP
      v_uuid := NULLIF(pg_catalog.btrim(COALESCE(v_item #>> '{}', '')), '')::uuid;
      IF v_uuid IS NOT NULL THEN
        INSERT INTO public.tour_features (tour_id, feature_id, sort_order)
        VALUES (v_id, v_uuid, v_idx)
        ON CONFLICT (tour_id, feature_id) DO NOTHING;
        v_idx := v_idx + 10;
      END IF;
    END LOOP;
  END IF;

  -- Synchronize tour_guide_languages
  DELETE FROM public.tour_guide_languages WHERE tour_id = v_id;
  IF pg_catalog.jsonb_typeof(p_payload -> 'guide_language_ids') = 'array' THEN
    v_idx := 10;
    FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_payload -> 'guide_language_ids') LOOP
      v_uuid := NULLIF(pg_catalog.btrim(COALESCE(v_item #>> '{}', '')), '')::uuid;
      IF v_uuid IS NOT NULL THEN
        INSERT INTO public.tour_guide_languages (tour_id, guide_language_id, sort_order)
        VALUES (v_id, v_uuid, v_idx)
        ON CONFLICT (tour_id, guide_language_id) DO NOTHING;
        v_idx := v_idx + 10;
      END IF;
    END LOOP;
  END IF;

  -- Synchronize tour_pickup_locations
  DELETE FROM public.tour_pickup_locations WHERE tour_id = v_id;
  IF pg_catalog.jsonb_typeof(p_payload -> 'pickup_location_ids') = 'array' THEN
    v_idx := 10;
    FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_payload -> 'pickup_location_ids') LOOP
      v_uuid := NULLIF(pg_catalog.btrim(COALESCE(v_item #>> '{}', '')), '')::uuid;
      IF v_uuid IS NOT NULL THEN
        INSERT INTO public.tour_pickup_locations (tour_id, pickup_location_id, sort_order)
        VALUES (v_id, v_uuid, v_idx)
        ON CONFLICT (tour_id, pickup_location_id) DO NOTHING;
        v_idx := v_idx + 10;
      END IF;
    END LOOP;
  END IF;

  -- Synchronize tour_itinerary_days (merge-safe translations per existing row)
  IF pg_catalog.jsonb_typeof(p_payload -> 'itinerary_days') = 'array' THEN
    v_idx := 0;
    FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_payload -> 'itinerary_days') LOOP
      v_idx := v_idx + 1;
      v_day_id := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'id', '')), '')::uuid;
      v_existing_day_tr := '{}'::jsonb;

      IF v_day_id IS NOT NULL THEN
        SELECT d.translations INTO v_existing_day_tr
        FROM public.tour_itinerary_days d
        WHERE d.id = v_day_id AND d.tour_id = v_id;
      END IF;

      IF v_day_id IS NOT NULL AND FOUND THEN
        UPDATE public.tour_itinerary_days
        SET day_number = v_idx,
            title = pg_catalog.btrim(COALESCE(v_item ->> 'title', '')),
            description = pg_catalog.btrim(COALESCE(v_item ->> 'description', '')),
            activities = COALESCE(v_item -> 'activities', '[]'::jsonb),
            translations = public.cms_merge_translations(v_existing_day_tr, COALESCE(v_item -> 'translations', '{}'::jsonb)),
            sort_order = v_idx * 10
        WHERE id = v_day_id AND tour_id = v_id;
        v_kept_day_ids := pg_catalog.array_append(v_kept_day_ids, v_day_id);
      ELSE
        INSERT INTO public.tour_itinerary_days (
          tour_id, day_number, title, description, activities, translations, sort_order
        )
        VALUES (
          v_id,
          v_idx,
          pg_catalog.btrim(COALESCE(v_item ->> 'title', '')),
          pg_catalog.btrim(COALESCE(v_item ->> 'description', '')),
          COALESCE(v_item -> 'activities', '[]'::jsonb),
          public.cms_merge_translations('{}'::jsonb, COALESCE(v_item -> 'translations', '{}'::jsonb)),
          v_idx * 10
        )
        RETURNING id INTO v_day_id;
        v_kept_day_ids := pg_catalog.array_append(v_kept_day_ids, v_day_id);
      END IF;
    END LOOP;

    DELETE FROM public.tour_itinerary_days
    WHERE tour_id = v_id
      AND NOT (id = ANY(v_kept_day_ids));
  END IF;

  -- Synchronize tour_media (merge-safe alt translations + single primary image)
  IF pg_catalog.jsonb_typeof(p_payload -> 'media') = 'array' THEN
    UPDATE public.tour_media
    SET is_primary = false
    WHERE tour_id = v_id;

    v_idx := 0;
    FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_payload -> 'media') LOOP
      v_media_asset_id := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'media_asset_id', '')), '')::uuid;
      IF v_media_asset_id IS NULL THEN
        CONTINUE;
      END IF;
      v_idx := v_idx + 1;
      v_has_media := true;

      SELECT tm.id, tm.translations INTO v_media_id, v_existing_media_tr
      FROM public.tour_media tm
      WHERE tm.tour_id = v_id AND tm.media_asset_id = v_media_asset_id;

      IF FOUND THEN
        UPDATE public.tour_media
        SET is_primary = (NOT v_primary_assigned AND COALESCE((v_item ->> 'is_primary')::boolean, false)),
            alt_text = pg_catalog.btrim(COALESCE(v_item ->> 'alt_text', '')),
            translations = public.cms_merge_translations(v_existing_media_tr, COALESCE(v_item -> 'translations', '{}'::jsonb)),
            sort_order = v_idx * 10
        WHERE id = v_media_id;
      ELSE
        INSERT INTO public.tour_media (
          tour_id, media_asset_id, is_primary, alt_text, translations, sort_order
        )
        VALUES (
          v_id,
          v_media_asset_id,
          (NOT v_primary_assigned AND COALESCE((v_item ->> 'is_primary')::boolean, false)),
          pg_catalog.btrim(COALESCE(v_item ->> 'alt_text', '')),
          public.cms_merge_translations('{}'::jsonb, COALESCE(v_item -> 'translations', '{}'::jsonb)),
          v_idx * 10
        );
      END IF;

      IF NOT v_primary_assigned AND COALESCE((v_item ->> 'is_primary')::boolean, false) THEN
        v_primary_assigned := true;
      END IF;
      v_kept_asset_ids := pg_catalog.array_append(v_kept_asset_ids, v_media_asset_id);
    END LOOP;

    DELETE FROM public.tour_media
    WHERE tour_id = v_id
      AND NOT (media_asset_id = ANY(v_kept_asset_ids));

    -- Guarantee a primary image if at least one media item exists
    IF v_has_media AND NOT v_primary_assigned THEN
      UPDATE public.tour_media
      SET is_primary = true
      WHERE id = (
        SELECT tm.id FROM public.tour_media tm
        WHERE tm.tour_id = v_id
        ORDER BY tm.sort_order ASC, tm.created_at ASC
        LIMIT 1
      );
    END IF;
  END IF;

  -- Synchronize tour_variations (Phase 5: dynamic user-defined variations)
  IF pg_catalog.jsonb_typeof(p_payload -> 'variations') = 'array' THEN
    PERFORM public.internal_sync_tour_variations(v_id, p_payload -> 'variations');
  END IF;

  -- Synchronize price card display controls & operator-managed service code
  IF NOT v_is_new AND (p_payload ? 'service_code') THEN
    SELECT service_code INTO v_existing_service_code
    FROM public.tours
    WHERE id = v_id;

    IF v_existing_service_code IS NOT NULL AND v_service_code IS NULL THEN
      RAISE EXCEPTION 'service_code_cannot_be_cleared' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.tours
  SET service_code = CASE
        WHEN p_payload ? 'service_code' THEN v_service_code
        ELSE service_code
      END,
      show_price_badge = CASE
        WHEN p_payload ? 'show_price_badge' THEN COALESCE((p_payload ->> 'show_price_badge')::boolean, false)
        ELSE show_price_badge
      END,
      show_new_badge = CASE
        WHEN p_payload ? 'show_new_badge' THEN COALESCE((p_payload ->> 'show_new_badge')::boolean, false)
        ELSE show_new_badge
      END,
      price_badge_text = CASE
        WHEN p_payload ? 'price_badge_text' THEN pg_catalog.btrim(COALESCE(p_payload ->> 'price_badge_text', ''))
        ELSE price_badge_text
      END,
      price_tooltip = CASE
        WHEN p_payload ? 'price_tooltip' THEN pg_catalog.btrim(COALESCE(p_payload ->> 'price_tooltip', ''))
        ELSE price_tooltip
      END
  WHERE id = v_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    CASE WHEN v_is_new THEN 'cms.tours.create' ELSE 'cms.tours.update' END,
    'tours',
    v_id::text,
    pg_catalog.jsonb_build_object(
      'slug', v_slug,
      'title', v_title,
      'destination_id', v_dest_id
    )
  );

  RETURN public.admin_get_cms_tour(v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_cms_tour(jsonb)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_cms_tour(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_cms_tour_status(
  p_id uuid,
  p_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_status text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_status, '')));
  v_tour public.tours%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL OR NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_id IS NULL OR v_status NOT IN ('draft', 'published', 'archived') THEN
    RAISE EXCEPTION 'invalid_arguments' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_tour FROM public.tours WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Enforce essential English content before publishing (Spanish is never mandatory)
  IF v_status = 'published' THEN
    IF pg_catalog.char_length(pg_catalog.btrim(v_tour.title)) < 2 THEN
      RAISE EXCEPTION 'publish_requires_title' USING ERRCODE = '22023';
    END IF;
    IF pg_catalog.char_length(pg_catalog.btrim(v_tour.short_description)) < 10 THEN
      RAISE EXCEPTION 'publish_requires_short_description' USING ERRCODE = '22023';
    END IF;
    IF v_tour.destination_id IS NULL THEN
      RAISE EXCEPTION 'publish_requires_destination' USING ERRCODE = '22023';
    END IF;
    IF v_tour.category_id IS NULL THEN
      RAISE EXCEPTION 'publish_requires_category' USING ERRCODE = '22023';
    END IF;
    IF v_tour.tour_type_id IS NULL THEN
      RAISE EXCEPTION 'publish_requires_tour_type' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.tours
  SET status = v_status,
      published_at = CASE
        WHEN v_status = 'published' THEN COALESCE(published_at, now())
        ELSE published_at
      END,
      updated_by = v_actor_id
  WHERE id = p_id
  RETURNING * INTO v_tour;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'cms.tours.status_change',
    'tours',
    p_id::text,
    pg_catalog.jsonb_build_object('slug', v_tour.slug, 'status', v_status)
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', v_tour.id,
    'status', v_tour.status,
    'published_at', v_tour.published_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_cms_tour_status(uuid, text)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_cms_tour_status(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- --------------------------------------------------------------------------
-- Phase 3 Tour Content Editor verification queries
-- --------------------------------------------------------------------------
-- 1) New tables & grants (SELECT only for anon & authenticated):
-- SELECT t,
--   pg_catalog.has_table_privilege('authenticated', t, 'SELECT') AS auth_sel,
--   pg_catalog.has_table_privilege('authenticated', t, 'INSERT') AS auth_ins,
--   pg_catalog.has_table_privilege('authenticated', t, 'UPDATE') AS auth_upd,
--   pg_catalog.has_table_privilege('authenticated', t, 'DELETE') AS auth_del,
--   pg_catalog.has_table_privilege('anon', t, 'SELECT') AS anon_sel,
--   pg_catalog.has_table_privilege('anon', t, 'INSERT') AS anon_ins
-- FROM unnest(ARRAY['public.tour_itinerary_days','public.tour_media']) AS t;
-- Expected: true / false / false / false / true / false
--
-- 2) Single-primary partial unique indexes:
-- SELECT indexname FROM pg_indexes
-- WHERE schemaname = 'public'
--   AND indexname IN ('tour_destinations_one_primary_idx', 'tour_media_one_primary_idx');
-- Expected: both indexes present
--
-- 3) Phase 3 RPC execute matrix (anon=false, authenticated=true):
-- SELECT p.proname,
--   pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
--   pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
-- FROM pg_catalog.pg_proc p
-- INNER JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public' AND p.proname IN (
--   'admin_list_cms_tours',
--   'admin_get_cms_tour',
--   'admin_save_cms_tour',
--   'admin_set_cms_tour_status'
-- ) ORDER BY p.proname;
-- Expected: anon_exec = false, auth_exec = true for all 4 rows

-- ==========================================================================
-- PHASE 5: DYNAMIC TOUR VARIATIONS (ADDITIVE, IDEMPOTENT)
-- ==========================================================================

CREATE TABLE IF NOT EXISTS public.tour_variations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  slug text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  media_asset_id uuid NULL REFERENCES public.cms_media_assets(id) ON DELETE SET NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  translations jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tour_variations_tour_slug_uniq UNIQUE (tour_id, slug),
  CONSTRAINT tour_variations_name_nonempty CHECK (pg_catalog.char_length(pg_catalog.btrim(name)) >= 1),
  CONSTRAINT tour_variations_slug_nonempty CHECK (pg_catalog.char_length(pg_catalog.btrim(slug)) >= 1),
  CONSTRAINT tour_variations_default_requires_active CHECK (NOT is_default OR is_active)
);

CREATE UNIQUE INDEX IF NOT EXISTS tour_variations_one_default_idx
  ON public.tour_variations (tour_id)
  WHERE is_default = true;

CREATE INDEX IF NOT EXISTS tour_variations_tour_sort_idx
  ON public.tour_variations (tour_id, sort_order ASC, created_at ASC);

DROP TRIGGER IF EXISTS set_updated_at ON public.tour_variations;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.tour_variations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.tour_variations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_variations_select_public ON public.tour_variations;
CREATE POLICY tour_variations_select_public
  ON public.tour_variations
  FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1 FROM public.tours t
      WHERE t.id = tour_id AND t.status = 'published'
    )
  );

DROP POLICY IF EXISTS tour_variations_select_cms_managers ON public.tour_variations;
CREATE POLICY tour_variations_select_cms_managers
  ON public.tour_variations
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

REVOKE ALL ON TABLE public.tour_variations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.tour_variations TO anon, authenticated;
GRANT ALL ON TABLE public.tour_variations TO service_role;

CREATE OR REPLACE FUNCTION public.internal_sync_tour_variations(
  p_tour_id uuid,
  p_variations jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_idx integer := 0;
  v_item jsonb;
  v_var_id uuid;
  v_slug text;
  v_name text;
  v_desc text;
  v_media_asset_id uuid;
  v_is_active boolean;
  v_is_default boolean;
  v_existing_tr jsonb;
  v_default_assigned boolean := false;
  v_has_active boolean := false;
  v_kept_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF p_tour_id IS NULL OR pg_catalog.jsonb_typeof(p_variations) <> 'array' THEN
    RETURN;
  END IF;

  -- Clear default flag first so partial unique index never collides during reorder/switch
  UPDATE public.tour_variations
  SET is_default = false
  WHERE tour_id = p_tour_id;

  FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_variations) LOOP
    v_idx := v_idx + 1;
    v_var_id := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'id', '')), '')::uuid;
    v_slug := pg_catalog.lower(pg_catalog.btrim(COALESCE(v_item ->> 'slug', '')));
    v_name := pg_catalog.btrim(COALESCE(v_item ->> 'name', ''));
    v_desc := pg_catalog.btrim(COALESCE(v_item ->> 'description', ''));
    v_media_asset_id := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'media_asset_id', '')), '')::uuid;
    v_is_active := COALESCE((v_item ->> 'is_active')::boolean, true);
    v_is_default := v_is_active AND NOT v_default_assigned AND COALESCE((v_item ->> 'is_default')::boolean, false);

    IF pg_catalog.char_length(v_name) < 1 OR pg_catalog.char_length(v_slug) < 1 THEN
      RAISE EXCEPTION 'invalid_variation' USING ERRCODE = '22023';
    END IF;

    IF v_is_active THEN
      v_has_active := true;
    END IF;
    IF v_is_default THEN
      v_default_assigned := true;
    END IF;

    v_existing_tr := '{}'::jsonb;
    IF v_var_id IS NOT NULL THEN
      SELECT tv.translations INTO v_existing_tr
      FROM public.tour_variations tv
      WHERE tv.id = v_var_id AND tv.tour_id = p_tour_id;
    END IF;

    IF v_var_id IS NOT NULL AND FOUND THEN
      UPDATE public.tour_variations
      SET slug = v_slug,
          name = v_name,
          description = v_desc,
          media_asset_id = v_media_asset_id,
          sort_order = v_idx * 10,
          is_active = v_is_active,
          is_default = v_is_default,
          translations = public.cms_merge_translations(v_existing_tr, COALESCE(v_item -> 'translations', '{}'::jsonb))
      WHERE id = v_var_id AND tour_id = p_tour_id;
      v_kept_ids := pg_catalog.array_append(v_kept_ids, v_var_id);
    ELSE
      INSERT INTO public.tour_variations (
        tour_id, slug, name, description, media_asset_id, sort_order, is_active, is_default, translations
      )
      VALUES (
        p_tour_id,
        v_slug,
        v_name,
        v_desc,
        v_media_asset_id,
        v_idx * 10,
        v_is_active,
        v_is_default,
        public.cms_merge_translations('{}'::jsonb, COALESCE(v_item -> 'translations', '{}'::jsonb))
      )
      RETURNING id INTO v_var_id;
      v_kept_ids := pg_catalog.array_append(v_kept_ids, v_var_id);
    END IF;
  END LOOP;

  DELETE FROM public.tour_variations
  WHERE tour_id = p_tour_id
    AND NOT (id = ANY(v_kept_ids));

  -- If active variations exist and none was explicitly default, promote the first active one by sort_order
  IF v_has_active AND NOT v_default_assigned THEN
    UPDATE public.tour_variations
    SET is_default = true
    WHERE id = (
      SELECT tv.id
      FROM public.tour_variations tv
      WHERE tv.tour_id = p_tour_id AND tv.is_active = true
      ORDER BY tv.sort_order ASC, tv.created_at ASC
      LIMIT 1
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.internal_sync_tour_variations(uuid, jsonb)
FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_get_cms_tour(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tour public.tours%ROWTYPE;
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_id IS NULL THEN
    RAISE EXCEPTION 'invalid_id' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_tour FROM public.tours WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'tour', pg_catalog.to_jsonb(v_tour),
    'additionalDestinationIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(td.destination_id ORDER BY td.sort_order ASC, td.destination_id ASC)
      FROM public.tour_destinations td
      WHERE td.tour_id = v_tour.id
        AND td.is_primary = false
        AND (v_tour.destination_id IS NULL OR td.destination_id <> v_tour.destination_id)
    ), '[]'::jsonb),
    'themeIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(th.theme_id ORDER BY th.sort_order ASC, th.theme_id ASC)
      FROM public.tour_themes th
      WHERE th.tour_id = v_tour.id
    ), '[]'::jsonb),
    'featureIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(tf.feature_id ORDER BY tf.sort_order ASC, tf.feature_id ASC)
      FROM public.tour_features tf
      WHERE tf.tour_id = v_tour.id
    ), '[]'::jsonb),
    'guideLanguageIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(tgl.guide_language_id ORDER BY tgl.sort_order ASC, tgl.guide_language_id ASC)
      FROM public.tour_guide_languages tgl
      WHERE tgl.tour_id = v_tour.id
    ), '[]'::jsonb),
    'pickupLocationIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(tpl.pickup_location_id ORDER BY tpl.sort_order ASC, tpl.pickup_location_id ASC)
      FROM public.tour_pickup_locations tpl
      WHERE tpl.tour_id = v_tour.id
    ), '[]'::jsonb),
    'itineraryDays', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.to_jsonb(tid)
        ORDER BY tid.sort_order ASC, tid.day_number ASC
      )
      FROM public.tour_itinerary_days tid
      WHERE tid.tour_id = v_tour.id
    ), '[]'::jsonb),
    'media', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', tm.id,
          'tour_id', tm.tour_id,
          'media_asset_id', tm.media_asset_id,
          'is_primary', tm.is_primary,
          'alt_text', tm.alt_text,
          'translations', tm.translations,
          'sort_order', tm.sort_order,
          'object_key', ma.object_key,
          'original_filename', ma.original_filename
        )
        ORDER BY tm.is_primary DESC, tm.sort_order ASC, tm.created_at ASC
      )
      FROM public.tour_media tm
      INNER JOIN public.cms_media_assets ma ON ma.id = tm.media_asset_id
      WHERE tm.tour_id = v_tour.id
    ), '[]'::jsonb),
    'variations', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', tv.id,
          'tour_id', tv.tour_id,
          'slug', tv.slug,
          'name', tv.name,
          'description', tv.description,
          'media_asset_id', tv.media_asset_id,
          'sort_order', tv.sort_order,
          'is_active', tv.is_active,
          'is_default', tv.is_default,
          'translations', tv.translations,
          'object_key', ma.object_key,
          'original_filename', ma.original_filename
        )
        ORDER BY tv.sort_order ASC, tv.created_at ASC
      )
      FROM public.tour_variations tv
      LEFT JOIN public.cms_media_assets ma ON ma.id = tv.media_asset_id
      WHERE tv.tour_id = v_tour.id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_cms_tour(uuid)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_cms_tour(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- --------------------------------------------------------------------------
-- Phase 5 Dynamic Tour Variations verification queries
-- --------------------------------------------------------------------------
-- 1) Table grants (SELECT only for anon & authenticated):
-- SELECT
--   pg_catalog.has_table_privilege('authenticated', 'public.tour_variations', 'SELECT') AS auth_sel,
--   pg_catalog.has_table_privilege('authenticated', 'public.tour_variations', 'INSERT') AS auth_ins,
--   pg_catalog.has_table_privilege('authenticated', 'public.tour_variations', 'UPDATE') AS auth_upd,
--   pg_catalog.has_table_privilege('authenticated', 'public.tour_variations', 'DELETE') AS auth_del,
--   pg_catalog.has_table_privilege('anon', 'public.tour_variations', 'SELECT') AS anon_sel;
-- Expected: true / false / false / false / true
--
-- 2) Single-default partial unique index:
-- SELECT indexname FROM pg_indexes
-- WHERE schemaname = 'public' AND indexname = 'tour_variations_one_default_idx';
-- Expected: 1 row
--
-- 3) Internal sync helper not callable by client roles:
-- SELECT
--   pg_catalog.has_function_privilege('anon', 'public.internal_sync_tour_variations(uuid, jsonb)', 'EXECUTE') AS anon_exec,
--   pg_catalog.has_function_privilege('authenticated', 'public.internal_sync_tour_variations(uuid, jsonb)', 'EXECUTE') AS auth_exec;
-- Expected: false / false

-- ==========================================================================
-- PHASE 5B: TOUR PRICE CARD DISPLAY CONTROLS (ADDITIVE, CONTENT-ONLY)
-- ==========================================================================

ALTER TABLE public.tours
  ADD COLUMN IF NOT EXISTS show_price_badge boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS show_new_badge boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS price_badge_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS price_tooltip text NOT NULL DEFAULT '';

-- Re-assert empty defaults in case an earlier draft of this patch already created
-- price_tooltip with a fabricated default. Existing row values are not modified.
ALTER TABLE public.tours
  ALTER COLUMN show_price_badge SET DEFAULT false,
  ALTER COLUMN show_new_badge SET DEFAULT false,
  ALTER COLUMN price_badge_text SET DEFAULT '',
  ALTER COLUMN price_tooltip SET DEFAULT '';

-- ==========================================================================
-- PHASE 8: INDEPENDENT TOUR VARIANT GROUPS (REPLACES INLINE TOUR VARIATIONS)
-- ==========================================================================
-- Connects 2+ independent public.tours rows as sibling variants (e.g. Standard,
-- VIP, Private). Each tour belongs to at most one group; each group has exactly
-- one primary tour, ordered translatable pill labels (en/es/ar), SELECT-only
-- client grants, and audited SECURITY DEFINER RPCs.
-- Note: public.tour_variations is intentionally retained for backward
-- compatibility and legacy ?variant= migration verification.

CREATE TABLE IF NOT EXISTS public.tour_variant_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tour_variant_group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.tour_variant_groups(id) ON DELETE CASCADE,
  tour_id uuid NOT NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  pill_label text NOT NULL,
  translations jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  legacy_variation_slug text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tour_variant_group_members_tour_uniq UNIQUE (tour_id),
  CONSTRAINT tour_variant_group_members_pill_nonempty CHECK (pg_catalog.char_length(pg_catalog.btrim(pill_label)) >= 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS tour_variant_group_members_one_primary_idx
  ON public.tour_variant_group_members (group_id)
  WHERE is_primary = true;

CREATE INDEX IF NOT EXISTS tour_variant_group_members_group_sort_idx
  ON public.tour_variant_group_members (group_id, sort_order ASC, created_at ASC);

DROP TRIGGER IF EXISTS set_updated_at ON public.tour_variant_groups;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.tour_variant_groups
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_updated_at ON public.tour_variant_group_members;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.tour_variant_group_members
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.tour_variant_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tour_variant_group_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_variant_groups_select_public ON public.tour_variant_groups;
CREATE POLICY tour_variant_groups_select_public
  ON public.tour_variant_groups
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.tour_variant_group_members m
      INNER JOIN public.tours t ON t.id = m.tour_id
      WHERE m.group_id = tour_variant_groups.id
        AND t.status = 'published'
    )
  );

DROP POLICY IF EXISTS tour_variant_groups_select_managers ON public.tour_variant_groups;
CREATE POLICY tour_variant_groups_select_managers
  ON public.tour_variant_groups
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

DROP POLICY IF EXISTS tour_variant_group_members_select_public ON public.tour_variant_group_members;
CREATE POLICY tour_variant_group_members_select_public
  ON public.tour_variant_group_members
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.tours t
      WHERE t.id = tour_variant_group_members.tour_id
        AND t.status = 'published'
    )
  );

DROP POLICY IF EXISTS tour_variant_group_members_select_managers ON public.tour_variant_group_members;
CREATE POLICY tour_variant_group_members_select_managers
  ON public.tour_variant_group_members
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  );

REVOKE ALL ON TABLE public.tour_variant_groups FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.tour_variant_groups TO anon, authenticated;
GRANT ALL ON TABLE public.tour_variant_groups TO service_role;

REVOKE ALL ON TABLE public.tour_variant_group_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.tour_variant_group_members TO anon, authenticated;
GRANT ALL ON TABLE public.tour_variant_group_members TO service_role;

CREATE OR REPLACE FUNCTION public.internal_build_tour_variant_group_json(p_group_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'id', g.id,
    'name', g.name,
    'members', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', m.id,
          'tourId', m.tour_id,
          'slug', t.slug,
          'title', t.title,
          'status', t.status,
          'pillLabel', m.pill_label,
          'translations', m.translations,
          'sortOrder', m.sort_order,
          'isPrimary', m.is_primary,
          'legacyVariationSlug', m.legacy_variation_slug
        )
        ORDER BY m.sort_order ASC, m.created_at ASC
      )
      FROM public.tour_variant_group_members m
      INNER JOIN public.tours t ON t.id = m.tour_id
      WHERE m.group_id = g.id
    ), '[]'::jsonb)
  )
  FROM public.tour_variant_groups g
  WHERE g.id = p_group_id;
$$;

REVOKE ALL ON FUNCTION public.internal_build_tour_variant_group_json(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_list_cms_tours_for_variant_picker()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', t.id,
        'slug', t.slug,
        'title', t.title,
        'status', t.status,
        'variantGroupId', m.group_id,
        'variantGroupName', COALESCE(g.name, ''),
        'isPrimary', COALESCE(m.is_primary, false)
      )
      ORDER BY t.title ASC, t.created_at DESC
    )
    FROM public.tours t
    LEFT JOIN public.tour_variant_group_members m ON m.tour_id = t.id
    LEFT JOIN public.tour_variant_groups g ON g.id = m.group_id
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_cms_tours_for_variant_picker() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_cms_tours_for_variant_picker() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_tour_variant_group(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_group_id uuid;
  v_is_new boolean := false;
  v_name text;
  v_members jsonb;
  v_member jsonb;
  v_member_count integer := 0;
  v_primary_count integer := 0;
  v_tour_id uuid;
  v_pill_label text;
  v_translations jsonb;
  v_sort_order integer;
  v_is_primary boolean;
  v_seen_ids uuid[] := ARRAY[]::uuid[];
  v_conflict_group uuid;
  v_idx integer := 0;
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_payload IS NULL OR pg_catalog.jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;

  v_group_id := NULLIF(pg_catalog.btrim(COALESCE(p_payload ->> 'group_id', '')), '')::uuid;
  v_name := pg_catalog.btrim(COALESCE(p_payload ->> 'name', ''));
  v_members := p_payload -> 'members';

  IF v_members IS NULL OR pg_catalog.jsonb_typeof(v_members) <> 'array' THEN
    RAISE EXCEPTION 'variant_group_min_two_members' USING ERRCODE = '22023';
  END IF;

  v_member_count := pg_catalog.jsonb_array_length(v_members);
  IF v_member_count < 2 THEN
    RAISE EXCEPTION 'variant_group_min_two_members' USING ERRCODE = '22023';
  END IF;
  IF v_member_count > 30 THEN
    RAISE EXCEPTION 'variant_group_too_many_members' USING ERRCODE = '22023';
  END IF;

  IF v_group_id IS NOT NULL THEN
    PERFORM 1 FROM public.tour_variant_groups WHERE id = v_group_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'variant_group_not_found' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  -- Validate every member before mutating anything
  FOR v_member IN SELECT value FROM pg_catalog.jsonb_array_elements(v_members) LOOP
    v_tour_id := NULLIF(pg_catalog.btrim(COALESCE(v_member ->> 'tour_id', '')), '')::uuid;
    IF v_tour_id IS NULL THEN
      RAISE EXCEPTION 'variant_group_invalid_tour' USING ERRCODE = '22023';
    END IF;

    IF v_tour_id = ANY(v_seen_ids) THEN
      RAISE EXCEPTION 'variant_group_duplicate_tour' USING ERRCODE = '23505';
    END IF;
    v_seen_ids := pg_catalog.array_append(v_seen_ids, v_tour_id);

    PERFORM 1 FROM public.tours WHERE id = v_tour_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'variant_group_tour_not_found' USING ERRCODE = '23503';
    END IF;

    SELECT m.group_id INTO v_conflict_group
    FROM public.tour_variant_group_members m
    WHERE m.tour_id = v_tour_id
      AND (v_group_id IS NULL OR m.group_id <> v_group_id)
    LIMIT 1;
    IF v_conflict_group IS NOT NULL THEN
      RAISE EXCEPTION 'variant_group_tour_already_grouped' USING ERRCODE = '23505';
    END IF;

    v_pill_label := pg_catalog.btrim(COALESCE(v_member ->> 'pill_label', ''));
    IF pg_catalog.char_length(v_pill_label) < 1 OR pg_catalog.char_length(v_pill_label) > 80 THEN
      RAISE EXCEPTION 'variant_group_invalid_pill_label' USING ERRCODE = '22023';
    END IF;

    IF COALESCE((v_member ->> 'is_primary')::boolean, false) THEN
      v_primary_count := v_primary_count + 1;
    END IF;
  END LOOP;

  IF v_primary_count <> 1 THEN
    RAISE EXCEPTION 'variant_group_requires_single_primary' USING ERRCODE = '22023';
  END IF;

  IF v_group_id IS NULL THEN
    INSERT INTO public.tour_variant_groups (name)
    VALUES (v_name)
    RETURNING id INTO v_group_id;
    v_is_new := true;
  ELSE
    UPDATE public.tour_variant_groups
    SET name = v_name
    WHERE id = v_group_id;
  END IF;

  -- Clear primary flags first so partial unique index never collides during primary switch
  UPDATE public.tour_variant_group_members
  SET is_primary = false
  WHERE group_id = v_group_id;

  -- Remove omitted members (without deleting any tours)
  DELETE FROM public.tour_variant_group_members
  WHERE group_id = v_group_id
    AND NOT (tour_id = ANY(v_seen_ids));

  -- Upsert each member in order
  FOR v_member IN SELECT value FROM pg_catalog.jsonb_array_elements(v_members) LOOP
    v_idx := v_idx + 1;
    v_tour_id := (v_member ->> 'tour_id')::uuid;
    v_pill_label := pg_catalog.btrim(COALESCE(v_member ->> 'pill_label', ''));
    v_translations := CASE
      WHEN pg_catalog.jsonb_typeof(v_member -> 'translations') = 'object' THEN v_member -> 'translations'
      ELSE '{}'::jsonb
    END;
    v_sort_order := COALESCE((v_member ->> 'sort_order')::integer, v_idx * 10);
    v_is_primary := COALESCE((v_member ->> 'is_primary')::boolean, false);

    INSERT INTO public.tour_variant_group_members (
      group_id,
      tour_id,
      pill_label,
      translations,
      sort_order,
      is_primary
    )
    VALUES (
      v_group_id,
      v_tour_id,
      v_pill_label,
      v_translations,
      v_sort_order,
      v_is_primary
    )
    ON CONFLICT (tour_id) DO UPDATE
      SET group_id = EXCLUDED.group_id,
          pill_label = EXCLUDED.pill_label,
          translations = EXCLUDED.translations,
          sort_order = EXCLUDED.sort_order,
          is_primary = EXCLUDED.is_primary;
  END LOOP;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    CASE WHEN v_is_new THEN 'cms.tours.variant_group.create' ELSE 'cms.tours.variant_group.update' END,
    'tour_variant_groups',
    v_group_id::text,
    pg_catalog.jsonb_build_object(
      'member_count', v_member_count,
      'name', v_name
    )
  );

  RETURN public.internal_build_tour_variant_group_json(v_group_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_tour_variant_group(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_tour_variant_group(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_remove_tour_from_variant_group(p_tour_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_group_id uuid;
  v_was_primary boolean := false;
  v_remaining integer := 0;
  v_next_primary_id uuid;
  v_dissolved boolean := false;
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_tour_id IS NULL THEN
    RAISE EXCEPTION 'invalid_id' USING ERRCODE = '22023';
  END IF;

  SELECT m.group_id, m.is_primary
    INTO v_group_id, v_was_primary
  FROM public.tour_variant_group_members m
  WHERE m.tour_id = p_tour_id;

  IF v_group_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('removed', false, 'dissolved', false, 'group', NULL);
  END IF;

  -- Remove membership only; never delete the tour itself
  DELETE FROM public.tour_variant_group_members
  WHERE tour_id = p_tour_id;

  SELECT COUNT(*) INTO v_remaining
  FROM public.tour_variant_group_members
  WHERE group_id = v_group_id;

  IF v_remaining < 2 THEN
    DELETE FROM public.tour_variant_groups WHERE id = v_group_id;
    v_dissolved := true;
  ELSIF v_was_primary THEN
    SELECT id INTO v_next_primary_id
    FROM public.tour_variant_group_members
    WHERE group_id = v_group_id
    ORDER BY sort_order ASC, created_at ASC
    LIMIT 1;
    IF v_next_primary_id IS NOT NULL THEN
      UPDATE public.tour_variant_group_members
      SET is_primary = true
      WHERE id = v_next_primary_id;
    END IF;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'cms.tours.variant_group.remove_member',
    'tour_variant_groups',
    v_group_id::text,
    pg_catalog.jsonb_build_object(
      'tour_id', p_tour_id,
      'dissolved', v_dissolved,
      'remaining_members', v_remaining
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'removed', true,
    'dissolved', v_dissolved,
    'group', CASE WHEN v_dissolved THEN NULL ELSE public.internal_build_tour_variant_group_json(v_group_id) END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_remove_tour_from_variant_group(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_remove_tour_from_variant_group(uuid) TO authenticated;

-- Update admin_get_cms_tour to include variantGroup alongside existing fields
CREATE OR REPLACE FUNCTION public.admin_get_cms_tour(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tour public.tours%ROWTYPE;
  v_group_id uuid;
BEGIN
  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_id IS NULL THEN
    RAISE EXCEPTION 'invalid_id' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_tour FROM public.tours WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT m.group_id INTO v_group_id
  FROM public.tour_variant_group_members m
  WHERE m.tour_id = v_tour.id
  LIMIT 1;

  RETURN pg_catalog.jsonb_build_object(
    'tour', pg_catalog.to_jsonb(v_tour),
    'additionalDestinationIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(td.destination_id ORDER BY td.sort_order ASC, td.destination_id ASC)
      FROM public.tour_destinations td
      WHERE td.tour_id = v_tour.id
        AND td.is_primary = false
        AND (v_tour.destination_id IS NULL OR td.destination_id <> v_tour.destination_id)
    ), '[]'::jsonb),
    'themeIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(th.theme_id ORDER BY th.sort_order ASC, th.theme_id ASC)
      FROM public.tour_themes th
      WHERE th.tour_id = v_tour.id
    ), '[]'::jsonb),
    'featureIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(tf.feature_id ORDER BY tf.sort_order ASC, tf.feature_id ASC)
      FROM public.tour_features tf
      WHERE tf.tour_id = v_tour.id
    ), '[]'::jsonb),
    'guideLanguageIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(tgl.guide_language_id ORDER BY tgl.sort_order ASC, tgl.guide_language_id ASC)
      FROM public.tour_guide_languages tgl
      WHERE tgl.tour_id = v_tour.id
    ), '[]'::jsonb),
    'pickupLocationIds', COALESCE((
      SELECT pg_catalog.jsonb_agg(tpl.pickup_location_id ORDER BY tpl.sort_order ASC, tpl.pickup_location_id ASC)
      FROM public.tour_pickup_locations tpl
      WHERE tpl.tour_id = v_tour.id
    ), '[]'::jsonb),
    'itineraryDays', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.to_jsonb(tid)
        ORDER BY tid.sort_order ASC, tid.day_number ASC
      )
      FROM public.tour_itinerary_days tid
      WHERE tid.tour_id = v_tour.id
    ), '[]'::jsonb),
    'media', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', tm.id,
          'tour_id', tm.tour_id,
          'media_asset_id', tm.media_asset_id,
          'is_primary', tm.is_primary,
          'alt_text', tm.alt_text,
          'translations', tm.translations,
          'sort_order', tm.sort_order,
          'object_key', ma.object_key,
          'original_filename', ma.original_filename
        )
        ORDER BY tm.is_primary DESC, tm.sort_order ASC, tm.created_at ASC
      )
      FROM public.tour_media tm
      INNER JOIN public.cms_media_assets ma ON ma.id = tm.media_asset_id
      WHERE tm.tour_id = v_tour.id
    ), '[]'::jsonb),
    'variations', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', tv.id,
          'tour_id', tv.tour_id,
          'slug', tv.slug,
          'name', tv.name,
          'description', tv.description,
          'media_asset_id', tv.media_asset_id,
          'sort_order', tv.sort_order,
          'is_active', tv.is_active,
          'is_default', tv.is_default,
          'translations', tv.translations,
          'object_key', ma.object_key,
          'original_filename', ma.original_filename
        )
        ORDER BY tv.sort_order ASC, tv.created_at ASC
      )
      FROM public.tour_variations tv
      LEFT JOIN public.cms_media_assets ma ON ma.id = tv.media_asset_id
      WHERE tv.tour_id = v_tour.id
    ), '[]'::jsonb),
    'variantGroup', CASE
      WHEN v_group_id IS NULL THEN NULL
      ELSE public.internal_build_tour_variant_group_json(v_group_id)
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_cms_tour(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_cms_tour(uuid) TO authenticated;

-- Idempotent migration from legacy public.tour_variations into independent
-- public.tours records + public.tour_variant_groups / members.
-- Safe to re-run: skips any parent tour already belonging to a variant group
-- and reuses deterministic slugs without duplicating tours.
DO $$
DECLARE
  v_parent public.tours%ROWTYPE;
  v_default_var public.tour_variations%ROWTYPE;
  v_var public.tour_variations%ROWTYPE;
  v_group_id uuid;
  v_child_slug text;
  v_child_id uuid;
  v_pill_tr jsonb;
  v_var_count integer;
  v_short_desc text;
  v_full_desc text;
  v_default_desc text;
  v_new_short_desc text;
  v_new_full_desc text;
  v_candidate_full_desc text;
  v_merged_tr jsonb;
  v_loc_key text;
  v_loc_val jsonb;
  v_loc_desc text;
  v_existing_loc_obj jsonb;
  v_existing_loc_full text;
  v_new_loc_full text;
  v_candidate_loc_full text;
  v_has_primary_media boolean;
  v_next_media_sort integer;
BEGIN
  FOR v_parent IN
    SELECT t.*
    FROM public.tours t
    WHERE EXISTS (
      SELECT 1 FROM public.tour_variations tv
      WHERE tv.tour_id = t.id AND tv.is_active = true
    )
      AND NOT EXISTS (
        SELECT 1 FROM public.tour_variant_group_members m
        WHERE m.tour_id = t.id
      )
  LOOP
    SELECT COUNT(*) INTO v_var_count
    FROM public.tour_variations tv
    WHERE tv.tour_id = v_parent.id AND tv.is_active = true;

    IF v_var_count < 2 THEN
      CONTINUE;
    END IF;

    -- Identify default (or first ordered) active variation to represent the existing parent tour
    SELECT tv.* INTO v_default_var
    FROM public.tour_variations tv
    WHERE tv.tour_id = v_parent.id AND tv.is_active = true
    ORDER BY tv.is_default DESC, tv.sort_order ASC, tv.created_at ASC
    LIMIT 1;

    -- Preserve default variation description and localized descriptions on the existing parent tour
    -- without overwriting existing parent content, duplicating text on repeated runs, or truncating.
    v_default_desc := pg_catalog.btrim(COALESCE(v_default_var.description, ''));
    v_new_short_desc := COALESCE(v_parent.short_description, '');
    v_new_full_desc := COALESCE(v_parent.full_description, '');

    IF v_default_desc <> '' THEN
      IF pg_catalog.btrim(v_new_short_desc) = ''
         AND pg_catalog.char_length(v_default_desc) <= 500
      THEN
        v_new_short_desc := v_default_desc;
      END IF;

      IF pg_catalog.btrim(v_new_full_desc) = '' THEN
        v_candidate_full_desc := v_default_desc;
      ELSIF pg_catalog.strpos(v_new_full_desc, v_default_desc) = 0 THEN
        v_candidate_full_desc := pg_catalog.rtrim(v_new_full_desc) || E'\n\n' || v_default_desc;
      ELSE
        v_candidate_full_desc := v_new_full_desc;
      END IF;

      IF pg_catalog.char_length(v_candidate_full_desc) > 20000 THEN
        RAISE EXCEPTION
          'Cannot migrate default variation (%) for tour % (%): combined full_description length (%) exceeds 20000-character limit',
          v_default_var.slug,
          v_parent.slug,
          v_parent.id,
          pg_catalog.char_length(v_candidate_full_desc)
          USING ERRCODE = '22001';
      END IF;

      v_new_full_desc := v_candidate_full_desc;
    END IF;

    v_merged_tr := COALESCE(v_parent.translations, '{}'::jsonb);
    FOR v_loc_key, v_loc_val IN
      SELECT loc.key, loc.value
      FROM pg_catalog.jsonb_each(COALESCE(v_default_var.translations, '{}'::jsonb)) AS loc(key, value)
      WHERE pg_catalog.jsonb_typeof(loc.value) = 'object'
    LOOP
      v_loc_desc := pg_catalog.btrim(COALESCE(v_loc_val ->> 'description', ''));
      IF v_loc_desc <> '' THEN
        v_existing_loc_obj := CASE
          WHEN pg_catalog.jsonb_typeof(v_merged_tr -> v_loc_key) = 'object'
            THEN v_merged_tr -> v_loc_key
          ELSE '{}'::jsonb
        END;
        v_existing_loc_full := COALESCE(v_existing_loc_obj ->> 'full_description', '');

        IF pg_catalog.btrim(v_existing_loc_full) = '' THEN
          v_candidate_loc_full := v_loc_desc;
        ELSIF pg_catalog.strpos(v_existing_loc_full, v_loc_desc) = 0 THEN
          v_candidate_loc_full := pg_catalog.rtrim(v_existing_loc_full) || E'\n\n' || v_loc_desc;
        ELSE
          v_candidate_loc_full := v_existing_loc_full;
        END IF;

        IF pg_catalog.char_length(v_candidate_loc_full) > 20000 THEN
          RAISE EXCEPTION
            'Cannot migrate localized (%) default variation (%) for tour % (%): combined translated full_description length (%) exceeds 20000-character limit',
            v_loc_key,
            v_default_var.slug,
            v_parent.slug,
            v_parent.id,
            pg_catalog.char_length(v_candidate_loc_full)
            USING ERRCODE = '22001';
        END IF;

        v_new_loc_full := v_candidate_loc_full;

        v_merged_tr := pg_catalog.jsonb_set(
          v_merged_tr,
          ARRAY[v_loc_key],
          v_existing_loc_obj || pg_catalog.jsonb_build_object('full_description', v_new_loc_full),
          true
        );
      END IF;
    END LOOP;

    IF v_new_short_desc IS DISTINCT FROM COALESCE(v_parent.short_description, '')
       OR v_new_full_desc IS DISTINCT FROM COALESCE(v_parent.full_description, '')
       OR v_merged_tr IS DISTINCT FROM COALESCE(v_parent.translations, '{}'::jsonb)
    THEN
      UPDATE public.tours
      SET
        short_description = v_new_short_desc,
        full_description = v_new_full_desc,
        translations = v_merged_tr
      WHERE id = v_parent.id;
    END IF;

    INSERT INTO public.tour_variant_groups (name)
    VALUES (v_parent.title)
    RETURNING id INTO v_group_id;

    -- Convert variation translations ({ locale: { name } }) into pill_label translations ({ locale: { pill_label } })
    SELECT COALESCE(
      pg_catalog.jsonb_object_agg(
        loc.key,
        pg_catalog.jsonb_build_object('pill_label', loc.value ->> 'name')
      ),
      '{}'::jsonb
    )
    INTO v_pill_tr
    FROM pg_catalog.jsonb_each(COALESCE(v_default_var.translations, '{}'::jsonb)) AS loc(key, value)
    WHERE NULLIF(pg_catalog.btrim(COALESCE(loc.value ->> 'name', '')), '') IS NOT NULL;

    -- Register parent tour as the primary member of the group
    INSERT INTO public.tour_variant_group_members (
      group_id,
      tour_id,
      pill_label,
      translations,
      sort_order,
      is_primary,
      legacy_variation_slug
    )
    VALUES (
      v_group_id,
      v_parent.id,
      v_default_var.name,
      COALESCE(v_pill_tr, '{}'::jsonb),
      v_default_var.sort_order,
      true,
      v_default_var.slug
    )
    ON CONFLICT (tour_id) DO NOTHING;

    -- Create independent tours for every non-default active variation
    FOR v_var IN
      SELECT tv.*
      FROM public.tour_variations tv
      WHERE tv.tour_id = v_parent.id
        AND tv.is_active = true
        AND tv.id <> v_default_var.id
      ORDER BY tv.sort_order ASC, tv.created_at ASC
    LOOP
      v_child_slug := pg_catalog.left(v_parent.slug || '-' || v_var.slug, 140);

      SELECT id INTO v_child_id
      FROM public.tours
      WHERE slug = v_child_slug
      LIMIT 1;

      IF v_child_id IS NULL THEN
        v_short_desc := CASE
          WHEN pg_catalog.char_length(pg_catalog.btrim(COALESCE(v_var.description, ''))) >= 10
            THEN pg_catalog.left(pg_catalog.btrim(v_var.description), 500)
          ELSE v_parent.short_description
        END;
        v_full_desc := CASE
          WHEN pg_catalog.char_length(pg_catalog.btrim(COALESCE(v_var.description, ''))) > 0
            THEN pg_catalog.btrim(v_var.description) || E'\n\n' || COALESCE(v_parent.full_description, '')
          ELSE v_parent.full_description
        END;

        INSERT INTO public.tours (
          slug,
          title,
          short_description,
          full_description,
          highlights,
          duration_value,
          duration_unit,
          important_info,
          additional_info,
          seo_title,
          seo_description,
          show_price_badge,
          show_new_badge,
          price_badge_text,
          price_tooltip,
          destination_id,
          category_id,
          tour_type_id,
          cancellation_policy_id,
          status,
          published_at,
          translations
        )
        VALUES (
          v_child_slug,
          v_parent.title || ' — ' || v_var.name,
          v_short_desc,
          v_full_desc,
          v_parent.highlights,
          v_parent.duration_value,
          v_parent.duration_unit,
          v_parent.important_info,
          v_parent.additional_info,
          v_parent.seo_title,
          v_parent.seo_description,
          v_parent.show_price_badge,
          v_parent.show_new_badge,
          v_parent.price_badge_text,
          v_parent.price_tooltip,
          v_parent.destination_id,
          v_parent.category_id,
          v_parent.tour_type_id,
          v_parent.cancellation_policy_id,
          v_parent.status,
          v_parent.published_at,
          v_parent.translations
        )
        RETURNING id INTO v_child_id;

        -- Copy relational data from parent tour
        INSERT INTO public.tour_destinations (tour_id, destination_id, is_primary, sort_order)
        SELECT v_child_id, td.destination_id, td.is_primary, td.sort_order
        FROM public.tour_destinations td
        WHERE td.tour_id = v_parent.id
        ON CONFLICT DO NOTHING;

        INSERT INTO public.tour_themes (tour_id, theme_id, sort_order)
        SELECT v_child_id, th.theme_id, th.sort_order
        FROM public.tour_themes th
        WHERE th.tour_id = v_parent.id
        ON CONFLICT DO NOTHING;

        INSERT INTO public.tour_features (tour_id, feature_id, sort_order)
        SELECT v_child_id, tf.feature_id, tf.sort_order
        FROM public.tour_features tf
        WHERE tf.tour_id = v_parent.id
        ON CONFLICT DO NOTHING;

        INSERT INTO public.tour_guide_languages (tour_id, guide_language_id, sort_order)
        SELECT v_child_id, tgl.guide_language_id, tgl.sort_order
        FROM public.tour_guide_languages tgl
        WHERE tgl.tour_id = v_parent.id
        ON CONFLICT DO NOTHING;

        INSERT INTO public.tour_pickup_locations (tour_id, pickup_location_id, sort_order)
        SELECT v_child_id, tpl.pickup_location_id, tpl.sort_order
        FROM public.tour_pickup_locations tpl
        WHERE tpl.tour_id = v_parent.id
        ON CONFLICT DO NOTHING;

        INSERT INTO public.tour_itinerary_days (tour_id, day_number, title, description, activities, translations, sort_order)
        SELECT v_child_id, tid.day_number, tid.title, tid.description, tid.activities, tid.translations, tid.sort_order
        FROM public.tour_itinerary_days tid
        WHERE tid.tour_id = v_parent.id;

        -- Media: use variation's dedicated media asset as primary if set, else copy parent gallery
        IF v_var.media_asset_id IS NOT NULL THEN
          INSERT INTO public.tour_media (tour_id, media_asset_id, is_primary, alt_text, translations, sort_order)
          VALUES (v_child_id, v_var.media_asset_id, true, v_parent.title || ' — ' || v_var.name, '{}'::jsonb, 10)
          ON CONFLICT DO NOTHING;

          INSERT INTO public.tour_media (tour_id, media_asset_id, is_primary, alt_text, translations, sort_order)
          SELECT v_child_id, tm.media_asset_id, false, tm.alt_text, tm.translations, tm.sort_order + 20
          FROM public.tour_media tm
          WHERE tm.tour_id = v_parent.id
            AND tm.media_asset_id <> v_var.media_asset_id
          ON CONFLICT DO NOTHING;
        ELSE
          INSERT INTO public.tour_media (tour_id, media_asset_id, is_primary, alt_text, translations, sort_order)
          SELECT v_child_id, tm.media_asset_id, tm.is_primary, tm.alt_text, tm.translations, tm.sort_order
          FROM public.tour_media tm
          WHERE tm.tour_id = v_parent.id
          ON CONFLICT DO NOTHING;
        END IF;
      END IF;

      SELECT COALESCE(
        pg_catalog.jsonb_object_agg(
          loc.key,
          pg_catalog.jsonb_build_object('pill_label', loc.value ->> 'name')
        ),
        '{}'::jsonb
      )
      INTO v_pill_tr
      FROM pg_catalog.jsonb_each(COALESCE(v_var.translations, '{}'::jsonb)) AS loc(key, value)
      WHERE NULLIF(pg_catalog.btrim(COALESCE(loc.value ->> 'name', '')), '') IS NOT NULL;

      INSERT INTO public.tour_variant_group_members (
        group_id,
        tour_id,
        pill_label,
        translations,
        sort_order,
        is_primary,
        legacy_variation_slug
      )
      VALUES (
        v_group_id,
        v_child_id,
        v_var.name,
        COALESCE(v_pill_tr, '{}'::jsonb),
        v_var.sort_order,
        false,
        v_var.slug
      )
      ON CONFLICT (tour_id) DO NOTHING;
    END LOOP;

    -- Preserve default variation media on the existing parent tour without replacing
    -- or deleting existing parent media, and without duplicating associations on reruns.
    IF v_default_var.media_asset_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1
         FROM public.tour_media tm
         WHERE tm.tour_id = v_parent.id
           AND tm.media_asset_id = v_default_var.media_asset_id
       )
    THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.tour_media tm
        WHERE tm.tour_id = v_parent.id
          AND tm.is_primary = true
      )
      INTO v_has_primary_media;

      IF v_has_primary_media THEN
        SELECT LEAST(COALESCE(MAX(tm.sort_order), 0) + 10, 100000)
        INTO v_next_media_sort
        FROM public.tour_media tm
        WHERE tm.tour_id = v_parent.id;

        INSERT INTO public.tour_media (
          tour_id,
          media_asset_id,
          is_primary,
          alt_text,
          translations,
          sort_order
        )
        VALUES (
          v_parent.id,
          v_default_var.media_asset_id,
          false,
          pg_catalog.left(v_parent.title || ' — ' || v_default_var.name, 240),
          '{}'::jsonb,
          v_next_media_sort
        )
        ON CONFLICT (tour_id, media_asset_id) DO NOTHING;
      ELSE
        INSERT INTO public.tour_media (
          tour_id,
          media_asset_id,
          is_primary,
          alt_text,
          translations,
          sort_order
        )
        VALUES (
          v_parent.id,
          v_default_var.media_asset_id,
          true,
          pg_catalog.left(v_parent.title || ' — ' || v_default_var.name, 240),
          '{}'::jsonb,
          10
        )
        ON CONFLICT (tour_id, media_asset_id) DO NOTHING;
      END IF;
    END IF;
  END LOOP;
END;
$$;

-- Operator verification queries (run in Supabase SQL Editor after applying patch):
-- 1) Least-privilege client grants (expected: SELECT=true, INSERT/UPDATE/DELETE=false):
-- SELECT
--   pg_catalog.has_table_privilege('authenticated', 'public.tour_variant_groups', 'SELECT') AS g_sel,
--   pg_catalog.has_table_privilege('authenticated', 'public.tour_variant_groups', 'INSERT') AS g_ins,
--   pg_catalog.has_table_privilege('authenticated', 'public.tour_variant_group_members', 'SELECT') AS m_sel,
--   pg_catalog.has_table_privilege('authenticated', 'public.tour_variant_group_members', 'UPDATE') AS m_upd;
--
-- 2) Single-primary & single-group-per-tour constraints:
-- SELECT indexname FROM pg_indexes
-- WHERE schemaname = 'public'
--   AND indexname IN ('tour_variant_group_members_tour_uniq', 'tour_variant_group_members_one_primary_idx');
--
-- 3) Migrated groups & members:
-- SELECT g.id, g.name, m.tour_id, t.slug, m.pill_label, m.is_primary, m.sort_order, m.legacy_variation_slug
-- FROM public.tour_variant_groups g
-- JOIN public.tour_variant_group_members m ON m.group_id = g.id
-- JOIN public.tours t ON t.id = m.tour_id
-- ORDER BY g.id, m.sort_order;

NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- PHASE 1: PRICING, AVAILABILITY & BOOKING ENGINE FOUNDATION
-- ============================================================================
-- Additive, idempotent database foundation for shared modular-monolith engines:
--   1. public.engine_global_defaults        — Global & per-category defaults
--   2. public.service_pricing_configs       — Central pricing config per service
--   3. public.tour_pricing_rules            — Tour-only pricing rules (separated
--                                             from future hotel/transfer/package)
--   4. public.service_availability_configs  — Central availability config
--   5. public.service_availability_rules    — Date-range availability overrides
--   6. public.bookings                      — Central booking records with unique
--                                             permanent booking_reference &
--                                             independent booking/payment status
--   7. public.booking_items                 — Individual booked service items
--   8. public.booking_snapshots             — Append-only immutable price &
--                                             cancellation policy snapshots
--   9. public.booking_status_history        — Append-only immutable audit trail
--                                             for booking/payment transitions
--
-- Security:
--   - RLS enabled on all 9 tables; default deny.
--   - Zero grants to anon; SELECT-only grants to authenticated (no direct
--     INSERT/UPDATE/DELETE grants on client roles).
--   - All mutations flow through audited SECURITY DEFINER RPCs with
--     SET search_path = '' and explicit auth.uid() + RBAC checks.
--   - Preserves existing public.tours and public.tour_variant_groups untouched.
-- ============================================================================

-- --------------------------------------------------------------------------
-- 1. Helper: Category-Aware Engine Management Authorization
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_user_can_manage_engine_service(
  p_service_type text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
    OR (p_service_type = 'tour' AND public.current_user_has_permission('tms.tours.manage'))
    OR (p_service_type = 'package' AND public.current_user_has_permission('tms.packages.manage'))
    OR (p_service_type = 'hotel' AND public.current_user_has_permission('tms.hotels.manage'))
    OR (p_service_type = 'transfer' AND public.current_user_has_permission('tms.transfers.manage'));
$$;

REVOKE ALL ON FUNCTION public.current_user_can_manage_engine_service(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_can_manage_engine_service(text) TO authenticated;

-- --------------------------------------------------------------------------
-- 2. Global & Per-Category Engine Defaults
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.engine_global_defaults (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL
    CONSTRAINT engine_global_defaults_scope_chk
      CHECK (scope IN ('global', 'tour', 'package', 'hotel', 'transfer')),
  base_currency text NOT NULL DEFAULT 'USD'
    CONSTRAINT engine_global_defaults_currency_chk
      CHECK (public.is_valid_iso4217_currency_code(base_currency)),
  default_timezone text NOT NULL DEFAULT 'Asia/Dubai'
    CONSTRAINT engine_global_defaults_tz_chk
      CHECK (pg_catalog.char_length(pg_catalog.btrim(default_timezone)) BETWEEN 2 AND 80),
  default_cancellation_policy_id uuid NULL
    REFERENCES public.cms_cancellation_policies(id) ON DELETE SET NULL,
  default_hold_minutes integer NOT NULL DEFAULT 15
    CONSTRAINT engine_global_defaults_hold_chk
      CHECK (default_hold_minutes BETWEEN 1 AND 10080),
  default_cutoff_hours integer NOT NULL DEFAULT 24
    CONSTRAINT engine_global_defaults_cutoff_chk
      CHECK (default_cutoff_hours BETWEEN 0 AND 8760),
  default_tax_rate_bps integer NOT NULL DEFAULT 0
    CONSTRAINT engine_global_defaults_tax_bps_chk
      CHECK (default_tax_rate_bps BETWEEN 0 AND 10000),
  tax_inclusive boolean NOT NULL DEFAULT true,
  default_confirmation_mode text NOT NULL DEFAULT 'instant'
    CONSTRAINT engine_global_defaults_confirm_mode_chk
      CHECK (default_confirmation_mode IN ('instant', 'on_request')),
  pricing_defaults jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT engine_global_defaults_pricing_json_chk
      CHECK (pg_catalog.jsonb_typeof(pricing_defaults) = 'object'),
  availability_defaults jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT engine_global_defaults_avail_json_chk
      CHECK (pg_catalog.jsonb_typeof(availability_defaults) = 'object'),
  booking_defaults jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT engine_global_defaults_booking_json_chk
      CHECK (pg_catalog.jsonb_typeof(booking_defaults) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT engine_global_defaults_scope_key UNIQUE (scope)
);

DROP TRIGGER IF EXISTS engine_global_defaults_set_updated_at ON public.engine_global_defaults;
CREATE TRIGGER engine_global_defaults_set_updated_at
  BEFORE UPDATE ON public.engine_global_defaults
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.engine_global_defaults FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.engine_global_defaults TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.engine_global_defaults TO service_role;

ALTER TABLE public.engine_global_defaults ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS engine_global_defaults_select_staff ON public.engine_global_defaults;
CREATE POLICY engine_global_defaults_select_staff
  ON public.engine_global_defaults
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
    OR public.current_user_has_permission('tms.tours.manage')
    OR public.current_user_has_permission('tms.packages.manage')
    OR public.current_user_has_permission('tms.hotels.manage')
    OR public.current_user_has_permission('tms.transfers.manage')
    OR public.current_user_has_permission('tms.bookings.read')
    OR public.current_user_has_permission('tms.bookings.manage')
  );

INSERT INTO public.engine_global_defaults (
  scope,
  base_currency,
  default_timezone,
  default_hold_minutes,
  default_cutoff_hours,
  default_tax_rate_bps,
  tax_inclusive,
  default_confirmation_mode
)
VALUES
  ('global', 'USD', 'Asia/Dubai', 15, 24, 0, true, 'instant')
ON CONFLICT (scope) DO NOTHING;

-- --------------------------------------------------------------------------
-- 3. Central Service Pricing Configurations + Separate Tour Pricing Rules
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.service_pricing_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_type text NOT NULL
    CONSTRAINT service_pricing_configs_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  service_id uuid NOT NULL,
  tour_id uuid NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  currency_code text NULL
    CONSTRAINT service_pricing_configs_currency_chk
      CHECK (currency_code IS NULL OR public.is_valid_iso4217_currency_code(currency_code)),
  use_global_defaults boolean NOT NULL DEFAULT true,
  tax_rate_bps integer NULL
    CONSTRAINT service_pricing_configs_tax_bps_chk
      CHECK (tax_rate_bps IS NULL OR tax_rate_bps BETWEEN 0 AND 10000),
  tax_inclusive boolean NULL,
  cancellation_policy_id uuid NULL
    REFERENCES public.cms_cancellation_policies(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1
    CONSTRAINT service_pricing_configs_version_chk
      CHECK (version >= 1),
  override_settings jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT service_pricing_configs_override_json_chk
      CHECK (pg_catalog.jsonb_typeof(override_settings) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT service_pricing_configs_service_key UNIQUE (service_type, service_id),
  CONSTRAINT service_pricing_configs_tour_fk_match_chk CHECK (
    (service_type = 'tour' AND tour_id IS NOT NULL AND tour_id = service_id)
    OR (service_type <> 'tour' AND tour_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS service_pricing_configs_tour_idx
  ON public.service_pricing_configs (tour_id)
  WHERE tour_id IS NOT NULL;

DROP TRIGGER IF EXISTS service_pricing_configs_set_updated_at ON public.service_pricing_configs;
CREATE TRIGGER service_pricing_configs_set_updated_at
  BEFORE UPDATE ON public.service_pricing_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.service_pricing_configs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.service_pricing_configs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_pricing_configs TO service_role;

ALTER TABLE public.service_pricing_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_pricing_configs_select_managers ON public.service_pricing_configs;
CREATE POLICY service_pricing_configs_select_managers
  ON public.service_pricing_configs
  FOR SELECT
  TO authenticated
  USING (public.current_user_can_manage_engine_service(service_type));

-- Tour-only pricing rules (kept separate from future hotel/transfer/package tables)
CREATE TABLE IF NOT EXISTS public.tour_pricing_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pricing_config_id uuid NOT NULL
    REFERENCES public.service_pricing_configs(id) ON DELETE CASCADE,
  tour_id uuid NOT NULL
    REFERENCES public.tours(id) ON DELETE CASCADE,
  rule_name text NOT NULL DEFAULT 'Standard Rate'
    CONSTRAINT tour_pricing_rules_name_chk
      CHECK (pg_catalog.char_length(pg_catalog.btrim(rule_name)) BETWEEN 1 AND 140),
  pricing_model text NOT NULL DEFAULT 'per_person'
    CONSTRAINT tour_pricing_rules_model_chk
      CHECK (pricing_model IN ('per_person', 'per_group', 'tiered_group', 'private_vehicle')),
  valid_from date NULL,
  valid_to date NULL,
  days_of_week smallint[] NULL
    CONSTRAINT tour_pricing_rules_dow_chk
      CHECK (
        days_of_week IS NULL
        OR (
          pg_catalog.array_length(days_of_week, 1) BETWEEN 1 AND 7
          AND days_of_week <@ ARRAY[1,2,3,4,5,6,7]::smallint[]
        )
      ),
  min_pax integer NOT NULL DEFAULT 1
    CONSTRAINT tour_pricing_rules_min_pax_chk CHECK (min_pax >= 1),
  max_pax integer NULL
    CONSTRAINT tour_pricing_rules_max_pax_chk CHECK (max_pax IS NULL OR max_pax >= min_pax),
  adult_price_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT tour_pricing_rules_adult_minor_chk CHECK (adult_price_minor >= 0),
  child_price_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT tour_pricing_rules_child_minor_chk CHECK (child_price_minor >= 0),
  infant_price_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT tour_pricing_rules_infant_minor_chk CHECK (infant_price_minor >= 0),
  group_price_minor bigint NULL
    CONSTRAINT tour_pricing_rules_group_minor_chk
      CHECK (group_price_minor IS NULL OR group_price_minor >= 0),
  net_adult_cost_minor bigint NULL
    CONSTRAINT tour_pricing_rules_net_adult_chk
      CHECK (net_adult_cost_minor IS NULL OR net_adult_cost_minor >= 0),
  net_child_cost_minor bigint NULL
    CONSTRAINT tour_pricing_rules_net_child_chk
      CHECK (net_child_cost_minor IS NULL OR net_child_cost_minor >= 0),
  priority integer NOT NULL DEFAULT 100
    CONSTRAINT tour_pricing_rules_priority_chk CHECK (priority BETWEEN 0 AND 100000),
  is_active boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT tour_pricing_rules_metadata_chk
      CHECK (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT tour_pricing_rules_date_range_chk
    CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);

CREATE INDEX IF NOT EXISTS tour_pricing_rules_config_active_prio_idx
  ON public.tour_pricing_rules (pricing_config_id, is_active, priority ASC);

CREATE INDEX IF NOT EXISTS tour_pricing_rules_tour_dates_idx
  ON public.tour_pricing_rules (tour_id, is_active, valid_from, valid_to);

DROP TRIGGER IF EXISTS tour_pricing_rules_set_updated_at ON public.tour_pricing_rules;
CREATE TRIGGER tour_pricing_rules_set_updated_at
  BEFORE UPDATE ON public.tour_pricing_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.tour_pricing_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tour_pricing_rules TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_pricing_rules TO service_role;

ALTER TABLE public.tour_pricing_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_pricing_rules_select_managers ON public.tour_pricing_rules;
CREATE POLICY tour_pricing_rules_select_managers
  ON public.tour_pricing_rules
  FOR SELECT
  TO authenticated
  USING (public.current_user_can_manage_engine_service('tour'));

-- --------------------------------------------------------------------------
-- 4. Availability Engine Configurations & Date-Range Rules
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.service_availability_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_type text NOT NULL
    CONSTRAINT service_availability_configs_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  service_id uuid NOT NULL,
  tour_id uuid NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  availability_mode text NOT NULL DEFAULT 'daily'
    CONSTRAINT service_availability_configs_mode_chk
      CHECK (availability_mode IN ('daily', 'weekly_schedule', 'specific_dates', 'on_request', 'closed')),
  use_global_defaults boolean NOT NULL DEFAULT true,
  timezone text NULL
    CONSTRAINT service_availability_configs_tz_chk
      CHECK (timezone IS NULL OR pg_catalog.char_length(pg_catalog.btrim(timezone)) BETWEEN 2 AND 80),
  cutoff_hours integer NULL
    CONSTRAINT service_availability_configs_cutoff_chk
      CHECK (cutoff_hours IS NULL OR cutoff_hours BETWEEN 0 AND 8760),
  min_advance_days integer NOT NULL DEFAULT 0
    CONSTRAINT service_availability_configs_min_adv_chk
      CHECK (min_advance_days BETWEEN 0 AND 3650),
  max_advance_days integer NOT NULL DEFAULT 365
    CONSTRAINT service_availability_configs_max_adv_chk
      CHECK (max_advance_days BETWEEN 1 AND 3650 AND max_advance_days >= min_advance_days),
  default_capacity integer NULL
    CONSTRAINT service_availability_configs_capacity_chk
      CHECK (default_capacity IS NULL OR default_capacity >= 0),
  operating_days smallint[] NOT NULL DEFAULT ARRAY[1,2,3,4,5,6,7]::smallint[]
    CONSTRAINT service_availability_configs_op_days_chk
      CHECK (operating_days <@ ARRAY[1,2,3,4,5,6,7]::smallint[]),
  is_active boolean NOT NULL DEFAULT true,
  custom_settings jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT service_availability_configs_custom_json_chk
      CHECK (pg_catalog.jsonb_typeof(custom_settings) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT service_availability_configs_service_key UNIQUE (service_type, service_id),
  CONSTRAINT service_availability_configs_tour_fk_match_chk CHECK (
    (service_type = 'tour' AND tour_id IS NOT NULL AND tour_id = service_id)
    OR (service_type <> 'tour' AND tour_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS service_availability_configs_tour_idx
  ON public.service_availability_configs (tour_id)
  WHERE tour_id IS NOT NULL;

DROP TRIGGER IF EXISTS service_availability_configs_set_updated_at ON public.service_availability_configs;
CREATE TRIGGER service_availability_configs_set_updated_at
  BEFORE UPDATE ON public.service_availability_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.service_availability_configs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.service_availability_configs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_availability_configs TO service_role;

ALTER TABLE public.service_availability_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_availability_configs_select_managers ON public.service_availability_configs;
CREATE POLICY service_availability_configs_select_managers
  ON public.service_availability_configs
  FOR SELECT
  TO authenticated
  USING (public.current_user_can_manage_engine_service(service_type));

CREATE TABLE IF NOT EXISTS public.service_availability_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  availability_config_id uuid NOT NULL
    REFERENCES public.service_availability_configs(id) ON DELETE CASCADE,
  rule_type text NOT NULL
    CONSTRAINT service_availability_rules_type_chk
      CHECK (rule_type IN ('open', 'blackout', 'capacity_override', 'cutoff_override', 'on_request')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  days_of_week smallint[] NULL
    CONSTRAINT service_availability_rules_dow_chk
      CHECK (
        days_of_week IS NULL
        OR (
          pg_catalog.array_length(days_of_week, 1) BETWEEN 1 AND 7
          AND days_of_week <@ ARRAY[1,2,3,4,5,6,7]::smallint[]
        )
      ),
  capacity_override integer NULL
    CONSTRAINT service_availability_rules_cap_chk
      CHECK (capacity_override IS NULL OR capacity_override >= 0),
  cutoff_hours_override integer NULL
    CONSTRAINT service_availability_rules_cutoff_chk
      CHECK (cutoff_hours_override IS NULL OR cutoff_hours_override BETWEEN 0 AND 8760),
  priority integer NOT NULL DEFAULT 100
    CONSTRAINT service_availability_rules_priority_chk
      CHECK (priority BETWEEN 0 AND 100000),
  reason text NOT NULL DEFAULT ''
    CONSTRAINT service_availability_rules_reason_chk
      CHECK (pg_catalog.char_length(reason) <= 300),
  is_active boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT service_availability_rules_metadata_chk
      CHECK (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT service_availability_rules_date_range_chk CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS service_availability_rules_config_dates_idx
  ON public.service_availability_rules (availability_config_id, is_active, start_date, end_date, priority ASC);

DROP TRIGGER IF EXISTS service_availability_rules_set_updated_at ON public.service_availability_rules;
CREATE TRIGGER service_availability_rules_set_updated_at
  BEFORE UPDATE ON public.service_availability_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.service_availability_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.service_availability_rules TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_availability_rules TO service_role;

ALTER TABLE public.service_availability_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_availability_rules_select_managers ON public.service_availability_rules;
CREATE POLICY service_availability_rules_select_managers
  ON public.service_availability_rules
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.service_availability_configs cfg
      WHERE cfg.id = service_availability_rules.availability_config_id
        AND public.current_user_can_manage_engine_service(cfg.service_type)
    )
  );

-- --------------------------------------------------------------------------
-- 5. Central Booking Engine Records, Unique Permanent References,
--    Independent Booking/Payment Statuses, Immutable Snapshots & History
-- --------------------------------------------------------------------------

CREATE SEQUENCE IF NOT EXISTS public.booking_reference_seq
  START WITH 100001
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

REVOKE ALL ON SEQUENCE public.booking_reference_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.booking_reference_seq TO service_role;

CREATE OR REPLACE FUNCTION public.generate_booking_reference()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seq bigint;
  v_year text;
BEGIN
  v_seq := pg_catalog.nextval('public.booking_reference_seq');
  v_year := pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'UTC', 'YYYY');
  RETURN 'NGK-' || v_year || '-' || pg_catalog.lpad(v_seq::text, 6, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_booking_reference() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_booking_reference() TO service_role;

CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_reference text NOT NULL DEFAULT public.generate_booking_reference()
    CONSTRAINT bookings_reference_chk
      CHECK (booking_reference ~ '^NGK-[0-9]{4}-[0-9]{6,}$'),
  channel text NOT NULL DEFAULT 'storefront'
    CONSTRAINT bookings_channel_chk
      CHECK (channel IN ('storefront', 'b2b_portal', 'tms', 'api', 'manual')),
  booking_status text NOT NULL DEFAULT 'draft'
    CONSTRAINT bookings_booking_status_chk
      CHECK (booking_status IN ('draft', 'pending_confirmation', 'confirmed', 'on_request', 'cancelled', 'completed', 'expired', 'no_show')),
  payment_status text NOT NULL DEFAULT 'unpaid'
    CONSTRAINT bookings_payment_status_chk
      CHECK (payment_status IN ('unpaid', 'pending', 'authorized', 'partially_paid', 'paid', 'partially_refunded', 'refunded', 'failed', 'voided')),
  customer_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  agent_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  lead_guest_name text NOT NULL
    CONSTRAINT bookings_lead_name_chk
      CHECK (pg_catalog.char_length(pg_catalog.btrim(lead_guest_name)) BETWEEN 2 AND 160),
  lead_guest_email text NOT NULL
    CONSTRAINT bookings_lead_email_chk
      CHECK (pg_catalog.char_length(pg_catalog.btrim(lead_guest_email)) BETWEEN 3 AND 254),
  lead_guest_phone text NOT NULL DEFAULT ''
    CONSTRAINT bookings_lead_phone_chk
      CHECK (pg_catalog.char_length(lead_guest_phone) <= 40),
  lead_guest_nationality text NULL
    CONSTRAINT bookings_lead_nationality_chk
      CHECK (lead_guest_nationality IS NULL OR pg_catalog.char_length(lead_guest_nationality) <= 80),
  currency_code text NOT NULL DEFAULT 'USD'
    CONSTRAINT bookings_currency_chk
      CHECK (public.is_valid_iso4217_currency_code(currency_code)),
  subtotal_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT bookings_subtotal_chk CHECK (subtotal_minor >= 0),
  discount_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT bookings_discount_chk CHECK (discount_minor >= 0),
  tax_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT bookings_tax_chk CHECK (tax_minor >= 0),
  total_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT bookings_total_chk CHECK (total_minor >= 0),
  amount_paid_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT bookings_amount_paid_chk CHECK (amount_paid_minor >= 0),
  exchange_rate_snapshot jsonb NULL
    CONSTRAINT bookings_fx_snapshot_chk
      CHECK (exchange_rate_snapshot IS NULL OR pg_catalog.jsonb_typeof(exchange_rate_snapshot) = 'object'),
  special_requests text NOT NULL DEFAULT ''
    CONSTRAINT bookings_special_req_chk CHECK (pg_catalog.char_length(special_requests) <= 2000),
  hold_expires_at timestamptz NULL,
  confirmed_at timestamptz NULL,
  cancelled_at timestamptz NULL,
  cancellation_reason text NOT NULL DEFAULT ''
    CONSTRAINT bookings_cancel_reason_chk CHECK (pg_catalog.char_length(cancellation_reason) <= 600),
  idempotency_key text NULL
    CONSTRAINT bookings_idempotency_key_chk
      CHECK (idempotency_key IS NULL OR pg_catalog.char_length(pg_catalog.btrim(idempotency_key)) BETWEEN 8 AND 128),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT bookings_metadata_chk
      CHECK (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT bookings_reference_key UNIQUE (booking_reference)
);

CREATE UNIQUE INDEX IF NOT EXISTS bookings_idempotency_key_uniq
  ON public.bookings (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS bookings_status_created_idx
  ON public.bookings (booking_status, payment_status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS bookings_agent_created_idx
  ON public.bookings (agent_user_id, created_at DESC)
  WHERE agent_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS bookings_customer_created_idx
  ON public.bookings (customer_user_id, created_at DESC)
  WHERE customer_user_id IS NOT NULL;

DROP TRIGGER IF EXISTS bookings_set_updated_at ON public.bookings;
CREATE TRIGGER bookings_set_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.bookings_protect_immutable_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.booking_reference IS DISTINCT FROM OLD.booking_reference THEN
    RAISE EXCEPTION 'booking_reference is permanent and immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'bookings.created_at is immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bookings_protect_immutable_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bookings_protect_immutable_fields_trg ON public.bookings;
CREATE TRIGGER bookings_protect_immutable_fields_trg
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.bookings_protect_immutable_fields();

REVOKE ALL ON public.bookings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bookings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bookings TO service_role;

ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bookings_select_staff ON public.bookings;
CREATE POLICY bookings_select_staff
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('tms.bookings.read')
    OR public.current_user_has_permission('tms.bookings.manage')
    OR public.current_user_has_permission('tms.accounts.read')
    OR public.current_user_has_permission('tms.accounts.manage')
  );

DROP POLICY IF EXISTS bookings_select_owner ON public.bookings;
CREATE POLICY bookings_select_owner
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    agent_user_id = auth.uid()
    OR customer_user_id = auth.uid()
    OR created_by = auth.uid()
  );

-- Booking Items
CREATE TABLE IF NOT EXISTS public.booking_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  service_type text NOT NULL
    CONSTRAINT booking_items_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  service_id uuid NOT NULL,
  tour_id uuid NULL REFERENCES public.tours(id) ON DELETE RESTRICT,
  service_title_snapshot text NOT NULL
    CONSTRAINT booking_items_title_chk
      CHECK (pg_catalog.char_length(pg_catalog.btrim(service_title_snapshot)) BETWEEN 1 AND 240),
  service_slug_snapshot text NOT NULL DEFAULT ''
    CONSTRAINT booking_items_slug_chk CHECK (pg_catalog.char_length(service_slug_snapshot) <= 160),
  service_date date NOT NULL,
  service_end_date date NULL
    CONSTRAINT booking_items_end_date_chk
      CHECK (service_end_date IS NULL OR service_end_date >= service_date),
  adults integer NOT NULL DEFAULT 1
    CONSTRAINT booking_items_adults_chk CHECK (adults >= 0),
  children integer NOT NULL DEFAULT 0
    CONSTRAINT booking_items_children_chk CHECK (children >= 0),
  infants integer NOT NULL DEFAULT 0
    CONSTRAINT booking_items_infants_chk CHECK (infants >= 0),
  quantity integer NOT NULL DEFAULT 1
    CONSTRAINT booking_items_quantity_chk CHECK (quantity >= 1),
  currency_code text NOT NULL DEFAULT 'USD'
    CONSTRAINT booking_items_currency_chk
      CHECK (public.is_valid_iso4217_currency_code(currency_code)),
  unit_price_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT booking_items_unit_price_chk CHECK (unit_price_minor >= 0),
  subtotal_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT booking_items_subtotal_chk CHECK (subtotal_minor >= 0),
  discount_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT booking_items_discount_chk CHECK (discount_minor >= 0),
  tax_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT booking_items_tax_chk CHECK (tax_minor >= 0),
  total_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT booking_items_total_chk CHECK (total_minor >= 0),
  item_status text NOT NULL DEFAULT 'pending'
    CONSTRAINT booking_items_status_chk
      CHECK (item_status IN ('pending', 'confirmed', 'on_request', 'cancelled', 'completed')),
  service_details_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT booking_items_details_json_chk
      CHECK (pg_catalog.jsonb_typeof(service_details_snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT booking_items_tour_fk_match_chk CHECK (
    (service_type = 'tour' AND tour_id IS NOT NULL AND tour_id = service_id)
    OR (service_type <> 'tour' AND tour_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS booking_items_booking_idx
  ON public.booking_items (booking_id);

CREATE INDEX IF NOT EXISTS booking_items_service_date_idx
  ON public.booking_items (service_type, service_id, service_date);

DROP TRIGGER IF EXISTS booking_items_set_updated_at ON public.booking_items;
CREATE TRIGGER booking_items_set_updated_at
  BEFORE UPDATE ON public.booking_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.booking_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.booking_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.booking_items TO service_role;

ALTER TABLE public.booking_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS booking_items_select_visible_booking ON public.booking_items;
CREATE POLICY booking_items_select_visible_booking
  ON public.booking_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_items.booking_id
    )
  );

-- Immutable Booking Price & Policy Snapshots (append-only)
CREATE TABLE IF NOT EXISTS public.booking_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  booking_item_id uuid NULL REFERENCES public.booking_items(id) ON DELETE RESTRICT,
  snapshot_type text NOT NULL
    CONSTRAINT booking_snapshots_type_chk
      CHECK (snapshot_type IN ('pricing', 'cancellation_policy', 'availability', 'terms')),
  schema_version integer NOT NULL DEFAULT 1
    CONSTRAINT booking_snapshots_schema_ver_chk CHECK (schema_version >= 1),
  currency_code text NOT NULL DEFAULT 'USD'
    CONSTRAINT booking_snapshots_currency_chk
      CHECK (public.is_valid_iso4217_currency_code(currency_code)),
  pricing_config_id uuid NULL,
  cancellation_policy_id uuid NULL,
  payload jsonb NOT NULL
    CONSTRAINT booking_snapshots_payload_chk
      CHECK (pg_catalog.jsonb_typeof(payload) = 'object'),
  captured_at timestamptz NOT NULL DEFAULT now(),
  captured_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS booking_snapshots_booking_type_idx
  ON public.booking_snapshots (booking_id, snapshot_type, captured_at DESC);

CREATE OR REPLACE FUNCTION public.booking_snapshots_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'booking_snapshots is append-only and immutable' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.booking_snapshots_block_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS booking_snapshots_no_update_delete ON public.booking_snapshots;
CREATE TRIGGER booking_snapshots_no_update_delete
  BEFORE UPDATE OR DELETE ON public.booking_snapshots
  FOR EACH ROW
  EXECUTE FUNCTION public.booking_snapshots_block_mutation();

DROP TRIGGER IF EXISTS booking_snapshots_no_truncate ON public.booking_snapshots;
CREATE TRIGGER booking_snapshots_no_truncate
  BEFORE TRUNCATE ON public.booking_snapshots
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.booking_snapshots_block_mutation();

REVOKE ALL ON public.booking_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.booking_snapshots TO authenticated;
GRANT SELECT, INSERT ON public.booking_snapshots TO service_role;

ALTER TABLE public.booking_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS booking_snapshots_select_visible_booking ON public.booking_snapshots;
CREATE POLICY booking_snapshots_select_visible_booking
  ON public.booking_snapshots
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_snapshots.booking_id
    )
  );

-- Immutable Booking Status & Payment Audit History (append-only)
CREATE TABLE IF NOT EXISTS public.booking_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  change_type text NOT NULL
    CONSTRAINT booking_status_history_type_chk
      CHECK (change_type IN ('created', 'booking_status', 'payment_status', 'note', 'snapshot_added')),
  previous_booking_status text NULL,
  new_booking_status text NULL,
  previous_payment_status text NULL,
  new_payment_status text NULL,
  reason text NOT NULL DEFAULT ''
    CONSTRAINT booking_status_history_reason_chk CHECK (pg_catalog.char_length(reason) <= 600),
  actor_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email text NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT booking_status_history_metadata_chk
      CHECK (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS booking_status_history_booking_created_idx
  ON public.booking_status_history (booking_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.booking_status_history_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'booking_status_history is append-only and immutable' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.booking_status_history_block_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS booking_status_history_no_update_delete ON public.booking_status_history;
CREATE TRIGGER booking_status_history_no_update_delete
  BEFORE UPDATE OR DELETE ON public.booking_status_history
  FOR EACH ROW
  EXECUTE FUNCTION public.booking_status_history_block_mutation();

DROP TRIGGER IF EXISTS booking_status_history_no_truncate ON public.booking_status_history;
CREATE TRIGGER booking_status_history_no_truncate
  BEFORE TRUNCATE ON public.booking_status_history
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.booking_status_history_block_mutation();

REVOKE ALL ON public.booking_status_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.booking_status_history TO authenticated;
GRANT SELECT, INSERT ON public.booking_status_history TO service_role;

ALTER TABLE public.booking_status_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS booking_status_history_select_visible_booking ON public.booking_status_history;
CREATE POLICY booking_status_history_select_visible_booking
  ON public.booking_status_history
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_status_history.booking_id
    )
  );

-- --------------------------------------------------------------------------
-- 6. Audited SECURITY DEFINER RPCs
-- --------------------------------------------------------------------------

-- Drop superseded Phase 1 overloads (if any) to prevent PostgREST overload ambiguity
DROP FUNCTION IF EXISTS public.admin_upsert_engine_global_defaults(
  text, text, text, uuid, integer, integer, integer, boolean, text, jsonb, jsonb, jsonb
);
DROP FUNCTION IF EXISTS public.admin_upsert_service_pricing_config(
  text, uuid, text, boolean, integer, boolean, uuid, boolean, jsonb
);

-- 6c. Upsert & Delete Tour Pricing Rule
CREATE OR REPLACE FUNCTION public.admin_upsert_tour_pricing_rule(
  p_pricing_config_id uuid,
  p_tour_id uuid,
  p_rule_name text,
  p_pricing_model text,
  p_adult_price_minor bigint,
  p_child_price_minor bigint DEFAULT 0,
  p_infant_price_minor bigint DEFAULT 0,
  p_group_price_minor bigint DEFAULT NULL,
  p_net_adult_cost_minor bigint DEFAULT NULL,
  p_net_child_cost_minor bigint DEFAULT NULL,
  p_valid_from date DEFAULT NULL,
  p_valid_to date DEFAULT NULL,
  p_days_of_week smallint[] DEFAULT NULL,
  p_min_pax integer DEFAULT 1,
  p_max_pax integer DEFAULT NULL,
  p_priority integer DEFAULT 100,
  p_is_active boolean DEFAULT true,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_rule_id uuid DEFAULT NULL
)
RETURNS public.tour_pricing_rules
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_row public.tour_pricing_rules;
BEGIN
  IF v_actor_id IS NULL OR NOT public.current_user_can_manage_engine_service('tour') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.service_pricing_configs cfg
    WHERE cfg.id = p_pricing_config_id
      AND cfg.service_type = 'tour'
      AND cfg.tour_id = p_tour_id
  ) THEN
    RAISE EXCEPTION 'pricing config does not match tour' USING ERRCODE = '23503';
  END IF;

  -- NGK allows only one active adult_indexed matrix per pricing_config_id.
  IF COALESCE(p_is_active, true) = true
     AND p_pricing_model = 'adult_indexed'
     AND EXISTS (
       SELECT 1
         FROM public.tour_pricing_rules r
        WHERE r.pricing_config_id = p_pricing_config_id
          AND r.is_active = true
          AND r.pricing_model = 'adult_indexed'
          AND (p_rule_id IS NULL OR r.id <> p_rule_id)
     ) THEN
    RAISE EXCEPTION 'duplicate_active_adult_indexed_matrix'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_rule_id IS NOT NULL THEN
    UPDATE public.tour_pricing_rules
    SET
      rule_name = pg_catalog.btrim(p_rule_name),
      pricing_model = p_pricing_model,
      valid_from = p_valid_from,
      valid_to = p_valid_to,
      days_of_week = p_days_of_week,
      min_pax = COALESCE(p_min_pax, 1),
      max_pax = p_max_pax,
      adult_price_minor = p_adult_price_minor,
      child_price_minor = COALESCE(p_child_price_minor, 0),
      infant_price_minor = COALESCE(p_infant_price_minor, 0),
      group_price_minor = p_group_price_minor,
      net_adult_cost_minor = p_net_adult_cost_minor,
      net_child_cost_minor = p_net_child_cost_minor,
      priority = COALESCE(p_priority, 100),
      is_active = COALESCE(p_is_active, true),
      metadata = COALESCE(p_metadata, '{}'::jsonb),
      updated_by = v_actor_id
    WHERE id = p_rule_id
      AND pricing_config_id = p_pricing_config_id
      AND tour_id = p_tour_id
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'tour pricing rule not found' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    INSERT INTO public.tour_pricing_rules (
      pricing_config_id,
      tour_id,
      rule_name,
      pricing_model,
      valid_from,
      valid_to,
      days_of_week,
      min_pax,
      max_pax,
      adult_price_minor,
      child_price_minor,
      infant_price_minor,
      group_price_minor,
      net_adult_cost_minor,
      net_child_cost_minor,
      priority,
      is_active,
      metadata,
      created_by,
      updated_by
    )
    VALUES (
      p_pricing_config_id,
      p_tour_id,
      pg_catalog.btrim(p_rule_name),
      p_pricing_model,
      p_valid_from,
      p_valid_to,
      p_days_of_week,
      COALESCE(p_min_pax, 1),
      p_max_pax,
      p_adult_price_minor,
      COALESCE(p_child_price_minor, 0),
      COALESCE(p_infant_price_minor, 0),
      p_group_price_minor,
      p_net_adult_cost_minor,
      p_net_child_cost_minor,
      COALESCE(p_priority, 100),
      COALESCE(p_is_active, true),
      COALESCE(p_metadata, '{}'::jsonb),
      v_actor_id,
      v_actor_id
    )
    RETURNING * INTO v_row;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.tour_pricing_rule.upsert',
    'tour_pricing_rules',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'tour_id', v_row.tour_id,
      'pricing_config_id', v_row.pricing_config_id,
      'pricing_model', v_row.pricing_model
    )
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_tour_pricing_rule(
  uuid, uuid, text, text, bigint, bigint, bigint, bigint, bigint, bigint,
  date, date, smallint[], integer, integer, integer, boolean, jsonb, uuid
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_tour_pricing_rule(
  uuid, uuid, text, text, bigint, bigint, bigint, bigint, bigint, bigint,
  date, date, smallint[], integer, integer, integer, boolean, jsonb, uuid
) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_tour_pricing_rule(
  p_rule_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tour_id uuid;
BEGIN
  IF v_actor_id IS NULL OR NOT public.current_user_can_manage_engine_service('tour') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.tour_pricing_rules
  WHERE id = p_rule_id
  RETURNING tour_id INTO v_tour_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.tour_pricing_rule.delete',
    'tour_pricing_rules',
    p_rule_id::text,
    pg_catalog.jsonb_build_object('tour_id', v_tour_id)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_tour_pricing_rule(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_tour_pricing_rule(uuid) TO authenticated;

-- 6d. Upsert Availability Config & Rules
CREATE OR REPLACE FUNCTION public.admin_upsert_service_availability_config(
  p_service_type text,
  p_service_id uuid,
  p_availability_mode text DEFAULT 'daily',
  p_use_global_defaults boolean DEFAULT true,
  p_timezone text DEFAULT NULL,
  p_cutoff_hours integer DEFAULT NULL,
  p_min_advance_days integer DEFAULT 0,
  p_max_advance_days integer DEFAULT 365,
  p_default_capacity integer DEFAULT NULL,
  p_operating_days smallint[] DEFAULT ARRAY[1,2,3,4,5,6,7]::smallint[],
  p_is_active boolean DEFAULT true,
  p_custom_settings jsonb DEFAULT '{}'::jsonb
)
RETURNS public.service_availability_configs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tour_id uuid := NULL;
  v_before jsonb;
  v_row public.service_availability_configs;
BEGIN
  IF v_actor_id IS NULL OR NOT public.current_user_can_manage_engine_service(p_service_type) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_service_type = 'tour' THEN
    IF NOT EXISTS (SELECT 1 FROM public.tours t WHERE t.id = p_service_id) THEN
      RAISE EXCEPTION 'tour not found' USING ERRCODE = '23503';
    END IF;
    v_tour_id := p_service_id;
  END IF;

  SELECT pg_catalog.to_jsonb(c)
  INTO v_before
  FROM public.service_availability_configs c
  WHERE c.service_type = p_service_type
    AND c.service_id = p_service_id;

  INSERT INTO public.service_availability_configs (
    service_type,
    service_id,
    tour_id,
    availability_mode,
    use_global_defaults,
    timezone,
    cutoff_hours,
    min_advance_days,
    max_advance_days,
    default_capacity,
    operating_days,
    is_active,
    custom_settings,
    created_by,
    updated_by
  )
  VALUES (
    p_service_type,
    p_service_id,
    v_tour_id,
    COALESCE(p_availability_mode, 'daily'),
    COALESCE(p_use_global_defaults, true),
    CASE WHEN p_timezone IS NULL THEN NULL ELSE pg_catalog.btrim(p_timezone) END,
    p_cutoff_hours,
    COALESCE(p_min_advance_days, 0),
    COALESCE(p_max_advance_days, 365),
    p_default_capacity,
    COALESCE(p_operating_days, ARRAY[1,2,3,4,5,6,7]::smallint[]),
    COALESCE(p_is_active, true),
    COALESCE(p_custom_settings, '{}'::jsonb),
    v_actor_id,
    v_actor_id
  )
  ON CONFLICT (service_type, service_id) DO UPDATE SET
    availability_mode = EXCLUDED.availability_mode,
    use_global_defaults = EXCLUDED.use_global_defaults,
    timezone = EXCLUDED.timezone,
    cutoff_hours = EXCLUDED.cutoff_hours,
    min_advance_days = EXCLUDED.min_advance_days,
    max_advance_days = EXCLUDED.max_advance_days,
    default_capacity = EXCLUDED.default_capacity,
    operating_days = EXCLUDED.operating_days,
    is_active = EXCLUDED.is_active,
    custom_settings = EXCLUDED.custom_settings,
    updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.availability_config.upsert',
    'service_availability_configs',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'service_type', v_row.service_type,
      'service_id', v_row.service_id,
      'availability_mode', v_row.availability_mode,
      'before', v_before,
      'after', pg_catalog.to_jsonb(v_row)
    )
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_service_availability_config(
  text, uuid, text, boolean, text, integer, integer, integer, integer, smallint[], boolean, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_service_availability_config(
  text, uuid, text, boolean, text, integer, integer, integer, integer, smallint[], boolean, jsonb
) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_service_availability_rule(
  p_availability_config_id uuid,
  p_rule_type text,
  p_start_date date,
  p_end_date date,
  p_days_of_week smallint[] DEFAULT NULL,
  p_capacity_override integer DEFAULT NULL,
  p_cutoff_hours_override integer DEFAULT NULL,
  p_priority integer DEFAULT 100,
  p_reason text DEFAULT '',
  p_is_active boolean DEFAULT true,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_rule_id uuid DEFAULT NULL
)
RETURNS public.service_availability_rules
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_service_type text;
  v_row public.service_availability_rules;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT cfg.service_type
  INTO v_service_type
  FROM public.service_availability_configs cfg
  WHERE cfg.id = p_availability_config_id;

  IF v_service_type IS NULL THEN
    RAISE EXCEPTION 'availability config not found' USING ERRCODE = '23503';
  END IF;

  IF NOT public.current_user_can_manage_engine_service(v_service_type) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_rule_id IS NOT NULL THEN
    UPDATE public.service_availability_rules
    SET
      rule_type = p_rule_type,
      start_date = p_start_date,
      end_date = p_end_date,
      days_of_week = p_days_of_week,
      capacity_override = p_capacity_override,
      cutoff_hours_override = p_cutoff_hours_override,
      priority = COALESCE(p_priority, 100),
      reason = COALESCE(p_reason, ''),
      is_active = COALESCE(p_is_active, true),
      metadata = COALESCE(p_metadata, '{}'::jsonb),
      updated_by = v_actor_id
    WHERE id = p_rule_id
      AND availability_config_id = p_availability_config_id
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'availability rule not found' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    INSERT INTO public.service_availability_rules (
      availability_config_id,
      rule_type,
      start_date,
      end_date,
      days_of_week,
      capacity_override,
      cutoff_hours_override,
      priority,
      reason,
      is_active,
      metadata,
      created_by,
      updated_by
    )
    VALUES (
      p_availability_config_id,
      p_rule_type,
      p_start_date,
      p_end_date,
      p_days_of_week,
      p_capacity_override,
      p_cutoff_hours_override,
      COALESCE(p_priority, 100),
      COALESCE(p_reason, ''),
      COALESCE(p_is_active, true),
      COALESCE(p_metadata, '{}'::jsonb),
      v_actor_id,
      v_actor_id
    )
    RETURNING * INTO v_row;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.availability_rule.upsert',
    'service_availability_rules',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'availability_config_id', v_row.availability_config_id,
      'rule_type', v_row.rule_type
    )
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_service_availability_rule(
  uuid, text, date, date, smallint[], integer, integer, integer, text, boolean, jsonb, uuid
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_service_availability_rule(
  uuid, text, date, date, smallint[], integer, integer, integer, text, boolean, jsonb, uuid
) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_service_availability_rule(
  p_rule_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_service_type text;
  v_cfg_id uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT cfg.service_type, r.availability_config_id
  INTO v_service_type, v_cfg_id
  FROM public.service_availability_rules r
  INNER JOIN public.service_availability_configs cfg ON cfg.id = r.availability_config_id
  WHERE r.id = p_rule_id;

  IF v_service_type IS NULL THEN
    RETURN false;
  END IF;

  IF NOT public.current_user_can_manage_engine_service(v_service_type) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.service_availability_rules
  WHERE id = p_rule_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.availability_rule.delete',
    'service_availability_rules',
    p_rule_id::text,
    pg_catalog.jsonb_build_object('availability_config_id', v_cfg_id)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_service_availability_rule(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_service_availability_rule(uuid) TO authenticated;

-- 6f. Independent Booking Status Update RPC (never alters payment_status)
CREATE OR REPLACE FUNCTION public.admin_update_booking_status(
  p_booking_id uuid,
  p_new_booking_status text,
  p_reason text DEFAULT ''
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bookings;
  v_updated public.bookings;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('tms.bookings.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'booking not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.booking_status = p_new_booking_status THEN
    RETURN v_existing;
  END IF;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  UPDATE public.bookings
  SET
    booking_status = p_new_booking_status,
    confirmed_at = CASE
      WHEN p_new_booking_status = 'confirmed' AND confirmed_at IS NULL THEN pg_catalog.now()
      ELSE confirmed_at
    END,
    cancelled_at = CASE
      WHEN p_new_booking_status = 'cancelled' AND cancelled_at IS NULL THEN pg_catalog.now()
      ELSE cancelled_at
    END,
    cancellation_reason = CASE
      WHEN p_new_booking_status = 'cancelled' THEN COALESCE(NULLIF(pg_catalog.btrim(p_reason), ''), cancellation_reason)
      ELSE cancellation_reason
    END,
    updated_by = v_actor_id
  WHERE id = p_booking_id
  RETURNING * INTO v_updated;

  INSERT INTO public.booking_status_history (
    booking_id,
    change_type,
    previous_booking_status,
    new_booking_status,
    reason,
    actor_user_id,
    actor_email
  )
  VALUES (
    v_updated.id,
    'booking_status',
    v_existing.booking_status,
    v_updated.booking_status,
    COALESCE(p_reason, ''),
    v_actor_id,
    v_actor_email
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.booking.status_update',
    'bookings',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'booking_reference', v_updated.booking_reference,
      'previous_booking_status', v_existing.booking_status,
      'new_booking_status', v_updated.booking_status
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_booking_status(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_booking_status(uuid, text, text) TO authenticated;

-- 6g. Independent Payment Status Update RPC (never alters booking_status)
CREATE OR REPLACE FUNCTION public.admin_update_booking_payment_status(
  p_booking_id uuid,
  p_new_payment_status text,
  p_amount_paid_minor bigint DEFAULT NULL,
  p_reason text DEFAULT ''
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bookings;
  v_updated public.bookings;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('tms.bookings.manage')
    OR public.current_user_has_permission('tms.accounts.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'booking not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.payment_status = p_new_payment_status
     AND (p_amount_paid_minor IS NULL OR p_amount_paid_minor = v_existing.amount_paid_minor)
  THEN
    RETURN v_existing;
  END IF;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  UPDATE public.bookings
  SET
    payment_status = p_new_payment_status,
    amount_paid_minor = COALESCE(p_amount_paid_minor, amount_paid_minor),
    updated_by = v_actor_id
  WHERE id = p_booking_id
  RETURNING * INTO v_updated;

  INSERT INTO public.booking_status_history (
    booking_id,
    change_type,
    previous_payment_status,
    new_payment_status,
    reason,
    actor_user_id,
    actor_email,
    metadata
  )
  VALUES (
    v_updated.id,
    'payment_status',
    v_existing.payment_status,
    v_updated.payment_status,
    COALESCE(p_reason, ''),
    v_actor_id,
    v_actor_email,
    pg_catalog.jsonb_build_object(
      'previous_amount_paid_minor', v_existing.amount_paid_minor,
      'new_amount_paid_minor', v_updated.amount_paid_minor
    )
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.booking.payment_status_update',
    'bookings',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'booking_reference', v_updated.booking_reference,
      'previous_payment_status', v_existing.payment_status,
      'new_payment_status', v_updated.payment_status
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_booking_payment_status(uuid, text, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_booking_payment_status(uuid, text, bigint, text) TO authenticated;

-- ============================================================================
-- PHASE 1 CORRECTIONS & PHASE 2 SETTINGS AUDIT:
--   TOUR PASSENGER PRICING (ADULT-INDEXED 1..45+), CANCELLATION WINDOWS &
--   BEFORE/AFTER SETTINGS AUDIT SNAPSHOTS
-- ============================================================================

-- --------------------------------------------------------------------------
-- 1. Additive Columns on engine_global_defaults & service_pricing_configs
-- --------------------------------------------------------------------------

ALTER TABLE public.engine_global_defaults
  ADD COLUMN IF NOT EXISTS default_tour_pricing_levels integer NOT NULL DEFAULT 45,
  ADD COLUMN IF NOT EXISTS default_is_refundable boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'engine_global_defaults_tour_levels_chk'
  ) THEN
    ALTER TABLE public.engine_global_defaults
      ADD CONSTRAINT engine_global_defaults_tour_levels_chk
        CHECK (default_tour_pricing_levels BETWEEN 1 AND 500);
  END IF;
END;
$$;

ALTER TABLE public.service_pricing_configs
  ADD COLUMN IF NOT EXISTS tour_pricing_level_count integer NULL,
  ADD COLUMN IF NOT EXISTS is_refundable boolean NULL,
  ADD COLUMN IF NOT EXISTS use_global_cancellation_policy boolean NOT NULL DEFAULT true;

-- Backfill any pre-existing tour pricing configs before enforcing mandatory refundable selection
UPDATE public.service_pricing_configs spc
SET is_refundable = COALESCE(
  (SELECT cp.is_refundable FROM public.cms_cancellation_policies cp WHERE cp.id = spc.cancellation_policy_id),
  false
)
WHERE spc.service_type = 'tour'
  AND spc.is_refundable IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'service_pricing_configs_tour_levels_chk'
  ) THEN
    ALTER TABLE public.service_pricing_configs
      ADD CONSTRAINT service_pricing_configs_tour_levels_chk
        CHECK (tour_pricing_level_count IS NULL OR tour_pricing_level_count BETWEEN 1 AND 500);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'service_pricing_configs_tour_refundable_required_chk'
  ) THEN
    ALTER TABLE public.service_pricing_configs
      ADD CONSTRAINT service_pricing_configs_tour_refundable_required_chk
        CHECK (service_type <> 'tour' OR is_refundable IS NOT NULL);
  END IF;
END;
$$;

-- Allow 'adult_indexed' pricing model on public.tour_pricing_rules
ALTER TABLE public.tour_pricing_rules
  DROP CONSTRAINT IF EXISTS tour_pricing_rules_model_chk;

ALTER TABLE public.tour_pricing_rules
  ADD CONSTRAINT tour_pricing_rules_model_chk
    CHECK (pricing_model IN ('adult_indexed', 'per_person', 'per_group', 'tiered_group', 'private_vehicle'));

ALTER TABLE public.tour_pricing_rules
  ALTER COLUMN pricing_model SET DEFAULT 'adult_indexed';

-- One active adult_indexed matrix per tour pricing configuration (NGK business rule).
-- Fail closed when duplicates already exist; never auto-deactivate or delete rows.
DO $$
DECLARE
  v_dup_count integer;
  v_sample text;
BEGIN
  SELECT COUNT(*)::integer
    INTO v_dup_count
    FROM (
      SELECT r.pricing_config_id
        FROM public.tour_pricing_rules r
       WHERE r.is_active = true
         AND r.pricing_model = 'adult_indexed'
       GROUP BY r.pricing_config_id
      HAVING COUNT(*) > 1
    ) d;

  IF v_dup_count > 0 THEN
    SELECT pg_catalog.string_agg(
             pg_catalog.format(
               'tour=%s config=%s rules=[%s]',
               x.tour_id::text,
               x.pricing_config_id::text,
               x.rule_ids
             ),
             '; '
           )
      INTO v_sample
      FROM (
        SELECT
          r.tour_id,
          r.pricing_config_id,
          pg_catalog.string_agg(r.id::text, ',' ORDER BY r.created_at ASC, r.id ASC) AS rule_ids
          FROM public.tour_pricing_rules r
         WHERE r.is_active = true
           AND r.pricing_model = 'adult_indexed'
           AND r.pricing_config_id IN (
             SELECT r2.pricing_config_id
               FROM public.tour_pricing_rules r2
              WHERE r2.is_active = true
                AND r2.pricing_model = 'adult_indexed'
              GROUP BY r2.pricing_config_id
             HAVING COUNT(*) > 1
           )
         GROUP BY r.tour_id, r.pricing_config_id
         ORDER BY r.tour_id, r.pricing_config_id
         LIMIT 20
      ) x;

    RAISE EXCEPTION
      'Cannot create tour_pricing_rules_one_active_adult_indexed_uidx: % pricing_config_id value(s) have multiple active adult_indexed rules. Resolve manually (keep one active; set others is_active=false). Affected (sample): %',
      v_dup_count,
      COALESCE(v_sample, '(none)')
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS tour_pricing_rules_one_active_adult_indexed_uidx
  ON public.tour_pricing_rules (pricing_config_id)
  WHERE is_active = true AND pricing_model = 'adult_indexed';

-- --------------------------------------------------------------------------
-- 2. Individually Entered Tour Passenger Pricing Levels (Adult 1..N, Child 1..N)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tour_pricing_levels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pricing_rule_id uuid NOT NULL
    REFERENCES public.tour_pricing_rules(id) ON DELETE CASCADE,
  tour_id uuid NOT NULL
    REFERENCES public.tours(id) ON DELETE CASCADE,
  pax_index integer NOT NULL
    CONSTRAINT tour_pricing_levels_pax_index_chk
      CHECK (pax_index BETWEEN 1 AND 500),
  adult_price_minor bigint NOT NULL
    CONSTRAINT tour_pricing_levels_adult_minor_chk
      CHECK (adult_price_minor >= 0),
  child_price_minor bigint NOT NULL
    CONSTRAINT tour_pricing_levels_child_minor_chk
      CHECK (child_price_minor >= 0),
  infant_price_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT tour_pricing_levels_infant_minor_chk
      CHECK (infant_price_minor >= 0),
  net_adult_cost_minor bigint NULL
    CONSTRAINT tour_pricing_levels_net_adult_chk
      CHECK (net_adult_cost_minor IS NULL OR net_adult_cost_minor >= 0),
  net_child_cost_minor bigint NULL
    CONSTRAINT tour_pricing_levels_net_child_chk
      CHECK (net_child_cost_minor IS NULL OR net_child_cost_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT tour_pricing_levels_rule_pax_key UNIQUE (pricing_rule_id, pax_index)
);

CREATE INDEX IF NOT EXISTS tour_pricing_levels_tour_rule_idx
  ON public.tour_pricing_levels (tour_id, pricing_rule_id, pax_index ASC);

DROP TRIGGER IF EXISTS tour_pricing_levels_set_updated_at ON public.tour_pricing_levels;
CREATE TRIGGER tour_pricing_levels_set_updated_at
  BEFORE UPDATE ON public.tour_pricing_levels
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.tour_pricing_levels FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tour_pricing_levels TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_pricing_levels TO service_role;

ALTER TABLE public.tour_pricing_levels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_pricing_levels_select_managers ON public.tour_pricing_levels;
CREATE POLICY tour_pricing_levels_select_managers
  ON public.tour_pricing_levels
  FOR SELECT
  TO authenticated
  USING (public.current_user_can_manage_engine_service('tour'));

-- --------------------------------------------------------------------------
-- 3. Multiple Time-Based Cancellation Policy Windows (Global + Service Overrides)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cancellation_policy_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_type text NOT NULL
    CONSTRAINT cancellation_policy_windows_owner_chk
      CHECK (owner_type IN ('global_default', 'service_override')),
  default_scope text NULL
    REFERENCES public.engine_global_defaults(scope) ON DELETE CASCADE,
  pricing_config_id uuid NULL
    REFERENCES public.service_pricing_configs(id) ON DELETE CASCADE,
  hours_before_start integer NOT NULL
    CONSTRAINT cancellation_policy_windows_hours_chk
      CHECK (hours_before_start BETWEEN 0 AND 8760),
  charge_type text NOT NULL
    CONSTRAINT cancellation_policy_windows_charge_type_chk
      CHECK (charge_type IN ('percentage', 'fixed_amount')),
  charge_percentage_bps integer NULL
    CONSTRAINT cancellation_policy_windows_pct_bps_chk
      CHECK (charge_percentage_bps IS NULL OR charge_percentage_bps BETWEEN 0 AND 10000),
  charge_fixed_minor bigint NULL
    CONSTRAINT cancellation_policy_windows_fixed_minor_chk
      CHECK (charge_fixed_minor IS NULL OR charge_fixed_minor >= 0),
  currency_code text NULL
    CONSTRAINT cancellation_policy_windows_currency_chk
      CHECK (currency_code IS NULL OR public.is_valid_iso4217_currency_code(currency_code)),
  description text NOT NULL DEFAULT ''
    CONSTRAINT cancellation_policy_windows_desc_chk
      CHECK (pg_catalog.char_length(description) <= 300),
  sort_order integer NOT NULL DEFAULT 100
    CONSTRAINT cancellation_policy_windows_sort_chk
      CHECK (sort_order BETWEEN 0 AND 100000),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT cancellation_policy_windows_owner_fk_chk CHECK (
    (owner_type = 'global_default' AND default_scope IS NOT NULL AND pricing_config_id IS NULL)
    OR (owner_type = 'service_override' AND pricing_config_id IS NOT NULL AND default_scope IS NULL)
  ),
  CONSTRAINT cancellation_policy_windows_charge_match_chk CHECK (
    (charge_type = 'percentage' AND charge_percentage_bps IS NOT NULL AND charge_fixed_minor IS NULL)
    OR (charge_type = 'fixed_amount' AND charge_fixed_minor IS NOT NULL AND charge_percentage_bps IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS cancellation_policy_windows_global_idx
  ON public.cancellation_policy_windows (default_scope, hours_before_start ASC)
  WHERE owner_type = 'global_default' AND is_active = true;

CREATE INDEX IF NOT EXISTS cancellation_policy_windows_service_idx
  ON public.cancellation_policy_windows (pricing_config_id, hours_before_start ASC)
  WHERE owner_type = 'service_override' AND is_active = true;

DROP TRIGGER IF EXISTS cancellation_policy_windows_set_updated_at ON public.cancellation_policy_windows;
CREATE TRIGGER cancellation_policy_windows_set_updated_at
  BEFORE UPDATE ON public.cancellation_policy_windows
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.cancellation_policy_windows FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cancellation_policy_windows TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cancellation_policy_windows TO service_role;

ALTER TABLE public.cancellation_policy_windows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cancellation_policy_windows_select_managers ON public.cancellation_policy_windows;
CREATE POLICY cancellation_policy_windows_select_managers
  ON public.cancellation_policy_windows
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      owner_type = 'global_default'
      AND (
        (public.current_user_has_cms_access() AND public.current_user_has_permission('cms.content.manage'))
        OR public.current_user_has_permission('tms.tours.manage')
        OR public.current_user_has_permission('tms.bookings.read')
        OR public.current_user_has_permission('tms.bookings.manage')
      )
    )
    OR (
      owner_type = 'service_override'
      AND EXISTS (
        SELECT 1
        FROM public.service_pricing_configs spc
        WHERE spc.id = cancellation_policy_windows.pricing_config_id
          AND public.current_user_can_manage_engine_service(spc.service_type)
      )
    )
  );

-- --------------------------------------------------------------------------
-- 4. Booking Items: Scheduled Start Timestamp + Tour Minimum 1 Adult Rule
-- --------------------------------------------------------------------------

ALTER TABLE public.booking_items
  ADD COLUMN IF NOT EXISTS service_start_at timestamptz NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'booking_items_tour_requires_adult_chk'
  ) THEN
    ALTER TABLE public.booking_items
      ADD CONSTRAINT booking_items_tour_requires_adult_chk
        CHECK (service_type <> 'tour' OR adults >= 1);
  END IF;
END;
$$;

-- --------------------------------------------------------------------------
-- 5. Updated & New Audited SECURITY DEFINER RPCs
-- --------------------------------------------------------------------------

-- 6a. Upsert Global / Category Engine Defaults (with before/after audit snapshots)
CREATE OR REPLACE FUNCTION public.admin_upsert_engine_global_defaults(
  p_scope text,
  p_base_currency text,
  p_default_timezone text,
  p_default_cancellation_policy_id uuid DEFAULT NULL,
  p_default_hold_minutes integer DEFAULT 15,
  p_default_cutoff_hours integer DEFAULT 24,
  p_default_tax_rate_bps integer DEFAULT 0,
  p_tax_inclusive boolean DEFAULT true,
  p_default_confirmation_mode text DEFAULT 'instant',
  p_pricing_defaults jsonb DEFAULT '{}'::jsonb,
  p_availability_defaults jsonb DEFAULT '{}'::jsonb,
  p_booking_defaults jsonb DEFAULT '{}'::jsonb,
  p_default_tour_pricing_levels integer DEFAULT 45,
  p_default_is_refundable boolean DEFAULT true
)
RETURNS public.engine_global_defaults
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_before jsonb;
  v_row public.engine_global_defaults;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
    OR public.current_user_has_permission('tms.tours.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT pg_catalog.to_jsonb(d)
  INTO v_before
  FROM public.engine_global_defaults d
  WHERE d.scope = p_scope;

  INSERT INTO public.engine_global_defaults (
    scope,
    base_currency,
    default_timezone,
    default_cancellation_policy_id,
    default_hold_minutes,
    default_cutoff_hours,
    default_tax_rate_bps,
    tax_inclusive,
    default_confirmation_mode,
    pricing_defaults,
    availability_defaults,
    booking_defaults,
    default_tour_pricing_levels,
    default_is_refundable,
    created_by,
    updated_by
  )
  VALUES (
    p_scope,
    pg_catalog.upper(pg_catalog.btrim(p_base_currency)),
    pg_catalog.btrim(p_default_timezone),
    p_default_cancellation_policy_id,
    p_default_hold_minutes,
    p_default_cutoff_hours,
    p_default_tax_rate_bps,
    p_tax_inclusive,
    p_default_confirmation_mode,
    COALESCE(p_pricing_defaults, '{}'::jsonb),
    COALESCE(p_availability_defaults, '{}'::jsonb),
    COALESCE(p_booking_defaults, '{}'::jsonb),
    COALESCE(p_default_tour_pricing_levels, 45),
    COALESCE(p_default_is_refundable, true),
    v_actor_id,
    v_actor_id
  )
  ON CONFLICT (scope) DO UPDATE SET
    base_currency = EXCLUDED.base_currency,
    default_timezone = EXCLUDED.default_timezone,
    default_cancellation_policy_id = EXCLUDED.default_cancellation_policy_id,
    default_hold_minutes = EXCLUDED.default_hold_minutes,
    default_cutoff_hours = EXCLUDED.default_cutoff_hours,
    default_tax_rate_bps = EXCLUDED.default_tax_rate_bps,
    tax_inclusive = EXCLUDED.tax_inclusive,
    default_confirmation_mode = EXCLUDED.default_confirmation_mode,
    pricing_defaults = EXCLUDED.pricing_defaults,
    availability_defaults = EXCLUDED.availability_defaults,
    booking_defaults = EXCLUDED.booking_defaults,
    default_tour_pricing_levels = EXCLUDED.default_tour_pricing_levels,
    default_is_refundable = EXCLUDED.default_is_refundable,
    updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.defaults.upsert',
    'engine_global_defaults',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'scope', v_row.scope,
      'before', v_before,
      'after', pg_catalog.to_jsonb(v_row)
    )
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_engine_global_defaults(
  text, text, text, uuid, integer, integer, integer, boolean, text, jsonb, jsonb, jsonb, integer, boolean
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_engine_global_defaults(
  text, text, text, uuid, integer, integer, integer, boolean, text, jsonb, jsonb, jsonb, integer, boolean
) TO authenticated;

-- 5b. Update admin_upsert_service_pricing_config with mandatory tour refundable selection & level count
CREATE OR REPLACE FUNCTION public.admin_upsert_service_pricing_config(
  p_service_type text,
  p_service_id uuid,
  p_currency_code text DEFAULT NULL,
  p_use_global_defaults boolean DEFAULT true,
  p_tax_rate_bps integer DEFAULT NULL,
  p_tax_inclusive boolean DEFAULT NULL,
  p_cancellation_policy_id uuid DEFAULT NULL,
  p_is_active boolean DEFAULT true,
  p_override_settings jsonb DEFAULT '{}'::jsonb,
  p_tour_pricing_level_count integer DEFAULT NULL,
  p_is_refundable boolean DEFAULT NULL,
  p_use_global_cancellation_policy boolean DEFAULT true
)
RETURNS public.service_pricing_configs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tour_id uuid := NULL;
  v_before jsonb;
  v_row public.service_pricing_configs;
BEGIN
  IF v_actor_id IS NULL OR NOT public.current_user_can_manage_engine_service(p_service_type) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_service_type = 'tour' THEN
    IF NOT EXISTS (SELECT 1 FROM public.tours t WHERE t.id = p_service_id) THEN
      RAISE EXCEPTION 'tour not found' USING ERRCODE = '23503';
    END IF;
    IF p_is_refundable IS NULL THEN
      RAISE EXCEPTION 'refundable/non-refundable selection is mandatory for tours' USING ERRCODE = '22023';
    END IF;
    v_tour_id := p_service_id;
  END IF;

  SELECT pg_catalog.to_jsonb(c)
  INTO v_before
  FROM public.service_pricing_configs c
  WHERE c.service_type = p_service_type
    AND c.service_id = p_service_id;

  INSERT INTO public.service_pricing_configs (
    service_type,
    service_id,
    tour_id,
    currency_code,
    use_global_defaults,
    tax_rate_bps,
    tax_inclusive,
    cancellation_policy_id,
    is_active,
    override_settings,
    tour_pricing_level_count,
    is_refundable,
    use_global_cancellation_policy,
    created_by,
    updated_by
  )
  VALUES (
    p_service_type,
    p_service_id,
    v_tour_id,
    CASE WHEN p_currency_code IS NULL THEN NULL ELSE pg_catalog.upper(pg_catalog.btrim(p_currency_code)) END,
    COALESCE(p_use_global_defaults, true),
    p_tax_rate_bps,
    p_tax_inclusive,
    p_cancellation_policy_id,
    COALESCE(p_is_active, true),
    COALESCE(p_override_settings, '{}'::jsonb),
    p_tour_pricing_level_count,
    p_is_refundable,
    COALESCE(p_use_global_cancellation_policy, true),
    v_actor_id,
    v_actor_id
  )
  ON CONFLICT (service_type, service_id) DO UPDATE SET
    currency_code = EXCLUDED.currency_code,
    use_global_defaults = EXCLUDED.use_global_defaults,
    tax_rate_bps = EXCLUDED.tax_rate_bps,
    tax_inclusive = EXCLUDED.tax_inclusive,
    cancellation_policy_id = EXCLUDED.cancellation_policy_id,
    is_active = EXCLUDED.is_active,
    override_settings = EXCLUDED.override_settings,
    tour_pricing_level_count = EXCLUDED.tour_pricing_level_count,
    is_refundable = EXCLUDED.is_refundable,
    use_global_cancellation_policy = EXCLUDED.use_global_cancellation_policy,
    version = public.service_pricing_configs.version + 1,
    updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.pricing_config.upsert',
    'service_pricing_configs',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'service_type', v_row.service_type,
      'service_id', v_row.service_id,
      'version', v_row.version,
      'is_refundable', v_row.is_refundable,
      'tour_pricing_level_count', v_row.tour_pricing_level_count,
      'before', v_before,
      'after', pg_catalog.to_jsonb(v_row)
    )
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_service_pricing_config(
  text, uuid, text, boolean, integer, boolean, uuid, boolean, jsonb, integer, boolean, boolean
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_service_pricing_config(
  text, uuid, text, boolean, integer, boolean, uuid, boolean, jsonb, integer, boolean, boolean
) TO authenticated;

-- 5c. Upsert Manually Configured Tour Passenger Pricing Levels (Adult 1..N, Child 1..N)
CREATE OR REPLACE FUNCTION public.admin_upsert_tour_pricing_levels(
  p_pricing_rule_id uuid,
  p_tour_id uuid,
  p_levels jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_before jsonb;
  v_after jsonb;
  v_entry jsonb;
  v_count integer := 0;
BEGIN
  IF v_actor_id IS NULL OR NOT public.current_user_can_manage_engine_service('tour') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.tour_pricing_rules r
    WHERE r.id = p_pricing_rule_id
      AND r.tour_id = p_tour_id
  ) THEN
    RAISE EXCEPTION 'tour pricing rule not found for tour' USING ERRCODE = '23503';
  END IF;

  IF p_levels IS NULL OR pg_catalog.jsonb_typeof(p_levels) <> 'array' THEN
    RAISE EXCEPTION 'levels must be a JSON array' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'paxIndex', l.pax_index,
        'adultPriceMinor', l.adult_price_minor,
        'childPriceMinor', l.child_price_minor,
        'infantPriceMinor', l.infant_price_minor
      ) ORDER BY l.pax_index ASC
    ),
    '[]'::jsonb
  )
  INTO v_before
  FROM public.tour_pricing_levels l
  WHERE l.pricing_rule_id = p_pricing_rule_id;

  FOR v_entry IN SELECT * FROM pg_catalog.jsonb_array_elements(p_levels)
  LOOP
    INSERT INTO public.tour_pricing_levels (
      pricing_rule_id,
      tour_id,
      pax_index,
      adult_price_minor,
      child_price_minor,
      infant_price_minor,
      net_adult_cost_minor,
      net_child_cost_minor,
      created_by,
      updated_by
    )
    VALUES (
      p_pricing_rule_id,
      p_tour_id,
      (v_entry->>'paxIndex')::integer,
      (v_entry->>'adultPriceMinor')::bigint,
      (v_entry->>'childPriceMinor')::bigint,
      COALESCE((v_entry->>'infantPriceMinor')::bigint, 0),
      NULLIF(v_entry->>'netAdultCostMinor', '')::bigint,
      NULLIF(v_entry->>'netChildCostMinor', '')::bigint,
      v_actor_id,
      v_actor_id
    )
    ON CONFLICT (pricing_rule_id, pax_index) DO UPDATE SET
      adult_price_minor = EXCLUDED.adult_price_minor,
      child_price_minor = EXCLUDED.child_price_minor,
      infant_price_minor = EXCLUDED.infant_price_minor,
      net_adult_cost_minor = EXCLUDED.net_adult_cost_minor,
      net_child_cost_minor = EXCLUDED.net_child_cost_minor,
      updated_by = v_actor_id;

    v_count := v_count + 1;
  END LOOP;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'paxIndex', l.pax_index,
        'adultPriceMinor', l.adult_price_minor,
        'childPriceMinor', l.child_price_minor,
        'infantPriceMinor', l.infant_price_minor
      ) ORDER BY l.pax_index ASC
    ),
    '[]'::jsonb
  )
  INTO v_after
  FROM public.tour_pricing_levels l
  WHERE l.pricing_rule_id = p_pricing_rule_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.tour_pricing_levels.upsert',
    'tour_pricing_levels',
    p_pricing_rule_id::text,
    pg_catalog.jsonb_build_object(
      'tour_id', p_tour_id,
      'levels_upserted', v_count,
      'before', COALESCE(v_before, '[]'::jsonb),
      'after', COALESCE(v_after, '[]'::jsonb)
    )
  );

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_tour_pricing_levels(uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_tour_pricing_levels(uuid, uuid, jsonb) TO authenticated;

-- 5d. Replace Time-Based Cancellation Policy Windows (with before/after audit snapshots)
CREATE OR REPLACE FUNCTION public.admin_replace_cancellation_policy_windows(
  p_owner_type text,
  p_default_scope text DEFAULT NULL,
  p_pricing_config_id uuid DEFAULT NULL,
  p_windows jsonb DEFAULT '[]'::jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_service_type text;
  v_before jsonb;
  v_after jsonb;
  v_entry jsonb;
  v_count integer := 0;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_owner_type = 'global_default' THEN
    IF p_default_scope IS NULL OR p_pricing_config_id IS NOT NULL THEN
      RAISE EXCEPTION 'invalid global default window owner' USING ERRCODE = '22023';
    END IF;
    IF NOT (
      public.current_user_is_super_admin()
      OR (
        public.current_user_has_cms_access()
        AND public.current_user_has_permission('cms.content.manage')
      )
      OR public.current_user_has_permission('tms.tours.manage')
    ) THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w) ORDER BY w.hours_before_start ASC, w.sort_order ASC), '[]'::jsonb)
    INTO v_before
    FROM public.cancellation_policy_windows w
    WHERE w.owner_type = 'global_default'
      AND w.default_scope = p_default_scope;

    DELETE FROM public.cancellation_policy_windows
    WHERE owner_type = 'global_default'
      AND default_scope = p_default_scope;
  ELSIF p_owner_type = 'service_override' THEN
    IF p_pricing_config_id IS NULL OR p_default_scope IS NOT NULL THEN
      RAISE EXCEPTION 'invalid service override window owner' USING ERRCODE = '22023';
    END IF;

    SELECT spc.service_type
    INTO v_service_type
    FROM public.service_pricing_configs spc
    WHERE spc.id = p_pricing_config_id;

    IF v_service_type IS NULL THEN
      RAISE EXCEPTION 'pricing config not found' USING ERRCODE = '23503';
    END IF;

    IF NOT public.current_user_can_manage_engine_service(v_service_type) THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w) ORDER BY w.hours_before_start ASC, w.sort_order ASC), '[]'::jsonb)
    INTO v_before
    FROM public.cancellation_policy_windows w
    WHERE w.owner_type = 'service_override'
      AND w.pricing_config_id = p_pricing_config_id;

    DELETE FROM public.cancellation_policy_windows
    WHERE owner_type = 'service_override'
      AND pricing_config_id = p_pricing_config_id;
  ELSE
    RAISE EXCEPTION 'invalid owner_type' USING ERRCODE = '22023';
  END IF;

  IF p_windows IS NULL OR pg_catalog.jsonb_typeof(p_windows) <> 'array' THEN
    RAISE EXCEPTION 'windows must be a JSON array' USING ERRCODE = '22023';
  END IF;

  FOR v_entry IN SELECT * FROM pg_catalog.jsonb_array_elements(p_windows)
  LOOP
    INSERT INTO public.cancellation_policy_windows (
      owner_type,
      default_scope,
      pricing_config_id,
      hours_before_start,
      charge_type,
      charge_percentage_bps,
      charge_fixed_minor,
      currency_code,
      description,
      sort_order,
      is_active,
      created_by,
      updated_by
    )
    VALUES (
      p_owner_type,
      p_default_scope,
      p_pricing_config_id,
      (v_entry->>'hoursBeforeStart')::integer,
      v_entry->>'chargeType',
      NULLIF(v_entry->>'chargePercentageBps', '')::integer,
      NULLIF(v_entry->>'chargeFixedMinor', '')::bigint,
      CASE
        WHEN NULLIF(v_entry->>'currencyCode', '') IS NULL THEN NULL
        ELSE pg_catalog.upper(pg_catalog.btrim(v_entry->>'currencyCode'))
      END,
      COALESCE(v_entry->>'description', ''),
      COALESCE((v_entry->>'sortOrder')::integer, 100),
      COALESCE((v_entry->>'isActive')::boolean, true),
      v_actor_id,
      v_actor_id
    );

    v_count := v_count + 1;
  END LOOP;

  IF p_owner_type = 'global_default' THEN
    SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w) ORDER BY w.hours_before_start ASC, w.sort_order ASC), '[]'::jsonb)
    INTO v_after
    FROM public.cancellation_policy_windows w
    WHERE w.owner_type = 'global_default'
      AND w.default_scope = p_default_scope;
  ELSE
    SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w) ORDER BY w.hours_before_start ASC, w.sort_order ASC), '[]'::jsonb)
    INTO v_after
    FROM public.cancellation_policy_windows w
    WHERE w.owner_type = 'service_override'
      AND w.pricing_config_id = p_pricing_config_id;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.cancellation_windows.replace',
    'cancellation_policy_windows',
    COALESCE(p_pricing_config_id::text, p_default_scope),
    pg_catalog.jsonb_build_object(
      'owner_type', p_owner_type,
      'windows_count', v_count,
      'before', COALESCE(v_before, '[]'::jsonb),
      'after', COALESCE(v_after, '[]'::jsonb)
    )
  );

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_replace_cancellation_policy_windows(text, text, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_replace_cancellation_policy_windows(text, text, uuid, jsonb) TO authenticated;

-- 5e. Update engine_create_booking to persist service_start_at and enforce adults >= 1 for tours
CREATE OR REPLACE FUNCTION public.engine_create_booking(
  p_channel text,
  p_lead_guest_name text,
  p_lead_guest_email text,
  p_currency_code text,
  p_subtotal_minor bigint,
  p_total_minor bigint,
  p_items jsonb,
  p_booking_status text DEFAULT 'pending_confirmation',
  p_payment_status text DEFAULT 'unpaid',
  p_discount_minor bigint DEFAULT 0,
  p_tax_minor bigint DEFAULT 0,
  p_lead_guest_phone text DEFAULT '',
  p_lead_guest_nationality text DEFAULT NULL,
  p_customer_user_id uuid DEFAULT NULL,
  p_agent_user_id uuid DEFAULT NULL,
  p_exchange_rate_snapshot jsonb DEFAULT NULL,
  p_special_requests text DEFAULT '',
  p_hold_expires_at timestamptz DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_booking_policy_snapshot jsonb DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_profile public.profiles%ROWTYPE;
  v_is_booking_manager boolean;
  v_existing public.bookings;
  v_booking public.bookings;
  v_item jsonb;
  v_item_id uuid;
  v_item_service_type text;
  v_item_service_id uuid;
  v_item_tour_id uuid;
  v_item_adults integer;
  v_customer_id uuid;
  v_agent_id uuid;
  v_booking_status text;
  v_payment_status text;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_actor_profile
  FROM public.profiles p
  WHERE p.id = v_actor_id
    AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  v_is_booking_manager :=
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('tms.bookings.manage');

  IF v_is_booking_manager THEN
    v_customer_id := p_customer_user_id;
    v_agent_id := p_agent_user_id;
    v_booking_status := p_booking_status;
    v_payment_status := p_payment_status;
  ELSIF v_actor_profile.account_type = 'agent' THEN
    v_agent_id := v_actor_id;
    v_customer_id := NULL;
    -- Defense-in-depth: non-manager callers can never self-mark bookings paid or confirmed
    v_booking_status := 'unconfirmed';
    v_payment_status := 'pending';
  ELSIF v_actor_profile.account_type = 'staff' THEN
    v_agent_id := NULL;
    v_customer_id := NULL;
    v_booking_status := 'unconfirmed';
    v_payment_status := 'pending';
  ELSE
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL
     OR pg_catalog.jsonb_typeof(p_items) <> 'array'
     OR pg_catalog.jsonb_array_length(p_items) < 1
  THEN
    RAISE EXCEPTION 'at least one booking item is required' USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NOT NULL AND pg_catalog.btrim(p_idempotency_key) <> '' THEN
    SELECT *
    INTO v_existing
    FROM public.bookings b
    WHERE b.idempotency_key = pg_catalog.btrim(p_idempotency_key);

    IF FOUND THEN
      IF v_existing.created_by = v_actor_id OR v_is_booking_manager THEN
        RETURN v_existing;
      END IF;
      RAISE EXCEPTION 'idempotency key conflict' USING ERRCODE = '23505';
    END IF;
  END IF;

  INSERT INTO public.bookings (
    channel,
    booking_status,
    payment_status,
    customer_user_id,
    agent_user_id,
    lead_guest_name,
    lead_guest_email,
    lead_guest_phone,
    lead_guest_nationality,
    currency_code,
    subtotal_minor,
    discount_minor,
    tax_minor,
    total_minor,
    exchange_rate_snapshot,
    special_requests,
    hold_expires_at,
    confirmed_at,
    idempotency_key,
    metadata,
    created_by,
    updated_by
  )
  VALUES (
    p_channel,
    v_booking_status,
    v_payment_status,
    v_customer_id,
    v_agent_id,
    pg_catalog.btrim(p_lead_guest_name),
    pg_catalog.lower(pg_catalog.btrim(p_lead_guest_email)),
    COALESCE(p_lead_guest_phone, ''),
    p_lead_guest_nationality,
    pg_catalog.upper(pg_catalog.btrim(p_currency_code)),
    p_subtotal_minor,
    COALESCE(p_discount_minor, 0),
    COALESCE(p_tax_minor, 0),
    p_total_minor,
    p_exchange_rate_snapshot,
    COALESCE(p_special_requests, ''),
    p_hold_expires_at,
    CASE WHEN v_booking_status = 'confirmed' THEN pg_catalog.now() ELSE NULL END,
    NULLIF(pg_catalog.btrim(COALESCE(p_idempotency_key, '')), ''),
    COALESCE(p_metadata, '{}'::jsonb),
    v_actor_id,
    v_actor_id
  )
  RETURNING * INTO v_booking;

  FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_items)
  LOOP
    v_item_service_type := v_item->>'serviceType';
    v_item_service_id := (v_item->>'serviceId')::uuid;
    v_item_tour_id := CASE WHEN v_item_service_type = 'tour' THEN v_item_service_id ELSE NULL END;
    v_item_adults := COALESCE((v_item->>'adults')::integer, 0);

    IF v_item_service_type = 'tour' AND v_item_adults < 1 THEN
      RAISE EXCEPTION 'tour bookings require at least one adult' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.booking_items (
      booking_id,
      service_type,
      service_id,
      tour_id,
      service_title_snapshot,
      service_slug_snapshot,
      service_date,
      service_end_date,
      service_start_at,
      adults,
      children,
      infants,
      quantity,
      currency_code,
      unit_price_minor,
      subtotal_minor,
      discount_minor,
      tax_minor,
      total_minor,
      item_status,
      service_details_snapshot
    )
    VALUES (
      v_booking.id,
      v_item_service_type,
      v_item_service_id,
      v_item_tour_id,
      v_item->>'serviceTitleSnapshot',
      COALESCE(v_item->>'serviceSlugSnapshot', ''),
      (v_item->>'serviceDate')::date,
      NULLIF(v_item->>'serviceEndDate', '')::date,
      NULLIF(v_item->>'serviceStartAt', '')::timestamptz,
      v_item_adults,
      COALESCE((v_item->>'children')::integer, 0),
      COALESCE((v_item->>'infants')::integer, 0),
      COALESCE((v_item->>'quantity')::integer, 1),
      pg_catalog.upper(pg_catalog.btrim(COALESCE(v_item->>'currencyCode', v_booking.currency_code))),
      COALESCE((v_item->>'unitPriceMinor')::bigint, 0),
      COALESCE((v_item->>'subtotalMinor')::bigint, 0),
      COALESCE((v_item->>'discountMinor')::bigint, 0),
      COALESCE((v_item->>'taxMinor')::bigint, 0),
      COALESCE((v_item->>'totalMinor')::bigint, 0),
      COALESCE(v_item->>'itemStatus', 'pending'),
      COALESCE(v_item->'serviceDetailsSnapshot', '{}'::jsonb)
    )
    RETURNING id INTO v_item_id;

    IF v_item ? 'pricingSnapshot'
       AND pg_catalog.jsonb_typeof(v_item->'pricingSnapshot') = 'object'
    THEN
      INSERT INTO public.booking_snapshots (
        booking_id,
        booking_item_id,
        snapshot_type,
        currency_code,
        pricing_config_id,
        payload,
        captured_by
      )
      VALUES (
        v_booking.id,
        v_item_id,
        'pricing',
        v_booking.currency_code,
        NULLIF(v_item->'pricingSnapshot'->>'pricingConfigId', '')::uuid,
        v_item->'pricingSnapshot',
        v_actor_id
      );
    END IF;

    IF v_item ? 'policySnapshot'
       AND pg_catalog.jsonb_typeof(v_item->'policySnapshot') = 'object'
    THEN
      INSERT INTO public.booking_snapshots (
        booking_id,
        booking_item_id,
        snapshot_type,
        currency_code,
        cancellation_policy_id,
        payload,
        captured_by
      )
      VALUES (
        v_booking.id,
        v_item_id,
        'cancellation_policy',
        v_booking.currency_code,
        NULLIF(v_item->'policySnapshot'->>'cancellationPolicyId', '')::uuid,
        v_item->'policySnapshot',
        v_actor_id
      );
    END IF;
  END LOOP;

  IF p_booking_policy_snapshot IS NOT NULL
     AND pg_catalog.jsonb_typeof(p_booking_policy_snapshot) = 'object'
  THEN
    INSERT INTO public.booking_snapshots (
      booking_id,
      booking_item_id,
      snapshot_type,
      currency_code,
      cancellation_policy_id,
      payload,
      captured_by
    )
    VALUES (
      v_booking.id,
      NULL,
      'cancellation_policy',
      v_booking.currency_code,
      NULLIF(p_booking_policy_snapshot->>'cancellationPolicyId', '')::uuid,
      p_booking_policy_snapshot,
      v_actor_id
    );
  END IF;

  INSERT INTO public.booking_status_history (
    booking_id,
    change_type,
    new_booking_status,
    new_payment_status,
    reason,
    actor_user_id,
    actor_email,
    metadata
  )
  VALUES (
    v_booking.id,
    'created',
    v_booking.booking_status,
    v_booking.payment_status,
    'Booking created',
    v_actor_id,
    v_actor_profile.email,
    pg_catalog.jsonb_build_object('channel', v_booking.channel)
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_profile.email,
    'engine.booking.create',
    'bookings',
    v_booking.id::text,
    pg_catalog.jsonb_build_object(
      'booking_reference', v_booking.booking_reference,
      'booking_status', v_booking.booking_status,
      'payment_status', v_booking.payment_status,
      'channel', v_booking.channel
    )
  );

  RETURN v_booking;
END;
$$;

REVOKE ALL ON FUNCTION public.engine_create_booking(
  text, text, text, text, bigint, bigint, jsonb,
  text, text, bigint, bigint, text, text, uuid, uuid,
  jsonb, text, timestamptz, text, jsonb, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.engine_create_booking(
  text, text, text, text, bigint, bigint, jsonb,
  text, text, bigint, bigint, text, text, uuid, uuid,
  jsonb, text, timestamptz, text, jsonb, jsonb
) TO authenticated;

-- Operator verification queries (run in Supabase SQL Editor after applying patch):
-- 1) Verify all 11 Pricing/Availability/Booking Engine tables have RLS + least-privilege grants:
-- SELECT
--   t AS table_name,
--   pg_catalog.has_table_privilege('anon', 'public.' || t, 'SELECT') AS anon_sel,
--   pg_catalog.has_table_privilege('authenticated', 'public.' || t, 'SELECT') AS auth_sel,
--   pg_catalog.has_table_privilege('authenticated', 'public.' || t, 'INSERT') AS auth_ins,
--   pg_catalog.has_table_privilege('authenticated', 'public.' || t, 'UPDATE') AS auth_upd,
--   pg_catalog.has_table_privilege('authenticated', 'public.' || t, 'DELETE') AS auth_del
-- FROM unnest(ARRAY[
--   'engine_global_defaults', 'service_pricing_configs', 'tour_pricing_rules',
--   'tour_pricing_levels', 'cancellation_policy_windows',
--   'service_availability_configs', 'service_availability_rules',
--   'bookings', 'booking_items', 'booking_snapshots', 'booking_status_history'
-- ]) AS t;
--
-- 2) Verify seeded global defaults & no duplicate RPC overloads:
-- SELECT scope, base_currency, default_timezone, default_tour_pricing_levels, default_is_refundable
-- FROM public.engine_global_defaults
-- ORDER BY scope;

-- =============================================================================
-- PHASE 4: BOOKING ENGINE INTEGRATION — STATUS CONSTRAINTS + PAYMENT OUTCOME RPC
-- =============================================================================

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_booking_status_chk;
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_booking_status_chk
    CHECK (booking_status IN (
      'draft',
      'unconfirmed',
      'pending_confirmation',
      'processing',
      'confirmed',
      'on_request',
      'cancelled',
      'completed',
      'expired',
      'no_show'
    ));

ALTER TABLE public.booking_snapshots
  DROP CONSTRAINT IF EXISTS booking_snapshots_type_chk;
ALTER TABLE public.booking_snapshots
  ADD CONSTRAINT booking_snapshots_type_chk
    CHECK (snapshot_type IN ('pricing', 'cancellation_policy', 'availability', 'terms', 'voucher'));

CREATE OR REPLACE FUNCTION public.admin_record_booking_payment_outcome(
  p_booking_id uuid,
  p_new_payment_status text,
  p_new_booking_status text,
  p_amount_paid_minor bigint DEFAULT NULL,
  p_reason text DEFAULT '',
  p_voucher_payload jsonb DEFAULT NULL
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bookings;
  v_updated public.bookings;
  v_has_voucher boolean := false;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('tms.bookings.manage')
    OR public.current_user_has_permission('tms.accounts.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_amount_paid_minor IS NOT NULL AND p_amount_paid_minor < 0 THEN
    RAISE EXCEPTION 'amount_paid_minor must be non-negative' USING ERRCODE = '22023';
  END IF;

  IF p_voucher_payload IS NOT NULL AND pg_catalog.jsonb_typeof(p_voucher_payload) <> 'object' THEN
    RAISE EXCEPTION 'voucher payload must be a JSON object' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'booking not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  UPDATE public.bookings
  SET
    payment_status = p_new_payment_status,
    booking_status = p_new_booking_status,
    amount_paid_minor = COALESCE(p_amount_paid_minor, amount_paid_minor),
    confirmed_at = CASE
      WHEN p_new_booking_status = 'confirmed' AND confirmed_at IS NULL THEN pg_catalog.now()
      ELSE confirmed_at
    END,
    cancelled_at = CASE
      WHEN p_new_booking_status = 'cancelled' AND cancelled_at IS NULL THEN pg_catalog.now()
      ELSE cancelled_at
    END,
    updated_by = v_actor_id
  WHERE id = p_booking_id
  RETURNING * INTO v_updated;

  IF v_existing.payment_status IS DISTINCT FROM v_updated.payment_status THEN
    INSERT INTO public.booking_status_history (
      booking_id,
      change_type,
      previous_payment_status,
      new_payment_status,
      reason,
      actor_user_id,
      actor_email,
      metadata
    )
    VALUES (
      v_updated.id,
      'payment_status',
      v_existing.payment_status,
      v_updated.payment_status,
      COALESCE(pg_catalog.btrim(p_reason), ''),
      v_actor_id,
      v_actor_email,
      pg_catalog.jsonb_build_object(
        'previous_amount_paid_minor', v_existing.amount_paid_minor,
        'new_amount_paid_minor', v_updated.amount_paid_minor
      )
    );
  END IF;

  IF v_existing.booking_status IS DISTINCT FROM v_updated.booking_status THEN
    INSERT INTO public.booking_status_history (
      booking_id,
      change_type,
      previous_booking_status,
      new_booking_status,
      reason,
      actor_user_id,
      actor_email
    )
    VALUES (
      v_updated.id,
      'booking_status',
      v_existing.booking_status,
      v_updated.booking_status,
      COALESCE(pg_catalog.btrim(p_reason), ''),
      v_actor_id,
      v_actor_email
    );
  END IF;

  IF p_voucher_payload IS NOT NULL AND v_updated.booking_status = 'confirmed' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.booking_snapshots s
      WHERE s.booking_id = v_updated.id
        AND s.snapshot_type = 'voucher'
    ) INTO v_has_voucher;

    IF NOT v_has_voucher THEN
      INSERT INTO public.booking_snapshots (
        booking_id,
        booking_item_id,
        snapshot_type,
        schema_version,
        currency_code,
        payload,
        captured_by
      )
      VALUES (
        v_updated.id,
        NULL,
        'voucher',
        1,
        v_updated.currency_code,
        p_voucher_payload,
        v_actor_id
      );

      INSERT INTO public.booking_status_history (
        booking_id,
        change_type,
        reason,
        actor_user_id,
        actor_email,
        metadata
      )
      VALUES (
        v_updated.id,
        'snapshot_added',
        'Automatic voucher generated for confirmed booking',
        v_actor_id,
        v_actor_email,
        pg_catalog.jsonb_build_object(
          'snapshot_type', 'voucher',
          'booking_reference', v_updated.booking_reference
        )
      );
    END IF;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.booking.payment_outcome.recorded',
    'bookings',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'booking_reference', v_updated.booking_reference,
      'before', pg_catalog.jsonb_build_object(
        'payment_status', v_existing.payment_status,
        'booking_status', v_existing.booking_status,
        'amount_paid_minor', v_existing.amount_paid_minor
      ),
      'after', pg_catalog.jsonb_build_object(
        'payment_status', v_updated.payment_status,
        'booking_status', v_updated.booking_status,
        'amount_paid_minor', v_updated.amount_paid_minor,
        'voucher_issued', (p_voucher_payload IS NOT NULL AND v_updated.booking_status = 'confirmed' AND NOT v_has_voucher)
      )
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_booking_payment_outcome(
  uuid, text, text, bigint, text, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_record_booking_payment_outcome(
  uuid, text, text, bigint, text, jsonb
) TO authenticated;

-- =============================================================================
-- PHASE 5: BULK PRICE EDITOR (RBAC + DRAFTS + REVIEW + CONFLICT DETECTION)
-- =============================================================================

INSERT INTO public.permissions (code, name, module, description)
VALUES
  (
    'cms.bulk_pricing.view',
    'View Bulk Price Editor',
    'cms',
    'View the Bulk Price Editor and bulk pricing submissions'
  ),
  (
    'cms.bulk_pricing.edit',
    'Edit & Submit Bulk Price Drafts',
    'cms',
    'Create, edit, and submit bulk pricing drafts for review'
  ),
  (
    'cms.bulk_pricing.review',
    'Review & Approve Bulk Price Submissions',
    'cms',
    'Approve or reject submitted bulk pricing changes and apply them atomically'
  )
ON CONFLICT (code) DO UPDATE
SET
  name = EXCLUDED.name,
  module = EXCLUDED.module,
  description = EXCLUDED.description;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON (
    (r.slug = 'super_admin' AND p.code IN ('cms.bulk_pricing.view', 'cms.bulk_pricing.edit', 'cms.bulk_pricing.review'))
    OR (r.slug IN ('admin', 'content_manager') AND p.code IN ('cms.bulk_pricing.view', 'cms.bulk_pricing.edit'))
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

CREATE SEQUENCE IF NOT EXISTS public.bulk_price_submission_seq
  START WITH 1
  INCREMENT BY 1
  MINVALUE 1
  NO MAXVALUE
  CACHE 1;

REVOKE ALL ON SEQUENCE public.bulk_price_submission_seq FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.generate_bulk_price_submission_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seq bigint;
  v_year text;
BEGIN
  v_seq := pg_catalog.nextval('public.bulk_price_submission_seq');
  v_year := pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'UTC', 'YYYY');
  RETURN 'BPE-' || v_year || '-' || pg_catalog.lpad(v_seq::text, 6, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_bulk_price_submission_code() FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.bulk_price_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_code text NOT NULL UNIQUE DEFAULT public.generate_bulk_price_submission_code()
    CONSTRAINT bulk_price_submissions_code_chk
      CHECK (submission_code ~ '^BPE-[0-9]{4}-[0-9]{6,}$'),
  service_type text NOT NULL DEFAULT 'tour'
    CONSTRAINT bulk_price_submissions_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  title text NOT NULL DEFAULT ''
    CONSTRAINT bulk_price_submissions_title_chk
      CHECK (pg_catalog.char_length(title) <= 160),
  notes text NOT NULL DEFAULT ''
    CONSTRAINT bulk_price_submissions_notes_chk
      CHECK (pg_catalog.char_length(notes) <= 1000),
  status text NOT NULL DEFAULT 'draft'
    CONSTRAINT bulk_price_submissions_status_chk
      CHECK (status IN ('draft', 'submitted', 'approved', 'rejected')),
  affected_service_count integer NOT NULL DEFAULT 0
    CONSTRAINT bulk_price_submissions_affected_cnt_chk CHECK (affected_service_count >= 0),
  changed_item_count integer NOT NULL DEFAULT 0
    CONSTRAINT bulk_price_submissions_changed_cnt_chk CHECK (changed_item_count >= 0),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_by_email text NOT NULL DEFAULT '',
  submitted_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  submitted_at timestamptz NULL,
  reviewed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by_email text NULL,
  reviewed_at timestamptz NULL,
  rejection_reason text NULL
    CONSTRAINT bulk_price_submissions_rejection_chk
      CHECK (rejection_reason IS NULL OR pg_catalog.char_length(rejection_reason) <= 600),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bulk_price_submissions_status_created_idx
  ON public.bulk_price_submissions (status, created_at DESC);

DROP TRIGGER IF EXISTS bulk_price_submissions_set_updated_at ON public.bulk_price_submissions;
CREATE TRIGGER bulk_price_submissions_set_updated_at
  BEFORE UPDATE ON public.bulk_price_submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.bulk_price_submission_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.bulk_price_submissions(id) ON DELETE CASCADE,
  service_type text NOT NULL DEFAULT 'tour'
    CONSTRAINT bulk_price_submission_items_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  service_id uuid NOT NULL,
  tour_id uuid NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  pricing_config_id uuid NOT NULL REFERENCES public.service_pricing_configs(id) ON DELETE CASCADE,
  pricing_rule_id uuid NOT NULL REFERENCES public.tour_pricing_rules(id) ON DELETE CASCADE,
  service_title_snapshot text NOT NULL
    CONSTRAINT bulk_price_submission_items_title_chk
      CHECK (pg_catalog.char_length(service_title_snapshot) BETWEEN 1 AND 240),
  pax_index integer NOT NULL
    CONSTRAINT bulk_price_submission_items_pax_chk CHECK (pax_index BETWEEN 1 AND 500),
  currency_code text NOT NULL DEFAULT 'USD'
    CONSTRAINT bulk_price_submission_items_currency_chk
      CHECK (public.is_valid_iso4217_currency_code(currency_code)),
  original_config_version integer NOT NULL
    CONSTRAINT bulk_price_submission_items_orig_ver_chk CHECK (original_config_version >= 1),
  original_adult_price_minor bigint NULL
    CONSTRAINT bulk_price_submission_items_orig_adult_chk
      CHECK (original_adult_price_minor IS NULL OR original_adult_price_minor >= 0),
  original_child_price_minor bigint NULL
    CONSTRAINT bulk_price_submission_items_orig_child_chk
      CHECK (original_child_price_minor IS NULL OR original_child_price_minor >= 0),
  original_level_updated_at timestamptz NULL,
  proposed_adult_price_minor bigint NOT NULL
    CONSTRAINT bulk_price_submission_items_prop_adult_chk CHECK (proposed_adult_price_minor >= 0),
  proposed_child_price_minor bigint NOT NULL
    CONSTRAINT bulk_price_submission_items_prop_child_chk CHECK (proposed_child_price_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bulk_price_submission_items_unique_rule_pax UNIQUE (submission_id, pricing_rule_id, pax_index)
);

CREATE INDEX IF NOT EXISTS bulk_price_submission_items_submission_idx
  ON public.bulk_price_submission_items (submission_id, service_id, pax_index ASC);

CREATE TABLE IF NOT EXISTS public.bulk_price_submission_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.bulk_price_submissions(id) ON DELETE CASCADE,
  action text NOT NULL
    CONSTRAINT bulk_price_submission_history_action_chk
      CHECK (action IN ('draft_saved', 'submitted', 'approved', 'rejected', 'conflict_blocked')),
  previous_status text NULL,
  new_status text NOT NULL,
  actor_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email text NULL,
  reason text NOT NULL DEFAULT ''
    CONSTRAINT bulk_price_submission_history_reason_chk CHECK (pg_catalog.char_length(reason) <= 600),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT bulk_price_submission_history_meta_chk CHECK (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bulk_price_submission_history_submission_idx
  ON public.bulk_price_submission_history (submission_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.bulk_price_submission_history_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND pg_catalog.current_setting('app.allow_bulk_price_history_cascade_delete', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'bulk_price_submission_history is append-only and immutable' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.bulk_price_submission_history_block_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bulk_price_submission_history_no_update_delete ON public.bulk_price_submission_history;
CREATE TRIGGER bulk_price_submission_history_no_update_delete
  BEFORE UPDATE OR DELETE ON public.bulk_price_submission_history
  FOR EACH ROW
  EXECUTE FUNCTION public.bulk_price_submission_history_block_mutation();

DROP TRIGGER IF EXISTS bulk_price_submission_history_no_truncate ON public.bulk_price_submission_history;
CREATE TRIGGER bulk_price_submission_history_no_truncate
  BEFORE TRUNCATE ON public.bulk_price_submission_history
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.bulk_price_submission_history_block_mutation();

-- Least-privilege grants & RLS (SELECT-only for authorized staff; zero anon access)
REVOKE ALL ON public.bulk_price_submissions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bulk_price_submissions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bulk_price_submissions TO service_role;

REVOKE ALL ON public.bulk_price_submission_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bulk_price_submission_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bulk_price_submission_items TO service_role;

REVOKE ALL ON public.bulk_price_submission_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bulk_price_submission_history TO authenticated;
GRANT SELECT, INSERT ON public.bulk_price_submission_history TO service_role;

ALTER TABLE public.bulk_price_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bulk_price_submission_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bulk_price_submission_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bulk_price_submissions_select_authorized ON public.bulk_price_submissions;
CREATE POLICY bulk_price_submissions_select_authorized
  ON public.bulk_price_submissions
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.view')
    OR public.current_user_has_permission('cms.bulk_pricing.edit')
    OR public.current_user_has_permission('cms.bulk_pricing.review')
    OR public.current_user_has_permission('tms.tours.manage')
  );

DROP POLICY IF EXISTS bulk_price_submission_items_select_authorized ON public.bulk_price_submission_items;
CREATE POLICY bulk_price_submission_items_select_authorized
  ON public.bulk_price_submission_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bulk_price_submissions s
      WHERE s.id = bulk_price_submission_items.submission_id
    )
  );

DROP POLICY IF EXISTS bulk_price_submission_history_select_authorized ON public.bulk_price_submission_history;
CREATE POLICY bulk_price_submission_history_select_authorized
  ON public.bulk_price_submission_history
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bulk_price_submissions s
      WHERE s.id = bulk_price_submission_history.submission_id
    )
  );

-- 5a. Save (create or update) a Bulk Price Draft (never touches live pricing)
CREATE OR REPLACE FUNCTION public.admin_save_bulk_price_draft(
  p_submission_id uuid DEFAULT NULL,
  p_service_type text DEFAULT 'tour',
  p_title text DEFAULT '',
  p_notes text DEFAULT '',
  p_items jsonb DEFAULT '[]'::jsonb
)
RETURNS public.bulk_price_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bulk_price_submissions;
  v_saved public.bulk_price_submissions;
  v_item jsonb;
  v_service_id uuid;
  v_tour_id uuid;
  v_config_id uuid;
  v_rule_id uuid;
  v_pax_index integer;
  v_prop_adult bigint;
  v_prop_child bigint;
  v_orig_ver integer;
  v_orig_adult bigint;
  v_orig_child bigint;
  v_orig_updated_at timestamptz;
  v_title_snap text;
  v_currency text;
  v_affected_services integer := 0;
  v_changed_items integer := 0;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.edit')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'items must be a JSON array' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.jsonb_array_length(p_items) < 1 THEN
    RAISE EXCEPTION 'at least one changed price item is required' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_submission_id IS NOT NULL THEN
    SELECT *
    INTO v_existing
    FROM public.bulk_price_submissions s
    WHERE s.id = p_submission_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
    END IF;

    IF v_existing.status <> 'draft' THEN
      RAISE EXCEPTION 'only draft submissions can be edited' USING ERRCODE = '22023';
    END IF;

    UPDATE public.bulk_price_submissions
    SET
      title = COALESCE(NULLIF(pg_catalog.btrim(p_title), ''), title),
      notes = COALESCE(pg_catalog.btrim(p_notes), '')
    WHERE id = p_submission_id
    RETURNING * INTO v_saved;

    DELETE FROM public.bulk_price_submission_items
    WHERE submission_id = p_submission_id;
  ELSE
    INSERT INTO public.bulk_price_submissions (
      service_type,
      title,
      notes,
      status,
      created_by,
      created_by_email
    )
    VALUES (
      COALESCE(NULLIF(pg_catalog.btrim(p_service_type), ''), 'tour'),
      COALESCE(NULLIF(pg_catalog.btrim(p_title), ''), 'Bulk Price Update'),
      COALESCE(pg_catalog.btrim(p_notes), ''),
      'draft',
      v_actor_id,
      v_actor_email
    )
    RETURNING * INTO v_saved;
  END IF;

  FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_items)
  LOOP
    v_service_id := (v_item->>'service_id')::uuid;
    v_tour_id := NULLIF(v_item->>'tour_id', '')::uuid;
    v_config_id := (v_item->>'pricing_config_id')::uuid;
    v_rule_id := (v_item->>'pricing_rule_id')::uuid;
    v_pax_index := (v_item->>'pax_index')::integer;
    v_prop_adult := (v_item->>'proposed_adult_price_minor')::bigint;
    v_prop_child := (v_item->>'proposed_child_price_minor')::bigint;
    v_orig_ver := COALESCE((v_item->>'original_config_version')::integer, 1);
    v_orig_adult := CASE WHEN v_item ? 'original_adult_price_minor' AND v_item->>'original_adult_price_minor' IS NOT NULL
                         THEN (v_item->>'original_adult_price_minor')::bigint ELSE NULL END;
    v_orig_child := CASE WHEN v_item ? 'original_child_price_minor' AND v_item->>'original_child_price_minor' IS NOT NULL
                         THEN (v_item->>'original_child_price_minor')::bigint ELSE NULL END;
    v_orig_updated_at := CASE WHEN v_item ? 'original_level_updated_at' AND NULLIF(v_item->>'original_level_updated_at', '') IS NOT NULL
                              THEN (v_item->>'original_level_updated_at')::timestamptz ELSE NULL END;
    v_title_snap := COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_title_snapshot'), ''), 'Tour');
    v_currency := COALESCE(NULLIF(pg_catalog.upper(pg_catalog.btrim(v_item->>'currency_code')), ''), 'USD');

    IF v_prop_adult < 0 OR v_prop_child < 0 THEN
      RAISE EXCEPTION 'proposed prices must be non-negative' USING ERRCODE = '22023';
    END IF;

    -- Store only changed items (proposed differs from baseline)
    IF v_orig_adult IS NOT DISTINCT FROM v_prop_adult
       AND v_orig_child IS NOT DISTINCT FROM v_prop_child THEN
      CONTINUE;
    END IF;

    INSERT INTO public.bulk_price_submission_items (
      submission_id,
      service_type,
      service_id,
      tour_id,
      pricing_config_id,
      pricing_rule_id,
      service_title_snapshot,
      pax_index,
      currency_code,
      original_config_version,
      original_adult_price_minor,
      original_child_price_minor,
      original_level_updated_at,
      proposed_adult_price_minor,
      proposed_child_price_minor
    )
    VALUES (
      v_saved.id,
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_type'), ''), v_saved.service_type),
      v_service_id,
      v_tour_id,
      v_config_id,
      v_rule_id,
      v_title_snap,
      v_pax_index,
      v_currency,
      v_orig_ver,
      v_orig_adult,
      v_orig_child,
      v_orig_updated_at,
      v_prop_adult,
      v_prop_child
    );
  END LOOP;

  SELECT
    pg_catalog.count(DISTINCT service_id)::integer,
    pg_catalog.count(*)::integer
  INTO v_affected_services, v_changed_items
  FROM public.bulk_price_submission_items
  WHERE submission_id = v_saved.id;

  IF v_changed_items < 1 THEN
    RAISE EXCEPTION 'no price changes detected in draft' USING ERRCODE = '22023';
  END IF;

  UPDATE public.bulk_price_submissions
  SET
    affected_service_count = v_affected_services,
    changed_item_count = v_changed_items
  WHERE id = v_saved.id
  RETURNING * INTO v_saved;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason,
    metadata
  )
  VALUES (
    v_saved.id,
    'draft_saved',
    CASE WHEN p_submission_id IS NULL THEN NULL ELSE 'draft' END,
    'draft',
    v_actor_id,
    v_actor_email,
    'Draft saved',
    pg_catalog.jsonb_build_object(
      'affected_service_count', v_affected_services,
      'changed_item_count', v_changed_items
    )
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.draft_saved',
    'bulk_price_submissions',
    v_saved.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_saved.submission_code,
      'affected_service_count', v_affected_services,
      'changed_item_count', v_changed_items
    )
  );

  RETURN v_saved;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_bulk_price_draft(
  uuid, text, text, text, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_bulk_price_draft(
  uuid, text, text, text, jsonb
) TO authenticated;

-- 5b. Submit a Bulk Price Draft for Super Admin / Reviewer Approval
CREATE OR REPLACE FUNCTION public.admin_submit_bulk_price_draft(
  p_submission_id uuid
)
RETURNS public.bulk_price_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bulk_price_submissions;
  v_updated public.bulk_price_submissions;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.edit')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bulk_price_submissions s
  WHERE s.id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.status <> 'draft' THEN
    RAISE EXCEPTION 'only draft submissions can be submitted' USING ERRCODE = '22023';
  END IF;

  IF v_existing.changed_item_count < 1 THEN
    RAISE EXCEPTION 'cannot submit an empty draft' USING ERRCODE = '22023';
  END IF;

  UPDATE public.bulk_price_submissions
  SET
    status = 'submitted',
    submitted_by = v_actor_id,
    submitted_at = pg_catalog.now()
  WHERE id = p_submission_id
  RETURNING * INTO v_updated;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason,
    metadata
  )
  VALUES (
    v_updated.id,
    'submitted',
    'draft',
    'submitted',
    v_actor_id,
    v_actor_email,
    'Submitted for review',
    pg_catalog.jsonb_build_object(
      'affected_service_count', v_updated.affected_service_count,
      'changed_item_count', v_updated.changed_item_count
    )
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.submitted',
    'bulk_price_submissions',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_updated.submission_code,
      'before', pg_catalog.jsonb_build_object('status', 'draft'),
      'after', pg_catalog.jsonb_build_object('status', 'submitted')
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_submit_bulk_price_draft(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_submit_bulk_price_draft(uuid) TO authenticated;

-- 5c. Atomic Approval with Conflict Detection (all-or-nothing, prevents concurrent approval races)
CREATE OR REPLACE FUNCTION public.admin_approve_bulk_price_submission(
  p_submission_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_sub public.bulk_price_submissions;
  v_item record;
  v_live_level public.tour_pricing_levels;
  v_live_exists boolean;
  v_conflicts jsonb := '[]'::jsonb;
  v_applied_count integer := 0;
  v_audit_changes jsonb := '[]'::jsonb;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.review')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Lock submission row first to prevent duplicate / concurrent approval races
  SELECT *
  INTO v_sub
  FROM public.bulk_price_submissions s
  WHERE s.id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_sub.status <> 'submitted' THEN
    RAISE EXCEPTION 'submission is not awaiting review (status: %)', v_sub.status USING ERRCODE = '22023';
  END IF;

  -- Lock all affected service_pricing_configs deterministically to prevent concurrent price overwrites
  PERFORM 1
  FROM public.service_pricing_configs c
  WHERE c.id IN (
    SELECT DISTINCT i.pricing_config_id
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
  )
  ORDER BY c.id
  FOR UPDATE;

  -- Conflict check pass: compare live prices with draft baseline before any mutation
  FOR v_item IN
    SELECT *
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
    ORDER BY i.service_id, i.pax_index
  LOOP
    SELECT *
    INTO v_live_level
    FROM public.tour_pricing_levels l
    WHERE l.pricing_rule_id = v_item.pricing_rule_id
      AND l.pax_index = v_item.pax_index
    FOR UPDATE;

    v_live_exists := FOUND;

    IF (v_item.original_adult_price_minor IS NULL AND v_live_exists)
       OR (v_item.original_adult_price_minor IS NOT NULL AND NOT v_live_exists)
       OR (v_live_exists AND (
            v_live_level.adult_price_minor IS DISTINCT FROM v_item.original_adult_price_minor
            OR v_live_level.child_price_minor IS DISTINCT FROM v_item.original_child_price_minor
          ))
    THEN
      v_conflicts := v_conflicts || pg_catalog.jsonb_build_object(
        'serviceId', v_item.service_id,
        'serviceTitle', v_item.service_title_snapshot,
        'pricingRuleId', v_item.pricing_rule_id,
        'paxIndex', v_item.pax_index,
        'expectedAdultPriceMinor', v_item.original_adult_price_minor,
        'liveAdultPriceMinor', CASE WHEN v_live_exists THEN v_live_level.adult_price_minor ELSE NULL END,
        'expectedChildPriceMinor', v_item.original_child_price_minor,
        'liveChildPriceMinor', CASE WHEN v_live_exists THEN v_live_level.child_price_minor ELSE NULL END
      );
    END IF;
  END LOOP;

  IF pg_catalog.jsonb_array_length(v_conflicts) > 0 THEN
    INSERT INTO public.bulk_price_submission_history (
      submission_id,
      action,
      previous_status,
      new_status,
      actor_user_id,
      actor_email,
      reason,
      metadata
    )
    VALUES (
      v_sub.id,
      'conflict_blocked',
      v_sub.status,
      v_sub.status,
      v_actor_id,
      v_actor_email,
      'Approval blocked due to newer live prices',
      pg_catalog.jsonb_build_object('conflict_count', pg_catalog.jsonb_array_length(v_conflicts))
    );

    PERFORM public.internal_write_audit_log(
      v_actor_id,
      v_actor_email,
      'engine.bulk_pricing.conflict_blocked',
      'bulk_price_submissions',
      v_sub.id::text,
      pg_catalog.jsonb_build_object(
        'submission_code', v_sub.submission_code,
        'conflict_count', pg_catalog.jsonb_array_length(v_conflicts)
      )
    );

    RETURN pg_catalog.jsonb_build_object(
      'ok', false,
      'reason', 'conflict',
      'conflicts', v_conflicts
    );
  END IF;

  -- Atomic apply pass: update tour_pricing_levels WITHOUT altering service_pricing_configs.use_global_defaults
  FOR v_item IN
    SELECT *
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
    ORDER BY i.service_id, i.pax_index
  LOOP
    INSERT INTO public.tour_pricing_levels (
      pricing_rule_id,
      tour_id,
      pax_index,
      adult_price_minor,
      child_price_minor,
      infant_price_minor,
      created_by,
      updated_by
    )
    VALUES (
      v_item.pricing_rule_id,
      COALESCE(v_item.tour_id, v_item.service_id),
      v_item.pax_index,
      v_item.proposed_adult_price_minor,
      v_item.proposed_child_price_minor,
      0,
      v_actor_id,
      v_actor_id
    )
    ON CONFLICT (pricing_rule_id, pax_index) DO UPDATE
    SET
      adult_price_minor = EXCLUDED.adult_price_minor,
      child_price_minor = EXCLUDED.child_price_minor,
      updated_by = v_actor_id;

    v_applied_count := v_applied_count + 1;
    v_audit_changes := v_audit_changes || pg_catalog.jsonb_build_object(
      'service_id', v_item.service_id,
      'pax_index', v_item.pax_index,
      'before', pg_catalog.jsonb_build_object(
        'adult_price_minor', v_item.original_adult_price_minor,
        'child_price_minor', v_item.original_child_price_minor
      ),
      'after', pg_catalog.jsonb_build_object(
        'adult_price_minor', v_item.proposed_adult_price_minor,
        'child_price_minor', v_item.proposed_child_price_minor
      )
    );
  END LOOP;

  -- Increment version on affected service_pricing_configs without touching inheritance flags
  UPDATE public.service_pricing_configs
  SET
    version = version + 1,
    updated_by = v_actor_id
  WHERE id IN (
    SELECT DISTINCT i.pricing_config_id
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
  );

  UPDATE public.bulk_price_submissions
  SET
    status = 'approved',
    reviewed_by = v_actor_id,
    reviewed_by_email = v_actor_email,
    reviewed_at = pg_catalog.now()
  WHERE id = p_submission_id;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason,
    metadata
  )
  VALUES (
    v_sub.id,
    'approved',
    'submitted',
    'approved',
    v_actor_id,
    v_actor_email,
    'Approved and applied atomically to live pricing',
    pg_catalog.jsonb_build_object('applied_count', v_applied_count)
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.approved',
    'bulk_price_submissions',
    v_sub.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_sub.submission_code,
      'applied_count', v_applied_count,
      'changes', v_audit_changes
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'applied_count', v_applied_count,
    'conflicts', '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_approve_bulk_price_submission(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_approve_bulk_price_submission(uuid) TO authenticated;

-- 5d. Reject a Submitted Bulk Price Submission with Reason (never touches live pricing)
CREATE OR REPLACE FUNCTION public.admin_reject_bulk_price_submission(
  p_submission_id uuid,
  p_reason text
)
RETURNS public.bulk_price_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_reason text := pg_catalog.btrim(COALESCE(p_reason, ''));
  v_existing public.bulk_price_submissions;
  v_updated public.bulk_price_submissions;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.review')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF pg_catalog.char_length(v_reason) < 3 OR pg_catalog.char_length(v_reason) > 600 THEN
    RAISE EXCEPTION 'a rejection reason (3–600 characters) is required' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bulk_price_submissions s
  WHERE s.id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.status <> 'submitted' THEN
    RAISE EXCEPTION 'only submitted bulk price requests can be rejected' USING ERRCODE = '22023';
  END IF;

  UPDATE public.bulk_price_submissions
  SET
    status = 'rejected',
    reviewed_by = v_actor_id,
    reviewed_by_email = v_actor_email,
    reviewed_at = pg_catalog.now(),
    rejection_reason = v_reason
  WHERE id = p_submission_id
  RETURNING * INTO v_updated;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason
  )
  VALUES (
    v_updated.id,
    'rejected',
    'submitted',
    'rejected',
    v_actor_id,
    v_actor_email,
    v_reason
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.rejected',
    'bulk_price_submissions',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_updated.submission_code,
      'before', pg_catalog.jsonb_build_object('status', 'submitted'),
      'after', pg_catalog.jsonb_build_object('status', 'rejected', 'rejection_reason', v_reason)
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reject_bulk_price_submission(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reject_bulk_price_submission(uuid, text) TO authenticated;

-- 5e. Delete a non-approved Bulk Price Submission Request (draft / submitted / rejected)
CREATE OR REPLACE FUNCTION public.admin_delete_bulk_price_submission(
  p_submission_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bulk_price_submissions;
  v_is_reviewer boolean;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bulk_price_submissions s
  WHERE s.id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
  END IF;

  v_is_reviewer := (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.review')
  );

  IF NOT v_is_reviewer THEN
    IF NOT (
      v_existing.status = 'draft'
      AND v_existing.created_by = v_actor_id
      AND public.current_user_has_permission('cms.bulk_pricing.edit')
    ) THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.deleted',
    'bulk_price_submissions',
    v_existing.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_existing.submission_code,
      'title', v_existing.title,
      'status', v_existing.status,
      'affected_service_count', v_existing.affected_service_count,
      'changed_item_count', v_existing.changed_item_count
    )
  );

  PERFORM pg_catalog.set_config('app.allow_bulk_price_history_cascade_delete', 'on', true);

  DELETE FROM public.bulk_price_submissions
  WHERE id = p_submission_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_bulk_price_submission(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_bulk_price_submission(uuid) TO authenticated;

-- ============================================================================
-- PHASE 7: UNIQUE OPERATOR-MANAGED SERVICE CODES (TOURS + SHARED PATTERN)
-- ============================================================================
-- Adds nullable, case-insensitive unique `service_code` to `public.tours`
-- (reusable across future service tables via `public.normalize_service_code`),
-- plus an audited, concurrency-checked `admin_update_tour_service_code` RPC
-- for inline editing in the Bulk Price Editor matrix.

CREATE OR REPLACE FUNCTION public.normalize_service_code(p_code text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT NULLIF(pg_catalog.btrim(COALESCE(p_code, '')), '');
$$;

ALTER TABLE public.tours
  ADD COLUMN IF NOT EXISTS service_code text NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tours_service_code_chk'
      AND conrelid = 'public.tours'::regclass
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_service_code_chk
      CHECK (
        service_code IS NULL
        OR (
          pg_catalog.btrim(service_code) = service_code
          AND pg_catalog.char_length(service_code) BETWEEN 2 AND 80
          AND service_code ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$'
        )
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS tours_service_code_lower_uidx
  ON public.tours (pg_catalog.lower(service_code))
  WHERE service_code IS NOT NULL;

CREATE OR REPLACE FUNCTION public.admin_update_tour_service_code(
  p_tour_id uuid,
  p_service_code text DEFAULT NULL,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.tours;
  v_updated public.tours;
  v_new_code text;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND (
        public.current_user_has_permission('cms.content.manage')
        OR public.current_user_has_permission('tms.tours.manage')
      )
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_tour_id IS NULL THEN
    RAISE EXCEPTION 'invalid_tour_id' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.tours t
  WHERE t.id = p_tour_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'tour not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_expected_updated_at IS NOT NULL
     AND pg_catalog.abs(
       EXTRACT(EPOCH FROM (v_existing.updated_at - p_expected_updated_at))
     ) > 0.001 THEN
    RAISE EXCEPTION 'service_code_conflict' USING ERRCODE = '40001';
  END IF;

  v_new_code := public.normalize_service_code(p_service_code);

  IF v_existing.service_code IS NOT NULL AND v_new_code IS NULL THEN
    RAISE EXCEPTION 'service_code_cannot_be_cleared' USING ERRCODE = '22023';
  END IF;

  IF v_new_code IS NOT NULL AND (
    pg_catalog.char_length(v_new_code) NOT BETWEEN 2 AND 80
    OR v_new_code !~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$'
  ) THEN
    RAISE EXCEPTION 'invalid_service_code' USING ERRCODE = '22023';
  END IF;

  IF v_existing.service_code IS NOT DISTINCT FROM v_new_code THEN
    RETURN pg_catalog.jsonb_build_object(
      'id', v_existing.id,
      'service_code', v_existing.service_code,
      'updated_at', v_existing.updated_at
    );
  END IF;

  UPDATE public.tours
  SET
    service_code = v_new_code,
    updated_by = v_actor_id
  WHERE id = p_tour_id
  RETURNING * INTO v_updated;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.tour.service_code.update',
    'tours',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'slug', v_updated.slug,
      'before', v_existing.service_code,
      'after', v_updated.service_code
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', v_updated.id,
    'service_code', v_updated.service_code,
    'updated_at', v_updated.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_tour_service_code(uuid, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_tour_service_code(uuid, text, timestamptz) TO authenticated;

-- ============================================================================
-- PHASE 7b: BULK PRICE SUBMISSION SERVICE CODE ITEMS (DRAFT -> REVIEW -> APPROVE)
-- ============================================================================
-- Allows operator service_code edits inside the Bulk Price Matrix to go through
-- the exact same Draft -> Submit for Review -> Admin Approve atomic workflow.

CREATE TABLE IF NOT EXISTS public.bulk_price_submission_code_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.bulk_price_submissions(id) ON DELETE CASCADE,
  service_type text NOT NULL DEFAULT 'tour'
    CONSTRAINT bulk_price_sub_code_items_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  service_id uuid NOT NULL,
  tour_id uuid NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  service_title_snapshot text NOT NULL
    CONSTRAINT bulk_price_sub_code_items_title_chk
      CHECK (pg_catalog.char_length(service_title_snapshot) BETWEEN 1 AND 240),
  original_service_code text NULL,
  proposed_service_code text NOT NULL
    CONSTRAINT bulk_price_sub_code_items_prop_code_chk
      CHECK (
        pg_catalog.btrim(proposed_service_code) = proposed_service_code
        AND pg_catalog.char_length(proposed_service_code) BETWEEN 2 AND 80
        AND proposed_service_code ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$'
      ),
  original_tour_updated_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bulk_price_sub_code_items_unique_service UNIQUE (submission_id, service_id)
);

CREATE INDEX IF NOT EXISTS bulk_price_sub_code_items_submission_idx
  ON public.bulk_price_submission_code_items (submission_id, service_id);

REVOKE ALL ON public.bulk_price_submission_code_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bulk_price_submission_code_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bulk_price_submission_code_items TO service_role;

ALTER TABLE public.bulk_price_submission_code_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bulk_price_sub_code_items_select_authorized ON public.bulk_price_submission_code_items;
CREATE POLICY bulk_price_sub_code_items_select_authorized
  ON public.bulk_price_submission_code_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bulk_price_submissions s
      WHERE s.id = bulk_price_submission_code_items.submission_id
    )
  );

DROP FUNCTION IF EXISTS public.admin_save_bulk_price_draft(uuid, text, text, text, jsonb);

CREATE OR REPLACE FUNCTION public.admin_save_bulk_price_draft(
  p_submission_id uuid DEFAULT NULL,
  p_service_type text DEFAULT 'tour',
  p_title text DEFAULT '',
  p_notes text DEFAULT '',
  p_items jsonb DEFAULT '[]'::jsonb,
  p_code_items jsonb DEFAULT '[]'::jsonb
)
RETURNS public.bulk_price_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bulk_price_submissions;
  v_saved public.bulk_price_submissions;
  v_item jsonb;
  v_service_id uuid;
  v_tour_id uuid;
  v_config_id uuid;
  v_rule_id uuid;
  v_pax_index integer;
  v_prop_adult bigint;
  v_prop_child bigint;
  v_orig_ver integer;
  v_orig_adult bigint;
  v_orig_child bigint;
  v_orig_updated_at timestamptz;
  v_title_snap text;
  v_currency text;
  v_orig_code text;
  v_prop_code text;
  v_affected_services integer := 0;
  v_changed_items integer := 0;
  v_changed_codes integer := 0;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.edit')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'items must be a JSON array' USING ERRCODE = '22023';
  END IF;

  IF p_code_items IS NULL OR pg_catalog.jsonb_typeof(p_code_items) <> 'array' THEN
    RAISE EXCEPTION 'code_items must be a JSON array' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.jsonb_array_length(p_items) + pg_catalog.jsonb_array_length(p_code_items) < 1 THEN
    RAISE EXCEPTION 'at least one changed price or service code item is required' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_submission_id IS NOT NULL THEN
    SELECT *
    INTO v_existing
    FROM public.bulk_price_submissions s
    WHERE s.id = p_submission_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
    END IF;

    IF v_existing.status <> 'draft' THEN
      RAISE EXCEPTION 'only draft submissions can be edited' USING ERRCODE = '22023';
    END IF;

    UPDATE public.bulk_price_submissions
    SET
      title = COALESCE(NULLIF(pg_catalog.btrim(p_title), ''), title),
      notes = COALESCE(pg_catalog.btrim(p_notes), '')
    WHERE id = p_submission_id
    RETURNING * INTO v_saved;

    DELETE FROM public.bulk_price_submission_items
    WHERE submission_id = p_submission_id;

    DELETE FROM public.bulk_price_submission_code_items
    WHERE submission_id = p_submission_id;
  ELSE
    INSERT INTO public.bulk_price_submissions (
      service_type,
      title,
      notes,
      status,
      created_by,
      created_by_email
    )
    VALUES (
      COALESCE(NULLIF(pg_catalog.btrim(p_service_type), ''), 'tour'),
      COALESCE(NULLIF(pg_catalog.btrim(p_title), ''), 'Bulk Price Update'),
      COALESCE(pg_catalog.btrim(p_notes), ''),
      'draft',
      v_actor_id,
      v_actor_email
    )
    RETURNING * INTO v_saved;
  END IF;

  FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_items)
  LOOP
    v_service_id := (v_item->>'service_id')::uuid;
    v_tour_id := NULLIF(v_item->>'tour_id', '')::uuid;
    v_config_id := (v_item->>'pricing_config_id')::uuid;
    v_rule_id := (v_item->>'pricing_rule_id')::uuid;
    v_pax_index := (v_item->>'pax_index')::integer;
    v_prop_adult := (v_item->>'proposed_adult_price_minor')::bigint;
    v_prop_child := (v_item->>'proposed_child_price_minor')::bigint;
    v_orig_ver := COALESCE((v_item->>'original_config_version')::integer, 1);
    v_orig_adult := CASE WHEN v_item ? 'original_adult_price_minor' AND v_item->>'original_adult_price_minor' IS NOT NULL
                         THEN (v_item->>'original_adult_price_minor')::bigint ELSE NULL END;
    v_orig_child := CASE WHEN v_item ? 'original_child_price_minor' AND v_item->>'original_child_price_minor' IS NOT NULL
                         THEN (v_item->>'original_child_price_minor')::bigint ELSE NULL END;
    v_orig_updated_at := CASE WHEN v_item ? 'original_level_updated_at' AND NULLIF(v_item->>'original_level_updated_at', '') IS NOT NULL
                              THEN (v_item->>'original_level_updated_at')::timestamptz ELSE NULL END;
    v_title_snap := COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_title_snapshot'), ''), 'Tour');
    v_currency := COALESCE(NULLIF(pg_catalog.upper(pg_catalog.btrim(v_item->>'currency_code')), ''), 'USD');

    IF v_prop_adult < 0 OR v_prop_child < 0 THEN
      RAISE EXCEPTION 'proposed prices must be non-negative' USING ERRCODE = '22023';
    END IF;

    IF v_orig_adult IS NOT DISTINCT FROM v_prop_adult
       AND v_orig_child IS NOT DISTINCT FROM v_prop_child THEN
      CONTINUE;
    END IF;

    INSERT INTO public.bulk_price_submission_items (
      submission_id,
      service_type,
      service_id,
      tour_id,
      pricing_config_id,
      pricing_rule_id,
      service_title_snapshot,
      pax_index,
      currency_code,
      original_config_version,
      original_adult_price_minor,
      original_child_price_minor,
      original_level_updated_at,
      proposed_adult_price_minor,
      proposed_child_price_minor
    )
    VALUES (
      v_saved.id,
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_type'), ''), v_saved.service_type),
      v_service_id,
      v_tour_id,
      v_config_id,
      v_rule_id,
      v_title_snap,
      v_pax_index,
      v_currency,
      v_orig_ver,
      v_orig_adult,
      v_orig_child,
      v_orig_updated_at,
      v_prop_adult,
      v_prop_child
    );
  END LOOP;

  FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_code_items)
  LOOP
    v_service_id := (v_item->>'service_id')::uuid;
    v_tour_id := NULLIF(v_item->>'tour_id', '')::uuid;
    v_title_snap := COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_title_snapshot'), ''), 'Tour');
    v_orig_code := public.normalize_service_code(v_item->>'original_service_code');
    v_prop_code := public.normalize_service_code(v_item->>'proposed_service_code');
    v_orig_updated_at := CASE WHEN v_item ? 'original_tour_updated_at' AND NULLIF(v_item->>'original_tour_updated_at', '') IS NOT NULL
                              THEN (v_item->>'original_tour_updated_at')::timestamptz ELSE NULL END;

    IF v_prop_code IS NULL THEN
      RAISE EXCEPTION 'invalid_service_code' USING ERRCODE = '22023';
    END IF;

    IF v_orig_code IS NOT DISTINCT FROM v_prop_code THEN
      CONTINUE;
    END IF;

    INSERT INTO public.bulk_price_submission_code_items (
      submission_id,
      service_type,
      service_id,
      tour_id,
      service_title_snapshot,
      original_service_code,
      proposed_service_code,
      original_tour_updated_at
    )
    VALUES (
      v_saved.id,
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_type'), ''), v_saved.service_type),
      v_service_id,
      v_tour_id,
      v_title_snap,
      v_orig_code,
      v_prop_code,
      v_orig_updated_at
    );
  END LOOP;

  SELECT pg_catalog.count(*)::integer INTO v_changed_items
  FROM public.bulk_price_submission_items
  WHERE submission_id = v_saved.id;

  SELECT pg_catalog.count(*)::integer INTO v_changed_codes
  FROM public.bulk_price_submission_code_items
  WHERE submission_id = v_saved.id;

  IF (v_changed_items + v_changed_codes) < 1 THEN
    RAISE EXCEPTION 'no price or service code changes detected in draft' USING ERRCODE = '22023';
  END IF;

  SELECT pg_catalog.count(DISTINCT s_id)::integer INTO v_affected_services
  FROM (
    SELECT service_id AS s_id FROM public.bulk_price_submission_items WHERE submission_id = v_saved.id
    UNION
    SELECT service_id AS s_id FROM public.bulk_price_submission_code_items WHERE submission_id = v_saved.id
  ) combined;

  UPDATE public.bulk_price_submissions
  SET
    affected_service_count = v_affected_services,
    changed_item_count = v_changed_items + v_changed_codes
  WHERE id = v_saved.id
  RETURNING * INTO v_saved;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason,
    metadata
  )
  VALUES (
    v_saved.id,
    'draft_saved',
    CASE WHEN p_submission_id IS NULL THEN NULL ELSE 'draft' END,
    'draft',
    v_actor_id,
    v_actor_email,
    'Draft saved',
    pg_catalog.jsonb_build_object(
      'affected_service_count', v_affected_services,
      'changed_item_count', v_changed_items + v_changed_codes,
      'changed_price_count', v_changed_items,
      'changed_code_count', v_changed_codes
    )
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.draft_saved',
    'bulk_price_submissions',
    v_saved.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_saved.submission_code,
      'affected_service_count', v_affected_services,
      'changed_item_count', v_changed_items + v_changed_codes
    )
  );

  RETURN v_saved;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_bulk_price_draft(
  uuid, text, text, text, jsonb, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_bulk_price_draft(
  uuid, text, text, text, jsonb, jsonb
) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_approve_bulk_price_submission(
  p_submission_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_sub public.bulk_price_submissions;
  v_item record;
  v_code_item record;
  v_live_level public.tour_pricing_levels;
  v_live_tour public.tours;
  v_conflicts jsonb := '[]'::jsonb;
  v_applied_count integer := 0;
  v_audit_changes jsonb := '[]'::jsonb;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.review')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_sub
  FROM public.bulk_price_submissions s
  WHERE s.id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_sub.status <> 'submitted' THEN
    RAISE EXCEPTION 'only submitted bulk price batches can be approved' USING ERRCODE = '22023';
  END IF;

  -- Step 1a: Lock & check live price rows for conflicts
  FOR v_item IN
    SELECT *
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
    ORDER BY i.pricing_rule_id, i.pax_index
  LOOP
    SELECT *
    INTO v_live_level
    FROM public.tour_pricing_levels l
    WHERE l.pricing_rule_id = v_item.pricing_rule_id
      AND l.pax_index = v_item.pax_index
    FOR UPDATE;

    IF FOUND THEN
      IF v_item.original_adult_price_minor IS DISTINCT FROM v_live_level.adult_price_minor
         OR v_item.original_child_price_minor IS DISTINCT FROM v_live_level.child_price_minor THEN
        v_conflicts := v_conflicts || pg_catalog.jsonb_build_object(
          'service_id', v_item.service_id,
          'service_title', v_item.service_title_snapshot,
          'pricing_rule_id', v_item.pricing_rule_id,
          'pax_index', v_item.pax_index,
          'expected_adult_price_minor', v_item.original_adult_price_minor,
          'live_adult_price_minor', v_live_level.adult_price_minor,
          'expected_child_price_minor', v_item.original_child_price_minor,
          'live_child_price_minor', v_live_level.child_price_minor
        );
      END IF;
    ELSE
      IF v_item.original_adult_price_minor IS NOT NULL
         OR v_item.original_child_price_minor IS NOT NULL THEN
        v_conflicts := v_conflicts || pg_catalog.jsonb_build_object(
          'service_id', v_item.service_id,
          'service_title', v_item.service_title_snapshot,
          'pricing_rule_id', v_item.pricing_rule_id,
          'pax_index', v_item.pax_index,
          'expected_adult_price_minor', v_item.original_adult_price_minor,
          'live_adult_price_minor', NULL,
          'expected_child_price_minor', v_item.original_child_price_minor,
          'live_child_price_minor', NULL
        );
      END IF;
    END IF;
  END LOOP;

  -- Step 1b: Lock & check live tour service_code rows for conflicts
  FOR v_code_item IN
    SELECT *
    FROM public.bulk_price_submission_code_items ci
    WHERE ci.submission_id = p_submission_id
    ORDER BY ci.service_id
  LOOP
    SELECT *
    INTO v_live_tour
    FROM public.tours t
    WHERE t.id = v_code_item.service_id
    FOR UPDATE;

    IF NOT FOUND OR v_live_tour.service_code IS DISTINCT FROM v_code_item.original_service_code THEN
      v_conflicts := v_conflicts || pg_catalog.jsonb_build_object(
        'service_id', v_code_item.service_id,
        'service_title', v_code_item.service_title_snapshot || ' (Service Code)',
        'pricing_rule_id', v_code_item.service_id,
        'pax_index', 0,
        'expected_adult_price_minor', NULL,
        'live_adult_price_minor', NULL,
        'expected_child_price_minor', NULL,
        'live_child_price_minor', NULL
      );
    END IF;
  END LOOP;

  IF pg_catalog.jsonb_array_length(v_conflicts) > 0 THEN
    INSERT INTO public.bulk_price_submission_history (
      submission_id,
      action,
      previous_status,
      new_status,
      actor_user_id,
      actor_email,
      reason,
      metadata
    )
    VALUES (
      v_sub.id,
      'conflict_blocked',
      'submitted',
      'submitted',
      v_actor_id,
      v_actor_email,
      'Approval blocked due to live price or service code conflict',
      pg_catalog.jsonb_build_object('conflicts', v_conflicts)
    );

    PERFORM public.internal_write_audit_log(
      v_actor_id,
      v_actor_email,
      'engine.bulk_pricing.conflict_blocked',
      'bulk_price_submissions',
      v_sub.id::text,
      pg_catalog.jsonb_build_object(
        'submission_code', v_sub.submission_code,
        'conflict_count', pg_catalog.jsonb_array_length(v_conflicts)
      )
    );

    RETURN pg_catalog.jsonb_build_object(
      'ok', false,
      'error', 'conflict',
      'conflicts', v_conflicts
    );
  END IF;

  -- Step 2a: Apply all approved price changes atomically
  FOR v_item IN
    SELECT *
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
    ORDER BY i.pricing_rule_id, i.pax_index
  LOOP
    INSERT INTO public.tour_pricing_levels (
      pricing_rule_id,
      tour_id,
      pax_index,
      adult_price_minor,
      child_price_minor,
      created_by,
      updated_by
    )
    VALUES (
      v_item.pricing_rule_id,
      v_item.tour_id,
      v_item.pax_index,
      v_item.proposed_adult_price_minor,
      v_item.proposed_child_price_minor,
      v_actor_id,
      v_actor_id
    )
    ON CONFLICT (pricing_rule_id, pax_index) DO UPDATE
    SET
      adult_price_minor = EXCLUDED.adult_price_minor,
      child_price_minor = EXCLUDED.child_price_minor,
      updated_by = v_actor_id;

    v_applied_count := v_applied_count + 1;
    v_audit_changes := v_audit_changes || pg_catalog.jsonb_build_object(
      'service_id', v_item.service_id,
      'pax_index', v_item.pax_index,
      'old_adult', v_item.original_adult_price_minor,
      'new_adult', v_item.proposed_adult_price_minor,
      'old_child', v_item.original_child_price_minor,
      'new_child', v_item.proposed_child_price_minor
    );
  END LOOP;

  -- Step 2b: Apply all approved service code changes atomically
  FOR v_code_item IN
    SELECT *
    FROM public.bulk_price_submission_code_items ci
    WHERE ci.submission_id = p_submission_id
    ORDER BY ci.service_id
  LOOP
    UPDATE public.tours
    SET
      service_code = v_code_item.proposed_service_code,
      updated_by = v_actor_id
    WHERE id = v_code_item.service_id;

    v_applied_count := v_applied_count + 1;
    v_audit_changes := v_audit_changes || pg_catalog.jsonb_build_object(
      'service_id', v_code_item.service_id,
      'old_service_code', v_code_item.original_service_code,
      'new_service_code', v_code_item.proposed_service_code
    );
  END LOOP;

  UPDATE public.service_pricing_configs
  SET
    version = version + 1,
    updated_by = v_actor_id
  WHERE id IN (
    SELECT DISTINCT i.pricing_config_id
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
  );

  UPDATE public.bulk_price_submissions
  SET
    status = 'approved',
    reviewed_by = v_actor_id,
    reviewed_by_email = v_actor_email,
    reviewed_at = pg_catalog.now()
  WHERE id = p_submission_id;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason,
    metadata
  )
  VALUES (
    v_sub.id,
    'approved',
    'submitted',
    'approved',
    v_actor_id,
    v_actor_email,
    'Approved and applied atomically to live pricing & service codes',
    pg_catalog.jsonb_build_object('applied_count', v_applied_count)
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.approved',
    'bulk_price_submissions',
    v_sub.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_sub.submission_code,
      'applied_count', v_applied_count,
      'changes', v_audit_changes
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'applied_count', v_applied_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_approve_bulk_price_submission(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_approve_bulk_price_submission(uuid) TO authenticated;

-- ============================================================================
-- PHASE 8: STOREFRONT B2B AGENT SCOPED PRICING & AVAILABILITY EVALUATION RPCs
-- ============================================================================
-- Grants approved, active B2B agents and authorized staff read-only, single-
-- service, date-scoped access to published tour availability and pricing
-- evaluation data without weakening manager-only RLS on internal engine tables
-- and without exposing internal net supplier costs or admin configuration.

CREATE OR REPLACE FUNCTION public.current_user_is_eligible_storefront_buyer()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_account_type text;
  v_status text;
  v_has_tms_access boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  SELECT p.account_type, p.status
    INTO v_account_type, v_status
    FROM public.profiles p
   WHERE p.id = v_uid;

  IF NOT FOUND OR v_status IS DISTINCT FROM 'active' THEN
    RETURN false;
  END IF;

  IF v_account_type NOT IN ('staff', 'agent') THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.user_roles ur
      INNER JOIN public.roles r ON r.id = ur.role_id
     WHERE ur.user_id = v_uid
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
         OR EXISTS (
           SELECT 1
             FROM public.role_permissions rp
             INNER JOIN public.permissions perm ON perm.id = rp.permission_id
            WHERE rp.role_id = r.id
              AND (perm.code LIKE 'tms.%' OR perm.code = 'agents.manage')
         )
       )
  ) INTO v_has_tms_access;

  RETURN COALESCE(v_has_tms_access, false);
END;
$$;

REVOKE ALL ON FUNCTION public.current_user_is_eligible_storefront_buyer() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.current_user_has_mfa_aal2()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND pg_catalog.lower(
      pg_catalog.btrim(COALESCE(auth.jwt() ->> 'aal', ''))
    ) = 'aal2';
$$;

REVOKE ALL ON FUNCTION public.current_user_has_mfa_aal2() FROM PUBLIC, anon, authenticated, service_role;

-- Server-recorded MFA verification registry bound to Supabase auth session_id + user_id.
-- Enables PostgreSQL to independently verify NGK's custom Email OTP (and Super Admin
-- mfa_bypass) on direct PostgREST RPC calls with instant revocation and strict expiry,
-- without trusting browser cookies, request parameters, or user-editable metadata.
CREATE TABLE IF NOT EXISTS public.user_mfa_sessions (
  session_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('email_otp', 'mfa_bypass')),
  verified_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT user_mfa_sessions_expiry_bounds_chk
    CHECK (
      expires_at > verified_at
      AND expires_at <= verified_at + interval '12 hours'
    )
);

CREATE INDEX IF NOT EXISTS user_mfa_sessions_user_active_idx
  ON public.user_mfa_sessions (user_id, expires_at DESC)
  WHERE revoked_at IS NULL;

ALTER TABLE public.user_mfa_sessions ENABLE ROW LEVEL SECURITY;

-- Default deny for all client roles: zero policies and zero table grants.
REVOKE ALL ON TABLE public.user_mfa_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_mfa_sessions TO service_role;

DROP TRIGGER IF EXISTS user_mfa_sessions_set_updated_at ON public.user_mfa_sessions;
CREATE TRIGGER user_mfa_sessions_set_updated_at
  BEFORE UPDATE ON public.user_mfa_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.user_is_authorized_for_mfa_bypass(
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p_user_id IS NOT NULL
    AND EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = p_user_id
         AND p.status = 'active'
         AND p.account_type = 'staff'
         AND p.mfa_bypass = true
    )
    AND EXISTS (
      SELECT 1
        FROM public.user_roles ur
        INNER JOIN public.roles r ON r.id = ur.role_id
       WHERE ur.user_id = p_user_id
         AND r.is_active = true
         AND r.scope IN ('system', 'staff')
    );
$$;

REVOKE ALL ON FUNCTION public.user_is_authorized_for_mfa_bypass(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.profiles_revoke_mfa_sessions_on_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Non-active account status revokes ALL MFA sessions immediately (including email_otp)
  IF NEW.status IS DISTINCT FROM 'active' THEN
    UPDATE public.user_mfa_sessions
       SET revoked_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     WHERE user_id = NEW.id
       AND revoked_at IS NULL;
    RETURN NEW;
  END IF;

  -- Any account_type or MFA configuration change that removes bypass eligibility
  -- immediately revokes all mfa_bypass sessions for this user.
  IF (NEW.account_type IS DISTINCT FROM OLD.account_type)
     OR (NEW.mfa_bypass IS DISTINCT FROM OLD.mfa_bypass)
     OR (NEW.mfa_enabled IS DISTINCT FROM OLD.mfa_enabled) THEN
    IF NOT public.user_is_authorized_for_mfa_bypass(NEW.id) THEN
      UPDATE public.user_mfa_sessions
         SET revoked_at = pg_catalog.now(),
             updated_at = pg_catalog.now()
       WHERE user_id = NEW.id
         AND method = 'mfa_bypass'
         AND revoked_at IS NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.profiles_revoke_mfa_sessions_on_change() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS profiles_revoke_mfa_sessions_on_security_change ON public.profiles;
CREATE TRIGGER profiles_revoke_mfa_sessions_on_security_change
  AFTER UPDATE OF status, account_type, mfa_enabled, mfa_bypass ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.profiles_revoke_mfa_sessions_on_change();

CREATE OR REPLACE FUNCTION public.user_roles_revoke_mfa_bypass_on_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.user_is_authorized_for_mfa_bypass(OLD.user_id) THEN
    UPDATE public.user_mfa_sessions
       SET revoked_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     WHERE user_id = OLD.user_id
       AND method = 'mfa_bypass'
       AND revoked_at IS NULL;
  END IF;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.user_roles_revoke_mfa_bypass_on_delete() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS user_roles_revoke_mfa_bypass_on_delete ON public.user_roles;
CREATE TRIGGER user_roles_revoke_mfa_bypass_on_delete
  AFTER DELETE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.user_roles_revoke_mfa_bypass_on_delete();

CREATE OR REPLACE FUNCTION public.roles_revoke_mfa_bypass_on_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (OLD.is_active = true AND NEW.is_active IS DISTINCT FROM true)
     OR (OLD.scope IN ('system', 'staff') AND NEW.scope NOT IN ('system', 'staff')) THEN
    UPDATE public.user_mfa_sessions s
       SET revoked_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     WHERE s.method = 'mfa_bypass'
       AND s.revoked_at IS NULL
       AND EXISTS (
         SELECT 1
           FROM public.user_roles ur
          WHERE ur.user_id = s.user_id
            AND ur.role_id = NEW.id
       )
       AND NOT public.user_is_authorized_for_mfa_bypass(s.user_id);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.roles_revoke_mfa_bypass_on_change() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS roles_revoke_mfa_bypass_on_change ON public.roles;
CREATE TRIGGER roles_revoke_mfa_bypass_on_change
  AFTER UPDATE OF is_active, scope ON public.roles
  FOR EACH ROW
  EXECUTE FUNCTION public.roles_revoke_mfa_bypass_on_change();

CREATE OR REPLACE FUNCTION public.current_user_has_verified_mfa()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session_id_text text;
  v_session_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  -- 1. Native Supabase MFA (TOTP / WebAuthn -> JWT aal2) is always accepted
  IF public.current_user_has_mfa_aal2() THEN
    RETURN true;
  END IF;

  -- 2. Database-verified NGK Email OTP / strict staff-only mfa_bypass session
  --    bound to the cryptographically signed JWT session_id + auth.uid()
  v_session_id_text := pg_catalog.btrim(COALESCE(auth.jwt() ->> 'session_id', ''));
  IF v_session_id_text = ''
     OR v_session_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;

  v_session_id := v_session_id_text::uuid;

  RETURN EXISTS (
    SELECT 1
      FROM public.user_mfa_sessions s
      INNER JOIN public.profiles p ON p.id = s.user_id
     WHERE s.session_id = v_session_id
       AND s.user_id = v_uid
       AND s.revoked_at IS NULL
       AND s.expires_at > pg_catalog.now()
       AND p.status = 'active'
       AND (
         s.method = 'email_otp'
         OR (
           s.method = 'mfa_bypass'
           AND public.user_is_authorized_for_mfa_bypass(v_uid)
         )
       )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.current_user_has_verified_mfa() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.auth_is_current_mfa_verified()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.current_user_has_verified_mfa();
$$;

REVOKE ALL ON FUNCTION public.auth_is_current_mfa_verified() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.auth_is_current_mfa_verified() TO authenticated;

-- Architectural note on auth.sessions:
-- Supabase managed PostgreSQL does not guarantee SELECT/REFERENCES privileges on
-- GoTrue's internal auth.sessions table for the postgres migration role, so this
-- function intentionally does not query auth.sessions or request elevated
-- cross-schema grants. Instead:
--   1. Only service_role may execute this function (revoked from all client roles),
--      after the Next.js server cryptographically verifies the bearer token via
--      supabase.auth.getUser(accessToken) and completes email OTP / staff bypass checks.
--   2. Every subsequent read in current_user_has_verified_mfa() binds the row to
--      the PostgREST-verified JWT claims auth.uid() and auth.jwt() ->> 'session_id'.
--   3. Existing sessions are never extended on repeated calls; revoked and expired
--      sessions are rejected with SQLSTATE 42501.
CREATE OR REPLACE FUNCTION public.auth_record_user_mfa_verification(
  p_user_id uuid,
  p_session_id uuid,
  p_method text,
  p_ttl_seconds integer DEFAULT 43200
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_existing public.user_mfa_sessions%ROWTYPE;
  v_now timestamptz := pg_catalog.now();
  v_expires_at timestamptz;
BEGIN
  IF p_user_id IS NULL OR p_session_id IS NULL THEN
    RAISE EXCEPTION 'invalid_mfa_session' USING ERRCODE = '22023';
  END IF;

  IF p_method IS NULL OR p_method NOT IN ('email_otp', 'mfa_bypass') THEN
    RAISE EXCEPTION 'invalid_mfa_method' USING ERRCODE = '22023';
  END IF;

  IF p_ttl_seconds IS NULL OR p_ttl_seconds < 60 OR p_ttl_seconds > 43200 THEN
    RAISE EXCEPTION 'invalid_mfa_ttl' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_profile
    FROM public.profiles p
   WHERE p.id = p_user_id
     AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Strict staff-only mfa_bypass policy: never allow agents or mfa_enabled=false alone
  IF p_method = 'mfa_bypass'
     AND NOT public.user_is_authorized_for_mfa_bypass(p_user_id) THEN
    RAISE EXCEPTION 'mfa_bypass_not_permitted' USING ERRCODE = '42501';
  END IF;

  -- Lock any existing row for this session_id: enforce anti-replay and never extend original expiry
  SELECT *
    INTO v_existing
    FROM public.user_mfa_sessions s
   WHERE s.session_id = p_session_id
   FOR UPDATE;

  IF FOUND THEN
    IF v_existing.revoked_at IS NOT NULL OR v_existing.user_id IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'mfa_session_revoked' USING ERRCODE = '42501';
    END IF;
    IF v_existing.expires_at <= v_now THEN
      RAISE EXCEPTION 'mfa_session_expired' USING ERRCODE = '42501';
    END IF;
    -- Idempotent return without extending original expires_at / verified_at
    RETURN pg_catalog.jsonb_build_object(
      'session_id', v_existing.session_id,
      'verified_at', v_existing.verified_at,
      'expires_at', v_existing.expires_at,
      'method', v_existing.method
    );
  END IF;

  v_expires_at := v_now + pg_catalog.make_interval(secs => p_ttl_seconds);

  INSERT INTO public.user_mfa_sessions (
    session_id,
    user_id,
    method,
    verified_at,
    expires_at,
    revoked_at
  )
  VALUES (
    p_session_id,
    p_user_id,
    p_method,
    v_now,
    v_expires_at,
    NULL
  )
  ON CONFLICT (session_id) DO NOTHING;

  IF NOT FOUND THEN
    SELECT *
      INTO v_existing
      FROM public.user_mfa_sessions s
     WHERE s.session_id = p_session_id;
    IF NOT FOUND OR v_existing.revoked_at IS NOT NULL OR v_existing.user_id IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'mfa_session_revoked' USING ERRCODE = '42501';
    END IF;
    IF v_existing.expires_at <= v_now THEN
      RAISE EXCEPTION 'mfa_session_expired' USING ERRCODE = '42501';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'session_id', v_existing.session_id,
      'verified_at', v_existing.verified_at,
      'expires_at', v_existing.expires_at,
      'method', v_existing.method
    );
  END IF;

  DELETE FROM public.user_mfa_sessions
   WHERE user_id = p_user_id
     AND expires_at < v_now - interval '24 hours';

  PERFORM public.internal_write_audit_log(
    p_user_id,
    v_profile.email,
    'auth.mfa.verified',
    'user_mfa_session',
    p_session_id::text,
    pg_catalog.jsonb_build_object(
      'method', p_method,
      'expires_at', v_expires_at
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'session_id', p_session_id,
    'verified_at', v_now,
    'expires_at', v_expires_at,
    'method', p_method
  );
END;
$$;

REVOKE ALL ON FUNCTION public.auth_record_user_mfa_verification(uuid, uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_record_user_mfa_verification(uuid, uuid, text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.auth_revoke_current_mfa_session()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session_id_text text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  v_session_id_text := pg_catalog.btrim(COALESCE(auth.jwt() ->> 'session_id', ''));
  IF v_session_id_text = ''
     OR v_session_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN;
  END IF;

  UPDATE public.user_mfa_sessions
     SET revoked_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   WHERE session_id = v_session_id_text::uuid
     AND user_id = v_uid
     AND revoked_at IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.auth_revoke_current_mfa_session() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.auth_revoke_current_mfa_session() TO authenticated;

CREATE OR REPLACE FUNCTION public.auth_revoke_user_mfa_sessions(
  p_user_id uuid,
  p_session_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN 0;
  END IF;

  IF p_session_id IS NOT NULL THEN
    UPDATE public.user_mfa_sessions
       SET revoked_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     WHERE user_id = p_user_id
       AND session_id = p_session_id
       AND revoked_at IS NULL;
  ELSE
    UPDATE public.user_mfa_sessions
       SET revoked_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     WHERE user_id = p_user_id
       AND revoked_at IS NULL;
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  IF v_count > 0 THEN
    PERFORM public.internal_write_audit_log(
      p_user_id,
      (SELECT p.email FROM public.profiles p WHERE p.id = p_user_id),
      'auth.mfa.revoked',
      'user_mfa_session',
      COALESCE(p_session_id::text, p_user_id::text),
      pg_catalog.jsonb_build_object(
        'revoked_count', v_count,
        'scope', CASE WHEN p_session_id IS NOT NULL THEN 'single_session' ELSE 'all_sessions' END
      )
    );
  END IF;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.auth_revoke_user_mfa_sessions(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_revoke_user_mfa_sessions(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.storefront_get_service_availability_context(
  p_service_type text,
  p_service_id uuid,
  p_service_date date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_defaults public.engine_global_defaults%ROWTYPE;
  v_config public.service_availability_configs%ROWTYPE;
  v_has_config boolean := false;
  v_rules jsonb := '[]'::jsonb;
  v_custom_settings jsonb := '{}'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.current_user_has_verified_mfa() THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.current_user_is_eligible_storefront_buyer() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Restrict to 'tour' until publication guards exist for other service categories
  IF p_service_type IS DISTINCT FROM 'tour' THEN
    RAISE EXCEPTION 'invalid_service_type' USING ERRCODE = '22023';
  END IF;

  IF p_service_id IS NULL OR p_service_date IS NULL THEN
    RAISE EXCEPTION 'invalid_availability_request' USING ERRCODE = '22023';
  END IF;

  -- Published-only guard for tours (draft/archived tours must never leak availability)
  PERFORM 1
    FROM public.tours t
   WHERE t.id = p_service_id
     AND t.status = 'published';
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT *
    INTO v_defaults
    FROM public.engine_global_defaults d
   WHERE d.scope = 'global'
   LIMIT 1;

  SELECT *
    INTO v_config
    FROM public.service_availability_configs c
   WHERE c.service_type = p_service_type
     AND c.service_id = p_service_id
   LIMIT 1;

  v_has_config := FOUND;

  IF v_has_config THEN
    -- Explicit allowlist projection for custom_settings: strip internal notes, net costs, and supplier keys
    IF pg_catalog.jsonb_typeof(v_config.custom_settings) = 'object' THEN
      IF (v_config.custom_settings -> 'defaultOpenStatus') IS NOT NULL THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'defaultOpenStatus', v_config.custom_settings -> 'defaultOpenStatus'
        );
      END IF;
      IF (v_config.custom_settings -> 'allWeekdays') IS NOT NULL THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'allWeekdays', v_config.custom_settings -> 'allWeekdays'
        );
      END IF;
      IF (v_config.custom_settings -> 'allowedWeekdays') IS NOT NULL THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'allowedWeekdays', v_config.custom_settings -> 'allowedWeekdays'
        );
      END IF;
      IF (v_config.custom_settings -> 'allMonths') IS NOT NULL THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'allMonths', v_config.custom_settings -> 'allMonths'
        );
      END IF;
      IF (v_config.custom_settings -> 'allowedMonths') IS NOT NULL THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'allowedMonths', v_config.custom_settings -> 'allowedMonths'
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.custom_settings -> 'periodRules') = 'array' THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'periodRules',
          COALESCE(
            (
              SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', elem -> 'id',
                  'label', elem -> 'label',
                  'status', elem -> 'status',
                  'startDate', elem -> 'startDate',
                  'endDate', elem -> 'endDate',
                  'isActive', elem -> 'isActive'
                )
              )
              FROM pg_catalog.jsonb_array_elements(v_config.custom_settings -> 'periodRules') AS elem
              WHERE pg_catalog.jsonb_typeof(elem) = 'object'
            ),
            '[]'::jsonb
          )
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.custom_settings -> 'recurringRules') = 'array' THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'recurringRules',
          COALESCE(
            (
              SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', elem -> 'id',
                  'label', elem -> 'label',
                  'status', elem -> 'status',
                  'allWeekdays', elem -> 'allWeekdays',
                  'weekdays', elem -> 'weekdays',
                  'allMonths', elem -> 'allMonths',
                  'months', elem -> 'months',
                  'startDate', elem -> 'startDate',
                  'endDate', elem -> 'endDate',
                  'isActive', elem -> 'isActive'
                )
              )
              FROM pg_catalog.jsonb_array_elements(v_config.custom_settings -> 'recurringRules') AS elem
              WHERE pg_catalog.jsonb_typeof(elem) = 'object'
            ),
            '[]'::jsonb
          )
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.custom_settings -> 'closureRules') = 'array' THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'closureRules',
          COALESCE(
            (
              SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', elem -> 'id',
                  'label', elem -> 'label',
                  'startDate', elem -> 'startDate',
                  'endDate', elem -> 'endDate',
                  'reason', elem -> 'reason',
                  'isActive', elem -> 'isActive'
                )
              )
              FROM pg_catalog.jsonb_array_elements(v_config.custom_settings -> 'closureRules') AS elem
              WHERE pg_catalog.jsonb_typeof(elem) = 'object'
            ),
            '[]'::jsonb
          )
        );
      END IF;
    END IF;

    -- Availability rule metadata is omitted (not consumed by storefront evaluator)
    SELECT COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', r.id,
          'availability_config_id', r.availability_config_id,
          'rule_type', r.rule_type,
          'start_date', r.start_date,
          'end_date', r.end_date,
          'days_of_week', r.days_of_week,
          'capacity_override', r.capacity_override,
          'cutoff_hours_override', r.cutoff_hours_override,
          'priority', r.priority,
          'reason', r.reason,
          'is_active', r.is_active,
          'metadata', '{}'::jsonb,
          'created_at', r.created_at,
          'updated_at', r.updated_at
        )
        ORDER BY r.priority ASC, r.start_date ASC
      ),
      '[]'::jsonb
    )
      INTO v_rules
      FROM public.service_availability_rules r
     WHERE r.availability_config_id = v_config.id
       AND r.is_active = true
       AND r.start_date <= p_service_date
       AND r.end_date >= p_service_date;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'defaults', CASE
      WHEN v_defaults.id IS NULL THEN NULL
      ELSE pg_catalog.jsonb_build_object(
        'base_currency', v_defaults.base_currency,
        'default_timezone', v_defaults.default_timezone,
        'default_cancellation_policy_id', v_defaults.default_cancellation_policy_id,
        'default_hold_minutes', v_defaults.default_hold_minutes,
        'default_cutoff_hours', v_defaults.default_cutoff_hours,
        'default_tax_rate_bps', v_defaults.default_tax_rate_bps,
        'tax_inclusive', v_defaults.tax_inclusive,
        'default_confirmation_mode', v_defaults.default_confirmation_mode,
        'default_tour_pricing_levels', v_defaults.default_tour_pricing_levels,
        'default_is_refundable', v_defaults.default_is_refundable
      )
    END,
    'config', CASE
      WHEN NOT v_has_config THEN NULL
      ELSE pg_catalog.jsonb_build_object(
        'id', v_config.id,
        'service_type', v_config.service_type,
        'service_id', v_config.service_id,
        'tour_id', v_config.tour_id,
        'availability_mode', v_config.availability_mode,
        'use_global_defaults', v_config.use_global_defaults,
        'timezone', v_config.timezone,
        'cutoff_hours', v_config.cutoff_hours,
        'min_advance_days', v_config.min_advance_days,
        'max_advance_days', v_config.max_advance_days,
        'default_capacity', v_config.default_capacity,
        'operating_days', v_config.operating_days,
        'is_active', v_config.is_active,
        'custom_settings', v_custom_settings,
        'created_at', v_config.created_at,
        'updated_at', v_config.updated_at
      )
    END,
    'rules', v_rules
  );
END;
$$;

REVOKE ALL ON FUNCTION public.storefront_get_service_availability_context(text, uuid, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.storefront_get_service_availability_context(text, uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.storefront_get_tour_pricing_context(
  p_tour_id uuid,
  p_service_date date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_defaults public.engine_global_defaults%ROWTYPE;
  v_config public.service_pricing_configs%ROWTYPE;
  v_has_config boolean := false;
  v_rules jsonb := '[]'::jsonb;
  v_levels jsonb := '[]'::jsonb;
  v_global_windows jsonb := '[]'::jsonb;
  v_service_windows jsonb := '[]'::jsonb;
  v_override_settings jsonb := '{}'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.current_user_has_verified_mfa() THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.current_user_is_eligible_storefront_buyer() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_tour_id IS NULL OR p_service_date IS NULL THEN
    RAISE EXCEPTION 'invalid_pricing_request' USING ERRCODE = '22023';
  END IF;

  -- Published-only guard: never expose pricing for draft or archived tours
  PERFORM 1
    FROM public.tours t
   WHERE t.id = p_tour_id
     AND t.status = 'published';
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT *
    INTO v_defaults
    FROM public.engine_global_defaults d
   WHERE d.scope = 'global'
   LIMIT 1;

  SELECT *
    INTO v_config
    FROM public.service_pricing_configs c
   WHERE c.service_type = 'tour'
     AND c.service_id = p_tour_id
   LIMIT 1;

  v_has_config := FOUND;

  -- Date-scoped active rules; omits internal net costs and allowlists JSONB metadata/override_settings
  IF v_has_config THEN
    IF pg_catalog.jsonb_typeof(v_config.override_settings) = 'object' THEN
      IF pg_catalog.jsonb_typeof(v_config.override_settings -> 'passengerTypes') = 'object' THEN
        v_override_settings := v_override_settings || pg_catalog.jsonb_build_object(
          'passengerTypes',
          pg_catalog.jsonb_build_object(
            'allowAdults', (v_config.override_settings -> 'passengerTypes') -> 'allowAdults',
            'allowChildren', (v_config.override_settings -> 'passengerTypes') -> 'allowChildren',
            'allowInfants', (v_config.override_settings -> 'passengerTypes') -> 'allowInfants'
          )
        );
      END IF;
      IF (v_config.override_settings -> 'useGlobalAdjustments') IS NOT NULL THEN
        v_override_settings := v_override_settings || pg_catalog.jsonb_build_object(
          'useGlobalAdjustments', v_config.override_settings -> 'useGlobalAdjustments'
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.override_settings -> 'priceAdjustments') = 'array' THEN
        v_override_settings := v_override_settings || pg_catalog.jsonb_build_object(
          'priceAdjustments',
          COALESCE(
            (
              SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', elem -> 'id',
                  'name', elem -> 'name',
                  'kind', elem -> 'kind',
                  'valueType', elem -> 'valueType',
                  'direction', elem -> 'direction',
                  'percentageBps', elem -> 'percentageBps',
                  'fixedAmountMinor', elem -> 'fixedAmountMinor',
                  'startDate', elem -> 'startDate',
                  'endDate', elem -> 'endDate',
                  'weekdays', elem -> 'weekdays',
                  'months', elem -> 'months',
                  'isActive', elem -> 'isActive'
                )
              )
              FROM pg_catalog.jsonb_array_elements(v_config.override_settings -> 'priceAdjustments') AS elem
              WHERE pg_catalog.jsonb_typeof(elem) = 'object'
            ),
            '[]'::jsonb
          )
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.override_settings -> 'discount') = 'object' THEN
        v_override_settings := v_override_settings || pg_catalog.jsonb_build_object(
          'discount',
          pg_catalog.jsonb_build_object(
            'name', (v_config.override_settings -> 'discount') -> 'name',
            'valueType', (v_config.override_settings -> 'discount') -> 'valueType',
            'percentageBps', (v_config.override_settings -> 'discount') -> 'percentageBps',
            'fixedAmountMinor', (v_config.override_settings -> 'discount') -> 'fixedAmountMinor',
            'startDate', (v_config.override_settings -> 'discount') -> 'startDate',
            'endDate', (v_config.override_settings -> 'discount') -> 'endDate',
            'weekdays', (v_config.override_settings -> 'discount') -> 'weekdays',
            'isActive', (v_config.override_settings -> 'discount') -> 'isActive'
          )
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.override_settings -> 'extras') = 'array' THEN
        v_override_settings := v_override_settings || pg_catalog.jsonb_build_object(
          'extras',
          COALESCE(
            (
              SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', elem -> 'id',
                  'name', elem -> 'name',
                  'description', elem -> 'description',
                  'unitPriceMinor', elem -> 'unitPriceMinor',
                  'minQuantity', elem -> 'minQuantity',
                  'maxQuantity', elem -> 'maxQuantity',
                  'isActive', elem -> 'isActive'
                )
              )
              FROM pg_catalog.jsonb_array_elements(v_config.override_settings -> 'extras') AS elem
              WHERE pg_catalog.jsonb_typeof(elem) = 'object'
            ),
            '[]'::jsonb
          )
        );
      END IF;
    END IF;

    SELECT COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', r.id,
          'pricing_config_id', r.pricing_config_id,
          'tour_id', r.tour_id,
          'rule_name', r.rule_name,
          'pricing_model', r.pricing_model,
          'valid_from', r.valid_from,
          'valid_to', r.valid_to,
          'days_of_week', r.days_of_week,
          'min_pax', r.min_pax,
          'max_pax', r.max_pax,
          'adult_price_minor', r.adult_price_minor,
          'child_price_minor', r.child_price_minor,
          'infant_price_minor', r.infant_price_minor,
          'group_price_minor', r.group_price_minor,
          'priority', r.priority,
          'is_active', r.is_active,
          'metadata', CASE
            WHEN pg_catalog.jsonb_typeof(r.metadata) = 'object'
             AND pg_catalog.jsonb_typeof(r.metadata -> 'tiers') = 'array'
            THEN pg_catalog.jsonb_build_object(
              'tiers',
              COALESCE(
                (
                  SELECT pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                      'minPax', tier_elem -> 'minPax',
                      'maxPax', tier_elem -> 'maxPax',
                      'priceMinor', tier_elem -> 'priceMinor'
                    )
                  )
                  FROM pg_catalog.jsonb_array_elements(r.metadata -> 'tiers') AS tier_elem
                  WHERE pg_catalog.jsonb_typeof(tier_elem) = 'object'
                ),
                '[]'::jsonb
              )
            )
            ELSE '{}'::jsonb
          END,
          'created_at', r.created_at,
          'updated_at', r.updated_at
        )
        ORDER BY r.priority ASC, r.created_at ASC
      ),
      '[]'::jsonb
    )
      INTO v_rules
      FROM public.tour_pricing_rules r
     WHERE r.tour_id = p_tour_id
       AND r.is_active = true
       AND (r.valid_from IS NULL OR r.valid_from <= p_service_date)
       AND (r.valid_to IS NULL OR r.valid_to >= p_service_date);

    -- Levels scoped to matching active rules; omits internal net costs
    SELECT COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', l.id,
          'pricing_rule_id', l.pricing_rule_id,
          'tour_id', l.tour_id,
          'pax_index', l.pax_index,
          'adult_price_minor', l.adult_price_minor,
          'child_price_minor', l.child_price_minor,
          'infant_price_minor', l.infant_price_minor,
          'created_at', l.created_at,
          'updated_at', l.updated_at
        )
        ORDER BY l.pax_index ASC
      ),
      '[]'::jsonb
    )
      INTO v_levels
      FROM public.tour_pricing_levels l
      INNER JOIN public.tour_pricing_rules r ON r.id = l.pricing_rule_id
     WHERE l.tour_id = p_tour_id
       AND r.is_active = true
       AND (r.valid_from IS NULL OR r.valid_from <= p_service_date)
       AND (r.valid_to IS NULL OR r.valid_to >= p_service_date);

    SELECT COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', w.id,
          'owner_type', w.owner_type,
          'default_scope', w.default_scope,
          'pricing_config_id', w.pricing_config_id,
          'hours_before_start', w.hours_before_start,
          'charge_type', w.charge_type,
          'charge_percentage_bps', w.charge_percentage_bps,
          'charge_fixed_minor', w.charge_fixed_minor,
          'currency_code', w.currency_code,
          'description', w.description,
          'sort_order', w.sort_order,
          'is_active', w.is_active,
          'created_at', w.created_at,
          'updated_at', w.updated_at
        )
        ORDER BY w.hours_before_start ASC, w.sort_order ASC
      ),
      '[]'::jsonb
    )
      INTO v_service_windows
      FROM public.cancellation_policy_windows w
     WHERE w.owner_type = 'service_override'
       AND w.pricing_config_id = v_config.id
       AND w.is_active = true;
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', w.id,
        'owner_type', w.owner_type,
        'default_scope', w.default_scope,
        'pricing_config_id', w.pricing_config_id,
        'hours_before_start', w.hours_before_start,
        'charge_type', w.charge_type,
        'charge_percentage_bps', w.charge_percentage_bps,
        'charge_fixed_minor', w.charge_fixed_minor,
        'currency_code', w.currency_code,
        'description', w.description,
        'sort_order', w.sort_order,
        'is_active', w.is_active,
        'created_at', w.created_at,
        'updated_at', w.updated_at
      )
      ORDER BY w.hours_before_start ASC, w.sort_order ASC
    ),
    '[]'::jsonb
  )
    INTO v_global_windows
    FROM public.cancellation_policy_windows w
   WHERE w.owner_type = 'global_default'
     AND w.default_scope = 'global'
     AND w.is_active = true;

  RETURN pg_catalog.jsonb_build_object(
    'defaults', CASE
      WHEN v_defaults.id IS NULL THEN NULL
      ELSE pg_catalog.jsonb_build_object(
        'base_currency', v_defaults.base_currency,
        'default_timezone', v_defaults.default_timezone,
        'default_cancellation_policy_id', v_defaults.default_cancellation_policy_id,
        'default_hold_minutes', v_defaults.default_hold_minutes,
        'default_cutoff_hours', v_defaults.default_cutoff_hours,
        'default_tax_rate_bps', v_defaults.default_tax_rate_bps,
        'tax_inclusive', v_defaults.tax_inclusive,
        'default_confirmation_mode', v_defaults.default_confirmation_mode,
        'default_tour_pricing_levels', v_defaults.default_tour_pricing_levels,
        'default_is_refundable', v_defaults.default_is_refundable
      )
    END,
    'config', CASE
      WHEN NOT v_has_config THEN NULL
      ELSE pg_catalog.jsonb_build_object(
        'id', v_config.id,
        'service_type', v_config.service_type,
        'service_id', v_config.service_id,
        'tour_id', v_config.tour_id,
        'currency_code', v_config.currency_code,
        'use_global_defaults', v_config.use_global_defaults,
        'tax_rate_bps', v_config.tax_rate_bps,
        'tax_inclusive', v_config.tax_inclusive,
        'cancellation_policy_id', v_config.cancellation_policy_id,
        'tour_pricing_level_count', v_config.tour_pricing_level_count,
        'is_refundable', v_config.is_refundable,
        'use_global_cancellation_policy', v_config.use_global_cancellation_policy,
        'is_active', v_config.is_active,
        'version', v_config.version,
        'override_settings', v_override_settings,
        'created_at', v_config.created_at,
        'updated_at', v_config.updated_at
      )
    END,
    'rules', v_rules,
    'levels', v_levels,
    'global_cancellation_windows', v_global_windows,
    'service_cancellation_windows', v_service_windows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.storefront_get_tour_pricing_context(uuid, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.storefront_get_tour_pricing_context(uuid, date) TO authenticated;

-- Hardened portal user updater: protects agent MFA (mfa_enabled=true, mfa_bypass=false)
-- and restricts staff mfa_bypass to Super Admin + active authorized staff/system roles.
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

  SELECT p.account_type
    INTO v_target_account_type
    FROM public.profiles p
   WHERE p.id = p_user_id;

  IF v_target_account_type IS NULL OR v_target_account_type NOT IN ('staff', 'agent') THEN
    RAISE EXCEPTION 'Target portal user not found' USING ERRCODE = '23503';
  END IF;

  -- Agents must always keep email OTP enabled and may never use MFA bypass.
  IF v_target_account_type = 'agent' THEN
    IF v_mfa_enabled IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Email OTP MFA is mandatory for agent accounts and cannot be disabled' USING ERRCODE = '42501';
    END IF;
    IF v_mfa_bypass THEN
      RAISE EXCEPTION 'MFA bypass is not permitted for agent accounts' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_mfa_bypass AND NOT v_is_super_admin THEN
    RAISE EXCEPTION 'Only Super Admin may enable MFA bypass' USING ERRCODE = '42501';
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

  IF v_mfa_bypass AND NOT EXISTS (
    SELECT 1
      FROM public.roles r
     WHERE r.id = ANY(v_desired_ids)
       AND r.is_active = true
       AND r.scope IN ('system', 'staff')
  ) THEN
    RAISE EXCEPTION 'MFA bypass requires at least one active authorized staff role' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.set_config('ngk.internal_admin_rpc', '1', true);

  UPDATE public.profiles
     SET full_name = v_clean_name,
         status = p_status,
         mfa_enabled = v_mfa_enabled,
         mfa_bypass = v_mfa_bypass
   WHERE id = p_user_id;

  INSERT INTO public.user_roles (user_id, role_id, assigned_by)
  SELECT p_user_id, rid, v_actor_id
  FROM pg_catalog.unnest(v_desired_ids) AS rid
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
    pg_catalog.jsonb_build_object(
      'status', p_status,
      'mfa_enabled', v_mfa_enabled,
      'mfa_bypass', v_mfa_bypass
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'user_id', p_user_id,
    'status', p_status,
    'mfa_enabled', v_mfa_enabled,
    'mfa_bypass', v_mfa_bypass
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_portal_user(uuid, text, text, uuid[], boolean, boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_portal_user(uuid, text, text, uuid[], boolean, boolean) TO authenticated;

-- ============================================================================
-- CMS TYPOGRAPHY MODULE — PHASE 1: SCHEMA, RBAC, VALIDATION & AUDITED RPCS
-- ============================================================================
-- Singleton font-family configuration for independent Storefront and CMS scopes.
--   - Permission: cms.typography.manage (granted to super_admin and admin only)
--   - Table: public.cms_typography_settings (id = 1, public SELECT, no client writes)
--   - Config shape: { "fontFamily": "alexandria" } only (sizes/weights are not stored)
--   - Audited SECURITY DEFINER RPCs:
--       * public.admin_update_cms_typography_settings(jsonb, jsonb)
--       * public.admin_reset_cms_typography_settings()
-- ============================================================================

INSERT INTO public.permissions (code, module, portal, name, description)
VALUES (
  'cms.typography.manage',
  'cms',
  'cms',
  'Manage Typography',
  'Configure independent Storefront and CMS font-family settings.'
)
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      portal = EXCLUDED.portal,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

WITH desired_typography_manage_mappings (role_slug, permission_code) AS (
  VALUES
    ('super_admin', 'cms.typography.manage'),
    ('admin', 'cms.typography.manage')
)
INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
SELECT r.id, p.id, NULL
FROM desired_typography_manage_mappings dm
INNER JOIN public.roles r ON r.slug = dm.role_slug
INNER JOIN public.permissions p ON p.code = dm.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.cms_default_typography_scope_config(p_scope text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  IF p_scope IN ('storefront', 'cms') THEN
    -- Font-family selection only; sizes/weights/line-heights are component-owned.
    RETURN pg_catalog.jsonb_build_object(
      'fontFamily', 'alexandria'
    );
  END IF;

  RAISE EXCEPTION 'Invalid typography scope: %', COALESCE(p_scope, '<null>')
    USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.cms_default_typography_scope_config(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cms_default_typography_scope_config(text) TO service_role;

CREATE OR REPLACE FUNCTION public.cms_validate_typography_scope_config(
  p_config jsonb,
  p_scope text
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_allowed_keys CONSTANT text[] := ARRAY['fontFamily'];
  v_key text;
  v_key_count integer := 0;
  v_font_family text;
BEGIN
  IF p_config IS NULL OR pg_catalog.jsonb_typeof(p_config) <> 'object' THEN
    RAISE EXCEPTION '% typography configuration must be a JSON object.', p_scope
      USING ERRCODE = 'P0001';
  END IF;

  FOR v_key IN SELECT pg_catalog.jsonb_object_keys(p_config) LOOP
    IF NOT (v_key = ANY (v_allowed_keys)) THEN
      RAISE EXCEPTION 'Unknown % typography configuration key: %', p_scope, v_key
        USING ERRCODE = 'P0001';
    END IF;
    v_key_count := v_key_count + 1;
  END LOOP;

  IF v_key_count <> pg_catalog.array_length(v_allowed_keys, 1) THEN
    RAISE EXCEPTION '% typography configuration is missing required keys.', p_scope
      USING ERRCODE = 'P0001';
  END IF;

  IF pg_catalog.jsonb_typeof(p_config -> 'fontFamily') <> 'string' THEN
    RAISE EXCEPTION '%.fontFamily must be a string.', p_scope USING ERRCODE = 'P0001';
  END IF;
  v_font_family := p_config ->> 'fontFamily';
  IF v_font_family <> 'alexandria' THEN
    RAISE EXCEPTION '%.fontFamily is not supported: %', p_scope, v_font_family
      USING ERRCODE = 'P0001';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'fontFamily', v_font_family
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cms_validate_typography_scope_config(jsonb, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cms_validate_typography_scope_config(jsonb, text) TO service_role;

CREATE TABLE IF NOT EXISTS public.cms_typography_settings (
  id integer PRIMARY KEY DEFAULT 1,
  CONSTRAINT cms_typography_settings_singleton_chk CHECK (id = 1),
  storefront_config jsonb NOT NULL DEFAULT public.cms_default_typography_scope_config('storefront'),
  cms_config jsonb NOT NULL DEFAULT public.cms_default_typography_scope_config('cms'),
  CONSTRAINT cms_typography_settings_storefront_obj_chk CHECK (pg_catalog.jsonb_typeof(storefront_config) = 'object'),
  CONSTRAINT cms_typography_settings_cms_obj_chk CHECK (pg_catalog.jsonb_typeof(cms_config) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

DROP TRIGGER IF EXISTS cms_typography_settings_set_updated_at
  ON public.cms_typography_settings;
CREATE TRIGGER cms_typography_settings_set_updated_at
  BEFORE UPDATE ON public.cms_typography_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.cms_typography_settings (id, storefront_config, cms_config)
VALUES (
  1,
  public.cms_default_typography_scope_config('storefront'),
  public.cms_default_typography_scope_config('cms')
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.cms_typography_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cms_typography_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.cms_typography_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cms_typography_settings TO service_role;

DROP POLICY IF EXISTS cms_typography_settings_select_public
  ON public.cms_typography_settings;
CREATE POLICY cms_typography_settings_select_public
  ON public.cms_typography_settings
  FOR SELECT
  TO anon, authenticated
  USING (id = 1);

CREATE OR REPLACE FUNCTION public.admin_update_cms_typography_settings(
  p_storefront_config jsonb,
  p_cms_config jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_storefront jsonb;
  v_cms jsonb;
  v_row public.cms_typography_settings%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.typography.manage')
  ) THEN
    RAISE EXCEPTION 'Missing typography management permission.'
      USING ERRCODE = '42501';
  END IF;

  v_storefront := public.cms_validate_typography_scope_config(p_storefront_config, 'storefront');
  v_cms := public.cms_validate_typography_scope_config(p_cms_config, 'cms');

  SELECT p.email INTO v_actor_email
    FROM public.profiles p
   WHERE p.id = v_actor_id;

  INSERT INTO public.cms_typography_settings (
    id,
    storefront_config,
    cms_config,
    updated_at,
    updated_by
  )
  VALUES (1, v_storefront, v_cms, now(), v_actor_id)
  ON CONFLICT (id) DO UPDATE
    SET storefront_config = EXCLUDED.storefront_config,
        cms_config = EXCLUDED.cms_config,
        updated_at = now(),
        updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.typography.update',
    'cms_typography_settings',
    '1',
    pg_catalog.jsonb_build_object(
      'storefront_font', v_row.storefront_config ->> 'fontFamily',
      'cms_font', v_row.cms_config ->> 'fontFamily'
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'storefront_config', v_row.storefront_config,
    'cms_config', v_row.cms_config,
    'updated_at', v_row.updated_at,
    'updated_by', v_row.updated_by
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_cms_typography_settings(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_typography_settings(jsonb, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reset_cms_typography_settings()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_storefront jsonb := public.cms_default_typography_scope_config('storefront');
  v_cms jsonb := public.cms_default_typography_scope_config('cms');
  v_row public.cms_typography_settings%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.typography.manage')
  ) THEN
    RAISE EXCEPTION 'Missing typography management permission.'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.email INTO v_actor_email
    FROM public.profiles p
   WHERE p.id = v_actor_id;

  INSERT INTO public.cms_typography_settings (
    id,
    storefront_config,
    cms_config,
    updated_at,
    updated_by
  )
  VALUES (1, v_storefront, v_cms, now(), v_actor_id)
  ON CONFLICT (id) DO UPDATE
    SET storefront_config = EXCLUDED.storefront_config,
        cms_config = EXCLUDED.cms_config,
        updated_at = now(),
        updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.typography.reset',
    'cms_typography_settings',
    '1',
    pg_catalog.jsonb_build_object('reset_to_defaults', true)
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'storefront_config', v_row.storefront_config,
    'cms_config', v_row.cms_config,
    'updated_at', v_row.updated_at,
    'updated_by', v_row.updated_by
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_cms_typography_settings() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_reset_cms_typography_settings() TO authenticated;

-- Preserve selected fontFamily while stripping legacy size/weight/line-height keys.
-- Non-destructive: table and columns retained; only JSONB payload shape is narrowed.
UPDATE public.cms_typography_settings
SET
  storefront_config = pg_catalog.jsonb_build_object(
    'fontFamily',
    COALESCE(
      NULLIF(storefront_config ->> 'fontFamily', ''),
      'alexandria'
    )
  ),
  cms_config = pg_catalog.jsonb_build_object(
    'fontFamily',
    COALESCE(
      NULLIF(cms_config ->> 'fontFamily', ''),
      'alexandria'
    )
  )
WHERE id = 1
  AND (
    storefront_config ?| ARRAY[
      'bodyWeight', 'headingWeight', 'navWeight', 'buttonWeight',
      'bodySizePx', 'smallSizePx', 'h1SizePx', 'h2SizePx', 'h3SizePx', 'h4SizePx',
      'bodyLineHeight', 'headingLineHeight', 'letterSpacingEm'
    ]
    OR cms_config ?| ARRAY[
      'bodyWeight', 'headingWeight', 'navWeight', 'buttonWeight',
      'bodySizePx', 'smallSizePx', 'h1SizePx', 'h2SizePx', 'h3SizePx', 'h4SizePx',
      'bodyLineHeight', 'headingLineHeight', 'letterSpacingEm'
    ]
    OR NOT (storefront_config ? 'fontFamily')
    OR NOT (cms_config ? 'fontFamily')
  );

-- ============================================================================
-- TOUR MANAGER SETTINGS — TOUR CARD REFERENCE PAX TIER
-- ============================================================================
-- Tour Manager-only singleton (NOT engine_global_defaults). Used by Tours Setting
-- page for the Tour Card Reference Pax Tier display setting (default 20).
-- Storefront authorized buyers resolve exact adult_indexed matrix unit prices via
-- storefront_list_tour_card_reference_prices (no booking totals / no silent tier swap).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cms_tour_manager_settings (
  id smallint PRIMARY KEY DEFAULT 1
    CONSTRAINT cms_tour_manager_settings_singleton_chk CHECK (id = 1),
  tour_card_reference_pax_tier integer NOT NULL DEFAULT 20
    CONSTRAINT cms_tour_manager_settings_card_pax_tier_chk
      CHECK (tour_card_reference_pax_tier >= 1 AND tour_card_reference_pax_tier <= 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL
);

DROP TRIGGER IF EXISTS cms_tour_manager_settings_set_updated_at
  ON public.cms_tour_manager_settings;
CREATE TRIGGER cms_tour_manager_settings_set_updated_at
  BEFORE UPDATE ON public.cms_tour_manager_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cms_tour_manager_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cms_tour_manager_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.cms_tour_manager_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cms_tour_manager_settings TO service_role;

DROP POLICY IF EXISTS cms_tour_manager_settings_select_authenticated
  ON public.cms_tour_manager_settings;
CREATE POLICY cms_tour_manager_settings_select_authenticated
  ON public.cms_tour_manager_settings
  FOR SELECT
  TO authenticated
  USING (true);

INSERT INTO public.cms_tour_manager_settings (id, tour_card_reference_pax_tier)
VALUES (1, 20)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.admin_get_cms_tour_manager_settings()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_tour_manager_settings%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'Missing permission to manage tour settings.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row
    FROM public.cms_tour_manager_settings
   WHERE id = 1;

  IF NOT FOUND THEN
    INSERT INTO public.cms_tour_manager_settings (id, tour_card_reference_pax_tier)
    VALUES (1, 20)
    RETURNING * INTO v_row;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'tour_card_reference_pax_tier', v_row.tour_card_reference_pax_tier,
    'updated_at', v_row.updated_at,
    'updated_by', v_row.updated_by
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_cms_tour_manager_settings() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_cms_tour_manager_settings() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_cms_tour_manager_settings(
  p_tour_card_reference_pax_tier integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_before integer;
  v_row public.cms_tour_manager_settings%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'Missing permission to manage tour settings.'
      USING ERRCODE = '42501';
  END IF;

  IF p_tour_card_reference_pax_tier IS NULL
     OR p_tour_card_reference_pax_tier < 1
     OR p_tour_card_reference_pax_tier > 500 THEN
    RAISE EXCEPTION 'Tour card reference pax tier must be an integer between 1 and 500.'
      USING ERRCODE = '22023';
  END IF;

  SELECT p.email INTO v_actor_email
    FROM public.profiles p
   WHERE p.id = v_actor_id;

  SELECT s.tour_card_reference_pax_tier INTO v_before
    FROM public.cms_tour_manager_settings s
   WHERE s.id = 1;

  INSERT INTO public.cms_tour_manager_settings (
    id,
    tour_card_reference_pax_tier,
    updated_at,
    updated_by
  )
  VALUES (1, p_tour_card_reference_pax_tier, now(), v_actor_id)
  ON CONFLICT (id) DO UPDATE
    SET tour_card_reference_pax_tier = EXCLUDED.tour_card_reference_pax_tier,
        updated_at = now(),
        updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.tour_manager_settings.upsert',
    'cms_tour_manager_settings',
    '1',
    pg_catalog.jsonb_build_object(
      'before', pg_catalog.jsonb_build_object(
        'tour_card_reference_pax_tier', v_before
      ),
      'after', pg_catalog.jsonb_build_object(
        'tour_card_reference_pax_tier', v_row.tour_card_reference_pax_tier
      )
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'tour_card_reference_pax_tier', v_row.tour_card_reference_pax_tier,
    'updated_at', v_row.updated_at,
    'updated_by', v_row.updated_by
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_tour_manager_settings(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_tour_manager_settings(integer) TO authenticated;

-- Tour-card display prices: direct adult_indexed matrix unit lookup.
-- p_service_date is accepted for call-site compatibility but intentionally unused —
-- card prices must not vary by service date, weekday, or date-validity windows.
CREATE OR REPLACE FUNCTION public.storefront_list_tour_card_reference_prices(
  p_tour_ids uuid[],
  p_service_date date DEFAULT (timezone('utc', now()))::date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_global_tier integer := 20;
  v_base_currency text := 'USD';
  v_results jsonb := '[]'::jsonb;
  v_tour_id uuid;
  v_unique_ids uuid[];
  v_config public.service_pricing_configs%ROWTYPE;
  v_rule public.tour_pricing_rules%ROWTYPE;
  v_level public.tour_pricing_levels%ROWTYPE;
  v_override_enabled boolean := false;
  v_override_tier integer := NULL;
  v_override_tier_num numeric;
  v_effective_tier integer;
  v_currency text;
BEGIN
  -- Keep signature stable; card display ignores service date on purpose.
  PERFORM p_service_date;

  IF auth.uid() IS NULL OR NOT public.current_user_has_verified_mfa() THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.current_user_is_eligible_storefront_buyer() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_tour_ids IS NULL OR pg_catalog.array_length(p_tour_ids, 1) IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('ok', true, 'items', '[]'::jsonb);
  END IF;

  IF pg_catalog.array_length(p_tour_ids, 1) > 100 THEN
    RAISE EXCEPTION 'too_many_tour_ids' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(
    (
      SELECT ARRAY(
        SELECT DISTINCT x
        FROM pg_catalog.unnest(p_tour_ids) AS x
        WHERE x IS NOT NULL
      )
    ),
    ARRAY[]::uuid[]
  )
    INTO v_unique_ids;

  SELECT s.tour_card_reference_pax_tier
    INTO v_global_tier
    FROM public.cms_tour_manager_settings s
   WHERE s.id = 1;
  IF NOT FOUND THEN
    v_global_tier := 20;
  END IF;

  SELECT d.base_currency
    INTO v_base_currency
    FROM public.engine_global_defaults d
   WHERE d.scope = 'global'
   LIMIT 1;
  IF v_base_currency IS NULL OR btrim(v_base_currency) = '' THEN
    v_base_currency := 'USD';
  END IF;

  FOREACH v_tour_id IN ARRAY v_unique_ids LOOP
    -- Published-only
    IF NOT EXISTS (
      SELECT 1 FROM public.tours t
       WHERE t.id = v_tour_id AND t.status = 'published'
    ) THEN
      v_results := v_results || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'tourId', v_tour_id,
          'ok', false,
          'code', 'tour_unavailable'
        )
      );
      CONTINUE;
    END IF;

    SELECT *
      INTO v_config
      FROM public.service_pricing_configs c
     WHERE c.service_type = 'tour'
       AND c.service_id = v_tour_id
     LIMIT 1;

    IF NOT FOUND OR v_config.is_active IS NOT TRUE THEN
      v_results := v_results || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'tourId', v_tour_id,
          'ok', false,
          'code', 'pricing_inactive'
        )
      );
      CONTINUE;
    END IF;

    -- Display-only override keys in override_settings (ignored by booking quotes).
    -- cardReferencePaxTier must be a JSON number that is mathematically integral in 1..500.
    -- Invalid/fractional/out-of-range values fall back to the Tour Manager global tier.
    v_override_enabled := false;
    v_override_tier := NULL;
    v_override_tier_num := NULL;
    IF pg_catalog.jsonb_typeof(v_config.override_settings) = 'object' THEN
      IF (v_config.override_settings -> 'cardReferencePaxTierOverrideEnabled') = 'true'::jsonb THEN
        v_override_enabled := true;
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.override_settings -> 'cardReferencePaxTier') = 'number' THEN
        v_override_tier_num := (v_config.override_settings ->> 'cardReferencePaxTier')::numeric;
        IF v_override_tier_num IS NOT NULL
           AND v_override_tier_num = floor(v_override_tier_num)
           AND v_override_tier_num >= 1
           AND v_override_tier_num <= 500 THEN
          v_override_tier := v_override_tier_num::integer;
        END IF;
      END IF;
    END IF;

    IF v_override_enabled AND v_override_tier IS NOT NULL THEN
      v_effective_tier := v_override_tier;
    ELSE
      v_effective_tier := v_global_tier;
    END IF;

    v_currency := COALESCE(NULLIF(btrim(v_config.currency_code), ''), v_base_currency);

    -- Single active adult_indexed matrix (enforced by
    -- tour_pricing_rules_one_active_adult_indexed_uidx).
    -- Intentionally ignores valid_from/valid_to, days_of_week, and min/max pax.
    SELECT r.*
      INTO v_rule
      FROM public.tour_pricing_rules r
     WHERE r.tour_id = v_tour_id
       AND r.pricing_config_id = v_config.id
       AND r.is_active = true
       AND r.pricing_model = 'adult_indexed'
     LIMIT 1;

    IF NOT FOUND THEN
      v_results := v_results || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'tourId', v_tour_id,
          'ok', false,
          'code', 'no_matching_rule',
          'paxTier', v_effective_tier
        )
      );
      CONTINUE;
    END IF;

    -- Exact stored matrix unit at the effective reference pax index (no booking math).
    SELECT l.*
      INTO v_level
      FROM public.tour_pricing_levels l
     WHERE l.pricing_rule_id = v_rule.id
       AND l.pax_index = v_effective_tier
     LIMIT 1;

    IF NOT FOUND THEN
      v_results := v_results || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'tourId', v_tour_id,
          'ok', false,
          'code', 'missing_pricing_level',
          'paxTier', v_effective_tier
        )
      );
      CONTINUE;
    END IF;

    v_results := v_results || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'tourId', v_tour_id,
        'ok', true,
        'paxTier', v_effective_tier,
        'currencyCode', v_currency,
        'adultUnitMinor', v_level.adult_price_minor
      )
    );
  END LOOP;

  RETURN pg_catalog.jsonb_build_object('ok', true, 'items', v_results);
END;
$$;

REVOKE ALL ON FUNCTION public.storefront_list_tour_card_reference_prices(uuid[], date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.storefront_list_tour_card_reference_prices(uuid[], date) TO authenticated;

NOTIFY pgrst, 'reload schema';

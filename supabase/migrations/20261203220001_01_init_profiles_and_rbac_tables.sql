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

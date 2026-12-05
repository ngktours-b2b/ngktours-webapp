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

-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- Three-file schema workflow (always keep all three in sync on DB changes):
--   1) database-ngk.sql                              = FULL consolidated schema
--   2) database-ngk-patch.sql                        = SMALL latest incremental patch
--   3) supabase/migrations/<timestamp>_<nn>_<name>.sql = versioned patch copy (always add)
--
-- How to apply this patch:
--   Open Supabase SQL Editor -> paste this entire file -> Run.
--   Do NOT re-run the full database-ngk.sql unless bootstrapping a new empty database.
--
-- Current patch: Migration 11 - restore missing dual-portal columns/seeds in consolidated schema
-- Fixes: ERROR 42703 column "portal" of relation "permissions" does not exist
-- Versioned copy: supabase/migrations/20261205000005_11_fix_dual_portal_permissions_column.sql
-- ============================================================================

-- 1. Add portal column to roles and permissions (idempotent)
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

-- 2. Tag existing roles / permissions
UPDATE public.roles
SET portal = 'cms'
WHERE slug IN ('super_admin', 'admin', 'content_manager');

UPDATE public.roles
SET portal = 'tms'
WHERE slug IN ('operations_staff', 'finance_staff', 'agent_manager');

UPDATE public.permissions
SET portal = 'cms'
WHERE code IN (
  'dashboard.view',
  'users.read',
  'users.manage',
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

-- 3. Seed dedicated TMS roles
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

-- 4. Seed granular TMS permissions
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

WITH desired_mappings (role_slug, permission_code) AS (
  VALUES
    ('super_admin', 'tms.dashboard.view'),
    ('super_admin', 'tms.bookings.read'),
    ('super_admin', 'tms.bookings.manage'),
    ('super_admin', 'tms.accounts.read'),
    ('super_admin', 'tms.accounts.manage'),
    ('super_admin', 'tms.agent.portal'),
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
    ('tms_accounts', 'tms.dashboard.view'),
    ('tms_accounts', 'tms.bookings.read'),
    ('tms_accounts', 'tms.accounts.read'),
    ('tms_accounts', 'tms.accounts.manage'),
    ('tms_accounts', 'erp.reports.read'),
    ('tms_accounts', 'erp.records.manage'),
    ('tms_reservation', 'tms.dashboard.view'),
    ('tms_reservation', 'tms.bookings.read'),
    ('tms_reservation', 'tms.bookings.manage'),
    ('tms_reservation', 'tms.tours.manage'),
    ('tms_reservation', 'tms.packages.manage'),
    ('tms_reservation', 'tms.hotels.manage'),
    ('tms_reservation', 'tms.transfers.manage'),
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

-- 5. CMS portal helper used by later CMS modules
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

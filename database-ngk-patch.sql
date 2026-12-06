-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- Current patch: CMS Upstash Redis settings — cms.upstash.manage permission
--
-- Purpose:
--   Grant a dedicated RBAC checkbox for the CMS Upstash Redis settings page
--   (/cmsadmin/dashboard/settings/upstash), which shows env status and runs a
--   live Redis REST connection test. Credentials remain environment-managed;
--   this patch does not create tables or store secrets.
--
-- Prerequisites:
--   - public.permissions
--   - public.roles
--   - public.role_permissions
--
-- Apply in Supabase SQL Editor.
-- Safe / idempotent: ON CONFLICT DO UPDATE / DO NOTHING.
-- Does NOT modify live data rows beyond permission seeds.
-- Does NOT create Upstash credentials or change Redis.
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

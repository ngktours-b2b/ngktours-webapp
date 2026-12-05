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

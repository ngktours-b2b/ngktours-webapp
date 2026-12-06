-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- Current patch: Grant service_role access to CMS branding + media tables.
-- Those tables already exist; Database Settings showed "Missing" because the
-- admin probe uses service_role and lacked SELECT grants (SMTP already had them).
--
-- Apply in Supabase SQL Editor, then CMS → Database Settings → Test connection.
-- ============================================================================

GRANT SELECT, UPDATE ON public.cms_branding_settings TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_destinations TO service_role;

GRANT SELECT, UPDATE ON public.cms_media_storage_settings TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_media_assets TO service_role;

NOTIFY pgrst, 'reload schema';

-- Verification: should return rows without permission errors when run as postgres.
SELECT 'cms_branding_settings' AS table_name, count(*)::int AS rows
FROM public.cms_branding_settings
UNION ALL
SELECT 'cms_media_storage_settings', count(*)::int
FROM public.cms_media_storage_settings
UNION ALL
SELECT 'cms_media_assets', count(*)::int
FROM public.cms_media_assets;

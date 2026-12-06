-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- TWO-FILE WORKFLOW: keep this file + database-ngk.sql in sync. Replace this
-- file's contents on every DB change. Do not add a supabase/migrations/ copy.
--
-- Current patch: Remove obsolete Supabase Storage bucket `cms-branding`.
-- Public/CMS branding media uses Cloudflare R2 only (cms_media_assets metadata).
--
-- Apply in Supabase SQL Editor after deploying R2-only branding media.
-- ============================================================================

-- Drop legacy branding storage policies (safe if bucket was never created).
DROP POLICY IF EXISTS cms_branding_storage_select_public ON storage.objects;
DROP POLICY IF EXISTS cms_branding_storage_insert_managers ON storage.objects;
DROP POLICY IF EXISTS cms_branding_storage_update_managers ON storage.objects;
DROP POLICY IF EXISTS cms_branding_storage_delete_managers ON storage.objects;

-- Supabase blocks direct DELETE on storage.* unless this session flag is set.
-- Wrap in a transaction so SET LOCAL applies to the deletes below.
BEGIN;
SELECT set_config('storage.allow_delete_query', 'true', true);
DELETE FROM storage.objects WHERE bucket_id = 'cms-branding';
DELETE FROM storage.buckets WHERE id = 'cms-branding';
COMMIT;

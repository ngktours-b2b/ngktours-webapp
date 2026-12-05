-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- TWO-FILE WORKFLOW: keep this file + database-ngk.sql in sync. Replace this
-- file's contents on every DB change. Do not add a supabase/migrations/ copy.
--
-- Current patch: Grant service_role access to CMS SMTP + email template tables
-- so server-side OTP / email dispatch can read provider settings.
--
-- Apply in Supabase SQL Editor after deploying the OTP email delivery fix.
-- ============================================================================

GRANT SELECT, UPDATE ON public.cms_smtp_settings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_email_templates TO service_role;

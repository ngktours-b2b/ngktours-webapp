-- ============================================================================
-- NGK Tours - LATEST SCHEMA PATCH (operator apply file)
-- ============================================================================
-- Current patch: B2B registration OTP flow
--   - profiles.company_name / phone_country_code / phone_number
--   - self_register_b2b_agent(uuid, text, text, text, text)
--   - email templates: registration OTP + received (retire verify-link template)
--   - admin registration alert includes company + phone
--
-- Apply in Supabase SQL Editor.
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS company_name text NOT NULL DEFAULT '';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone_country_code text NOT NULL DEFAULT '';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone_number text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_company_name_len_chk'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_company_name_len_chk
      CHECK (char_length(company_name) <= 160);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_phone_country_code_chk'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_phone_country_code_chk
      CHECK (
        phone_country_code = ''
        OR phone_country_code ~ '^\+[0-9]{1,4}$'
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_phone_number_chk'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_phone_number_chk
      CHECK (
        phone_number = ''
        OR phone_number ~ '^[0-9]{5,15}$'
      );
  END IF;
END $$;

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

-- Retire link-based verify template; seed OTP + received templates.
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
)
ON CONFLICT (category, template_key) DO UPDATE
SET name = EXCLUDED.name,
    subject = EXCLUDED.subject,
    html_body = EXCLUDED.html_body,
    text_body = EXCLUDED.text_body,
    is_active = EXCLUDED.is_active,
    updated_at = now();

NOTIFY pgrst, 'reload schema';

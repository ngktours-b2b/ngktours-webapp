-- Phase 3 Migration 08: Public B2B Agent self-registration RPC
-- Used by storefront /login Register form via the server-only admin client.
-- Creates an active agent profile and assigns the system `b2b_agent` role.

CREATE OR REPLACE FUNCTION public.self_register_b2b_agent(
  p_user_id uuid,
  p_full_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_name text;
  v_role_id uuid;
BEGIN
  v_clean_name := pg_catalog.btrim(COALESCE(p_full_name, ''));

  IF pg_catalog.char_length(v_clean_name) < 2 OR pg_catalog.char_length(v_clean_name) > 120 THEN
    RAISE EXCEPTION 'Full name must be between 2 and 120 characters' USING ERRCODE = '22023';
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
         account_type = 'agent',
         status = 'active'
   WHERE id = p_user_id;

  INSERT INTO public.user_roles (user_id, role_id, assigned_by)
  VALUES (p_user_id, v_role_id, NULL)
  ON CONFLICT (user_id, role_id) DO NOTHING;

  RETURN jsonb_build_object(
    'user_id', p_user_id,
    'account_type', 'agent',
    'role_slug', 'b2b_agent'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.self_register_b2b_agent(uuid, text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.self_register_b2b_agent(uuid, text) TO service_role;

-- ============================================================================
-- NGK Tours — INCREMENTAL SCHEMA PATCH: PRICING & BOOKING ENGINE (PHASES 1–6 & 8)
-- ============================================================================
-- Deployment model:
--   1. Fresh installations: apply the complete database-ngk.sql.
--   2. Existing installations (already containing CMS & Tours schema):
--      apply this incremental database-ngk-patch.sql in Supabase SQL Editor.
--
-- Scope (Pricing & Booking Engine Phases 1–6 + Phase 8 Storefront MFA & Scoped RPCs):
--   - Phase 1: Shared Pricing, Availability & Booking Engine foundation
--     (engine_global_defaults, service_pricing_configs, tour_pricing_rules,
--     service_availability_configs, service_availability_rules, bookings,
--     booking_items, immutable booking_snapshots, immutable booking_status_history,
--     permanent NGK-YYYY-NNNNNN booking_reference generator, RLS, grants, RPCs).
--   - Phase 1 Corrections & Phase 2: Adult-indexed tour_pricing_levels (1..45+),
--     tour adults >= 1, mandatory refundable/non-refundable selection,
--     cancellation_policy_windows, booking_items.service_start_at, and
--     before/after JSONB audit snapshots on global defaults & cancellation windows.
--   - Phase 3: Individual Tour Pricing & Availability RPCs and audit snapshots.
--   - Phase 4: Booking status constraints ('unconfirmed', 'processing'),
--     'voucher' snapshot type, and admin_record_booking_payment_outcome RPC.
--   - Phase 5: Bulk Price Editor RBAC permissions (cms.bulk_pricing.view/edit/review),
--     bulk_price_submissions*, and 4 audited SECURITY DEFINER RPCs with
--     FOR UPDATE conflict detection and atomic application.
--   - Phase 6: Defense-in-depth hardening on engine_create_booking (forces
--     non-manager callers to 'unconfirmed' / 'pending' and active agent/staff).
--   - Phase 8: Storefront B2B agent scoped read-only evaluation RPCs
--     (storefront_get_service_availability_context, storefront_get_tour_pricing_context)
--     with database-verifiable MFA enforcement (native JWT aal2 OR session-bound
--     public.user_mfa_sessions verified server-side after NGK Email OTP or strict
--     staff-only mfa_bypass via user_is_authorized_for_mfa_bypass; agent MFA
--     protection in admin_update_portal_user; instant revocation triggers on
--     profiles, user_roles, and roles; 42501 on anon/unverified/expired/revoked).
--   - CMS Typography (font-family only): cms.typography.manage permission
--     (super_admin + admin), singleton public.cms_typography_settings (public
--     SELECT, no client writes), fontFamily-only SQL validator/defaults, and
--     audited SECURITY DEFINER RPCs (admin_update_cms_typography_settings,
--     admin_reset_cms_typography_settings). Size/weight/line-height keys removed.
--   - Tour Manager settings: singleton public.cms_tour_manager_settings
--     (tour_card_reference_pax_tier default 20), audited admin get/upsert RPCs
--     (cms.content.manage), and storefront_list_tour_card_reference_prices for
--     authorized B2B/staff card unit-price reads (exact pax-tier matrix lookup).
--   - One active adult_indexed matrix per pricing_config_id:
--     partial unique index tour_pricing_rules_one_active_adult_indexed_uidx,
--     guarded DO block (fails closed on duplicates; never auto-deletes),
--     and admin_upsert_tour_pricing_rule rejection of a second active matrix.
--
-- Prerequisites (must already exist from database-ngk.sql / prior CMS & Tours):
--   - public.profiles, public.roles, public.user_roles, public.permissions, public.role_permissions
--   - public.tours, public.cms_cancellation_policies
--   - public.is_valid_iso4217_currency_code(text)
--   - public.set_updated_at(), public.internal_write_audit_log(...)
--   - public.current_user_is_super_admin(), public.current_user_has_permission(text),
--     public.current_user_has_cms_access()
--
-- Safe / idempotent. Contains no executable diagnostic SELECT queries.
-- Before apply, optionally inspect duplicates (read-only; do not auto-fix):
--   SELECT r.tour_id, r.pricing_config_id,
--          array_agg(r.id ORDER BY r.created_at, r.id) AS rule_ids,
--          COUNT(*) AS active_adult_indexed_count
--     FROM public.tour_pricing_rules r
--    WHERE r.is_active = true AND r.pricing_model = 'adult_indexed'
--    GROUP BY r.tour_id, r.pricing_config_id
--   HAVING COUNT(*) > 1;
-- If rows appear: keep exactly one active matrix per config (set others
-- is_active=false) without deleting levels/history, then re-run this patch.
-- ============================================================================

-- ============================================================================
-- PHASE 1: PRICING, AVAILABILITY & BOOKING ENGINE FOUNDATION
-- ============================================================================
-- Additive, idempotent database foundation for shared modular-monolith engines:
--   1. public.engine_global_defaults        — Global & per-category defaults
--   2. public.service_pricing_configs       — Central pricing config per service
--   3. public.tour_pricing_rules            — Tour-only pricing rules (separated
--                                             from future hotel/transfer/package)
--   4. public.service_availability_configs  — Central availability config
--   5. public.service_availability_rules    — Date-range availability overrides
--   6. public.bookings                      — Central booking records with unique
--                                             permanent booking_reference &
--                                             independent booking/payment status
--   7. public.booking_items                 — Individual booked service items
--   8. public.booking_snapshots             — Append-only immutable price &
--                                             cancellation policy snapshots
--   9. public.booking_status_history        — Append-only immutable audit trail
--                                             for booking/payment transitions
--
-- Security:
--   - RLS enabled on all 9 tables; default deny.
--   - Zero grants to anon; SELECT-only grants to authenticated (no direct
--     INSERT/UPDATE/DELETE grants on client roles).
--   - All mutations flow through audited SECURITY DEFINER RPCs with
--     SET search_path = '' and explicit auth.uid() + RBAC checks.
--   - Preserves existing public.tours and public.tour_variant_groups untouched.
-- ============================================================================

-- --------------------------------------------------------------------------
-- 1. Helper: Category-Aware Engine Management Authorization
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_user_can_manage_engine_service(
  p_service_type text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
    OR (p_service_type = 'tour' AND public.current_user_has_permission('tms.tours.manage'))
    OR (p_service_type = 'package' AND public.current_user_has_permission('tms.packages.manage'))
    OR (p_service_type = 'hotel' AND public.current_user_has_permission('tms.hotels.manage'))
    OR (p_service_type = 'transfer' AND public.current_user_has_permission('tms.transfers.manage'));
$$;

REVOKE ALL ON FUNCTION public.current_user_can_manage_engine_service(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_can_manage_engine_service(text) TO authenticated;

-- --------------------------------------------------------------------------
-- 2. Global & Per-Category Engine Defaults
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.engine_global_defaults (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL
    CONSTRAINT engine_global_defaults_scope_chk
      CHECK (scope IN ('global', 'tour', 'package', 'hotel', 'transfer')),
  base_currency text NOT NULL DEFAULT 'USD'
    CONSTRAINT engine_global_defaults_currency_chk
      CHECK (public.is_valid_iso4217_currency_code(base_currency)),
  default_timezone text NOT NULL DEFAULT 'Asia/Dubai'
    CONSTRAINT engine_global_defaults_tz_chk
      CHECK (pg_catalog.char_length(pg_catalog.btrim(default_timezone)) BETWEEN 2 AND 80),
  default_cancellation_policy_id uuid NULL
    REFERENCES public.cms_cancellation_policies(id) ON DELETE SET NULL,
  default_hold_minutes integer NOT NULL DEFAULT 15
    CONSTRAINT engine_global_defaults_hold_chk
      CHECK (default_hold_minutes BETWEEN 1 AND 10080),
  default_cutoff_hours integer NOT NULL DEFAULT 24
    CONSTRAINT engine_global_defaults_cutoff_chk
      CHECK (default_cutoff_hours BETWEEN 0 AND 8760),
  default_tax_rate_bps integer NOT NULL DEFAULT 0
    CONSTRAINT engine_global_defaults_tax_bps_chk
      CHECK (default_tax_rate_bps BETWEEN 0 AND 10000),
  tax_inclusive boolean NOT NULL DEFAULT true,
  default_confirmation_mode text NOT NULL DEFAULT 'instant'
    CONSTRAINT engine_global_defaults_confirm_mode_chk
      CHECK (default_confirmation_mode IN ('instant', 'on_request')),
  pricing_defaults jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT engine_global_defaults_pricing_json_chk
      CHECK (pg_catalog.jsonb_typeof(pricing_defaults) = 'object'),
  availability_defaults jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT engine_global_defaults_avail_json_chk
      CHECK (pg_catalog.jsonb_typeof(availability_defaults) = 'object'),
  booking_defaults jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT engine_global_defaults_booking_json_chk
      CHECK (pg_catalog.jsonb_typeof(booking_defaults) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT engine_global_defaults_scope_key UNIQUE (scope)
);

DROP TRIGGER IF EXISTS engine_global_defaults_set_updated_at ON public.engine_global_defaults;
CREATE TRIGGER engine_global_defaults_set_updated_at
  BEFORE UPDATE ON public.engine_global_defaults
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.engine_global_defaults FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.engine_global_defaults TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.engine_global_defaults TO service_role;

ALTER TABLE public.engine_global_defaults ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS engine_global_defaults_select_staff ON public.engine_global_defaults;
CREATE POLICY engine_global_defaults_select_staff
  ON public.engine_global_defaults
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
    OR public.current_user_has_permission('tms.tours.manage')
    OR public.current_user_has_permission('tms.packages.manage')
    OR public.current_user_has_permission('tms.hotels.manage')
    OR public.current_user_has_permission('tms.transfers.manage')
    OR public.current_user_has_permission('tms.bookings.read')
    OR public.current_user_has_permission('tms.bookings.manage')
  );

INSERT INTO public.engine_global_defaults (
  scope,
  base_currency,
  default_timezone,
  default_hold_minutes,
  default_cutoff_hours,
  default_tax_rate_bps,
  tax_inclusive,
  default_confirmation_mode
)
VALUES
  ('global', 'USD', 'Asia/Dubai', 15, 24, 0, true, 'instant')
ON CONFLICT (scope) DO NOTHING;

-- --------------------------------------------------------------------------
-- 3. Central Service Pricing Configurations + Separate Tour Pricing Rules
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.service_pricing_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_type text NOT NULL
    CONSTRAINT service_pricing_configs_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  service_id uuid NOT NULL,
  tour_id uuid NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  currency_code text NULL
    CONSTRAINT service_pricing_configs_currency_chk
      CHECK (currency_code IS NULL OR public.is_valid_iso4217_currency_code(currency_code)),
  use_global_defaults boolean NOT NULL DEFAULT true,
  tax_rate_bps integer NULL
    CONSTRAINT service_pricing_configs_tax_bps_chk
      CHECK (tax_rate_bps IS NULL OR tax_rate_bps BETWEEN 0 AND 10000),
  tax_inclusive boolean NULL,
  cancellation_policy_id uuid NULL
    REFERENCES public.cms_cancellation_policies(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1
    CONSTRAINT service_pricing_configs_version_chk
      CHECK (version >= 1),
  override_settings jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT service_pricing_configs_override_json_chk
      CHECK (pg_catalog.jsonb_typeof(override_settings) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT service_pricing_configs_service_key UNIQUE (service_type, service_id),
  CONSTRAINT service_pricing_configs_tour_fk_match_chk CHECK (
    (service_type = 'tour' AND tour_id IS NOT NULL AND tour_id = service_id)
    OR (service_type <> 'tour' AND tour_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS service_pricing_configs_tour_idx
  ON public.service_pricing_configs (tour_id)
  WHERE tour_id IS NOT NULL;

DROP TRIGGER IF EXISTS service_pricing_configs_set_updated_at ON public.service_pricing_configs;
CREATE TRIGGER service_pricing_configs_set_updated_at
  BEFORE UPDATE ON public.service_pricing_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.service_pricing_configs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.service_pricing_configs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_pricing_configs TO service_role;

ALTER TABLE public.service_pricing_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_pricing_configs_select_managers ON public.service_pricing_configs;
CREATE POLICY service_pricing_configs_select_managers
  ON public.service_pricing_configs
  FOR SELECT
  TO authenticated
  USING (public.current_user_can_manage_engine_service(service_type));

-- Tour-only pricing rules (kept separate from future hotel/transfer/package tables)
CREATE TABLE IF NOT EXISTS public.tour_pricing_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pricing_config_id uuid NOT NULL
    REFERENCES public.service_pricing_configs(id) ON DELETE CASCADE,
  tour_id uuid NOT NULL
    REFERENCES public.tours(id) ON DELETE CASCADE,
  rule_name text NOT NULL DEFAULT 'Standard Rate'
    CONSTRAINT tour_pricing_rules_name_chk
      CHECK (pg_catalog.char_length(pg_catalog.btrim(rule_name)) BETWEEN 1 AND 140),
  pricing_model text NOT NULL DEFAULT 'per_person'
    CONSTRAINT tour_pricing_rules_model_chk
      CHECK (pricing_model IN ('per_person', 'per_group', 'tiered_group', 'private_vehicle')),
  valid_from date NULL,
  valid_to date NULL,
  days_of_week smallint[] NULL
    CONSTRAINT tour_pricing_rules_dow_chk
      CHECK (
        days_of_week IS NULL
        OR (
          pg_catalog.array_length(days_of_week, 1) BETWEEN 1 AND 7
          AND days_of_week <@ ARRAY[1,2,3,4,5,6,7]::smallint[]
        )
      ),
  min_pax integer NOT NULL DEFAULT 1
    CONSTRAINT tour_pricing_rules_min_pax_chk CHECK (min_pax >= 1),
  max_pax integer NULL
    CONSTRAINT tour_pricing_rules_max_pax_chk CHECK (max_pax IS NULL OR max_pax >= min_pax),
  adult_price_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT tour_pricing_rules_adult_minor_chk CHECK (adult_price_minor >= 0),
  child_price_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT tour_pricing_rules_child_minor_chk CHECK (child_price_minor >= 0),
  infant_price_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT tour_pricing_rules_infant_minor_chk CHECK (infant_price_minor >= 0),
  group_price_minor bigint NULL
    CONSTRAINT tour_pricing_rules_group_minor_chk
      CHECK (group_price_minor IS NULL OR group_price_minor >= 0),
  net_adult_cost_minor bigint NULL
    CONSTRAINT tour_pricing_rules_net_adult_chk
      CHECK (net_adult_cost_minor IS NULL OR net_adult_cost_minor >= 0),
  net_child_cost_minor bigint NULL
    CONSTRAINT tour_pricing_rules_net_child_chk
      CHECK (net_child_cost_minor IS NULL OR net_child_cost_minor >= 0),
  priority integer NOT NULL DEFAULT 100
    CONSTRAINT tour_pricing_rules_priority_chk CHECK (priority BETWEEN 0 AND 100000),
  is_active boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT tour_pricing_rules_metadata_chk
      CHECK (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT tour_pricing_rules_date_range_chk
    CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);

CREATE INDEX IF NOT EXISTS tour_pricing_rules_config_active_prio_idx
  ON public.tour_pricing_rules (pricing_config_id, is_active, priority ASC);

CREATE INDEX IF NOT EXISTS tour_pricing_rules_tour_dates_idx
  ON public.tour_pricing_rules (tour_id, is_active, valid_from, valid_to);

DROP TRIGGER IF EXISTS tour_pricing_rules_set_updated_at ON public.tour_pricing_rules;
CREATE TRIGGER tour_pricing_rules_set_updated_at
  BEFORE UPDATE ON public.tour_pricing_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.tour_pricing_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tour_pricing_rules TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_pricing_rules TO service_role;

ALTER TABLE public.tour_pricing_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_pricing_rules_select_managers ON public.tour_pricing_rules;
CREATE POLICY tour_pricing_rules_select_managers
  ON public.tour_pricing_rules
  FOR SELECT
  TO authenticated
  USING (public.current_user_can_manage_engine_service('tour'));

-- --------------------------------------------------------------------------
-- 4. Availability Engine Configurations & Date-Range Rules
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.service_availability_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_type text NOT NULL
    CONSTRAINT service_availability_configs_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  service_id uuid NOT NULL,
  tour_id uuid NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  availability_mode text NOT NULL DEFAULT 'daily'
    CONSTRAINT service_availability_configs_mode_chk
      CHECK (availability_mode IN ('daily', 'weekly_schedule', 'specific_dates', 'on_request', 'closed')),
  use_global_defaults boolean NOT NULL DEFAULT true,
  timezone text NULL
    CONSTRAINT service_availability_configs_tz_chk
      CHECK (timezone IS NULL OR pg_catalog.char_length(pg_catalog.btrim(timezone)) BETWEEN 2 AND 80),
  cutoff_hours integer NULL
    CONSTRAINT service_availability_configs_cutoff_chk
      CHECK (cutoff_hours IS NULL OR cutoff_hours BETWEEN 0 AND 8760),
  min_advance_days integer NOT NULL DEFAULT 0
    CONSTRAINT service_availability_configs_min_adv_chk
      CHECK (min_advance_days BETWEEN 0 AND 3650),
  max_advance_days integer NOT NULL DEFAULT 365
    CONSTRAINT service_availability_configs_max_adv_chk
      CHECK (max_advance_days BETWEEN 1 AND 3650 AND max_advance_days >= min_advance_days),
  default_capacity integer NULL
    CONSTRAINT service_availability_configs_capacity_chk
      CHECK (default_capacity IS NULL OR default_capacity >= 0),
  operating_days smallint[] NOT NULL DEFAULT ARRAY[1,2,3,4,5,6,7]::smallint[]
    CONSTRAINT service_availability_configs_op_days_chk
      CHECK (operating_days <@ ARRAY[1,2,3,4,5,6,7]::smallint[]),
  is_active boolean NOT NULL DEFAULT true,
  custom_settings jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT service_availability_configs_custom_json_chk
      CHECK (pg_catalog.jsonb_typeof(custom_settings) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT service_availability_configs_service_key UNIQUE (service_type, service_id),
  CONSTRAINT service_availability_configs_tour_fk_match_chk CHECK (
    (service_type = 'tour' AND tour_id IS NOT NULL AND tour_id = service_id)
    OR (service_type <> 'tour' AND tour_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS service_availability_configs_tour_idx
  ON public.service_availability_configs (tour_id)
  WHERE tour_id IS NOT NULL;

DROP TRIGGER IF EXISTS service_availability_configs_set_updated_at ON public.service_availability_configs;
CREATE TRIGGER service_availability_configs_set_updated_at
  BEFORE UPDATE ON public.service_availability_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.service_availability_configs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.service_availability_configs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_availability_configs TO service_role;

ALTER TABLE public.service_availability_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_availability_configs_select_managers ON public.service_availability_configs;
CREATE POLICY service_availability_configs_select_managers
  ON public.service_availability_configs
  FOR SELECT
  TO authenticated
  USING (public.current_user_can_manage_engine_service(service_type));

CREATE TABLE IF NOT EXISTS public.service_availability_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  availability_config_id uuid NOT NULL
    REFERENCES public.service_availability_configs(id) ON DELETE CASCADE,
  rule_type text NOT NULL
    CONSTRAINT service_availability_rules_type_chk
      CHECK (rule_type IN ('open', 'blackout', 'capacity_override', 'cutoff_override', 'on_request')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  days_of_week smallint[] NULL
    CONSTRAINT service_availability_rules_dow_chk
      CHECK (
        days_of_week IS NULL
        OR (
          pg_catalog.array_length(days_of_week, 1) BETWEEN 1 AND 7
          AND days_of_week <@ ARRAY[1,2,3,4,5,6,7]::smallint[]
        )
      ),
  capacity_override integer NULL
    CONSTRAINT service_availability_rules_cap_chk
      CHECK (capacity_override IS NULL OR capacity_override >= 0),
  cutoff_hours_override integer NULL
    CONSTRAINT service_availability_rules_cutoff_chk
      CHECK (cutoff_hours_override IS NULL OR cutoff_hours_override BETWEEN 0 AND 8760),
  priority integer NOT NULL DEFAULT 100
    CONSTRAINT service_availability_rules_priority_chk
      CHECK (priority BETWEEN 0 AND 100000),
  reason text NOT NULL DEFAULT ''
    CONSTRAINT service_availability_rules_reason_chk
      CHECK (pg_catalog.char_length(reason) <= 300),
  is_active boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT service_availability_rules_metadata_chk
      CHECK (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT service_availability_rules_date_range_chk CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS service_availability_rules_config_dates_idx
  ON public.service_availability_rules (availability_config_id, is_active, start_date, end_date, priority ASC);

DROP TRIGGER IF EXISTS service_availability_rules_set_updated_at ON public.service_availability_rules;
CREATE TRIGGER service_availability_rules_set_updated_at
  BEFORE UPDATE ON public.service_availability_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.service_availability_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.service_availability_rules TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_availability_rules TO service_role;

ALTER TABLE public.service_availability_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_availability_rules_select_managers ON public.service_availability_rules;
CREATE POLICY service_availability_rules_select_managers
  ON public.service_availability_rules
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.service_availability_configs cfg
      WHERE cfg.id = service_availability_rules.availability_config_id
        AND public.current_user_can_manage_engine_service(cfg.service_type)
    )
  );

-- --------------------------------------------------------------------------
-- 5. Central Booking Engine Records, Unique Permanent References,
--    Independent Booking/Payment Statuses, Immutable Snapshots & History
-- --------------------------------------------------------------------------

CREATE SEQUENCE IF NOT EXISTS public.booking_reference_seq
  START WITH 100001
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

REVOKE ALL ON SEQUENCE public.booking_reference_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.booking_reference_seq TO service_role;

CREATE OR REPLACE FUNCTION public.generate_booking_reference()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seq bigint;
  v_year text;
BEGIN
  v_seq := pg_catalog.nextval('public.booking_reference_seq');
  v_year := pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'UTC', 'YYYY');
  RETURN 'NGK-' || v_year || '-' || pg_catalog.lpad(v_seq::text, 6, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_booking_reference() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_booking_reference() TO service_role;

CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_reference text NOT NULL DEFAULT public.generate_booking_reference()
    CONSTRAINT bookings_reference_chk
      CHECK (booking_reference ~ '^NGK-[0-9]{4}-[0-9]{6,}$'),
  channel text NOT NULL DEFAULT 'storefront'
    CONSTRAINT bookings_channel_chk
      CHECK (channel IN ('storefront', 'b2b_portal', 'tms', 'api', 'manual')),
  booking_status text NOT NULL DEFAULT 'draft'
    CONSTRAINT bookings_booking_status_chk
      CHECK (booking_status IN ('draft', 'pending_confirmation', 'confirmed', 'on_request', 'cancelled', 'completed', 'expired', 'no_show')),
  payment_status text NOT NULL DEFAULT 'unpaid'
    CONSTRAINT bookings_payment_status_chk
      CHECK (payment_status IN ('unpaid', 'pending', 'authorized', 'partially_paid', 'paid', 'partially_refunded', 'refunded', 'failed', 'voided')),
  customer_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  agent_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  lead_guest_name text NOT NULL
    CONSTRAINT bookings_lead_name_chk
      CHECK (pg_catalog.char_length(pg_catalog.btrim(lead_guest_name)) BETWEEN 2 AND 160),
  lead_guest_email text NOT NULL
    CONSTRAINT bookings_lead_email_chk
      CHECK (pg_catalog.char_length(pg_catalog.btrim(lead_guest_email)) BETWEEN 3 AND 254),
  lead_guest_phone text NOT NULL DEFAULT ''
    CONSTRAINT bookings_lead_phone_chk
      CHECK (pg_catalog.char_length(lead_guest_phone) <= 40),
  lead_guest_nationality text NULL
    CONSTRAINT bookings_lead_nationality_chk
      CHECK (lead_guest_nationality IS NULL OR pg_catalog.char_length(lead_guest_nationality) <= 80),
  currency_code text NOT NULL DEFAULT 'USD'
    CONSTRAINT bookings_currency_chk
      CHECK (public.is_valid_iso4217_currency_code(currency_code)),
  subtotal_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT bookings_subtotal_chk CHECK (subtotal_minor >= 0),
  discount_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT bookings_discount_chk CHECK (discount_minor >= 0),
  tax_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT bookings_tax_chk CHECK (tax_minor >= 0),
  total_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT bookings_total_chk CHECK (total_minor >= 0),
  amount_paid_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT bookings_amount_paid_chk CHECK (amount_paid_minor >= 0),
  exchange_rate_snapshot jsonb NULL
    CONSTRAINT bookings_fx_snapshot_chk
      CHECK (exchange_rate_snapshot IS NULL OR pg_catalog.jsonb_typeof(exchange_rate_snapshot) = 'object'),
  special_requests text NOT NULL DEFAULT ''
    CONSTRAINT bookings_special_req_chk CHECK (pg_catalog.char_length(special_requests) <= 2000),
  hold_expires_at timestamptz NULL,
  confirmed_at timestamptz NULL,
  cancelled_at timestamptz NULL,
  cancellation_reason text NOT NULL DEFAULT ''
    CONSTRAINT bookings_cancel_reason_chk CHECK (pg_catalog.char_length(cancellation_reason) <= 600),
  idempotency_key text NULL
    CONSTRAINT bookings_idempotency_key_chk
      CHECK (idempotency_key IS NULL OR pg_catalog.char_length(pg_catalog.btrim(idempotency_key)) BETWEEN 8 AND 128),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT bookings_metadata_chk
      CHECK (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT bookings_reference_key UNIQUE (booking_reference)
);

CREATE UNIQUE INDEX IF NOT EXISTS bookings_idempotency_key_uniq
  ON public.bookings (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS bookings_status_created_idx
  ON public.bookings (booking_status, payment_status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS bookings_agent_created_idx
  ON public.bookings (agent_user_id, created_at DESC)
  WHERE agent_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS bookings_customer_created_idx
  ON public.bookings (customer_user_id, created_at DESC)
  WHERE customer_user_id IS NOT NULL;

DROP TRIGGER IF EXISTS bookings_set_updated_at ON public.bookings;
CREATE TRIGGER bookings_set_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.bookings_protect_immutable_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.booking_reference IS DISTINCT FROM OLD.booking_reference THEN
    RAISE EXCEPTION 'booking_reference is permanent and immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'bookings.created_at is immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bookings_protect_immutable_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bookings_protect_immutable_fields_trg ON public.bookings;
CREATE TRIGGER bookings_protect_immutable_fields_trg
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.bookings_protect_immutable_fields();

REVOKE ALL ON public.bookings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bookings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bookings TO service_role;

ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bookings_select_staff ON public.bookings;
CREATE POLICY bookings_select_staff
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('tms.bookings.read')
    OR public.current_user_has_permission('tms.bookings.manage')
    OR public.current_user_has_permission('tms.accounts.read')
    OR public.current_user_has_permission('tms.accounts.manage')
  );

DROP POLICY IF EXISTS bookings_select_owner ON public.bookings;
CREATE POLICY bookings_select_owner
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    agent_user_id = auth.uid()
    OR customer_user_id = auth.uid()
    OR created_by = auth.uid()
  );

-- Booking Items
CREATE TABLE IF NOT EXISTS public.booking_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  service_type text NOT NULL
    CONSTRAINT booking_items_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  service_id uuid NOT NULL,
  tour_id uuid NULL REFERENCES public.tours(id) ON DELETE RESTRICT,
  service_title_snapshot text NOT NULL
    CONSTRAINT booking_items_title_chk
      CHECK (pg_catalog.char_length(pg_catalog.btrim(service_title_snapshot)) BETWEEN 1 AND 240),
  service_slug_snapshot text NOT NULL DEFAULT ''
    CONSTRAINT booking_items_slug_chk CHECK (pg_catalog.char_length(service_slug_snapshot) <= 160),
  service_date date NOT NULL,
  service_end_date date NULL
    CONSTRAINT booking_items_end_date_chk
      CHECK (service_end_date IS NULL OR service_end_date >= service_date),
  adults integer NOT NULL DEFAULT 1
    CONSTRAINT booking_items_adults_chk CHECK (adults >= 0),
  children integer NOT NULL DEFAULT 0
    CONSTRAINT booking_items_children_chk CHECK (children >= 0),
  infants integer NOT NULL DEFAULT 0
    CONSTRAINT booking_items_infants_chk CHECK (infants >= 0),
  quantity integer NOT NULL DEFAULT 1
    CONSTRAINT booking_items_quantity_chk CHECK (quantity >= 1),
  currency_code text NOT NULL DEFAULT 'USD'
    CONSTRAINT booking_items_currency_chk
      CHECK (public.is_valid_iso4217_currency_code(currency_code)),
  unit_price_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT booking_items_unit_price_chk CHECK (unit_price_minor >= 0),
  subtotal_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT booking_items_subtotal_chk CHECK (subtotal_minor >= 0),
  discount_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT booking_items_discount_chk CHECK (discount_minor >= 0),
  tax_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT booking_items_tax_chk CHECK (tax_minor >= 0),
  total_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT booking_items_total_chk CHECK (total_minor >= 0),
  item_status text NOT NULL DEFAULT 'pending'
    CONSTRAINT booking_items_status_chk
      CHECK (item_status IN ('pending', 'confirmed', 'on_request', 'cancelled', 'completed')),
  service_details_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT booking_items_details_json_chk
      CHECK (pg_catalog.jsonb_typeof(service_details_snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT booking_items_tour_fk_match_chk CHECK (
    (service_type = 'tour' AND tour_id IS NOT NULL AND tour_id = service_id)
    OR (service_type <> 'tour' AND tour_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS booking_items_booking_idx
  ON public.booking_items (booking_id);

CREATE INDEX IF NOT EXISTS booking_items_service_date_idx
  ON public.booking_items (service_type, service_id, service_date);

DROP TRIGGER IF EXISTS booking_items_set_updated_at ON public.booking_items;
CREATE TRIGGER booking_items_set_updated_at
  BEFORE UPDATE ON public.booking_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.booking_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.booking_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.booking_items TO service_role;

ALTER TABLE public.booking_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS booking_items_select_visible_booking ON public.booking_items;
CREATE POLICY booking_items_select_visible_booking
  ON public.booking_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_items.booking_id
    )
  );

-- Immutable Booking Price & Policy Snapshots (append-only)
CREATE TABLE IF NOT EXISTS public.booking_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  booking_item_id uuid NULL REFERENCES public.booking_items(id) ON DELETE RESTRICT,
  snapshot_type text NOT NULL
    CONSTRAINT booking_snapshots_type_chk
      CHECK (snapshot_type IN ('pricing', 'cancellation_policy', 'availability', 'terms')),
  schema_version integer NOT NULL DEFAULT 1
    CONSTRAINT booking_snapshots_schema_ver_chk CHECK (schema_version >= 1),
  currency_code text NOT NULL DEFAULT 'USD'
    CONSTRAINT booking_snapshots_currency_chk
      CHECK (public.is_valid_iso4217_currency_code(currency_code)),
  pricing_config_id uuid NULL,
  cancellation_policy_id uuid NULL,
  payload jsonb NOT NULL
    CONSTRAINT booking_snapshots_payload_chk
      CHECK (pg_catalog.jsonb_typeof(payload) = 'object'),
  captured_at timestamptz NOT NULL DEFAULT now(),
  captured_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS booking_snapshots_booking_type_idx
  ON public.booking_snapshots (booking_id, snapshot_type, captured_at DESC);

CREATE OR REPLACE FUNCTION public.booking_snapshots_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'booking_snapshots is append-only and immutable' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.booking_snapshots_block_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS booking_snapshots_no_update_delete ON public.booking_snapshots;
CREATE TRIGGER booking_snapshots_no_update_delete
  BEFORE UPDATE OR DELETE ON public.booking_snapshots
  FOR EACH ROW
  EXECUTE FUNCTION public.booking_snapshots_block_mutation();

DROP TRIGGER IF EXISTS booking_snapshots_no_truncate ON public.booking_snapshots;
CREATE TRIGGER booking_snapshots_no_truncate
  BEFORE TRUNCATE ON public.booking_snapshots
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.booking_snapshots_block_mutation();

REVOKE ALL ON public.booking_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.booking_snapshots TO authenticated;
GRANT SELECT, INSERT ON public.booking_snapshots TO service_role;

ALTER TABLE public.booking_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS booking_snapshots_select_visible_booking ON public.booking_snapshots;
CREATE POLICY booking_snapshots_select_visible_booking
  ON public.booking_snapshots
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_snapshots.booking_id
    )
  );

-- Immutable Booking Status & Payment Audit History (append-only)
CREATE TABLE IF NOT EXISTS public.booking_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  change_type text NOT NULL
    CONSTRAINT booking_status_history_type_chk
      CHECK (change_type IN ('created', 'booking_status', 'payment_status', 'note', 'snapshot_added')),
  previous_booking_status text NULL,
  new_booking_status text NULL,
  previous_payment_status text NULL,
  new_payment_status text NULL,
  reason text NOT NULL DEFAULT ''
    CONSTRAINT booking_status_history_reason_chk CHECK (pg_catalog.char_length(reason) <= 600),
  actor_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email text NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT booking_status_history_metadata_chk
      CHECK (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS booking_status_history_booking_created_idx
  ON public.booking_status_history (booking_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.booking_status_history_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'booking_status_history is append-only and immutable' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.booking_status_history_block_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS booking_status_history_no_update_delete ON public.booking_status_history;
CREATE TRIGGER booking_status_history_no_update_delete
  BEFORE UPDATE OR DELETE ON public.booking_status_history
  FOR EACH ROW
  EXECUTE FUNCTION public.booking_status_history_block_mutation();

DROP TRIGGER IF EXISTS booking_status_history_no_truncate ON public.booking_status_history;
CREATE TRIGGER booking_status_history_no_truncate
  BEFORE TRUNCATE ON public.booking_status_history
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.booking_status_history_block_mutation();

REVOKE ALL ON public.booking_status_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.booking_status_history TO authenticated;
GRANT SELECT, INSERT ON public.booking_status_history TO service_role;

ALTER TABLE public.booking_status_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS booking_status_history_select_visible_booking ON public.booking_status_history;
CREATE POLICY booking_status_history_select_visible_booking
  ON public.booking_status_history
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_status_history.booking_id
    )
  );

-- --------------------------------------------------------------------------
-- 6. Audited SECURITY DEFINER RPCs
-- --------------------------------------------------------------------------

-- Drop superseded Phase 1 overloads (if any) to prevent PostgREST overload ambiguity
DROP FUNCTION IF EXISTS public.admin_upsert_engine_global_defaults(
  text, text, text, uuid, integer, integer, integer, boolean, text, jsonb, jsonb, jsonb
);
DROP FUNCTION IF EXISTS public.admin_upsert_service_pricing_config(
  text, uuid, text, boolean, integer, boolean, uuid, boolean, jsonb
);

-- 6c. Upsert & Delete Tour Pricing Rule
CREATE OR REPLACE FUNCTION public.admin_upsert_tour_pricing_rule(
  p_pricing_config_id uuid,
  p_tour_id uuid,
  p_rule_name text,
  p_pricing_model text,
  p_adult_price_minor bigint,
  p_child_price_minor bigint DEFAULT 0,
  p_infant_price_minor bigint DEFAULT 0,
  p_group_price_minor bigint DEFAULT NULL,
  p_net_adult_cost_minor bigint DEFAULT NULL,
  p_net_child_cost_minor bigint DEFAULT NULL,
  p_valid_from date DEFAULT NULL,
  p_valid_to date DEFAULT NULL,
  p_days_of_week smallint[] DEFAULT NULL,
  p_min_pax integer DEFAULT 1,
  p_max_pax integer DEFAULT NULL,
  p_priority integer DEFAULT 100,
  p_is_active boolean DEFAULT true,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_rule_id uuid DEFAULT NULL
)
RETURNS public.tour_pricing_rules
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_row public.tour_pricing_rules;
BEGIN
  IF v_actor_id IS NULL OR NOT public.current_user_can_manage_engine_service('tour') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.service_pricing_configs cfg
    WHERE cfg.id = p_pricing_config_id
      AND cfg.service_type = 'tour'
      AND cfg.tour_id = p_tour_id
  ) THEN
    RAISE EXCEPTION 'pricing config does not match tour' USING ERRCODE = '23503';
  END IF;

  -- NGK allows only one active adult_indexed matrix per pricing_config_id.
  IF COALESCE(p_is_active, true) = true
     AND p_pricing_model = 'adult_indexed'
     AND EXISTS (
       SELECT 1
         FROM public.tour_pricing_rules r
        WHERE r.pricing_config_id = p_pricing_config_id
          AND r.is_active = true
          AND r.pricing_model = 'adult_indexed'
          AND (p_rule_id IS NULL OR r.id <> p_rule_id)
     ) THEN
    RAISE EXCEPTION 'duplicate_active_adult_indexed_matrix'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_rule_id IS NOT NULL THEN
    UPDATE public.tour_pricing_rules
    SET
      rule_name = pg_catalog.btrim(p_rule_name),
      pricing_model = p_pricing_model,
      valid_from = p_valid_from,
      valid_to = p_valid_to,
      days_of_week = p_days_of_week,
      min_pax = COALESCE(p_min_pax, 1),
      max_pax = p_max_pax,
      adult_price_minor = p_adult_price_minor,
      child_price_minor = COALESCE(p_child_price_minor, 0),
      infant_price_minor = COALESCE(p_infant_price_minor, 0),
      group_price_minor = p_group_price_minor,
      net_adult_cost_minor = p_net_adult_cost_minor,
      net_child_cost_minor = p_net_child_cost_minor,
      priority = COALESCE(p_priority, 100),
      is_active = COALESCE(p_is_active, true),
      metadata = COALESCE(p_metadata, '{}'::jsonb),
      updated_by = v_actor_id
    WHERE id = p_rule_id
      AND pricing_config_id = p_pricing_config_id
      AND tour_id = p_tour_id
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'tour pricing rule not found' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    INSERT INTO public.tour_pricing_rules (
      pricing_config_id,
      tour_id,
      rule_name,
      pricing_model,
      valid_from,
      valid_to,
      days_of_week,
      min_pax,
      max_pax,
      adult_price_minor,
      child_price_minor,
      infant_price_minor,
      group_price_minor,
      net_adult_cost_minor,
      net_child_cost_minor,
      priority,
      is_active,
      metadata,
      created_by,
      updated_by
    )
    VALUES (
      p_pricing_config_id,
      p_tour_id,
      pg_catalog.btrim(p_rule_name),
      p_pricing_model,
      p_valid_from,
      p_valid_to,
      p_days_of_week,
      COALESCE(p_min_pax, 1),
      p_max_pax,
      p_adult_price_minor,
      COALESCE(p_child_price_minor, 0),
      COALESCE(p_infant_price_minor, 0),
      p_group_price_minor,
      p_net_adult_cost_minor,
      p_net_child_cost_minor,
      COALESCE(p_priority, 100),
      COALESCE(p_is_active, true),
      COALESCE(p_metadata, '{}'::jsonb),
      v_actor_id,
      v_actor_id
    )
    RETURNING * INTO v_row;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.tour_pricing_rule.upsert',
    'tour_pricing_rules',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'tour_id', v_row.tour_id,
      'pricing_config_id', v_row.pricing_config_id,
      'pricing_model', v_row.pricing_model
    )
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_tour_pricing_rule(
  uuid, uuid, text, text, bigint, bigint, bigint, bigint, bigint, bigint,
  date, date, smallint[], integer, integer, integer, boolean, jsonb, uuid
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_tour_pricing_rule(
  uuid, uuid, text, text, bigint, bigint, bigint, bigint, bigint, bigint,
  date, date, smallint[], integer, integer, integer, boolean, jsonb, uuid
) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_tour_pricing_rule(
  p_rule_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tour_id uuid;
BEGIN
  IF v_actor_id IS NULL OR NOT public.current_user_can_manage_engine_service('tour') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.tour_pricing_rules
  WHERE id = p_rule_id
  RETURNING tour_id INTO v_tour_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.tour_pricing_rule.delete',
    'tour_pricing_rules',
    p_rule_id::text,
    pg_catalog.jsonb_build_object('tour_id', v_tour_id)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_tour_pricing_rule(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_tour_pricing_rule(uuid) TO authenticated;

-- 6d. Upsert Availability Config & Rules
CREATE OR REPLACE FUNCTION public.admin_upsert_service_availability_config(
  p_service_type text,
  p_service_id uuid,
  p_availability_mode text DEFAULT 'daily',
  p_use_global_defaults boolean DEFAULT true,
  p_timezone text DEFAULT NULL,
  p_cutoff_hours integer DEFAULT NULL,
  p_min_advance_days integer DEFAULT 0,
  p_max_advance_days integer DEFAULT 365,
  p_default_capacity integer DEFAULT NULL,
  p_operating_days smallint[] DEFAULT ARRAY[1,2,3,4,5,6,7]::smallint[],
  p_is_active boolean DEFAULT true,
  p_custom_settings jsonb DEFAULT '{}'::jsonb
)
RETURNS public.service_availability_configs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tour_id uuid := NULL;
  v_before jsonb;
  v_row public.service_availability_configs;
BEGIN
  IF v_actor_id IS NULL OR NOT public.current_user_can_manage_engine_service(p_service_type) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_service_type = 'tour' THEN
    IF NOT EXISTS (SELECT 1 FROM public.tours t WHERE t.id = p_service_id) THEN
      RAISE EXCEPTION 'tour not found' USING ERRCODE = '23503';
    END IF;
    v_tour_id := p_service_id;
  END IF;

  SELECT pg_catalog.to_jsonb(c)
  INTO v_before
  FROM public.service_availability_configs c
  WHERE c.service_type = p_service_type
    AND c.service_id = p_service_id;

  INSERT INTO public.service_availability_configs (
    service_type,
    service_id,
    tour_id,
    availability_mode,
    use_global_defaults,
    timezone,
    cutoff_hours,
    min_advance_days,
    max_advance_days,
    default_capacity,
    operating_days,
    is_active,
    custom_settings,
    created_by,
    updated_by
  )
  VALUES (
    p_service_type,
    p_service_id,
    v_tour_id,
    COALESCE(p_availability_mode, 'daily'),
    COALESCE(p_use_global_defaults, true),
    CASE WHEN p_timezone IS NULL THEN NULL ELSE pg_catalog.btrim(p_timezone) END,
    p_cutoff_hours,
    COALESCE(p_min_advance_days, 0),
    COALESCE(p_max_advance_days, 365),
    p_default_capacity,
    COALESCE(p_operating_days, ARRAY[1,2,3,4,5,6,7]::smallint[]),
    COALESCE(p_is_active, true),
    COALESCE(p_custom_settings, '{}'::jsonb),
    v_actor_id,
    v_actor_id
  )
  ON CONFLICT (service_type, service_id) DO UPDATE SET
    availability_mode = EXCLUDED.availability_mode,
    use_global_defaults = EXCLUDED.use_global_defaults,
    timezone = EXCLUDED.timezone,
    cutoff_hours = EXCLUDED.cutoff_hours,
    min_advance_days = EXCLUDED.min_advance_days,
    max_advance_days = EXCLUDED.max_advance_days,
    default_capacity = EXCLUDED.default_capacity,
    operating_days = EXCLUDED.operating_days,
    is_active = EXCLUDED.is_active,
    custom_settings = EXCLUDED.custom_settings,
    updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.availability_config.upsert',
    'service_availability_configs',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'service_type', v_row.service_type,
      'service_id', v_row.service_id,
      'availability_mode', v_row.availability_mode,
      'before', v_before,
      'after', pg_catalog.to_jsonb(v_row)
    )
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_service_availability_config(
  text, uuid, text, boolean, text, integer, integer, integer, integer, smallint[], boolean, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_service_availability_config(
  text, uuid, text, boolean, text, integer, integer, integer, integer, smallint[], boolean, jsonb
) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_service_availability_rule(
  p_availability_config_id uuid,
  p_rule_type text,
  p_start_date date,
  p_end_date date,
  p_days_of_week smallint[] DEFAULT NULL,
  p_capacity_override integer DEFAULT NULL,
  p_cutoff_hours_override integer DEFAULT NULL,
  p_priority integer DEFAULT 100,
  p_reason text DEFAULT '',
  p_is_active boolean DEFAULT true,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_rule_id uuid DEFAULT NULL
)
RETURNS public.service_availability_rules
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_service_type text;
  v_row public.service_availability_rules;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT cfg.service_type
  INTO v_service_type
  FROM public.service_availability_configs cfg
  WHERE cfg.id = p_availability_config_id;

  IF v_service_type IS NULL THEN
    RAISE EXCEPTION 'availability config not found' USING ERRCODE = '23503';
  END IF;

  IF NOT public.current_user_can_manage_engine_service(v_service_type) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_rule_id IS NOT NULL THEN
    UPDATE public.service_availability_rules
    SET
      rule_type = p_rule_type,
      start_date = p_start_date,
      end_date = p_end_date,
      days_of_week = p_days_of_week,
      capacity_override = p_capacity_override,
      cutoff_hours_override = p_cutoff_hours_override,
      priority = COALESCE(p_priority, 100),
      reason = COALESCE(p_reason, ''),
      is_active = COALESCE(p_is_active, true),
      metadata = COALESCE(p_metadata, '{}'::jsonb),
      updated_by = v_actor_id
    WHERE id = p_rule_id
      AND availability_config_id = p_availability_config_id
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'availability rule not found' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    INSERT INTO public.service_availability_rules (
      availability_config_id,
      rule_type,
      start_date,
      end_date,
      days_of_week,
      capacity_override,
      cutoff_hours_override,
      priority,
      reason,
      is_active,
      metadata,
      created_by,
      updated_by
    )
    VALUES (
      p_availability_config_id,
      p_rule_type,
      p_start_date,
      p_end_date,
      p_days_of_week,
      p_capacity_override,
      p_cutoff_hours_override,
      COALESCE(p_priority, 100),
      COALESCE(p_reason, ''),
      COALESCE(p_is_active, true),
      COALESCE(p_metadata, '{}'::jsonb),
      v_actor_id,
      v_actor_id
    )
    RETURNING * INTO v_row;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.availability_rule.upsert',
    'service_availability_rules',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'availability_config_id', v_row.availability_config_id,
      'rule_type', v_row.rule_type
    )
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_service_availability_rule(
  uuid, text, date, date, smallint[], integer, integer, integer, text, boolean, jsonb, uuid
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_service_availability_rule(
  uuid, text, date, date, smallint[], integer, integer, integer, text, boolean, jsonb, uuid
) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_service_availability_rule(
  p_rule_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_service_type text;
  v_cfg_id uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT cfg.service_type, r.availability_config_id
  INTO v_service_type, v_cfg_id
  FROM public.service_availability_rules r
  INNER JOIN public.service_availability_configs cfg ON cfg.id = r.availability_config_id
  WHERE r.id = p_rule_id;

  IF v_service_type IS NULL THEN
    RETURN false;
  END IF;

  IF NOT public.current_user_can_manage_engine_service(v_service_type) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.service_availability_rules
  WHERE id = p_rule_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.availability_rule.delete',
    'service_availability_rules',
    p_rule_id::text,
    pg_catalog.jsonb_build_object('availability_config_id', v_cfg_id)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_service_availability_rule(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_service_availability_rule(uuid) TO authenticated;

-- 6f. Independent Booking Status Update RPC (never alters payment_status)
CREATE OR REPLACE FUNCTION public.admin_update_booking_status(
  p_booking_id uuid,
  p_new_booking_status text,
  p_reason text DEFAULT ''
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bookings;
  v_updated public.bookings;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('tms.bookings.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'booking not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.booking_status = p_new_booking_status THEN
    RETURN v_existing;
  END IF;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  UPDATE public.bookings
  SET
    booking_status = p_new_booking_status,
    confirmed_at = CASE
      WHEN p_new_booking_status = 'confirmed' AND confirmed_at IS NULL THEN pg_catalog.now()
      ELSE confirmed_at
    END,
    cancelled_at = CASE
      WHEN p_new_booking_status = 'cancelled' AND cancelled_at IS NULL THEN pg_catalog.now()
      ELSE cancelled_at
    END,
    cancellation_reason = CASE
      WHEN p_new_booking_status = 'cancelled' THEN COALESCE(NULLIF(pg_catalog.btrim(p_reason), ''), cancellation_reason)
      ELSE cancellation_reason
    END,
    updated_by = v_actor_id
  WHERE id = p_booking_id
  RETURNING * INTO v_updated;

  INSERT INTO public.booking_status_history (
    booking_id,
    change_type,
    previous_booking_status,
    new_booking_status,
    reason,
    actor_user_id,
    actor_email
  )
  VALUES (
    v_updated.id,
    'booking_status',
    v_existing.booking_status,
    v_updated.booking_status,
    COALESCE(p_reason, ''),
    v_actor_id,
    v_actor_email
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.booking.status_update',
    'bookings',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'booking_reference', v_updated.booking_reference,
      'previous_booking_status', v_existing.booking_status,
      'new_booking_status', v_updated.booking_status
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_booking_status(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_booking_status(uuid, text, text) TO authenticated;

-- 6g. Independent Payment Status Update RPC (never alters booking_status)
CREATE OR REPLACE FUNCTION public.admin_update_booking_payment_status(
  p_booking_id uuid,
  p_new_payment_status text,
  p_amount_paid_minor bigint DEFAULT NULL,
  p_reason text DEFAULT ''
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bookings;
  v_updated public.bookings;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('tms.bookings.manage')
    OR public.current_user_has_permission('tms.accounts.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'booking not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.payment_status = p_new_payment_status
     AND (p_amount_paid_minor IS NULL OR p_amount_paid_minor = v_existing.amount_paid_minor)
  THEN
    RETURN v_existing;
  END IF;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  UPDATE public.bookings
  SET
    payment_status = p_new_payment_status,
    amount_paid_minor = COALESCE(p_amount_paid_minor, amount_paid_minor),
    updated_by = v_actor_id
  WHERE id = p_booking_id
  RETURNING * INTO v_updated;

  INSERT INTO public.booking_status_history (
    booking_id,
    change_type,
    previous_payment_status,
    new_payment_status,
    reason,
    actor_user_id,
    actor_email,
    metadata
  )
  VALUES (
    v_updated.id,
    'payment_status',
    v_existing.payment_status,
    v_updated.payment_status,
    COALESCE(p_reason, ''),
    v_actor_id,
    v_actor_email,
    pg_catalog.jsonb_build_object(
      'previous_amount_paid_minor', v_existing.amount_paid_minor,
      'new_amount_paid_minor', v_updated.amount_paid_minor
    )
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.booking.payment_status_update',
    'bookings',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'booking_reference', v_updated.booking_reference,
      'previous_payment_status', v_existing.payment_status,
      'new_payment_status', v_updated.payment_status
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_booking_payment_status(uuid, text, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_booking_payment_status(uuid, text, bigint, text) TO authenticated;

-- ============================================================================
-- PHASE 1 CORRECTIONS & PHASE 2 SETTINGS AUDIT:
--   TOUR PASSENGER PRICING (ADULT-INDEXED 1..45+), CANCELLATION WINDOWS &
--   BEFORE/AFTER SETTINGS AUDIT SNAPSHOTS
-- ============================================================================

-- --------------------------------------------------------------------------
-- 1. Additive Columns on engine_global_defaults & service_pricing_configs
-- --------------------------------------------------------------------------

ALTER TABLE public.engine_global_defaults
  ADD COLUMN IF NOT EXISTS default_tour_pricing_levels integer NOT NULL DEFAULT 45,
  ADD COLUMN IF NOT EXISTS default_is_refundable boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'engine_global_defaults_tour_levels_chk'
  ) THEN
    ALTER TABLE public.engine_global_defaults
      ADD CONSTRAINT engine_global_defaults_tour_levels_chk
        CHECK (default_tour_pricing_levels BETWEEN 1 AND 500);
  END IF;
END;
$$;

ALTER TABLE public.service_pricing_configs
  ADD COLUMN IF NOT EXISTS tour_pricing_level_count integer NULL,
  ADD COLUMN IF NOT EXISTS is_refundable boolean NULL,
  ADD COLUMN IF NOT EXISTS use_global_cancellation_policy boolean NOT NULL DEFAULT true;

-- Backfill any pre-existing tour pricing configs before enforcing mandatory refundable selection
UPDATE public.service_pricing_configs spc
SET is_refundable = COALESCE(
  (SELECT cp.is_refundable FROM public.cms_cancellation_policies cp WHERE cp.id = spc.cancellation_policy_id),
  false
)
WHERE spc.service_type = 'tour'
  AND spc.is_refundable IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'service_pricing_configs_tour_levels_chk'
  ) THEN
    ALTER TABLE public.service_pricing_configs
      ADD CONSTRAINT service_pricing_configs_tour_levels_chk
        CHECK (tour_pricing_level_count IS NULL OR tour_pricing_level_count BETWEEN 1 AND 500);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'service_pricing_configs_tour_refundable_required_chk'
  ) THEN
    ALTER TABLE public.service_pricing_configs
      ADD CONSTRAINT service_pricing_configs_tour_refundable_required_chk
        CHECK (service_type <> 'tour' OR is_refundable IS NOT NULL);
  END IF;
END;
$$;

-- Allow 'adult_indexed' pricing model on public.tour_pricing_rules
ALTER TABLE public.tour_pricing_rules
  DROP CONSTRAINT IF EXISTS tour_pricing_rules_model_chk;

ALTER TABLE public.tour_pricing_rules
  ADD CONSTRAINT tour_pricing_rules_model_chk
    CHECK (pricing_model IN ('adult_indexed', 'per_person', 'per_group', 'tiered_group', 'private_vehicle'));

ALTER TABLE public.tour_pricing_rules
  ALTER COLUMN pricing_model SET DEFAULT 'adult_indexed';

-- One active adult_indexed matrix per tour pricing configuration (NGK business rule).
-- Fail closed when duplicates already exist; never auto-deactivate or delete rows.
DO $$
DECLARE
  v_dup_count integer;
  v_sample text;
BEGIN
  SELECT COUNT(*)::integer
    INTO v_dup_count
    FROM (
      SELECT r.pricing_config_id
        FROM public.tour_pricing_rules r
       WHERE r.is_active = true
         AND r.pricing_model = 'adult_indexed'
       GROUP BY r.pricing_config_id
      HAVING COUNT(*) > 1
    ) d;

  IF v_dup_count > 0 THEN
    SELECT pg_catalog.string_agg(
             pg_catalog.format(
               'tour=%s config=%s rules=[%s]',
               x.tour_id::text,
               x.pricing_config_id::text,
               x.rule_ids
             ),
             '; '
           )
      INTO v_sample
      FROM (
        SELECT
          r.tour_id,
          r.pricing_config_id,
          pg_catalog.string_agg(r.id::text, ',' ORDER BY r.created_at ASC, r.id ASC) AS rule_ids
          FROM public.tour_pricing_rules r
         WHERE r.is_active = true
           AND r.pricing_model = 'adult_indexed'
           AND r.pricing_config_id IN (
             SELECT r2.pricing_config_id
               FROM public.tour_pricing_rules r2
              WHERE r2.is_active = true
                AND r2.pricing_model = 'adult_indexed'
              GROUP BY r2.pricing_config_id
             HAVING COUNT(*) > 1
           )
         GROUP BY r.tour_id, r.pricing_config_id
         ORDER BY r.tour_id, r.pricing_config_id
         LIMIT 20
      ) x;

    RAISE EXCEPTION
      'Cannot create tour_pricing_rules_one_active_adult_indexed_uidx: % pricing_config_id value(s) have multiple active adult_indexed rules. Resolve manually (keep one active; set others is_active=false). Affected (sample): %',
      v_dup_count,
      COALESCE(v_sample, '(none)')
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS tour_pricing_rules_one_active_adult_indexed_uidx
  ON public.tour_pricing_rules (pricing_config_id)
  WHERE is_active = true AND pricing_model = 'adult_indexed';

-- --------------------------------------------------------------------------
-- 2. Individually Entered Tour Passenger Pricing Levels (Adult 1..N, Child 1..N)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tour_pricing_levels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pricing_rule_id uuid NOT NULL
    REFERENCES public.tour_pricing_rules(id) ON DELETE CASCADE,
  tour_id uuid NOT NULL
    REFERENCES public.tours(id) ON DELETE CASCADE,
  pax_index integer NOT NULL
    CONSTRAINT tour_pricing_levels_pax_index_chk
      CHECK (pax_index BETWEEN 1 AND 500),
  adult_price_minor bigint NOT NULL
    CONSTRAINT tour_pricing_levels_adult_minor_chk
      CHECK (adult_price_minor >= 0),
  child_price_minor bigint NOT NULL
    CONSTRAINT tour_pricing_levels_child_minor_chk
      CHECK (child_price_minor >= 0),
  infant_price_minor bigint NOT NULL DEFAULT 0
    CONSTRAINT tour_pricing_levels_infant_minor_chk
      CHECK (infant_price_minor >= 0),
  net_adult_cost_minor bigint NULL
    CONSTRAINT tour_pricing_levels_net_adult_chk
      CHECK (net_adult_cost_minor IS NULL OR net_adult_cost_minor >= 0),
  net_child_cost_minor bigint NULL
    CONSTRAINT tour_pricing_levels_net_child_chk
      CHECK (net_child_cost_minor IS NULL OR net_child_cost_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT tour_pricing_levels_rule_pax_key UNIQUE (pricing_rule_id, pax_index)
);

CREATE INDEX IF NOT EXISTS tour_pricing_levels_tour_rule_idx
  ON public.tour_pricing_levels (tour_id, pricing_rule_id, pax_index ASC);

DROP TRIGGER IF EXISTS tour_pricing_levels_set_updated_at ON public.tour_pricing_levels;
CREATE TRIGGER tour_pricing_levels_set_updated_at
  BEFORE UPDATE ON public.tour_pricing_levels
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.tour_pricing_levels FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tour_pricing_levels TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_pricing_levels TO service_role;

ALTER TABLE public.tour_pricing_levels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_pricing_levels_select_managers ON public.tour_pricing_levels;
CREATE POLICY tour_pricing_levels_select_managers
  ON public.tour_pricing_levels
  FOR SELECT
  TO authenticated
  USING (public.current_user_can_manage_engine_service('tour'));

-- --------------------------------------------------------------------------
-- 3. Multiple Time-Based Cancellation Policy Windows (Global + Service Overrides)
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cancellation_policy_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_type text NOT NULL
    CONSTRAINT cancellation_policy_windows_owner_chk
      CHECK (owner_type IN ('global_default', 'service_override')),
  default_scope text NULL
    REFERENCES public.engine_global_defaults(scope) ON DELETE CASCADE,
  pricing_config_id uuid NULL
    REFERENCES public.service_pricing_configs(id) ON DELETE CASCADE,
  hours_before_start integer NOT NULL
    CONSTRAINT cancellation_policy_windows_hours_chk
      CHECK (hours_before_start BETWEEN 0 AND 8760),
  charge_type text NOT NULL
    CONSTRAINT cancellation_policy_windows_charge_type_chk
      CHECK (charge_type IN ('percentage', 'fixed_amount')),
  charge_percentage_bps integer NULL
    CONSTRAINT cancellation_policy_windows_pct_bps_chk
      CHECK (charge_percentage_bps IS NULL OR charge_percentage_bps BETWEEN 0 AND 10000),
  charge_fixed_minor bigint NULL
    CONSTRAINT cancellation_policy_windows_fixed_minor_chk
      CHECK (charge_fixed_minor IS NULL OR charge_fixed_minor >= 0),
  currency_code text NULL
    CONSTRAINT cancellation_policy_windows_currency_chk
      CHECK (currency_code IS NULL OR public.is_valid_iso4217_currency_code(currency_code)),
  description text NOT NULL DEFAULT ''
    CONSTRAINT cancellation_policy_windows_desc_chk
      CHECK (pg_catalog.char_length(description) <= 300),
  sort_order integer NOT NULL DEFAULT 100
    CONSTRAINT cancellation_policy_windows_sort_chk
      CHECK (sort_order BETWEEN 0 AND 100000),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT cancellation_policy_windows_owner_fk_chk CHECK (
    (owner_type = 'global_default' AND default_scope IS NOT NULL AND pricing_config_id IS NULL)
    OR (owner_type = 'service_override' AND pricing_config_id IS NOT NULL AND default_scope IS NULL)
  ),
  CONSTRAINT cancellation_policy_windows_charge_match_chk CHECK (
    (charge_type = 'percentage' AND charge_percentage_bps IS NOT NULL AND charge_fixed_minor IS NULL)
    OR (charge_type = 'fixed_amount' AND charge_fixed_minor IS NOT NULL AND charge_percentage_bps IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS cancellation_policy_windows_global_idx
  ON public.cancellation_policy_windows (default_scope, hours_before_start ASC)
  WHERE owner_type = 'global_default' AND is_active = true;

CREATE INDEX IF NOT EXISTS cancellation_policy_windows_service_idx
  ON public.cancellation_policy_windows (pricing_config_id, hours_before_start ASC)
  WHERE owner_type = 'service_override' AND is_active = true;

DROP TRIGGER IF EXISTS cancellation_policy_windows_set_updated_at ON public.cancellation_policy_windows;
CREATE TRIGGER cancellation_policy_windows_set_updated_at
  BEFORE UPDATE ON public.cancellation_policy_windows
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.cancellation_policy_windows FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cancellation_policy_windows TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cancellation_policy_windows TO service_role;

ALTER TABLE public.cancellation_policy_windows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cancellation_policy_windows_select_managers ON public.cancellation_policy_windows;
CREATE POLICY cancellation_policy_windows_select_managers
  ON public.cancellation_policy_windows
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR (
      owner_type = 'global_default'
      AND (
        (public.current_user_has_cms_access() AND public.current_user_has_permission('cms.content.manage'))
        OR public.current_user_has_permission('tms.tours.manage')
        OR public.current_user_has_permission('tms.bookings.read')
        OR public.current_user_has_permission('tms.bookings.manage')
      )
    )
    OR (
      owner_type = 'service_override'
      AND EXISTS (
        SELECT 1
        FROM public.service_pricing_configs spc
        WHERE spc.id = cancellation_policy_windows.pricing_config_id
          AND public.current_user_can_manage_engine_service(spc.service_type)
      )
    )
  );

-- --------------------------------------------------------------------------
-- 4. Booking Items: Scheduled Start Timestamp + Tour Minimum 1 Adult Rule
-- --------------------------------------------------------------------------

ALTER TABLE public.booking_items
  ADD COLUMN IF NOT EXISTS service_start_at timestamptz NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'booking_items_tour_requires_adult_chk'
  ) THEN
    ALTER TABLE public.booking_items
      ADD CONSTRAINT booking_items_tour_requires_adult_chk
        CHECK (service_type <> 'tour' OR adults >= 1);
  END IF;
END;
$$;

-- --------------------------------------------------------------------------
-- 5. Updated & New Audited SECURITY DEFINER RPCs
-- --------------------------------------------------------------------------

-- 6a. Upsert Global / Category Engine Defaults (with before/after audit snapshots)
CREATE OR REPLACE FUNCTION public.admin_upsert_engine_global_defaults(
  p_scope text,
  p_base_currency text,
  p_default_timezone text,
  p_default_cancellation_policy_id uuid DEFAULT NULL,
  p_default_hold_minutes integer DEFAULT 15,
  p_default_cutoff_hours integer DEFAULT 24,
  p_default_tax_rate_bps integer DEFAULT 0,
  p_tax_inclusive boolean DEFAULT true,
  p_default_confirmation_mode text DEFAULT 'instant',
  p_pricing_defaults jsonb DEFAULT '{}'::jsonb,
  p_availability_defaults jsonb DEFAULT '{}'::jsonb,
  p_booking_defaults jsonb DEFAULT '{}'::jsonb,
  p_default_tour_pricing_levels integer DEFAULT 45,
  p_default_is_refundable boolean DEFAULT true
)
RETURNS public.engine_global_defaults
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_before jsonb;
  v_row public.engine_global_defaults;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
    OR public.current_user_has_permission('tms.tours.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT pg_catalog.to_jsonb(d)
  INTO v_before
  FROM public.engine_global_defaults d
  WHERE d.scope = p_scope;

  INSERT INTO public.engine_global_defaults (
    scope,
    base_currency,
    default_timezone,
    default_cancellation_policy_id,
    default_hold_minutes,
    default_cutoff_hours,
    default_tax_rate_bps,
    tax_inclusive,
    default_confirmation_mode,
    pricing_defaults,
    availability_defaults,
    booking_defaults,
    default_tour_pricing_levels,
    default_is_refundable,
    created_by,
    updated_by
  )
  VALUES (
    p_scope,
    pg_catalog.upper(pg_catalog.btrim(p_base_currency)),
    pg_catalog.btrim(p_default_timezone),
    p_default_cancellation_policy_id,
    p_default_hold_minutes,
    p_default_cutoff_hours,
    p_default_tax_rate_bps,
    p_tax_inclusive,
    p_default_confirmation_mode,
    COALESCE(p_pricing_defaults, '{}'::jsonb),
    COALESCE(p_availability_defaults, '{}'::jsonb),
    COALESCE(p_booking_defaults, '{}'::jsonb),
    COALESCE(p_default_tour_pricing_levels, 45),
    COALESCE(p_default_is_refundable, true),
    v_actor_id,
    v_actor_id
  )
  ON CONFLICT (scope) DO UPDATE SET
    base_currency = EXCLUDED.base_currency,
    default_timezone = EXCLUDED.default_timezone,
    default_cancellation_policy_id = EXCLUDED.default_cancellation_policy_id,
    default_hold_minutes = EXCLUDED.default_hold_minutes,
    default_cutoff_hours = EXCLUDED.default_cutoff_hours,
    default_tax_rate_bps = EXCLUDED.default_tax_rate_bps,
    tax_inclusive = EXCLUDED.tax_inclusive,
    default_confirmation_mode = EXCLUDED.default_confirmation_mode,
    pricing_defaults = EXCLUDED.pricing_defaults,
    availability_defaults = EXCLUDED.availability_defaults,
    booking_defaults = EXCLUDED.booking_defaults,
    default_tour_pricing_levels = EXCLUDED.default_tour_pricing_levels,
    default_is_refundable = EXCLUDED.default_is_refundable,
    updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.defaults.upsert',
    'engine_global_defaults',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'scope', v_row.scope,
      'before', v_before,
      'after', pg_catalog.to_jsonb(v_row)
    )
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_engine_global_defaults(
  text, text, text, uuid, integer, integer, integer, boolean, text, jsonb, jsonb, jsonb, integer, boolean
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_engine_global_defaults(
  text, text, text, uuid, integer, integer, integer, boolean, text, jsonb, jsonb, jsonb, integer, boolean
) TO authenticated;

-- 5b. Update admin_upsert_service_pricing_config with mandatory tour refundable selection & level count
CREATE OR REPLACE FUNCTION public.admin_upsert_service_pricing_config(
  p_service_type text,
  p_service_id uuid,
  p_currency_code text DEFAULT NULL,
  p_use_global_defaults boolean DEFAULT true,
  p_tax_rate_bps integer DEFAULT NULL,
  p_tax_inclusive boolean DEFAULT NULL,
  p_cancellation_policy_id uuid DEFAULT NULL,
  p_is_active boolean DEFAULT true,
  p_override_settings jsonb DEFAULT '{}'::jsonb,
  p_tour_pricing_level_count integer DEFAULT NULL,
  p_is_refundable boolean DEFAULT NULL,
  p_use_global_cancellation_policy boolean DEFAULT true
)
RETURNS public.service_pricing_configs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tour_id uuid := NULL;
  v_before jsonb;
  v_row public.service_pricing_configs;
BEGIN
  IF v_actor_id IS NULL OR NOT public.current_user_can_manage_engine_service(p_service_type) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_service_type = 'tour' THEN
    IF NOT EXISTS (SELECT 1 FROM public.tours t WHERE t.id = p_service_id) THEN
      RAISE EXCEPTION 'tour not found' USING ERRCODE = '23503';
    END IF;
    IF p_is_refundable IS NULL THEN
      RAISE EXCEPTION 'refundable/non-refundable selection is mandatory for tours' USING ERRCODE = '22023';
    END IF;
    v_tour_id := p_service_id;
  END IF;

  SELECT pg_catalog.to_jsonb(c)
  INTO v_before
  FROM public.service_pricing_configs c
  WHERE c.service_type = p_service_type
    AND c.service_id = p_service_id;

  INSERT INTO public.service_pricing_configs (
    service_type,
    service_id,
    tour_id,
    currency_code,
    use_global_defaults,
    tax_rate_bps,
    tax_inclusive,
    cancellation_policy_id,
    is_active,
    override_settings,
    tour_pricing_level_count,
    is_refundable,
    use_global_cancellation_policy,
    created_by,
    updated_by
  )
  VALUES (
    p_service_type,
    p_service_id,
    v_tour_id,
    CASE WHEN p_currency_code IS NULL THEN NULL ELSE pg_catalog.upper(pg_catalog.btrim(p_currency_code)) END,
    COALESCE(p_use_global_defaults, true),
    p_tax_rate_bps,
    p_tax_inclusive,
    p_cancellation_policy_id,
    COALESCE(p_is_active, true),
    COALESCE(p_override_settings, '{}'::jsonb),
    p_tour_pricing_level_count,
    p_is_refundable,
    COALESCE(p_use_global_cancellation_policy, true),
    v_actor_id,
    v_actor_id
  )
  ON CONFLICT (service_type, service_id) DO UPDATE SET
    currency_code = EXCLUDED.currency_code,
    use_global_defaults = EXCLUDED.use_global_defaults,
    tax_rate_bps = EXCLUDED.tax_rate_bps,
    tax_inclusive = EXCLUDED.tax_inclusive,
    cancellation_policy_id = EXCLUDED.cancellation_policy_id,
    is_active = EXCLUDED.is_active,
    override_settings = EXCLUDED.override_settings,
    tour_pricing_level_count = EXCLUDED.tour_pricing_level_count,
    is_refundable = EXCLUDED.is_refundable,
    use_global_cancellation_policy = EXCLUDED.use_global_cancellation_policy,
    version = public.service_pricing_configs.version + 1,
    updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.pricing_config.upsert',
    'service_pricing_configs',
    v_row.id::text,
    pg_catalog.jsonb_build_object(
      'service_type', v_row.service_type,
      'service_id', v_row.service_id,
      'version', v_row.version,
      'is_refundable', v_row.is_refundable,
      'tour_pricing_level_count', v_row.tour_pricing_level_count,
      'before', v_before,
      'after', pg_catalog.to_jsonb(v_row)
    )
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_service_pricing_config(
  text, uuid, text, boolean, integer, boolean, uuid, boolean, jsonb, integer, boolean, boolean
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_service_pricing_config(
  text, uuid, text, boolean, integer, boolean, uuid, boolean, jsonb, integer, boolean, boolean
) TO authenticated;

-- 5c. Upsert Manually Configured Tour Passenger Pricing Levels (Adult 1..N, Child 1..N)
CREATE OR REPLACE FUNCTION public.admin_upsert_tour_pricing_levels(
  p_pricing_rule_id uuid,
  p_tour_id uuid,
  p_levels jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_before jsonb;
  v_after jsonb;
  v_entry jsonb;
  v_count integer := 0;
BEGIN
  IF v_actor_id IS NULL OR NOT public.current_user_can_manage_engine_service('tour') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.tour_pricing_rules r
    WHERE r.id = p_pricing_rule_id
      AND r.tour_id = p_tour_id
  ) THEN
    RAISE EXCEPTION 'tour pricing rule not found for tour' USING ERRCODE = '23503';
  END IF;

  IF p_levels IS NULL OR pg_catalog.jsonb_typeof(p_levels) <> 'array' THEN
    RAISE EXCEPTION 'levels must be a JSON array' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'paxIndex', l.pax_index,
        'adultPriceMinor', l.adult_price_minor,
        'childPriceMinor', l.child_price_minor,
        'infantPriceMinor', l.infant_price_minor
      ) ORDER BY l.pax_index ASC
    ),
    '[]'::jsonb
  )
  INTO v_before
  FROM public.tour_pricing_levels l
  WHERE l.pricing_rule_id = p_pricing_rule_id;

  FOR v_entry IN SELECT * FROM pg_catalog.jsonb_array_elements(p_levels)
  LOOP
    INSERT INTO public.tour_pricing_levels (
      pricing_rule_id,
      tour_id,
      pax_index,
      adult_price_minor,
      child_price_minor,
      infant_price_minor,
      net_adult_cost_minor,
      net_child_cost_minor,
      created_by,
      updated_by
    )
    VALUES (
      p_pricing_rule_id,
      p_tour_id,
      (v_entry->>'paxIndex')::integer,
      (v_entry->>'adultPriceMinor')::bigint,
      (v_entry->>'childPriceMinor')::bigint,
      COALESCE((v_entry->>'infantPriceMinor')::bigint, 0),
      NULLIF(v_entry->>'netAdultCostMinor', '')::bigint,
      NULLIF(v_entry->>'netChildCostMinor', '')::bigint,
      v_actor_id,
      v_actor_id
    )
    ON CONFLICT (pricing_rule_id, pax_index) DO UPDATE SET
      adult_price_minor = EXCLUDED.adult_price_minor,
      child_price_minor = EXCLUDED.child_price_minor,
      infant_price_minor = EXCLUDED.infant_price_minor,
      net_adult_cost_minor = EXCLUDED.net_adult_cost_minor,
      net_child_cost_minor = EXCLUDED.net_child_cost_minor,
      updated_by = v_actor_id;

    v_count := v_count + 1;
  END LOOP;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'paxIndex', l.pax_index,
        'adultPriceMinor', l.adult_price_minor,
        'childPriceMinor', l.child_price_minor,
        'infantPriceMinor', l.infant_price_minor
      ) ORDER BY l.pax_index ASC
    ),
    '[]'::jsonb
  )
  INTO v_after
  FROM public.tour_pricing_levels l
  WHERE l.pricing_rule_id = p_pricing_rule_id;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.tour_pricing_levels.upsert',
    'tour_pricing_levels',
    p_pricing_rule_id::text,
    pg_catalog.jsonb_build_object(
      'tour_id', p_tour_id,
      'levels_upserted', v_count,
      'before', COALESCE(v_before, '[]'::jsonb),
      'after', COALESCE(v_after, '[]'::jsonb)
    )
  );

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_tour_pricing_levels(uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_tour_pricing_levels(uuid, uuid, jsonb) TO authenticated;

-- 5d. Replace Time-Based Cancellation Policy Windows (with before/after audit snapshots)
CREATE OR REPLACE FUNCTION public.admin_replace_cancellation_policy_windows(
  p_owner_type text,
  p_default_scope text DEFAULT NULL,
  p_pricing_config_id uuid DEFAULT NULL,
  p_windows jsonb DEFAULT '[]'::jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_service_type text;
  v_before jsonb;
  v_after jsonb;
  v_entry jsonb;
  v_count integer := 0;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_owner_type = 'global_default' THEN
    IF p_default_scope IS NULL OR p_pricing_config_id IS NOT NULL THEN
      RAISE EXCEPTION 'invalid global default window owner' USING ERRCODE = '22023';
    END IF;
    IF NOT (
      public.current_user_is_super_admin()
      OR (
        public.current_user_has_cms_access()
        AND public.current_user_has_permission('cms.content.manage')
      )
      OR public.current_user_has_permission('tms.tours.manage')
    ) THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w) ORDER BY w.hours_before_start ASC, w.sort_order ASC), '[]'::jsonb)
    INTO v_before
    FROM public.cancellation_policy_windows w
    WHERE w.owner_type = 'global_default'
      AND w.default_scope = p_default_scope;

    DELETE FROM public.cancellation_policy_windows
    WHERE owner_type = 'global_default'
      AND default_scope = p_default_scope;
  ELSIF p_owner_type = 'service_override' THEN
    IF p_pricing_config_id IS NULL OR p_default_scope IS NOT NULL THEN
      RAISE EXCEPTION 'invalid service override window owner' USING ERRCODE = '22023';
    END IF;

    SELECT spc.service_type
    INTO v_service_type
    FROM public.service_pricing_configs spc
    WHERE spc.id = p_pricing_config_id;

    IF v_service_type IS NULL THEN
      RAISE EXCEPTION 'pricing config not found' USING ERRCODE = '23503';
    END IF;

    IF NOT public.current_user_can_manage_engine_service(v_service_type) THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w) ORDER BY w.hours_before_start ASC, w.sort_order ASC), '[]'::jsonb)
    INTO v_before
    FROM public.cancellation_policy_windows w
    WHERE w.owner_type = 'service_override'
      AND w.pricing_config_id = p_pricing_config_id;

    DELETE FROM public.cancellation_policy_windows
    WHERE owner_type = 'service_override'
      AND pricing_config_id = p_pricing_config_id;
  ELSE
    RAISE EXCEPTION 'invalid owner_type' USING ERRCODE = '22023';
  END IF;

  IF p_windows IS NULL OR pg_catalog.jsonb_typeof(p_windows) <> 'array' THEN
    RAISE EXCEPTION 'windows must be a JSON array' USING ERRCODE = '22023';
  END IF;

  FOR v_entry IN SELECT * FROM pg_catalog.jsonb_array_elements(p_windows)
  LOOP
    INSERT INTO public.cancellation_policy_windows (
      owner_type,
      default_scope,
      pricing_config_id,
      hours_before_start,
      charge_type,
      charge_percentage_bps,
      charge_fixed_minor,
      currency_code,
      description,
      sort_order,
      is_active,
      created_by,
      updated_by
    )
    VALUES (
      p_owner_type,
      p_default_scope,
      p_pricing_config_id,
      (v_entry->>'hoursBeforeStart')::integer,
      v_entry->>'chargeType',
      NULLIF(v_entry->>'chargePercentageBps', '')::integer,
      NULLIF(v_entry->>'chargeFixedMinor', '')::bigint,
      CASE
        WHEN NULLIF(v_entry->>'currencyCode', '') IS NULL THEN NULL
        ELSE pg_catalog.upper(pg_catalog.btrim(v_entry->>'currencyCode'))
      END,
      COALESCE(v_entry->>'description', ''),
      COALESCE((v_entry->>'sortOrder')::integer, 100),
      COALESCE((v_entry->>'isActive')::boolean, true),
      v_actor_id,
      v_actor_id
    );

    v_count := v_count + 1;
  END LOOP;

  IF p_owner_type = 'global_default' THEN
    SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w) ORDER BY w.hours_before_start ASC, w.sort_order ASC), '[]'::jsonb)
    INTO v_after
    FROM public.cancellation_policy_windows w
    WHERE w.owner_type = 'global_default'
      AND w.default_scope = p_default_scope;
  ELSE
    SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w) ORDER BY w.hours_before_start ASC, w.sort_order ASC), '[]'::jsonb)
    INTO v_after
    FROM public.cancellation_policy_windows w
    WHERE w.owner_type = 'service_override'
      AND w.pricing_config_id = p_pricing_config_id;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'engine.cancellation_windows.replace',
    'cancellation_policy_windows',
    COALESCE(p_pricing_config_id::text, p_default_scope),
    pg_catalog.jsonb_build_object(
      'owner_type', p_owner_type,
      'windows_count', v_count,
      'before', COALESCE(v_before, '[]'::jsonb),
      'after', COALESCE(v_after, '[]'::jsonb)
    )
  );

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_replace_cancellation_policy_windows(text, text, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_replace_cancellation_policy_windows(text, text, uuid, jsonb) TO authenticated;

-- 5e. Update engine_create_booking to persist service_start_at and enforce adults >= 1 for tours
CREATE OR REPLACE FUNCTION public.engine_create_booking(
  p_channel text,
  p_lead_guest_name text,
  p_lead_guest_email text,
  p_currency_code text,
  p_subtotal_minor bigint,
  p_total_minor bigint,
  p_items jsonb,
  p_booking_status text DEFAULT 'pending_confirmation',
  p_payment_status text DEFAULT 'unpaid',
  p_discount_minor bigint DEFAULT 0,
  p_tax_minor bigint DEFAULT 0,
  p_lead_guest_phone text DEFAULT '',
  p_lead_guest_nationality text DEFAULT NULL,
  p_customer_user_id uuid DEFAULT NULL,
  p_agent_user_id uuid DEFAULT NULL,
  p_exchange_rate_snapshot jsonb DEFAULT NULL,
  p_special_requests text DEFAULT '',
  p_hold_expires_at timestamptz DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_booking_policy_snapshot jsonb DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_profile public.profiles%ROWTYPE;
  v_is_booking_manager boolean;
  v_existing public.bookings;
  v_booking public.bookings;
  v_item jsonb;
  v_item_id uuid;
  v_item_service_type text;
  v_item_service_id uuid;
  v_item_tour_id uuid;
  v_item_adults integer;
  v_customer_id uuid;
  v_agent_id uuid;
  v_booking_status text;
  v_payment_status text;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_actor_profile
  FROM public.profiles p
  WHERE p.id = v_actor_id
    AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  v_is_booking_manager :=
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('tms.bookings.manage');

  IF v_is_booking_manager THEN
    v_customer_id := p_customer_user_id;
    v_agent_id := p_agent_user_id;
    v_booking_status := p_booking_status;
    v_payment_status := p_payment_status;
  ELSIF v_actor_profile.account_type = 'agent' THEN
    v_agent_id := v_actor_id;
    v_customer_id := NULL;
    -- Defense-in-depth: non-manager callers can never self-mark bookings paid or confirmed
    v_booking_status := 'unconfirmed';
    v_payment_status := 'pending';
  ELSIF v_actor_profile.account_type = 'staff' THEN
    v_agent_id := NULL;
    v_customer_id := NULL;
    v_booking_status := 'unconfirmed';
    v_payment_status := 'pending';
  ELSE
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL
     OR pg_catalog.jsonb_typeof(p_items) <> 'array'
     OR pg_catalog.jsonb_array_length(p_items) < 1
  THEN
    RAISE EXCEPTION 'at least one booking item is required' USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NOT NULL AND pg_catalog.btrim(p_idempotency_key) <> '' THEN
    SELECT *
    INTO v_existing
    FROM public.bookings b
    WHERE b.idempotency_key = pg_catalog.btrim(p_idempotency_key);

    IF FOUND THEN
      IF v_existing.created_by = v_actor_id OR v_is_booking_manager THEN
        RETURN v_existing;
      END IF;
      RAISE EXCEPTION 'idempotency key conflict' USING ERRCODE = '23505';
    END IF;
  END IF;

  INSERT INTO public.bookings (
    channel,
    booking_status,
    payment_status,
    customer_user_id,
    agent_user_id,
    lead_guest_name,
    lead_guest_email,
    lead_guest_phone,
    lead_guest_nationality,
    currency_code,
    subtotal_minor,
    discount_minor,
    tax_minor,
    total_minor,
    exchange_rate_snapshot,
    special_requests,
    hold_expires_at,
    confirmed_at,
    idempotency_key,
    metadata,
    created_by,
    updated_by
  )
  VALUES (
    p_channel,
    v_booking_status,
    v_payment_status,
    v_customer_id,
    v_agent_id,
    pg_catalog.btrim(p_lead_guest_name),
    pg_catalog.lower(pg_catalog.btrim(p_lead_guest_email)),
    COALESCE(p_lead_guest_phone, ''),
    p_lead_guest_nationality,
    pg_catalog.upper(pg_catalog.btrim(p_currency_code)),
    p_subtotal_minor,
    COALESCE(p_discount_minor, 0),
    COALESCE(p_tax_minor, 0),
    p_total_minor,
    p_exchange_rate_snapshot,
    COALESCE(p_special_requests, ''),
    p_hold_expires_at,
    CASE WHEN v_booking_status = 'confirmed' THEN pg_catalog.now() ELSE NULL END,
    NULLIF(pg_catalog.btrim(COALESCE(p_idempotency_key, '')), ''),
    COALESCE(p_metadata, '{}'::jsonb),
    v_actor_id,
    v_actor_id
  )
  RETURNING * INTO v_booking;

  FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_items)
  LOOP
    v_item_service_type := v_item->>'serviceType';
    v_item_service_id := (v_item->>'serviceId')::uuid;
    v_item_tour_id := CASE WHEN v_item_service_type = 'tour' THEN v_item_service_id ELSE NULL END;
    v_item_adults := COALESCE((v_item->>'adults')::integer, 0);

    IF v_item_service_type = 'tour' AND v_item_adults < 1 THEN
      RAISE EXCEPTION 'tour bookings require at least one adult' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.booking_items (
      booking_id,
      service_type,
      service_id,
      tour_id,
      service_title_snapshot,
      service_slug_snapshot,
      service_date,
      service_end_date,
      service_start_at,
      adults,
      children,
      infants,
      quantity,
      currency_code,
      unit_price_minor,
      subtotal_minor,
      discount_minor,
      tax_minor,
      total_minor,
      item_status,
      service_details_snapshot
    )
    VALUES (
      v_booking.id,
      v_item_service_type,
      v_item_service_id,
      v_item_tour_id,
      v_item->>'serviceTitleSnapshot',
      COALESCE(v_item->>'serviceSlugSnapshot', ''),
      (v_item->>'serviceDate')::date,
      NULLIF(v_item->>'serviceEndDate', '')::date,
      NULLIF(v_item->>'serviceStartAt', '')::timestamptz,
      v_item_adults,
      COALESCE((v_item->>'children')::integer, 0),
      COALESCE((v_item->>'infants')::integer, 0),
      COALESCE((v_item->>'quantity')::integer, 1),
      pg_catalog.upper(pg_catalog.btrim(COALESCE(v_item->>'currencyCode', v_booking.currency_code))),
      COALESCE((v_item->>'unitPriceMinor')::bigint, 0),
      COALESCE((v_item->>'subtotalMinor')::bigint, 0),
      COALESCE((v_item->>'discountMinor')::bigint, 0),
      COALESCE((v_item->>'taxMinor')::bigint, 0),
      COALESCE((v_item->>'totalMinor')::bigint, 0),
      COALESCE(v_item->>'itemStatus', 'pending'),
      COALESCE(v_item->'serviceDetailsSnapshot', '{}'::jsonb)
    )
    RETURNING id INTO v_item_id;

    IF v_item ? 'pricingSnapshot'
       AND pg_catalog.jsonb_typeof(v_item->'pricingSnapshot') = 'object'
    THEN
      INSERT INTO public.booking_snapshots (
        booking_id,
        booking_item_id,
        snapshot_type,
        currency_code,
        pricing_config_id,
        payload,
        captured_by
      )
      VALUES (
        v_booking.id,
        v_item_id,
        'pricing',
        v_booking.currency_code,
        NULLIF(v_item->'pricingSnapshot'->>'pricingConfigId', '')::uuid,
        v_item->'pricingSnapshot',
        v_actor_id
      );
    END IF;

    IF v_item ? 'policySnapshot'
       AND pg_catalog.jsonb_typeof(v_item->'policySnapshot') = 'object'
    THEN
      INSERT INTO public.booking_snapshots (
        booking_id,
        booking_item_id,
        snapshot_type,
        currency_code,
        cancellation_policy_id,
        payload,
        captured_by
      )
      VALUES (
        v_booking.id,
        v_item_id,
        'cancellation_policy',
        v_booking.currency_code,
        NULLIF(v_item->'policySnapshot'->>'cancellationPolicyId', '')::uuid,
        v_item->'policySnapshot',
        v_actor_id
      );
    END IF;
  END LOOP;

  IF p_booking_policy_snapshot IS NOT NULL
     AND pg_catalog.jsonb_typeof(p_booking_policy_snapshot) = 'object'
  THEN
    INSERT INTO public.booking_snapshots (
      booking_id,
      booking_item_id,
      snapshot_type,
      currency_code,
      cancellation_policy_id,
      payload,
      captured_by
    )
    VALUES (
      v_booking.id,
      NULL,
      'cancellation_policy',
      v_booking.currency_code,
      NULLIF(p_booking_policy_snapshot->>'cancellationPolicyId', '')::uuid,
      p_booking_policy_snapshot,
      v_actor_id
    );
  END IF;

  INSERT INTO public.booking_status_history (
    booking_id,
    change_type,
    new_booking_status,
    new_payment_status,
    reason,
    actor_user_id,
    actor_email,
    metadata
  )
  VALUES (
    v_booking.id,
    'created',
    v_booking.booking_status,
    v_booking.payment_status,
    'Booking created',
    v_actor_id,
    v_actor_profile.email,
    pg_catalog.jsonb_build_object('channel', v_booking.channel)
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_profile.email,
    'engine.booking.create',
    'bookings',
    v_booking.id::text,
    pg_catalog.jsonb_build_object(
      'booking_reference', v_booking.booking_reference,
      'booking_status', v_booking.booking_status,
      'payment_status', v_booking.payment_status,
      'channel', v_booking.channel
    )
  );

  RETURN v_booking;
END;
$$;

REVOKE ALL ON FUNCTION public.engine_create_booking(
  text, text, text, text, bigint, bigint, jsonb,
  text, text, bigint, bigint, text, text, uuid, uuid,
  jsonb, text, timestamptz, text, jsonb, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.engine_create_booking(
  text, text, text, text, bigint, bigint, jsonb,
  text, text, bigint, bigint, text, text, uuid, uuid,
  jsonb, text, timestamptz, text, jsonb, jsonb
) TO authenticated;

-- Operator verification queries (run in Supabase SQL Editor after applying patch):
-- 1) Verify all 11 Pricing/Availability/Booking Engine tables have RLS + least-privilege grants:
-- SELECT
--   t AS table_name,
--   pg_catalog.has_table_privilege('anon', 'public.' || t, 'SELECT') AS anon_sel,
--   pg_catalog.has_table_privilege('authenticated', 'public.' || t, 'SELECT') AS auth_sel,
--   pg_catalog.has_table_privilege('authenticated', 'public.' || t, 'INSERT') AS auth_ins,
--   pg_catalog.has_table_privilege('authenticated', 'public.' || t, 'UPDATE') AS auth_upd,
--   pg_catalog.has_table_privilege('authenticated', 'public.' || t, 'DELETE') AS auth_del
-- FROM unnest(ARRAY[
--   'engine_global_defaults', 'service_pricing_configs', 'tour_pricing_rules',
--   'tour_pricing_levels', 'cancellation_policy_windows',
--   'service_availability_configs', 'service_availability_rules',
--   'bookings', 'booking_items', 'booking_snapshots', 'booking_status_history'
-- ]) AS t;
--
-- 2) Verify seeded global defaults & no duplicate RPC overloads:
-- SELECT scope, base_currency, default_timezone, default_tour_pricing_levels, default_is_refundable
-- FROM public.engine_global_defaults
-- ORDER BY scope;

-- =============================================================================
-- PHASE 4: BOOKING ENGINE INTEGRATION — STATUS CONSTRAINTS + PAYMENT OUTCOME RPC
-- =============================================================================

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_booking_status_chk;
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_booking_status_chk
    CHECK (booking_status IN (
      'draft',
      'unconfirmed',
      'pending_confirmation',
      'processing',
      'confirmed',
      'on_request',
      'cancelled',
      'completed',
      'expired',
      'no_show'
    ));

ALTER TABLE public.booking_snapshots
  DROP CONSTRAINT IF EXISTS booking_snapshots_type_chk;
ALTER TABLE public.booking_snapshots
  ADD CONSTRAINT booking_snapshots_type_chk
    CHECK (snapshot_type IN ('pricing', 'cancellation_policy', 'availability', 'terms', 'voucher'));

CREATE OR REPLACE FUNCTION public.admin_record_booking_payment_outcome(
  p_booking_id uuid,
  p_new_payment_status text,
  p_new_booking_status text,
  p_amount_paid_minor bigint DEFAULT NULL,
  p_reason text DEFAULT '',
  p_voucher_payload jsonb DEFAULT NULL
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bookings;
  v_updated public.bookings;
  v_has_voucher boolean := false;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('tms.bookings.manage')
    OR public.current_user_has_permission('tms.accounts.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_amount_paid_minor IS NOT NULL AND p_amount_paid_minor < 0 THEN
    RAISE EXCEPTION 'amount_paid_minor must be non-negative' USING ERRCODE = '22023';
  END IF;

  IF p_voucher_payload IS NOT NULL AND pg_catalog.jsonb_typeof(p_voucher_payload) <> 'object' THEN
    RAISE EXCEPTION 'voucher payload must be a JSON object' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'booking not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT p.email INTO v_actor_email FROM public.profiles p WHERE p.id = v_actor_id;

  UPDATE public.bookings
  SET
    payment_status = p_new_payment_status,
    booking_status = p_new_booking_status,
    amount_paid_minor = COALESCE(p_amount_paid_minor, amount_paid_minor),
    confirmed_at = CASE
      WHEN p_new_booking_status = 'confirmed' AND confirmed_at IS NULL THEN pg_catalog.now()
      ELSE confirmed_at
    END,
    cancelled_at = CASE
      WHEN p_new_booking_status = 'cancelled' AND cancelled_at IS NULL THEN pg_catalog.now()
      ELSE cancelled_at
    END,
    updated_by = v_actor_id
  WHERE id = p_booking_id
  RETURNING * INTO v_updated;

  IF v_existing.payment_status IS DISTINCT FROM v_updated.payment_status THEN
    INSERT INTO public.booking_status_history (
      booking_id,
      change_type,
      previous_payment_status,
      new_payment_status,
      reason,
      actor_user_id,
      actor_email,
      metadata
    )
    VALUES (
      v_updated.id,
      'payment_status',
      v_existing.payment_status,
      v_updated.payment_status,
      COALESCE(pg_catalog.btrim(p_reason), ''),
      v_actor_id,
      v_actor_email,
      pg_catalog.jsonb_build_object(
        'previous_amount_paid_minor', v_existing.amount_paid_minor,
        'new_amount_paid_minor', v_updated.amount_paid_minor
      )
    );
  END IF;

  IF v_existing.booking_status IS DISTINCT FROM v_updated.booking_status THEN
    INSERT INTO public.booking_status_history (
      booking_id,
      change_type,
      previous_booking_status,
      new_booking_status,
      reason,
      actor_user_id,
      actor_email
    )
    VALUES (
      v_updated.id,
      'booking_status',
      v_existing.booking_status,
      v_updated.booking_status,
      COALESCE(pg_catalog.btrim(p_reason), ''),
      v_actor_id,
      v_actor_email
    );
  END IF;

  IF p_voucher_payload IS NOT NULL AND v_updated.booking_status = 'confirmed' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.booking_snapshots s
      WHERE s.booking_id = v_updated.id
        AND s.snapshot_type = 'voucher'
    ) INTO v_has_voucher;

    IF NOT v_has_voucher THEN
      INSERT INTO public.booking_snapshots (
        booking_id,
        booking_item_id,
        snapshot_type,
        schema_version,
        currency_code,
        payload,
        captured_by
      )
      VALUES (
        v_updated.id,
        NULL,
        'voucher',
        1,
        v_updated.currency_code,
        p_voucher_payload,
        v_actor_id
      );

      INSERT INTO public.booking_status_history (
        booking_id,
        change_type,
        reason,
        actor_user_id,
        actor_email,
        metadata
      )
      VALUES (
        v_updated.id,
        'snapshot_added',
        'Automatic voucher generated for confirmed booking',
        v_actor_id,
        v_actor_email,
        pg_catalog.jsonb_build_object(
          'snapshot_type', 'voucher',
          'booking_reference', v_updated.booking_reference
        )
      );
    END IF;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.booking.payment_outcome.recorded',
    'bookings',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'booking_reference', v_updated.booking_reference,
      'before', pg_catalog.jsonb_build_object(
        'payment_status', v_existing.payment_status,
        'booking_status', v_existing.booking_status,
        'amount_paid_minor', v_existing.amount_paid_minor
      ),
      'after', pg_catalog.jsonb_build_object(
        'payment_status', v_updated.payment_status,
        'booking_status', v_updated.booking_status,
        'amount_paid_minor', v_updated.amount_paid_minor,
        'voucher_issued', (p_voucher_payload IS NOT NULL AND v_updated.booking_status = 'confirmed' AND NOT v_has_voucher)
      )
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_booking_payment_outcome(
  uuid, text, text, bigint, text, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_record_booking_payment_outcome(
  uuid, text, text, bigint, text, jsonb
) TO authenticated;

-- =============================================================================
-- PHASE 5: BULK PRICE EDITOR (RBAC + DRAFTS + REVIEW + CONFLICT DETECTION)
-- =============================================================================

INSERT INTO public.permissions (code, name, module, description)
VALUES
  (
    'cms.bulk_pricing.view',
    'View Bulk Price Editor',
    'cms',
    'View the Bulk Price Editor and bulk pricing submissions'
  ),
  (
    'cms.bulk_pricing.edit',
    'Edit & Submit Bulk Price Drafts',
    'cms',
    'Create, edit, and submit bulk pricing drafts for review'
  ),
  (
    'cms.bulk_pricing.review',
    'Review & Approve Bulk Price Submissions',
    'cms',
    'Approve or reject submitted bulk pricing changes and apply them atomically'
  )
ON CONFLICT (code) DO UPDATE
SET
  name = EXCLUDED.name,
  module = EXCLUDED.module,
  description = EXCLUDED.description;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON (
    (r.slug = 'super_admin' AND p.code IN ('cms.bulk_pricing.view', 'cms.bulk_pricing.edit', 'cms.bulk_pricing.review'))
    OR (r.slug IN ('admin', 'content_manager') AND p.code IN ('cms.bulk_pricing.view', 'cms.bulk_pricing.edit'))
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

CREATE SEQUENCE IF NOT EXISTS public.bulk_price_submission_seq
  START WITH 1
  INCREMENT BY 1
  MINVALUE 1
  NO MAXVALUE
  CACHE 1;

REVOKE ALL ON SEQUENCE public.bulk_price_submission_seq FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.generate_bulk_price_submission_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seq bigint;
  v_year text;
BEGIN
  v_seq := pg_catalog.nextval('public.bulk_price_submission_seq');
  v_year := pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'UTC', 'YYYY');
  RETURN 'BPE-' || v_year || '-' || pg_catalog.lpad(v_seq::text, 6, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_bulk_price_submission_code() FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.bulk_price_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_code text NOT NULL UNIQUE DEFAULT public.generate_bulk_price_submission_code()
    CONSTRAINT bulk_price_submissions_code_chk
      CHECK (submission_code ~ '^BPE-[0-9]{4}-[0-9]{6,}$'),
  service_type text NOT NULL DEFAULT 'tour'
    CONSTRAINT bulk_price_submissions_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  title text NOT NULL DEFAULT ''
    CONSTRAINT bulk_price_submissions_title_chk
      CHECK (pg_catalog.char_length(title) <= 160),
  notes text NOT NULL DEFAULT ''
    CONSTRAINT bulk_price_submissions_notes_chk
      CHECK (pg_catalog.char_length(notes) <= 1000),
  status text NOT NULL DEFAULT 'draft'
    CONSTRAINT bulk_price_submissions_status_chk
      CHECK (status IN ('draft', 'submitted', 'approved', 'rejected')),
  affected_service_count integer NOT NULL DEFAULT 0
    CONSTRAINT bulk_price_submissions_affected_cnt_chk CHECK (affected_service_count >= 0),
  changed_item_count integer NOT NULL DEFAULT 0
    CONSTRAINT bulk_price_submissions_changed_cnt_chk CHECK (changed_item_count >= 0),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_by_email text NOT NULL DEFAULT '',
  submitted_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  submitted_at timestamptz NULL,
  reviewed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by_email text NULL,
  reviewed_at timestamptz NULL,
  rejection_reason text NULL
    CONSTRAINT bulk_price_submissions_rejection_chk
      CHECK (rejection_reason IS NULL OR pg_catalog.char_length(rejection_reason) <= 600),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bulk_price_submissions_status_created_idx
  ON public.bulk_price_submissions (status, created_at DESC);

DROP TRIGGER IF EXISTS bulk_price_submissions_set_updated_at ON public.bulk_price_submissions;
CREATE TRIGGER bulk_price_submissions_set_updated_at
  BEFORE UPDATE ON public.bulk_price_submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.bulk_price_submission_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.bulk_price_submissions(id) ON DELETE CASCADE,
  service_type text NOT NULL DEFAULT 'tour'
    CONSTRAINT bulk_price_submission_items_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  service_id uuid NOT NULL,
  tour_id uuid NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  pricing_config_id uuid NOT NULL REFERENCES public.service_pricing_configs(id) ON DELETE CASCADE,
  pricing_rule_id uuid NOT NULL REFERENCES public.tour_pricing_rules(id) ON DELETE CASCADE,
  service_title_snapshot text NOT NULL
    CONSTRAINT bulk_price_submission_items_title_chk
      CHECK (pg_catalog.char_length(service_title_snapshot) BETWEEN 1 AND 240),
  pax_index integer NOT NULL
    CONSTRAINT bulk_price_submission_items_pax_chk CHECK (pax_index BETWEEN 1 AND 500),
  currency_code text NOT NULL DEFAULT 'USD'
    CONSTRAINT bulk_price_submission_items_currency_chk
      CHECK (public.is_valid_iso4217_currency_code(currency_code)),
  original_config_version integer NOT NULL
    CONSTRAINT bulk_price_submission_items_orig_ver_chk CHECK (original_config_version >= 1),
  original_adult_price_minor bigint NULL
    CONSTRAINT bulk_price_submission_items_orig_adult_chk
      CHECK (original_adult_price_minor IS NULL OR original_adult_price_minor >= 0),
  original_child_price_minor bigint NULL
    CONSTRAINT bulk_price_submission_items_orig_child_chk
      CHECK (original_child_price_minor IS NULL OR original_child_price_minor >= 0),
  original_level_updated_at timestamptz NULL,
  proposed_adult_price_minor bigint NOT NULL
    CONSTRAINT bulk_price_submission_items_prop_adult_chk CHECK (proposed_adult_price_minor >= 0),
  proposed_child_price_minor bigint NOT NULL
    CONSTRAINT bulk_price_submission_items_prop_child_chk CHECK (proposed_child_price_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bulk_price_submission_items_unique_rule_pax UNIQUE (submission_id, pricing_rule_id, pax_index)
);

CREATE INDEX IF NOT EXISTS bulk_price_submission_items_submission_idx
  ON public.bulk_price_submission_items (submission_id, service_id, pax_index ASC);

CREATE TABLE IF NOT EXISTS public.bulk_price_submission_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.bulk_price_submissions(id) ON DELETE CASCADE,
  action text NOT NULL
    CONSTRAINT bulk_price_submission_history_action_chk
      CHECK (action IN ('draft_saved', 'submitted', 'approved', 'rejected', 'conflict_blocked')),
  previous_status text NULL,
  new_status text NOT NULL,
  actor_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email text NULL,
  reason text NOT NULL DEFAULT ''
    CONSTRAINT bulk_price_submission_history_reason_chk CHECK (pg_catalog.char_length(reason) <= 600),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT bulk_price_submission_history_meta_chk CHECK (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bulk_price_submission_history_submission_idx
  ON public.bulk_price_submission_history (submission_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.bulk_price_submission_history_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND pg_catalog.current_setting('app.allow_bulk_price_history_cascade_delete', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'bulk_price_submission_history is append-only and immutable' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.bulk_price_submission_history_block_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bulk_price_submission_history_no_update_delete ON public.bulk_price_submission_history;
CREATE TRIGGER bulk_price_submission_history_no_update_delete
  BEFORE UPDATE OR DELETE ON public.bulk_price_submission_history
  FOR EACH ROW
  EXECUTE FUNCTION public.bulk_price_submission_history_block_mutation();

DROP TRIGGER IF EXISTS bulk_price_submission_history_no_truncate ON public.bulk_price_submission_history;
CREATE TRIGGER bulk_price_submission_history_no_truncate
  BEFORE TRUNCATE ON public.bulk_price_submission_history
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.bulk_price_submission_history_block_mutation();

-- Least-privilege grants & RLS (SELECT-only for authorized staff; zero anon access)
REVOKE ALL ON public.bulk_price_submissions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bulk_price_submissions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bulk_price_submissions TO service_role;

REVOKE ALL ON public.bulk_price_submission_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bulk_price_submission_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bulk_price_submission_items TO service_role;

REVOKE ALL ON public.bulk_price_submission_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bulk_price_submission_history TO authenticated;
GRANT SELECT, INSERT ON public.bulk_price_submission_history TO service_role;

ALTER TABLE public.bulk_price_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bulk_price_submission_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bulk_price_submission_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bulk_price_submissions_select_authorized ON public.bulk_price_submissions;
CREATE POLICY bulk_price_submissions_select_authorized
  ON public.bulk_price_submissions
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.view')
    OR public.current_user_has_permission('cms.bulk_pricing.edit')
    OR public.current_user_has_permission('cms.bulk_pricing.review')
    OR public.current_user_has_permission('tms.tours.manage')
  );

DROP POLICY IF EXISTS bulk_price_submission_items_select_authorized ON public.bulk_price_submission_items;
CREATE POLICY bulk_price_submission_items_select_authorized
  ON public.bulk_price_submission_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bulk_price_submissions s
      WHERE s.id = bulk_price_submission_items.submission_id
    )
  );

DROP POLICY IF EXISTS bulk_price_submission_history_select_authorized ON public.bulk_price_submission_history;
CREATE POLICY bulk_price_submission_history_select_authorized
  ON public.bulk_price_submission_history
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bulk_price_submissions s
      WHERE s.id = bulk_price_submission_history.submission_id
    )
  );

-- 5a. Save (create or update) a Bulk Price Draft (never touches live pricing)
CREATE OR REPLACE FUNCTION public.admin_save_bulk_price_draft(
  p_submission_id uuid DEFAULT NULL,
  p_service_type text DEFAULT 'tour',
  p_title text DEFAULT '',
  p_notes text DEFAULT '',
  p_items jsonb DEFAULT '[]'::jsonb
)
RETURNS public.bulk_price_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bulk_price_submissions;
  v_saved public.bulk_price_submissions;
  v_item jsonb;
  v_service_id uuid;
  v_tour_id uuid;
  v_config_id uuid;
  v_rule_id uuid;
  v_pax_index integer;
  v_prop_adult bigint;
  v_prop_child bigint;
  v_orig_ver integer;
  v_orig_adult bigint;
  v_orig_child bigint;
  v_orig_updated_at timestamptz;
  v_title_snap text;
  v_currency text;
  v_affected_services integer := 0;
  v_changed_items integer := 0;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.edit')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'items must be a JSON array' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.jsonb_array_length(p_items) < 1 THEN
    RAISE EXCEPTION 'at least one changed price item is required' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_submission_id IS NOT NULL THEN
    SELECT *
    INTO v_existing
    FROM public.bulk_price_submissions s
    WHERE s.id = p_submission_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
    END IF;

    IF v_existing.status <> 'draft' THEN
      RAISE EXCEPTION 'only draft submissions can be edited' USING ERRCODE = '22023';
    END IF;

    UPDATE public.bulk_price_submissions
    SET
      title = COALESCE(NULLIF(pg_catalog.btrim(p_title), ''), title),
      notes = COALESCE(pg_catalog.btrim(p_notes), '')
    WHERE id = p_submission_id
    RETURNING * INTO v_saved;

    DELETE FROM public.bulk_price_submission_items
    WHERE submission_id = p_submission_id;
  ELSE
    INSERT INTO public.bulk_price_submissions (
      service_type,
      title,
      notes,
      status,
      created_by,
      created_by_email
    )
    VALUES (
      COALESCE(NULLIF(pg_catalog.btrim(p_service_type), ''), 'tour'),
      COALESCE(NULLIF(pg_catalog.btrim(p_title), ''), 'Bulk Price Update'),
      COALESCE(pg_catalog.btrim(p_notes), ''),
      'draft',
      v_actor_id,
      v_actor_email
    )
    RETURNING * INTO v_saved;
  END IF;

  FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_items)
  LOOP
    v_service_id := (v_item->>'service_id')::uuid;
    v_tour_id := NULLIF(v_item->>'tour_id', '')::uuid;
    v_config_id := (v_item->>'pricing_config_id')::uuid;
    v_rule_id := (v_item->>'pricing_rule_id')::uuid;
    v_pax_index := (v_item->>'pax_index')::integer;
    v_prop_adult := (v_item->>'proposed_adult_price_minor')::bigint;
    v_prop_child := (v_item->>'proposed_child_price_minor')::bigint;
    v_orig_ver := COALESCE((v_item->>'original_config_version')::integer, 1);
    v_orig_adult := CASE WHEN v_item ? 'original_adult_price_minor' AND v_item->>'original_adult_price_minor' IS NOT NULL
                         THEN (v_item->>'original_adult_price_minor')::bigint ELSE NULL END;
    v_orig_child := CASE WHEN v_item ? 'original_child_price_minor' AND v_item->>'original_child_price_minor' IS NOT NULL
                         THEN (v_item->>'original_child_price_minor')::bigint ELSE NULL END;
    v_orig_updated_at := CASE WHEN v_item ? 'original_level_updated_at' AND NULLIF(v_item->>'original_level_updated_at', '') IS NOT NULL
                              THEN (v_item->>'original_level_updated_at')::timestamptz ELSE NULL END;
    v_title_snap := COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_title_snapshot'), ''), 'Tour');
    v_currency := COALESCE(NULLIF(pg_catalog.upper(pg_catalog.btrim(v_item->>'currency_code')), ''), 'USD');

    IF v_prop_adult < 0 OR v_prop_child < 0 THEN
      RAISE EXCEPTION 'proposed prices must be non-negative' USING ERRCODE = '22023';
    END IF;

    -- Store only changed items (proposed differs from baseline)
    IF v_orig_adult IS NOT DISTINCT FROM v_prop_adult
       AND v_orig_child IS NOT DISTINCT FROM v_prop_child THEN
      CONTINUE;
    END IF;

    INSERT INTO public.bulk_price_submission_items (
      submission_id,
      service_type,
      service_id,
      tour_id,
      pricing_config_id,
      pricing_rule_id,
      service_title_snapshot,
      pax_index,
      currency_code,
      original_config_version,
      original_adult_price_minor,
      original_child_price_minor,
      original_level_updated_at,
      proposed_adult_price_minor,
      proposed_child_price_minor
    )
    VALUES (
      v_saved.id,
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_type'), ''), v_saved.service_type),
      v_service_id,
      v_tour_id,
      v_config_id,
      v_rule_id,
      v_title_snap,
      v_pax_index,
      v_currency,
      v_orig_ver,
      v_orig_adult,
      v_orig_child,
      v_orig_updated_at,
      v_prop_adult,
      v_prop_child
    );
  END LOOP;

  SELECT
    pg_catalog.count(DISTINCT service_id)::integer,
    pg_catalog.count(*)::integer
  INTO v_affected_services, v_changed_items
  FROM public.bulk_price_submission_items
  WHERE submission_id = v_saved.id;

  IF v_changed_items < 1 THEN
    RAISE EXCEPTION 'no price changes detected in draft' USING ERRCODE = '22023';
  END IF;

  UPDATE public.bulk_price_submissions
  SET
    affected_service_count = v_affected_services,
    changed_item_count = v_changed_items
  WHERE id = v_saved.id
  RETURNING * INTO v_saved;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason,
    metadata
  )
  VALUES (
    v_saved.id,
    'draft_saved',
    CASE WHEN p_submission_id IS NULL THEN NULL ELSE 'draft' END,
    'draft',
    v_actor_id,
    v_actor_email,
    'Draft saved',
    pg_catalog.jsonb_build_object(
      'affected_service_count', v_affected_services,
      'changed_item_count', v_changed_items
    )
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.draft_saved',
    'bulk_price_submissions',
    v_saved.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_saved.submission_code,
      'affected_service_count', v_affected_services,
      'changed_item_count', v_changed_items
    )
  );

  RETURN v_saved;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_bulk_price_draft(
  uuid, text, text, text, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_bulk_price_draft(
  uuid, text, text, text, jsonb
) TO authenticated;

-- 5b. Submit a Bulk Price Draft for Super Admin / Reviewer Approval
CREATE OR REPLACE FUNCTION public.admin_submit_bulk_price_draft(
  p_submission_id uuid
)
RETURNS public.bulk_price_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bulk_price_submissions;
  v_updated public.bulk_price_submissions;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.edit')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bulk_price_submissions s
  WHERE s.id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.status <> 'draft' THEN
    RAISE EXCEPTION 'only draft submissions can be submitted' USING ERRCODE = '22023';
  END IF;

  IF v_existing.changed_item_count < 1 THEN
    RAISE EXCEPTION 'cannot submit an empty draft' USING ERRCODE = '22023';
  END IF;

  UPDATE public.bulk_price_submissions
  SET
    status = 'submitted',
    submitted_by = v_actor_id,
    submitted_at = pg_catalog.now()
  WHERE id = p_submission_id
  RETURNING * INTO v_updated;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason,
    metadata
  )
  VALUES (
    v_updated.id,
    'submitted',
    'draft',
    'submitted',
    v_actor_id,
    v_actor_email,
    'Submitted for review',
    pg_catalog.jsonb_build_object(
      'affected_service_count', v_updated.affected_service_count,
      'changed_item_count', v_updated.changed_item_count
    )
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.submitted',
    'bulk_price_submissions',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_updated.submission_code,
      'before', pg_catalog.jsonb_build_object('status', 'draft'),
      'after', pg_catalog.jsonb_build_object('status', 'submitted')
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_submit_bulk_price_draft(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_submit_bulk_price_draft(uuid) TO authenticated;

-- 5c. Atomic Approval with Conflict Detection (all-or-nothing, prevents concurrent approval races)
CREATE OR REPLACE FUNCTION public.admin_approve_bulk_price_submission(
  p_submission_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_sub public.bulk_price_submissions;
  v_item record;
  v_live_level public.tour_pricing_levels;
  v_live_exists boolean;
  v_conflicts jsonb := '[]'::jsonb;
  v_applied_count integer := 0;
  v_audit_changes jsonb := '[]'::jsonb;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.review')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Lock submission row first to prevent duplicate / concurrent approval races
  SELECT *
  INTO v_sub
  FROM public.bulk_price_submissions s
  WHERE s.id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_sub.status <> 'submitted' THEN
    RAISE EXCEPTION 'submission is not awaiting review (status: %)', v_sub.status USING ERRCODE = '22023';
  END IF;

  -- Lock all affected service_pricing_configs deterministically to prevent concurrent price overwrites
  PERFORM 1
  FROM public.service_pricing_configs c
  WHERE c.id IN (
    SELECT DISTINCT i.pricing_config_id
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
  )
  ORDER BY c.id
  FOR UPDATE;

  -- Conflict check pass: compare live prices with draft baseline before any mutation
  FOR v_item IN
    SELECT *
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
    ORDER BY i.service_id, i.pax_index
  LOOP
    SELECT *
    INTO v_live_level
    FROM public.tour_pricing_levels l
    WHERE l.pricing_rule_id = v_item.pricing_rule_id
      AND l.pax_index = v_item.pax_index
    FOR UPDATE;

    v_live_exists := FOUND;

    IF (v_item.original_adult_price_minor IS NULL AND v_live_exists)
       OR (v_item.original_adult_price_minor IS NOT NULL AND NOT v_live_exists)
       OR (v_live_exists AND (
            v_live_level.adult_price_minor IS DISTINCT FROM v_item.original_adult_price_minor
            OR v_live_level.child_price_minor IS DISTINCT FROM v_item.original_child_price_minor
          ))
    THEN
      v_conflicts := v_conflicts || pg_catalog.jsonb_build_object(
        'serviceId', v_item.service_id,
        'serviceTitle', v_item.service_title_snapshot,
        'pricingRuleId', v_item.pricing_rule_id,
        'paxIndex', v_item.pax_index,
        'expectedAdultPriceMinor', v_item.original_adult_price_minor,
        'liveAdultPriceMinor', CASE WHEN v_live_exists THEN v_live_level.adult_price_minor ELSE NULL END,
        'expectedChildPriceMinor', v_item.original_child_price_minor,
        'liveChildPriceMinor', CASE WHEN v_live_exists THEN v_live_level.child_price_minor ELSE NULL END
      );
    END IF;
  END LOOP;

  IF pg_catalog.jsonb_array_length(v_conflicts) > 0 THEN
    INSERT INTO public.bulk_price_submission_history (
      submission_id,
      action,
      previous_status,
      new_status,
      actor_user_id,
      actor_email,
      reason,
      metadata
    )
    VALUES (
      v_sub.id,
      'conflict_blocked',
      v_sub.status,
      v_sub.status,
      v_actor_id,
      v_actor_email,
      'Approval blocked due to newer live prices',
      pg_catalog.jsonb_build_object('conflict_count', pg_catalog.jsonb_array_length(v_conflicts))
    );

    PERFORM public.internal_write_audit_log(
      v_actor_id,
      v_actor_email,
      'engine.bulk_pricing.conflict_blocked',
      'bulk_price_submissions',
      v_sub.id::text,
      pg_catalog.jsonb_build_object(
        'submission_code', v_sub.submission_code,
        'conflict_count', pg_catalog.jsonb_array_length(v_conflicts)
      )
    );

    RETURN pg_catalog.jsonb_build_object(
      'ok', false,
      'reason', 'conflict',
      'conflicts', v_conflicts
    );
  END IF;

  -- Atomic apply pass: update tour_pricing_levels WITHOUT altering service_pricing_configs.use_global_defaults
  FOR v_item IN
    SELECT *
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
    ORDER BY i.service_id, i.pax_index
  LOOP
    INSERT INTO public.tour_pricing_levels (
      pricing_rule_id,
      tour_id,
      pax_index,
      adult_price_minor,
      child_price_minor,
      infant_price_minor,
      created_by,
      updated_by
    )
    VALUES (
      v_item.pricing_rule_id,
      COALESCE(v_item.tour_id, v_item.service_id),
      v_item.pax_index,
      v_item.proposed_adult_price_minor,
      v_item.proposed_child_price_minor,
      0,
      v_actor_id,
      v_actor_id
    )
    ON CONFLICT (pricing_rule_id, pax_index) DO UPDATE
    SET
      adult_price_minor = EXCLUDED.adult_price_minor,
      child_price_minor = EXCLUDED.child_price_minor,
      updated_by = v_actor_id;

    v_applied_count := v_applied_count + 1;
    v_audit_changes := v_audit_changes || pg_catalog.jsonb_build_object(
      'service_id', v_item.service_id,
      'pax_index', v_item.pax_index,
      'before', pg_catalog.jsonb_build_object(
        'adult_price_minor', v_item.original_adult_price_minor,
        'child_price_minor', v_item.original_child_price_minor
      ),
      'after', pg_catalog.jsonb_build_object(
        'adult_price_minor', v_item.proposed_adult_price_minor,
        'child_price_minor', v_item.proposed_child_price_minor
      )
    );
  END LOOP;

  -- Increment version on affected service_pricing_configs without touching inheritance flags
  UPDATE public.service_pricing_configs
  SET
    version = version + 1,
    updated_by = v_actor_id
  WHERE id IN (
    SELECT DISTINCT i.pricing_config_id
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
  );

  UPDATE public.bulk_price_submissions
  SET
    status = 'approved',
    reviewed_by = v_actor_id,
    reviewed_by_email = v_actor_email,
    reviewed_at = pg_catalog.now()
  WHERE id = p_submission_id;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason,
    metadata
  )
  VALUES (
    v_sub.id,
    'approved',
    'submitted',
    'approved',
    v_actor_id,
    v_actor_email,
    'Approved and applied atomically to live pricing',
    pg_catalog.jsonb_build_object('applied_count', v_applied_count)
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.approved',
    'bulk_price_submissions',
    v_sub.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_sub.submission_code,
      'applied_count', v_applied_count,
      'changes', v_audit_changes
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'applied_count', v_applied_count,
    'conflicts', '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_approve_bulk_price_submission(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_approve_bulk_price_submission(uuid) TO authenticated;

-- 5d. Reject a Submitted Bulk Price Submission with Reason (never touches live pricing)
CREATE OR REPLACE FUNCTION public.admin_reject_bulk_price_submission(
  p_submission_id uuid,
  p_reason text
)
RETURNS public.bulk_price_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_reason text := pg_catalog.btrim(COALESCE(p_reason, ''));
  v_existing public.bulk_price_submissions;
  v_updated public.bulk_price_submissions;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.review')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF pg_catalog.char_length(v_reason) < 3 OR pg_catalog.char_length(v_reason) > 600 THEN
    RAISE EXCEPTION 'a rejection reason (3–600 characters) is required' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bulk_price_submissions s
  WHERE s.id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.status <> 'submitted' THEN
    RAISE EXCEPTION 'only submitted bulk price requests can be rejected' USING ERRCODE = '22023';
  END IF;

  UPDATE public.bulk_price_submissions
  SET
    status = 'rejected',
    reviewed_by = v_actor_id,
    reviewed_by_email = v_actor_email,
    reviewed_at = pg_catalog.now(),
    rejection_reason = v_reason
  WHERE id = p_submission_id
  RETURNING * INTO v_updated;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason
  )
  VALUES (
    v_updated.id,
    'rejected',
    'submitted',
    'rejected',
    v_actor_id,
    v_actor_email,
    v_reason
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.rejected',
    'bulk_price_submissions',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_updated.submission_code,
      'before', pg_catalog.jsonb_build_object('status', 'submitted'),
      'after', pg_catalog.jsonb_build_object('status', 'rejected', 'rejection_reason', v_reason)
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reject_bulk_price_submission(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reject_bulk_price_submission(uuid, text) TO authenticated;

-- 5e. Delete a non-approved Bulk Price Submission Request (draft / submitted / rejected)
CREATE OR REPLACE FUNCTION public.admin_delete_bulk_price_submission(
  p_submission_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bulk_price_submissions;
  v_is_reviewer boolean;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.bulk_price_submissions s
  WHERE s.id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
  END IF;

  v_is_reviewer := (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.review')
  );

  IF NOT v_is_reviewer THEN
    IF NOT (
      v_existing.status = 'draft'
      AND v_existing.created_by = v_actor_id
      AND public.current_user_has_permission('cms.bulk_pricing.edit')
    ) THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.deleted',
    'bulk_price_submissions',
    v_existing.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_existing.submission_code,
      'title', v_existing.title,
      'status', v_existing.status,
      'affected_service_count', v_existing.affected_service_count,
      'changed_item_count', v_existing.changed_item_count
    )
  );

  PERFORM pg_catalog.set_config('app.allow_bulk_price_history_cascade_delete', 'on', true);

  DELETE FROM public.bulk_price_submissions
  WHERE id = p_submission_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_bulk_price_submission(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_bulk_price_submission(uuid) TO authenticated;

-- ============================================================================
-- PHASE 7: UNIQUE OPERATOR-MANAGED SERVICE CODES (TOURS + SHARED PATTERN)
-- ============================================================================
-- Adds nullable, case-insensitive unique `service_code` to `public.tours`
-- (reusable across future service tables via `public.normalize_service_code`),
-- plus an audited, concurrency-checked `admin_update_tour_service_code` RPC
-- for inline editing in the Bulk Price Editor matrix.

CREATE OR REPLACE FUNCTION public.normalize_service_code(p_code text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT NULLIF(pg_catalog.btrim(COALESCE(p_code, '')), '');
$$;

ALTER TABLE public.tours
  ADD COLUMN IF NOT EXISTS service_code text NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tours_service_code_chk'
      AND conrelid = 'public.tours'::regclass
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_service_code_chk
      CHECK (
        service_code IS NULL
        OR (
          pg_catalog.btrim(service_code) = service_code
          AND pg_catalog.char_length(service_code) BETWEEN 2 AND 80
          AND service_code ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$'
        )
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS tours_service_code_lower_uidx
  ON public.tours (pg_catalog.lower(service_code))
  WHERE service_code IS NOT NULL;

CREATE OR REPLACE FUNCTION public.admin_update_tour_service_code(
  p_tour_id uuid,
  p_service_code text DEFAULT NULL,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.tours;
  v_updated public.tours;
  v_new_code text;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND (
        public.current_user_has_permission('cms.content.manage')
        OR public.current_user_has_permission('tms.tours.manage')
      )
    )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_tour_id IS NULL THEN
    RAISE EXCEPTION 'invalid_tour_id' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.tours t
  WHERE t.id = p_tour_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'tour not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_expected_updated_at IS NOT NULL
     AND pg_catalog.abs(
       EXTRACT(EPOCH FROM (v_existing.updated_at - p_expected_updated_at))
     ) > 0.001 THEN
    RAISE EXCEPTION 'service_code_conflict' USING ERRCODE = '40001';
  END IF;

  v_new_code := public.normalize_service_code(p_service_code);

  IF v_existing.service_code IS NOT NULL AND v_new_code IS NULL THEN
    RAISE EXCEPTION 'service_code_cannot_be_cleared' USING ERRCODE = '22023';
  END IF;

  IF v_new_code IS NOT NULL AND (
    pg_catalog.char_length(v_new_code) NOT BETWEEN 2 AND 80
    OR v_new_code !~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$'
  ) THEN
    RAISE EXCEPTION 'invalid_service_code' USING ERRCODE = '22023';
  END IF;

  IF v_existing.service_code IS NOT DISTINCT FROM v_new_code THEN
    RETURN pg_catalog.jsonb_build_object(
      'id', v_existing.id,
      'service_code', v_existing.service_code,
      'updated_at', v_existing.updated_at
    );
  END IF;

  UPDATE public.tours
  SET
    service_code = v_new_code,
    updated_by = v_actor_id
  WHERE id = p_tour_id
  RETURNING * INTO v_updated;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.tour.service_code.update',
    'tours',
    v_updated.id::text,
    pg_catalog.jsonb_build_object(
      'slug', v_updated.slug,
      'before', v_existing.service_code,
      'after', v_updated.service_code
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', v_updated.id,
    'service_code', v_updated.service_code,
    'updated_at', v_updated.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_tour_service_code(uuid, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_tour_service_code(uuid, text, timestamptz) TO authenticated;

-- ============================================================================
-- PHASE 7b: BULK PRICE SUBMISSION SERVICE CODE ITEMS (DRAFT -> REVIEW -> APPROVE)
-- ============================================================================
-- Allows operator service_code edits inside the Bulk Price Matrix to go through
-- the exact same Draft -> Submit for Review -> Admin Approve atomic workflow.

CREATE TABLE IF NOT EXISTS public.bulk_price_submission_code_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.bulk_price_submissions(id) ON DELETE CASCADE,
  service_type text NOT NULL DEFAULT 'tour'
    CONSTRAINT bulk_price_sub_code_items_service_type_chk
      CHECK (service_type IN ('tour', 'package', 'hotel', 'transfer')),
  service_id uuid NOT NULL,
  tour_id uuid NULL REFERENCES public.tours(id) ON DELETE CASCADE,
  service_title_snapshot text NOT NULL
    CONSTRAINT bulk_price_sub_code_items_title_chk
      CHECK (pg_catalog.char_length(service_title_snapshot) BETWEEN 1 AND 240),
  original_service_code text NULL,
  proposed_service_code text NOT NULL
    CONSTRAINT bulk_price_sub_code_items_prop_code_chk
      CHECK (
        pg_catalog.btrim(proposed_service_code) = proposed_service_code
        AND pg_catalog.char_length(proposed_service_code) BETWEEN 2 AND 80
        AND proposed_service_code ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$'
      ),
  original_tour_updated_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bulk_price_sub_code_items_unique_service UNIQUE (submission_id, service_id)
);

CREATE INDEX IF NOT EXISTS bulk_price_sub_code_items_submission_idx
  ON public.bulk_price_submission_code_items (submission_id, service_id);

REVOKE ALL ON public.bulk_price_submission_code_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bulk_price_submission_code_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bulk_price_submission_code_items TO service_role;

ALTER TABLE public.bulk_price_submission_code_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bulk_price_sub_code_items_select_authorized ON public.bulk_price_submission_code_items;
CREATE POLICY bulk_price_sub_code_items_select_authorized
  ON public.bulk_price_submission_code_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bulk_price_submissions s
      WHERE s.id = bulk_price_submission_code_items.submission_id
    )
  );

DROP FUNCTION IF EXISTS public.admin_save_bulk_price_draft(uuid, text, text, text, jsonb);

CREATE OR REPLACE FUNCTION public.admin_save_bulk_price_draft(
  p_submission_id uuid DEFAULT NULL,
  p_service_type text DEFAULT 'tour',
  p_title text DEFAULT '',
  p_notes text DEFAULT '',
  p_items jsonb DEFAULT '[]'::jsonb,
  p_code_items jsonb DEFAULT '[]'::jsonb
)
RETURNS public.bulk_price_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_existing public.bulk_price_submissions;
  v_saved public.bulk_price_submissions;
  v_item jsonb;
  v_service_id uuid;
  v_tour_id uuid;
  v_config_id uuid;
  v_rule_id uuid;
  v_pax_index integer;
  v_prop_adult bigint;
  v_prop_child bigint;
  v_orig_ver integer;
  v_orig_adult bigint;
  v_orig_child bigint;
  v_orig_updated_at timestamptz;
  v_title_snap text;
  v_currency text;
  v_orig_code text;
  v_prop_code text;
  v_affected_services integer := 0;
  v_changed_items integer := 0;
  v_changed_codes integer := 0;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.edit')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'items must be a JSON array' USING ERRCODE = '22023';
  END IF;

  IF p_code_items IS NULL OR pg_catalog.jsonb_typeof(p_code_items) <> 'array' THEN
    RAISE EXCEPTION 'code_items must be a JSON array' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.jsonb_array_length(p_items) + pg_catalog.jsonb_array_length(p_code_items) < 1 THEN
    RAISE EXCEPTION 'at least one changed price or service code item is required' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_submission_id IS NOT NULL THEN
    SELECT *
    INTO v_existing
    FROM public.bulk_price_submissions s
    WHERE s.id = p_submission_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
    END IF;

    IF v_existing.status <> 'draft' THEN
      RAISE EXCEPTION 'only draft submissions can be edited' USING ERRCODE = '22023';
    END IF;

    UPDATE public.bulk_price_submissions
    SET
      title = COALESCE(NULLIF(pg_catalog.btrim(p_title), ''), title),
      notes = COALESCE(pg_catalog.btrim(p_notes), '')
    WHERE id = p_submission_id
    RETURNING * INTO v_saved;

    DELETE FROM public.bulk_price_submission_items
    WHERE submission_id = p_submission_id;

    DELETE FROM public.bulk_price_submission_code_items
    WHERE submission_id = p_submission_id;
  ELSE
    INSERT INTO public.bulk_price_submissions (
      service_type,
      title,
      notes,
      status,
      created_by,
      created_by_email
    )
    VALUES (
      COALESCE(NULLIF(pg_catalog.btrim(p_service_type), ''), 'tour'),
      COALESCE(NULLIF(pg_catalog.btrim(p_title), ''), 'Bulk Price Update'),
      COALESCE(pg_catalog.btrim(p_notes), ''),
      'draft',
      v_actor_id,
      v_actor_email
    )
    RETURNING * INTO v_saved;
  END IF;

  FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_items)
  LOOP
    v_service_id := (v_item->>'service_id')::uuid;
    v_tour_id := NULLIF(v_item->>'tour_id', '')::uuid;
    v_config_id := (v_item->>'pricing_config_id')::uuid;
    v_rule_id := (v_item->>'pricing_rule_id')::uuid;
    v_pax_index := (v_item->>'pax_index')::integer;
    v_prop_adult := (v_item->>'proposed_adult_price_minor')::bigint;
    v_prop_child := (v_item->>'proposed_child_price_minor')::bigint;
    v_orig_ver := COALESCE((v_item->>'original_config_version')::integer, 1);
    v_orig_adult := CASE WHEN v_item ? 'original_adult_price_minor' AND v_item->>'original_adult_price_minor' IS NOT NULL
                         THEN (v_item->>'original_adult_price_minor')::bigint ELSE NULL END;
    v_orig_child := CASE WHEN v_item ? 'original_child_price_minor' AND v_item->>'original_child_price_minor' IS NOT NULL
                         THEN (v_item->>'original_child_price_minor')::bigint ELSE NULL END;
    v_orig_updated_at := CASE WHEN v_item ? 'original_level_updated_at' AND NULLIF(v_item->>'original_level_updated_at', '') IS NOT NULL
                              THEN (v_item->>'original_level_updated_at')::timestamptz ELSE NULL END;
    v_title_snap := COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_title_snapshot'), ''), 'Tour');
    v_currency := COALESCE(NULLIF(pg_catalog.upper(pg_catalog.btrim(v_item->>'currency_code')), ''), 'USD');

    IF v_prop_adult < 0 OR v_prop_child < 0 THEN
      RAISE EXCEPTION 'proposed prices must be non-negative' USING ERRCODE = '22023';
    END IF;

    IF v_orig_adult IS NOT DISTINCT FROM v_prop_adult
       AND v_orig_child IS NOT DISTINCT FROM v_prop_child THEN
      CONTINUE;
    END IF;

    INSERT INTO public.bulk_price_submission_items (
      submission_id,
      service_type,
      service_id,
      tour_id,
      pricing_config_id,
      pricing_rule_id,
      service_title_snapshot,
      pax_index,
      currency_code,
      original_config_version,
      original_adult_price_minor,
      original_child_price_minor,
      original_level_updated_at,
      proposed_adult_price_minor,
      proposed_child_price_minor
    )
    VALUES (
      v_saved.id,
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_type'), ''), v_saved.service_type),
      v_service_id,
      v_tour_id,
      v_config_id,
      v_rule_id,
      v_title_snap,
      v_pax_index,
      v_currency,
      v_orig_ver,
      v_orig_adult,
      v_orig_child,
      v_orig_updated_at,
      v_prop_adult,
      v_prop_child
    );
  END LOOP;

  FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_code_items)
  LOOP
    v_service_id := (v_item->>'service_id')::uuid;
    v_tour_id := NULLIF(v_item->>'tour_id', '')::uuid;
    v_title_snap := COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_title_snapshot'), ''), 'Tour');
    v_orig_code := public.normalize_service_code(v_item->>'original_service_code');
    v_prop_code := public.normalize_service_code(v_item->>'proposed_service_code');
    v_orig_updated_at := CASE WHEN v_item ? 'original_tour_updated_at' AND NULLIF(v_item->>'original_tour_updated_at', '') IS NOT NULL
                              THEN (v_item->>'original_tour_updated_at')::timestamptz ELSE NULL END;

    IF v_prop_code IS NULL THEN
      RAISE EXCEPTION 'invalid_service_code' USING ERRCODE = '22023';
    END IF;

    IF v_orig_code IS NOT DISTINCT FROM v_prop_code THEN
      CONTINUE;
    END IF;

    INSERT INTO public.bulk_price_submission_code_items (
      submission_id,
      service_type,
      service_id,
      tour_id,
      service_title_snapshot,
      original_service_code,
      proposed_service_code,
      original_tour_updated_at
    )
    VALUES (
      v_saved.id,
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'service_type'), ''), v_saved.service_type),
      v_service_id,
      v_tour_id,
      v_title_snap,
      v_orig_code,
      v_prop_code,
      v_orig_updated_at
    );
  END LOOP;

  SELECT pg_catalog.count(*)::integer INTO v_changed_items
  FROM public.bulk_price_submission_items
  WHERE submission_id = v_saved.id;

  SELECT pg_catalog.count(*)::integer INTO v_changed_codes
  FROM public.bulk_price_submission_code_items
  WHERE submission_id = v_saved.id;

  IF (v_changed_items + v_changed_codes) < 1 THEN
    RAISE EXCEPTION 'no price or service code changes detected in draft' USING ERRCODE = '22023';
  END IF;

  SELECT pg_catalog.count(DISTINCT s_id)::integer INTO v_affected_services
  FROM (
    SELECT service_id AS s_id FROM public.bulk_price_submission_items WHERE submission_id = v_saved.id
    UNION
    SELECT service_id AS s_id FROM public.bulk_price_submission_code_items WHERE submission_id = v_saved.id
  ) combined;

  UPDATE public.bulk_price_submissions
  SET
    affected_service_count = v_affected_services,
    changed_item_count = v_changed_items + v_changed_codes
  WHERE id = v_saved.id
  RETURNING * INTO v_saved;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason,
    metadata
  )
  VALUES (
    v_saved.id,
    'draft_saved',
    CASE WHEN p_submission_id IS NULL THEN NULL ELSE 'draft' END,
    'draft',
    v_actor_id,
    v_actor_email,
    'Draft saved',
    pg_catalog.jsonb_build_object(
      'affected_service_count', v_affected_services,
      'changed_item_count', v_changed_items + v_changed_codes,
      'changed_price_count', v_changed_items,
      'changed_code_count', v_changed_codes
    )
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.draft_saved',
    'bulk_price_submissions',
    v_saved.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_saved.submission_code,
      'affected_service_count', v_affected_services,
      'changed_item_count', v_changed_items + v_changed_codes
    )
  );

  RETURN v_saved;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_bulk_price_draft(
  uuid, text, text, text, jsonb, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_bulk_price_draft(
  uuid, text, text, text, jsonb, jsonb
) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_approve_bulk_price_submission(
  p_submission_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_sub public.bulk_price_submissions;
  v_item record;
  v_code_item record;
  v_live_level public.tour_pricing_levels;
  v_live_tour public.tours;
  v_conflicts jsonb := '[]'::jsonb;
  v_applied_count integer := 0;
  v_audit_changes jsonb := '[]'::jsonb;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.bulk_pricing.review')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(p.email, '') INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor_id AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_sub
  FROM public.bulk_price_submissions s
  WHERE s.id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'submission not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_sub.status <> 'submitted' THEN
    RAISE EXCEPTION 'only submitted bulk price batches can be approved' USING ERRCODE = '22023';
  END IF;

  -- Step 1a: Lock & check live price rows for conflicts
  FOR v_item IN
    SELECT *
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
    ORDER BY i.pricing_rule_id, i.pax_index
  LOOP
    SELECT *
    INTO v_live_level
    FROM public.tour_pricing_levels l
    WHERE l.pricing_rule_id = v_item.pricing_rule_id
      AND l.pax_index = v_item.pax_index
    FOR UPDATE;

    IF FOUND THEN
      IF v_item.original_adult_price_minor IS DISTINCT FROM v_live_level.adult_price_minor
         OR v_item.original_child_price_minor IS DISTINCT FROM v_live_level.child_price_minor THEN
        v_conflicts := v_conflicts || pg_catalog.jsonb_build_object(
          'service_id', v_item.service_id,
          'service_title', v_item.service_title_snapshot,
          'pricing_rule_id', v_item.pricing_rule_id,
          'pax_index', v_item.pax_index,
          'expected_adult_price_minor', v_item.original_adult_price_minor,
          'live_adult_price_minor', v_live_level.adult_price_minor,
          'expected_child_price_minor', v_item.original_child_price_minor,
          'live_child_price_minor', v_live_level.child_price_minor
        );
      END IF;
    ELSE
      IF v_item.original_adult_price_minor IS NOT NULL
         OR v_item.original_child_price_minor IS NOT NULL THEN
        v_conflicts := v_conflicts || pg_catalog.jsonb_build_object(
          'service_id', v_item.service_id,
          'service_title', v_item.service_title_snapshot,
          'pricing_rule_id', v_item.pricing_rule_id,
          'pax_index', v_item.pax_index,
          'expected_adult_price_minor', v_item.original_adult_price_minor,
          'live_adult_price_minor', NULL,
          'expected_child_price_minor', v_item.original_child_price_minor,
          'live_child_price_minor', NULL
        );
      END IF;
    END IF;
  END LOOP;

  -- Step 1b: Lock & check live tour service_code rows for conflicts
  FOR v_code_item IN
    SELECT *
    FROM public.bulk_price_submission_code_items ci
    WHERE ci.submission_id = p_submission_id
    ORDER BY ci.service_id
  LOOP
    SELECT *
    INTO v_live_tour
    FROM public.tours t
    WHERE t.id = v_code_item.service_id
    FOR UPDATE;

    IF NOT FOUND OR v_live_tour.service_code IS DISTINCT FROM v_code_item.original_service_code THEN
      v_conflicts := v_conflicts || pg_catalog.jsonb_build_object(
        'service_id', v_code_item.service_id,
        'service_title', v_code_item.service_title_snapshot || ' (Service Code)',
        'pricing_rule_id', v_code_item.service_id,
        'pax_index', 0,
        'expected_adult_price_minor', NULL,
        'live_adult_price_minor', NULL,
        'expected_child_price_minor', NULL,
        'live_child_price_minor', NULL
      );
    END IF;
  END LOOP;

  IF pg_catalog.jsonb_array_length(v_conflicts) > 0 THEN
    INSERT INTO public.bulk_price_submission_history (
      submission_id,
      action,
      previous_status,
      new_status,
      actor_user_id,
      actor_email,
      reason,
      metadata
    )
    VALUES (
      v_sub.id,
      'conflict_blocked',
      'submitted',
      'submitted',
      v_actor_id,
      v_actor_email,
      'Approval blocked due to live price or service code conflict',
      pg_catalog.jsonb_build_object('conflicts', v_conflicts)
    );

    PERFORM public.internal_write_audit_log(
      v_actor_id,
      v_actor_email,
      'engine.bulk_pricing.conflict_blocked',
      'bulk_price_submissions',
      v_sub.id::text,
      pg_catalog.jsonb_build_object(
        'submission_code', v_sub.submission_code,
        'conflict_count', pg_catalog.jsonb_array_length(v_conflicts)
      )
    );

    RETURN pg_catalog.jsonb_build_object(
      'ok', false,
      'error', 'conflict',
      'conflicts', v_conflicts
    );
  END IF;

  -- Step 2a: Apply all approved price changes atomically
  FOR v_item IN
    SELECT *
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
    ORDER BY i.pricing_rule_id, i.pax_index
  LOOP
    INSERT INTO public.tour_pricing_levels (
      pricing_rule_id,
      tour_id,
      pax_index,
      adult_price_minor,
      child_price_minor,
      created_by,
      updated_by
    )
    VALUES (
      v_item.pricing_rule_id,
      v_item.tour_id,
      v_item.pax_index,
      v_item.proposed_adult_price_minor,
      v_item.proposed_child_price_minor,
      v_actor_id,
      v_actor_id
    )
    ON CONFLICT (pricing_rule_id, pax_index) DO UPDATE
    SET
      adult_price_minor = EXCLUDED.adult_price_minor,
      child_price_minor = EXCLUDED.child_price_minor,
      updated_by = v_actor_id;

    v_applied_count := v_applied_count + 1;
    v_audit_changes := v_audit_changes || pg_catalog.jsonb_build_object(
      'service_id', v_item.service_id,
      'pax_index', v_item.pax_index,
      'old_adult', v_item.original_adult_price_minor,
      'new_adult', v_item.proposed_adult_price_minor,
      'old_child', v_item.original_child_price_minor,
      'new_child', v_item.proposed_child_price_minor
    );
  END LOOP;

  -- Step 2b: Apply all approved service code changes atomically
  FOR v_code_item IN
    SELECT *
    FROM public.bulk_price_submission_code_items ci
    WHERE ci.submission_id = p_submission_id
    ORDER BY ci.service_id
  LOOP
    UPDATE public.tours
    SET
      service_code = v_code_item.proposed_service_code,
      updated_by = v_actor_id
    WHERE id = v_code_item.service_id;

    v_applied_count := v_applied_count + 1;
    v_audit_changes := v_audit_changes || pg_catalog.jsonb_build_object(
      'service_id', v_code_item.service_id,
      'old_service_code', v_code_item.original_service_code,
      'new_service_code', v_code_item.proposed_service_code
    );
  END LOOP;

  UPDATE public.service_pricing_configs
  SET
    version = version + 1,
    updated_by = v_actor_id
  WHERE id IN (
    SELECT DISTINCT i.pricing_config_id
    FROM public.bulk_price_submission_items i
    WHERE i.submission_id = p_submission_id
  );

  UPDATE public.bulk_price_submissions
  SET
    status = 'approved',
    reviewed_by = v_actor_id,
    reviewed_by_email = v_actor_email,
    reviewed_at = pg_catalog.now()
  WHERE id = p_submission_id;

  INSERT INTO public.bulk_price_submission_history (
    submission_id,
    action,
    previous_status,
    new_status,
    actor_user_id,
    actor_email,
    reason,
    metadata
  )
  VALUES (
    v_sub.id,
    'approved',
    'submitted',
    'approved',
    v_actor_id,
    v_actor_email,
    'Approved and applied atomically to live pricing & service codes',
    pg_catalog.jsonb_build_object('applied_count', v_applied_count)
  );

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'engine.bulk_pricing.approved',
    'bulk_price_submissions',
    v_sub.id::text,
    pg_catalog.jsonb_build_object(
      'submission_code', v_sub.submission_code,
      'applied_count', v_applied_count,
      'changes', v_audit_changes
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'applied_count', v_applied_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_approve_bulk_price_submission(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_approve_bulk_price_submission(uuid) TO authenticated;

-- ============================================================================
-- PHASE 8: STOREFRONT B2B AGENT SCOPED PRICING & AVAILABILITY EVALUATION RPCs
-- ============================================================================
-- Grants approved, active B2B agents and authorized staff read-only, single-
-- service, date-scoped access to published tour availability and pricing
-- evaluation data without weakening manager-only RLS on internal engine tables
-- and without exposing internal net supplier costs or admin configuration.

CREATE OR REPLACE FUNCTION public.current_user_is_eligible_storefront_buyer()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_account_type text;
  v_status text;
  v_has_tms_access boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  SELECT p.account_type, p.status
    INTO v_account_type, v_status
    FROM public.profiles p
   WHERE p.id = v_uid;

  IF NOT FOUND OR v_status IS DISTINCT FROM 'active' THEN
    RETURN false;
  END IF;

  IF v_account_type NOT IN ('staff', 'agent') THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.user_roles ur
      INNER JOIN public.roles r ON r.id = ur.role_id
     WHERE ur.user_id = v_uid
       AND r.is_active = true
       AND (
         r.slug = 'super_admin'
         OR r.portal = 'tms'
         OR r.slug IN (
           'operations_staff',
           'finance_staff',
           'agent_manager',
           'tms_admin',
           'tms_accounts',
           'tms_reservation',
           'b2b_agent'
         )
         OR EXISTS (
           SELECT 1
             FROM public.role_permissions rp
             INNER JOIN public.permissions perm ON perm.id = rp.permission_id
            WHERE rp.role_id = r.id
              AND (perm.code LIKE 'tms.%' OR perm.code = 'agents.manage')
         )
       )
  ) INTO v_has_tms_access;

  RETURN COALESCE(v_has_tms_access, false);
END;
$$;

REVOKE ALL ON FUNCTION public.current_user_is_eligible_storefront_buyer() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.current_user_has_mfa_aal2()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND pg_catalog.lower(
      pg_catalog.btrim(COALESCE(auth.jwt() ->> 'aal', ''))
    ) = 'aal2';
$$;

REVOKE ALL ON FUNCTION public.current_user_has_mfa_aal2() FROM PUBLIC, anon, authenticated, service_role;

-- Server-recorded MFA verification registry bound to Supabase auth session_id + user_id.
-- Enables PostgreSQL to independently verify NGK's custom Email OTP (and Super Admin
-- mfa_bypass) on direct PostgREST RPC calls with instant revocation and strict expiry,
-- without trusting browser cookies, request parameters, or user-editable metadata.
CREATE TABLE IF NOT EXISTS public.user_mfa_sessions (
  session_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('email_otp', 'mfa_bypass')),
  verified_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT user_mfa_sessions_expiry_bounds_chk
    CHECK (
      expires_at > verified_at
      AND expires_at <= verified_at + interval '12 hours'
    )
);

CREATE INDEX IF NOT EXISTS user_mfa_sessions_user_active_idx
  ON public.user_mfa_sessions (user_id, expires_at DESC)
  WHERE revoked_at IS NULL;

ALTER TABLE public.user_mfa_sessions ENABLE ROW LEVEL SECURITY;

-- Default deny for all client roles: zero policies and zero table grants.
REVOKE ALL ON TABLE public.user_mfa_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_mfa_sessions TO service_role;

DROP TRIGGER IF EXISTS user_mfa_sessions_set_updated_at ON public.user_mfa_sessions;
CREATE TRIGGER user_mfa_sessions_set_updated_at
  BEFORE UPDATE ON public.user_mfa_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.user_is_authorized_for_mfa_bypass(
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p_user_id IS NOT NULL
    AND EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = p_user_id
         AND p.status = 'active'
         AND p.account_type = 'staff'
         AND p.mfa_bypass = true
    )
    AND EXISTS (
      SELECT 1
        FROM public.user_roles ur
        INNER JOIN public.roles r ON r.id = ur.role_id
       WHERE ur.user_id = p_user_id
         AND r.is_active = true
         AND r.scope IN ('system', 'staff')
    );
$$;

REVOKE ALL ON FUNCTION public.user_is_authorized_for_mfa_bypass(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.profiles_revoke_mfa_sessions_on_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Non-active account status revokes ALL MFA sessions immediately (including email_otp)
  IF NEW.status IS DISTINCT FROM 'active' THEN
    UPDATE public.user_mfa_sessions
       SET revoked_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     WHERE user_id = NEW.id
       AND revoked_at IS NULL;
    RETURN NEW;
  END IF;

  -- Any account_type or MFA configuration change that removes bypass eligibility
  -- immediately revokes all mfa_bypass sessions for this user.
  IF (NEW.account_type IS DISTINCT FROM OLD.account_type)
     OR (NEW.mfa_bypass IS DISTINCT FROM OLD.mfa_bypass)
     OR (NEW.mfa_enabled IS DISTINCT FROM OLD.mfa_enabled) THEN
    IF NOT public.user_is_authorized_for_mfa_bypass(NEW.id) THEN
      UPDATE public.user_mfa_sessions
         SET revoked_at = pg_catalog.now(),
             updated_at = pg_catalog.now()
       WHERE user_id = NEW.id
         AND method = 'mfa_bypass'
         AND revoked_at IS NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.profiles_revoke_mfa_sessions_on_change() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS profiles_revoke_mfa_sessions_on_security_change ON public.profiles;
CREATE TRIGGER profiles_revoke_mfa_sessions_on_security_change
  AFTER UPDATE OF status, account_type, mfa_enabled, mfa_bypass ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.profiles_revoke_mfa_sessions_on_change();

CREATE OR REPLACE FUNCTION public.user_roles_revoke_mfa_bypass_on_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.user_is_authorized_for_mfa_bypass(OLD.user_id) THEN
    UPDATE public.user_mfa_sessions
       SET revoked_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     WHERE user_id = OLD.user_id
       AND method = 'mfa_bypass'
       AND revoked_at IS NULL;
  END IF;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.user_roles_revoke_mfa_bypass_on_delete() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS user_roles_revoke_mfa_bypass_on_delete ON public.user_roles;
CREATE TRIGGER user_roles_revoke_mfa_bypass_on_delete
  AFTER DELETE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.user_roles_revoke_mfa_bypass_on_delete();

CREATE OR REPLACE FUNCTION public.roles_revoke_mfa_bypass_on_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (OLD.is_active = true AND NEW.is_active IS DISTINCT FROM true)
     OR (OLD.scope IN ('system', 'staff') AND NEW.scope NOT IN ('system', 'staff')) THEN
    UPDATE public.user_mfa_sessions s
       SET revoked_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     WHERE s.method = 'mfa_bypass'
       AND s.revoked_at IS NULL
       AND EXISTS (
         SELECT 1
           FROM public.user_roles ur
          WHERE ur.user_id = s.user_id
            AND ur.role_id = NEW.id
       )
       AND NOT public.user_is_authorized_for_mfa_bypass(s.user_id);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.roles_revoke_mfa_bypass_on_change() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS roles_revoke_mfa_bypass_on_change ON public.roles;
CREATE TRIGGER roles_revoke_mfa_bypass_on_change
  AFTER UPDATE OF is_active, scope ON public.roles
  FOR EACH ROW
  EXECUTE FUNCTION public.roles_revoke_mfa_bypass_on_change();

CREATE OR REPLACE FUNCTION public.current_user_has_verified_mfa()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session_id_text text;
  v_session_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  -- 1. Native Supabase MFA (TOTP / WebAuthn -> JWT aal2) is always accepted
  IF public.current_user_has_mfa_aal2() THEN
    RETURN true;
  END IF;

  -- 2. Database-verified NGK Email OTP / strict staff-only mfa_bypass session
  --    bound to the cryptographically signed JWT session_id + auth.uid()
  v_session_id_text := pg_catalog.btrim(COALESCE(auth.jwt() ->> 'session_id', ''));
  IF v_session_id_text = ''
     OR v_session_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;

  v_session_id := v_session_id_text::uuid;

  RETURN EXISTS (
    SELECT 1
      FROM public.user_mfa_sessions s
      INNER JOIN public.profiles p ON p.id = s.user_id
     WHERE s.session_id = v_session_id
       AND s.user_id = v_uid
       AND s.revoked_at IS NULL
       AND s.expires_at > pg_catalog.now()
       AND p.status = 'active'
       AND (
         s.method = 'email_otp'
         OR (
           s.method = 'mfa_bypass'
           AND public.user_is_authorized_for_mfa_bypass(v_uid)
         )
       )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.current_user_has_verified_mfa() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.auth_is_current_mfa_verified()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.current_user_has_verified_mfa();
$$;

REVOKE ALL ON FUNCTION public.auth_is_current_mfa_verified() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.auth_is_current_mfa_verified() TO authenticated;

-- Architectural note on auth.sessions:
-- Supabase managed PostgreSQL does not guarantee SELECT/REFERENCES privileges on
-- GoTrue's internal auth.sessions table for the postgres migration role, so this
-- function intentionally does not query auth.sessions or request elevated
-- cross-schema grants. Instead:
--   1. Only service_role may execute this function (revoked from all client roles),
--      after the Next.js server cryptographically verifies the bearer token via
--      supabase.auth.getUser(accessToken) and completes email OTP / staff bypass checks.
--   2. Every subsequent read in current_user_has_verified_mfa() binds the row to
--      the PostgREST-verified JWT claims auth.uid() and auth.jwt() ->> 'session_id'.
--   3. Existing sessions are never extended on repeated calls; revoked and expired
--      sessions are rejected with SQLSTATE 42501.
CREATE OR REPLACE FUNCTION public.auth_record_user_mfa_verification(
  p_user_id uuid,
  p_session_id uuid,
  p_method text,
  p_ttl_seconds integer DEFAULT 43200
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_existing public.user_mfa_sessions%ROWTYPE;
  v_now timestamptz := pg_catalog.now();
  v_expires_at timestamptz;
BEGIN
  IF p_user_id IS NULL OR p_session_id IS NULL THEN
    RAISE EXCEPTION 'invalid_mfa_session' USING ERRCODE = '22023';
  END IF;

  IF p_method IS NULL OR p_method NOT IN ('email_otp', 'mfa_bypass') THEN
    RAISE EXCEPTION 'invalid_mfa_method' USING ERRCODE = '22023';
  END IF;

  IF p_ttl_seconds IS NULL OR p_ttl_seconds < 60 OR p_ttl_seconds > 43200 THEN
    RAISE EXCEPTION 'invalid_mfa_ttl' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_profile
    FROM public.profiles p
   WHERE p.id = p_user_id
     AND p.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Strict staff-only mfa_bypass policy: never allow agents or mfa_enabled=false alone
  IF p_method = 'mfa_bypass'
     AND NOT public.user_is_authorized_for_mfa_bypass(p_user_id) THEN
    RAISE EXCEPTION 'mfa_bypass_not_permitted' USING ERRCODE = '42501';
  END IF;

  -- Lock any existing row for this session_id: enforce anti-replay and never extend original expiry
  SELECT *
    INTO v_existing
    FROM public.user_mfa_sessions s
   WHERE s.session_id = p_session_id
   FOR UPDATE;

  IF FOUND THEN
    IF v_existing.revoked_at IS NOT NULL OR v_existing.user_id IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'mfa_session_revoked' USING ERRCODE = '42501';
    END IF;
    IF v_existing.expires_at <= v_now THEN
      RAISE EXCEPTION 'mfa_session_expired' USING ERRCODE = '42501';
    END IF;
    -- Idempotent return without extending original expires_at / verified_at
    RETURN pg_catalog.jsonb_build_object(
      'session_id', v_existing.session_id,
      'verified_at', v_existing.verified_at,
      'expires_at', v_existing.expires_at,
      'method', v_existing.method
    );
  END IF;

  v_expires_at := v_now + pg_catalog.make_interval(secs => p_ttl_seconds);

  INSERT INTO public.user_mfa_sessions (
    session_id,
    user_id,
    method,
    verified_at,
    expires_at,
    revoked_at
  )
  VALUES (
    p_session_id,
    p_user_id,
    p_method,
    v_now,
    v_expires_at,
    NULL
  )
  ON CONFLICT (session_id) DO NOTHING;

  IF NOT FOUND THEN
    SELECT *
      INTO v_existing
      FROM public.user_mfa_sessions s
     WHERE s.session_id = p_session_id;
    IF NOT FOUND OR v_existing.revoked_at IS NOT NULL OR v_existing.user_id IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'mfa_session_revoked' USING ERRCODE = '42501';
    END IF;
    IF v_existing.expires_at <= v_now THEN
      RAISE EXCEPTION 'mfa_session_expired' USING ERRCODE = '42501';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'session_id', v_existing.session_id,
      'verified_at', v_existing.verified_at,
      'expires_at', v_existing.expires_at,
      'method', v_existing.method
    );
  END IF;

  DELETE FROM public.user_mfa_sessions
   WHERE user_id = p_user_id
     AND expires_at < v_now - interval '24 hours';

  PERFORM public.internal_write_audit_log(
    p_user_id,
    v_profile.email,
    'auth.mfa.verified',
    'user_mfa_session',
    p_session_id::text,
    pg_catalog.jsonb_build_object(
      'method', p_method,
      'expires_at', v_expires_at
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'session_id', p_session_id,
    'verified_at', v_now,
    'expires_at', v_expires_at,
    'method', p_method
  );
END;
$$;

REVOKE ALL ON FUNCTION public.auth_record_user_mfa_verification(uuid, uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_record_user_mfa_verification(uuid, uuid, text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.auth_revoke_current_mfa_session()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session_id_text text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  v_session_id_text := pg_catalog.btrim(COALESCE(auth.jwt() ->> 'session_id', ''));
  IF v_session_id_text = ''
     OR v_session_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN;
  END IF;

  UPDATE public.user_mfa_sessions
     SET revoked_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   WHERE session_id = v_session_id_text::uuid
     AND user_id = v_uid
     AND revoked_at IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.auth_revoke_current_mfa_session() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.auth_revoke_current_mfa_session() TO authenticated;

CREATE OR REPLACE FUNCTION public.auth_revoke_user_mfa_sessions(
  p_user_id uuid,
  p_session_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN 0;
  END IF;

  IF p_session_id IS NOT NULL THEN
    UPDATE public.user_mfa_sessions
       SET revoked_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     WHERE user_id = p_user_id
       AND session_id = p_session_id
       AND revoked_at IS NULL;
  ELSE
    UPDATE public.user_mfa_sessions
       SET revoked_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     WHERE user_id = p_user_id
       AND revoked_at IS NULL;
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  IF v_count > 0 THEN
    PERFORM public.internal_write_audit_log(
      p_user_id,
      (SELECT p.email FROM public.profiles p WHERE p.id = p_user_id),
      'auth.mfa.revoked',
      'user_mfa_session',
      COALESCE(p_session_id::text, p_user_id::text),
      pg_catalog.jsonb_build_object(
        'revoked_count', v_count,
        'scope', CASE WHEN p_session_id IS NOT NULL THEN 'single_session' ELSE 'all_sessions' END
      )
    );
  END IF;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.auth_revoke_user_mfa_sessions(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_revoke_user_mfa_sessions(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.storefront_get_service_availability_context(
  p_service_type text,
  p_service_id uuid,
  p_service_date date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_defaults public.engine_global_defaults%ROWTYPE;
  v_config public.service_availability_configs%ROWTYPE;
  v_has_config boolean := false;
  v_rules jsonb := '[]'::jsonb;
  v_custom_settings jsonb := '{}'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.current_user_has_verified_mfa() THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.current_user_is_eligible_storefront_buyer() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Restrict to 'tour' until publication guards exist for other service categories
  IF p_service_type IS DISTINCT FROM 'tour' THEN
    RAISE EXCEPTION 'invalid_service_type' USING ERRCODE = '22023';
  END IF;

  IF p_service_id IS NULL OR p_service_date IS NULL THEN
    RAISE EXCEPTION 'invalid_availability_request' USING ERRCODE = '22023';
  END IF;

  -- Published-only guard for tours (draft/archived tours must never leak availability)
  PERFORM 1
    FROM public.tours t
   WHERE t.id = p_service_id
     AND t.status = 'published';
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT *
    INTO v_defaults
    FROM public.engine_global_defaults d
   WHERE d.scope = 'global'
   LIMIT 1;

  SELECT *
    INTO v_config
    FROM public.service_availability_configs c
   WHERE c.service_type = p_service_type
     AND c.service_id = p_service_id
   LIMIT 1;

  v_has_config := FOUND;

  IF v_has_config THEN
    -- Explicit allowlist projection for custom_settings: strip internal notes, net costs, and supplier keys
    IF pg_catalog.jsonb_typeof(v_config.custom_settings) = 'object' THEN
      IF (v_config.custom_settings -> 'defaultOpenStatus') IS NOT NULL THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'defaultOpenStatus', v_config.custom_settings -> 'defaultOpenStatus'
        );
      END IF;
      IF (v_config.custom_settings -> 'allWeekdays') IS NOT NULL THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'allWeekdays', v_config.custom_settings -> 'allWeekdays'
        );
      END IF;
      IF (v_config.custom_settings -> 'allowedWeekdays') IS NOT NULL THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'allowedWeekdays', v_config.custom_settings -> 'allowedWeekdays'
        );
      END IF;
      IF (v_config.custom_settings -> 'allMonths') IS NOT NULL THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'allMonths', v_config.custom_settings -> 'allMonths'
        );
      END IF;
      IF (v_config.custom_settings -> 'allowedMonths') IS NOT NULL THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'allowedMonths', v_config.custom_settings -> 'allowedMonths'
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.custom_settings -> 'periodRules') = 'array' THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'periodRules',
          COALESCE(
            (
              SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', elem -> 'id',
                  'label', elem -> 'label',
                  'status', elem -> 'status',
                  'startDate', elem -> 'startDate',
                  'endDate', elem -> 'endDate',
                  'isActive', elem -> 'isActive'
                )
              )
              FROM pg_catalog.jsonb_array_elements(v_config.custom_settings -> 'periodRules') AS elem
              WHERE pg_catalog.jsonb_typeof(elem) = 'object'
            ),
            '[]'::jsonb
          )
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.custom_settings -> 'recurringRules') = 'array' THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'recurringRules',
          COALESCE(
            (
              SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', elem -> 'id',
                  'label', elem -> 'label',
                  'status', elem -> 'status',
                  'allWeekdays', elem -> 'allWeekdays',
                  'weekdays', elem -> 'weekdays',
                  'allMonths', elem -> 'allMonths',
                  'months', elem -> 'months',
                  'startDate', elem -> 'startDate',
                  'endDate', elem -> 'endDate',
                  'isActive', elem -> 'isActive'
                )
              )
              FROM pg_catalog.jsonb_array_elements(v_config.custom_settings -> 'recurringRules') AS elem
              WHERE pg_catalog.jsonb_typeof(elem) = 'object'
            ),
            '[]'::jsonb
          )
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.custom_settings -> 'closureRules') = 'array' THEN
        v_custom_settings := v_custom_settings || pg_catalog.jsonb_build_object(
          'closureRules',
          COALESCE(
            (
              SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', elem -> 'id',
                  'label', elem -> 'label',
                  'startDate', elem -> 'startDate',
                  'endDate', elem -> 'endDate',
                  'reason', elem -> 'reason',
                  'isActive', elem -> 'isActive'
                )
              )
              FROM pg_catalog.jsonb_array_elements(v_config.custom_settings -> 'closureRules') AS elem
              WHERE pg_catalog.jsonb_typeof(elem) = 'object'
            ),
            '[]'::jsonb
          )
        );
      END IF;
    END IF;

    -- Availability rule metadata is omitted (not consumed by storefront evaluator)
    SELECT COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', r.id,
          'availability_config_id', r.availability_config_id,
          'rule_type', r.rule_type,
          'start_date', r.start_date,
          'end_date', r.end_date,
          'days_of_week', r.days_of_week,
          'capacity_override', r.capacity_override,
          'cutoff_hours_override', r.cutoff_hours_override,
          'priority', r.priority,
          'reason', r.reason,
          'is_active', r.is_active,
          'metadata', '{}'::jsonb,
          'created_at', r.created_at,
          'updated_at', r.updated_at
        )
        ORDER BY r.priority ASC, r.start_date ASC
      ),
      '[]'::jsonb
    )
      INTO v_rules
      FROM public.service_availability_rules r
     WHERE r.availability_config_id = v_config.id
       AND r.is_active = true
       AND r.start_date <= p_service_date
       AND r.end_date >= p_service_date;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'defaults', CASE
      WHEN v_defaults.id IS NULL THEN NULL
      ELSE pg_catalog.jsonb_build_object(
        'base_currency', v_defaults.base_currency,
        'default_timezone', v_defaults.default_timezone,
        'default_cancellation_policy_id', v_defaults.default_cancellation_policy_id,
        'default_hold_minutes', v_defaults.default_hold_minutes,
        'default_cutoff_hours', v_defaults.default_cutoff_hours,
        'default_tax_rate_bps', v_defaults.default_tax_rate_bps,
        'tax_inclusive', v_defaults.tax_inclusive,
        'default_confirmation_mode', v_defaults.default_confirmation_mode,
        'default_tour_pricing_levels', v_defaults.default_tour_pricing_levels,
        'default_is_refundable', v_defaults.default_is_refundable
      )
    END,
    'config', CASE
      WHEN NOT v_has_config THEN NULL
      ELSE pg_catalog.jsonb_build_object(
        'id', v_config.id,
        'service_type', v_config.service_type,
        'service_id', v_config.service_id,
        'tour_id', v_config.tour_id,
        'availability_mode', v_config.availability_mode,
        'use_global_defaults', v_config.use_global_defaults,
        'timezone', v_config.timezone,
        'cutoff_hours', v_config.cutoff_hours,
        'min_advance_days', v_config.min_advance_days,
        'max_advance_days', v_config.max_advance_days,
        'default_capacity', v_config.default_capacity,
        'operating_days', v_config.operating_days,
        'is_active', v_config.is_active,
        'custom_settings', v_custom_settings,
        'created_at', v_config.created_at,
        'updated_at', v_config.updated_at
      )
    END,
    'rules', v_rules
  );
END;
$$;

REVOKE ALL ON FUNCTION public.storefront_get_service_availability_context(text, uuid, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.storefront_get_service_availability_context(text, uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.storefront_get_tour_pricing_context(
  p_tour_id uuid,
  p_service_date date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_defaults public.engine_global_defaults%ROWTYPE;
  v_config public.service_pricing_configs%ROWTYPE;
  v_has_config boolean := false;
  v_rules jsonb := '[]'::jsonb;
  v_levels jsonb := '[]'::jsonb;
  v_global_windows jsonb := '[]'::jsonb;
  v_service_windows jsonb := '[]'::jsonb;
  v_override_settings jsonb := '{}'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.current_user_has_verified_mfa() THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.current_user_is_eligible_storefront_buyer() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_tour_id IS NULL OR p_service_date IS NULL THEN
    RAISE EXCEPTION 'invalid_pricing_request' USING ERRCODE = '22023';
  END IF;

  -- Published-only guard: never expose pricing for draft or archived tours
  PERFORM 1
    FROM public.tours t
   WHERE t.id = p_tour_id
     AND t.status = 'published';
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT *
    INTO v_defaults
    FROM public.engine_global_defaults d
   WHERE d.scope = 'global'
   LIMIT 1;

  SELECT *
    INTO v_config
    FROM public.service_pricing_configs c
   WHERE c.service_type = 'tour'
     AND c.service_id = p_tour_id
   LIMIT 1;

  v_has_config := FOUND;

  -- Date-scoped active rules; omits internal net costs and allowlists JSONB metadata/override_settings
  IF v_has_config THEN
    IF pg_catalog.jsonb_typeof(v_config.override_settings) = 'object' THEN
      IF pg_catalog.jsonb_typeof(v_config.override_settings -> 'passengerTypes') = 'object' THEN
        v_override_settings := v_override_settings || pg_catalog.jsonb_build_object(
          'passengerTypes',
          pg_catalog.jsonb_build_object(
            'allowAdults', (v_config.override_settings -> 'passengerTypes') -> 'allowAdults',
            'allowChildren', (v_config.override_settings -> 'passengerTypes') -> 'allowChildren',
            'allowInfants', (v_config.override_settings -> 'passengerTypes') -> 'allowInfants'
          )
        );
      END IF;
      IF (v_config.override_settings -> 'useGlobalAdjustments') IS NOT NULL THEN
        v_override_settings := v_override_settings || pg_catalog.jsonb_build_object(
          'useGlobalAdjustments', v_config.override_settings -> 'useGlobalAdjustments'
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.override_settings -> 'priceAdjustments') = 'array' THEN
        v_override_settings := v_override_settings || pg_catalog.jsonb_build_object(
          'priceAdjustments',
          COALESCE(
            (
              SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', elem -> 'id',
                  'name', elem -> 'name',
                  'kind', elem -> 'kind',
                  'valueType', elem -> 'valueType',
                  'direction', elem -> 'direction',
                  'percentageBps', elem -> 'percentageBps',
                  'fixedAmountMinor', elem -> 'fixedAmountMinor',
                  'startDate', elem -> 'startDate',
                  'endDate', elem -> 'endDate',
                  'weekdays', elem -> 'weekdays',
                  'months', elem -> 'months',
                  'isActive', elem -> 'isActive'
                )
              )
              FROM pg_catalog.jsonb_array_elements(v_config.override_settings -> 'priceAdjustments') AS elem
              WHERE pg_catalog.jsonb_typeof(elem) = 'object'
            ),
            '[]'::jsonb
          )
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.override_settings -> 'discount') = 'object' THEN
        v_override_settings := v_override_settings || pg_catalog.jsonb_build_object(
          'discount',
          pg_catalog.jsonb_build_object(
            'name', (v_config.override_settings -> 'discount') -> 'name',
            'valueType', (v_config.override_settings -> 'discount') -> 'valueType',
            'percentageBps', (v_config.override_settings -> 'discount') -> 'percentageBps',
            'fixedAmountMinor', (v_config.override_settings -> 'discount') -> 'fixedAmountMinor',
            'startDate', (v_config.override_settings -> 'discount') -> 'startDate',
            'endDate', (v_config.override_settings -> 'discount') -> 'endDate',
            'weekdays', (v_config.override_settings -> 'discount') -> 'weekdays',
            'isActive', (v_config.override_settings -> 'discount') -> 'isActive'
          )
        );
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.override_settings -> 'extras') = 'array' THEN
        v_override_settings := v_override_settings || pg_catalog.jsonb_build_object(
          'extras',
          COALESCE(
            (
              SELECT pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', elem -> 'id',
                  'name', elem -> 'name',
                  'description', elem -> 'description',
                  'unitPriceMinor', elem -> 'unitPriceMinor',
                  'minQuantity', elem -> 'minQuantity',
                  'maxQuantity', elem -> 'maxQuantity',
                  'isActive', elem -> 'isActive'
                )
              )
              FROM pg_catalog.jsonb_array_elements(v_config.override_settings -> 'extras') AS elem
              WHERE pg_catalog.jsonb_typeof(elem) = 'object'
            ),
            '[]'::jsonb
          )
        );
      END IF;
    END IF;

    SELECT COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', r.id,
          'pricing_config_id', r.pricing_config_id,
          'tour_id', r.tour_id,
          'rule_name', r.rule_name,
          'pricing_model', r.pricing_model,
          'valid_from', r.valid_from,
          'valid_to', r.valid_to,
          'days_of_week', r.days_of_week,
          'min_pax', r.min_pax,
          'max_pax', r.max_pax,
          'adult_price_minor', r.adult_price_minor,
          'child_price_minor', r.child_price_minor,
          'infant_price_minor', r.infant_price_minor,
          'group_price_minor', r.group_price_minor,
          'priority', r.priority,
          'is_active', r.is_active,
          'metadata', CASE
            WHEN pg_catalog.jsonb_typeof(r.metadata) = 'object'
             AND pg_catalog.jsonb_typeof(r.metadata -> 'tiers') = 'array'
            THEN pg_catalog.jsonb_build_object(
              'tiers',
              COALESCE(
                (
                  SELECT pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                      'minPax', tier_elem -> 'minPax',
                      'maxPax', tier_elem -> 'maxPax',
                      'priceMinor', tier_elem -> 'priceMinor'
                    )
                  )
                  FROM pg_catalog.jsonb_array_elements(r.metadata -> 'tiers') AS tier_elem
                  WHERE pg_catalog.jsonb_typeof(tier_elem) = 'object'
                ),
                '[]'::jsonb
              )
            )
            ELSE '{}'::jsonb
          END,
          'created_at', r.created_at,
          'updated_at', r.updated_at
        )
        ORDER BY r.priority ASC, r.created_at ASC
      ),
      '[]'::jsonb
    )
      INTO v_rules
      FROM public.tour_pricing_rules r
     WHERE r.tour_id = p_tour_id
       AND r.is_active = true
       AND (r.valid_from IS NULL OR r.valid_from <= p_service_date)
       AND (r.valid_to IS NULL OR r.valid_to >= p_service_date);

    -- Levels scoped to matching active rules; omits internal net costs
    SELECT COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', l.id,
          'pricing_rule_id', l.pricing_rule_id,
          'tour_id', l.tour_id,
          'pax_index', l.pax_index,
          'adult_price_minor', l.adult_price_minor,
          'child_price_minor', l.child_price_minor,
          'infant_price_minor', l.infant_price_minor,
          'created_at', l.created_at,
          'updated_at', l.updated_at
        )
        ORDER BY l.pax_index ASC
      ),
      '[]'::jsonb
    )
      INTO v_levels
      FROM public.tour_pricing_levels l
      INNER JOIN public.tour_pricing_rules r ON r.id = l.pricing_rule_id
     WHERE l.tour_id = p_tour_id
       AND r.is_active = true
       AND (r.valid_from IS NULL OR r.valid_from <= p_service_date)
       AND (r.valid_to IS NULL OR r.valid_to >= p_service_date);

    SELECT COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', w.id,
          'owner_type', w.owner_type,
          'default_scope', w.default_scope,
          'pricing_config_id', w.pricing_config_id,
          'hours_before_start', w.hours_before_start,
          'charge_type', w.charge_type,
          'charge_percentage_bps', w.charge_percentage_bps,
          'charge_fixed_minor', w.charge_fixed_minor,
          'currency_code', w.currency_code,
          'description', w.description,
          'sort_order', w.sort_order,
          'is_active', w.is_active,
          'created_at', w.created_at,
          'updated_at', w.updated_at
        )
        ORDER BY w.hours_before_start ASC, w.sort_order ASC
      ),
      '[]'::jsonb
    )
      INTO v_service_windows
      FROM public.cancellation_policy_windows w
     WHERE w.owner_type = 'service_override'
       AND w.pricing_config_id = v_config.id
       AND w.is_active = true;
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', w.id,
        'owner_type', w.owner_type,
        'default_scope', w.default_scope,
        'pricing_config_id', w.pricing_config_id,
        'hours_before_start', w.hours_before_start,
        'charge_type', w.charge_type,
        'charge_percentage_bps', w.charge_percentage_bps,
        'charge_fixed_minor', w.charge_fixed_minor,
        'currency_code', w.currency_code,
        'description', w.description,
        'sort_order', w.sort_order,
        'is_active', w.is_active,
        'created_at', w.created_at,
        'updated_at', w.updated_at
      )
      ORDER BY w.hours_before_start ASC, w.sort_order ASC
    ),
    '[]'::jsonb
  )
    INTO v_global_windows
    FROM public.cancellation_policy_windows w
   WHERE w.owner_type = 'global_default'
     AND w.default_scope = 'global'
     AND w.is_active = true;

  RETURN pg_catalog.jsonb_build_object(
    'defaults', CASE
      WHEN v_defaults.id IS NULL THEN NULL
      ELSE pg_catalog.jsonb_build_object(
        'base_currency', v_defaults.base_currency,
        'default_timezone', v_defaults.default_timezone,
        'default_cancellation_policy_id', v_defaults.default_cancellation_policy_id,
        'default_hold_minutes', v_defaults.default_hold_minutes,
        'default_cutoff_hours', v_defaults.default_cutoff_hours,
        'default_tax_rate_bps', v_defaults.default_tax_rate_bps,
        'tax_inclusive', v_defaults.tax_inclusive,
        'default_confirmation_mode', v_defaults.default_confirmation_mode,
        'default_tour_pricing_levels', v_defaults.default_tour_pricing_levels,
        'default_is_refundable', v_defaults.default_is_refundable
      )
    END,
    'config', CASE
      WHEN NOT v_has_config THEN NULL
      ELSE pg_catalog.jsonb_build_object(
        'id', v_config.id,
        'service_type', v_config.service_type,
        'service_id', v_config.service_id,
        'tour_id', v_config.tour_id,
        'currency_code', v_config.currency_code,
        'use_global_defaults', v_config.use_global_defaults,
        'tax_rate_bps', v_config.tax_rate_bps,
        'tax_inclusive', v_config.tax_inclusive,
        'cancellation_policy_id', v_config.cancellation_policy_id,
        'tour_pricing_level_count', v_config.tour_pricing_level_count,
        'is_refundable', v_config.is_refundable,
        'use_global_cancellation_policy', v_config.use_global_cancellation_policy,
        'is_active', v_config.is_active,
        'version', v_config.version,
        'override_settings', v_override_settings,
        'created_at', v_config.created_at,
        'updated_at', v_config.updated_at
      )
    END,
    'rules', v_rules,
    'levels', v_levels,
    'global_cancellation_windows', v_global_windows,
    'service_cancellation_windows', v_service_windows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.storefront_get_tour_pricing_context(uuid, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.storefront_get_tour_pricing_context(uuid, date) TO authenticated;

-- Hardened portal user updater: protects agent MFA (mfa_enabled=true, mfa_bypass=false)
-- and restricts staff mfa_bypass to Super Admin + active authorized staff/system roles.
CREATE OR REPLACE FUNCTION public.admin_update_portal_user(
  p_user_id uuid,
  p_full_name text,
  p_status text,
  p_role_ids uuid[],
  p_mfa_enabled boolean DEFAULT true,
  p_mfa_bypass boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_is_super_admin boolean;
  v_clean_name text;
  v_target_account_type text;
  v_target_is_super_admin boolean;
  v_role_id uuid;
  v_role_slug text;
  v_role_scope text;
  v_role_active boolean;
  v_desired_ids uuid[];
  v_mfa_enabled boolean;
  v_mfa_bypass boolean;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_has_cms_access()
    AND public.current_user_has_permission('users.manage')
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions to update portal users' USING ERRCODE = '42501';
  END IF;

  v_is_super_admin := public.current_user_is_super_admin();
  v_clean_name := pg_catalog.btrim(COALESCE(p_full_name, ''));
  v_desired_ids := COALESCE(p_role_ids, ARRAY[]::uuid[]);
  v_mfa_enabled := COALESCE(p_mfa_enabled, true);
  v_mfa_bypass := COALESCE(p_mfa_bypass, false);

  IF pg_catalog.char_length(v_clean_name) < 2 OR pg_catalog.char_length(v_clean_name) > 120 THEN
    RAISE EXCEPTION 'Full name must be between 2 and 120 characters' USING ERRCODE = '22023';
  END IF;

  IF p_status NOT IN ('invited', 'active', 'suspended', 'deactivated') THEN
    RAISE EXCEPTION 'Invalid account status' USING ERRCODE = '22023';
  END IF;

  SELECT p.account_type
    INTO v_target_account_type
    FROM public.profiles p
   WHERE p.id = p_user_id;

  IF v_target_account_type IS NULL OR v_target_account_type NOT IN ('staff', 'agent') THEN
    RAISE EXCEPTION 'Target portal user not found' USING ERRCODE = '23503';
  END IF;

  -- Agents must always keep email OTP enabled and may never use MFA bypass.
  IF v_target_account_type = 'agent' THEN
    IF v_mfa_enabled IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Email OTP MFA is mandatory for agent accounts and cannot be disabled' USING ERRCODE = '42501';
    END IF;
    IF v_mfa_bypass THEN
      RAISE EXCEPTION 'MFA bypass is not permitted for agent accounts' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_mfa_bypass AND NOT v_is_super_admin THEN
    RAISE EXCEPTION 'Only Super Admin may enable MFA bypass' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.user_roles ur
      INNER JOIN public.roles r ON r.id = ur.role_id
     WHERE ur.user_id = p_user_id
       AND r.slug = 'super_admin'
  ) INTO v_target_is_super_admin;

  IF v_target_is_super_admin AND NOT v_is_super_admin THEN
    RAISE EXCEPTION 'Only Super Admin may modify a Super Admin account' USING ERRCODE = '42501';
  END IF;

  FOREACH v_role_id IN ARRAY v_desired_ids LOOP
    SELECT r.slug, r.scope, r.is_active
      INTO v_role_slug, v_role_scope, v_role_active
      FROM public.roles r
     WHERE r.id = v_role_id;

    IF v_role_slug IS NULL THEN
      RAISE EXCEPTION 'Referenced role does not exist' USING ERRCODE = '23503';
    END IF;
    IF v_role_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Inactive roles cannot be assigned' USING ERRCODE = '42501';
    END IF;
    IF v_role_scope IS DISTINCT FROM v_target_account_type
       AND NOT (v_role_scope = 'system' AND v_target_account_type = 'staff') THEN
      RAISE EXCEPTION 'Role scope must match target account type' USING ERRCODE = 'P0001';
    END IF;
    IF v_role_slug = 'super_admin' AND NOT v_is_super_admin THEN
      RAISE EXCEPTION 'Only Super Admin may assign the super_admin role' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  IF v_mfa_bypass AND NOT EXISTS (
    SELECT 1
      FROM public.roles r
     WHERE r.id = ANY(v_desired_ids)
       AND r.is_active = true
       AND r.scope IN ('system', 'staff')
  ) THEN
    RAISE EXCEPTION 'MFA bypass requires at least one active authorized staff role' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.set_config('ngk.internal_admin_rpc', '1', true);

  UPDATE public.profiles
     SET full_name = v_clean_name,
         status = p_status,
         mfa_enabled = v_mfa_enabled,
         mfa_bypass = v_mfa_bypass
   WHERE id = p_user_id;

  INSERT INTO public.user_roles (user_id, role_id, assigned_by)
  SELECT p_user_id, rid, v_actor_id
  FROM pg_catalog.unnest(v_desired_ids) AS rid
  ON CONFLICT (user_id, role_id) DO NOTHING;

  DELETE FROM public.user_roles
   WHERE user_id = p_user_id
     AND NOT (role_id = ANY(v_desired_ids));

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    NULL,
    'cms.users.update',
    'profiles',
    p_user_id::text,
    pg_catalog.jsonb_build_object(
      'status', p_status,
      'mfa_enabled', v_mfa_enabled,
      'mfa_bypass', v_mfa_bypass
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'user_id', p_user_id,
    'status', p_status,
    'mfa_enabled', v_mfa_enabled,
    'mfa_bypass', v_mfa_bypass
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_portal_user(uuid, text, text, uuid[], boolean, boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_portal_user(uuid, text, text, uuid[], boolean, boolean) TO authenticated;

-- ============================================================================
-- CMS TYPOGRAPHY MODULE — PHASE 1: SCHEMA, RBAC, VALIDATION & AUDITED RPCS
-- ============================================================================
-- Singleton font-family configuration for independent Storefront and CMS scopes.
--   - Permission: cms.typography.manage (granted to super_admin and admin only)
--   - Table: public.cms_typography_settings (id = 1, public SELECT, no client writes)
--   - Config shape: { "fontFamily": "alexandria" } only (sizes/weights are not stored)
--   - Audited SECURITY DEFINER RPCs:
--       * public.admin_update_cms_typography_settings(jsonb, jsonb)
--       * public.admin_reset_cms_typography_settings()
-- ============================================================================

INSERT INTO public.permissions (code, module, portal, name, description)
VALUES (
  'cms.typography.manage',
  'cms',
  'cms',
  'Manage Typography',
  'Configure independent Storefront and CMS font-family settings.'
)
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      portal = EXCLUDED.portal,
      name = EXCLUDED.name,
      description = EXCLUDED.description;

WITH desired_typography_manage_mappings (role_slug, permission_code) AS (
  VALUES
    ('super_admin', 'cms.typography.manage'),
    ('admin', 'cms.typography.manage')
)
INSERT INTO public.role_permissions (role_id, permission_id, granted_by)
SELECT r.id, p.id, NULL
FROM desired_typography_manage_mappings dm
INNER JOIN public.roles r ON r.slug = dm.role_slug
INNER JOIN public.permissions p ON p.code = dm.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.cms_default_typography_scope_config(p_scope text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  IF p_scope IN ('storefront', 'cms') THEN
    -- Font-family selection only; sizes/weights/line-heights are component-owned.
    RETURN pg_catalog.jsonb_build_object(
      'fontFamily', 'alexandria'
    );
  END IF;

  RAISE EXCEPTION 'Invalid typography scope: %', COALESCE(p_scope, '<null>')
    USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.cms_default_typography_scope_config(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cms_default_typography_scope_config(text) TO service_role;

CREATE OR REPLACE FUNCTION public.cms_validate_typography_scope_config(
  p_config jsonb,
  p_scope text
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_allowed_keys CONSTANT text[] := ARRAY['fontFamily'];
  v_key text;
  v_key_count integer := 0;
  v_font_family text;
BEGIN
  IF p_config IS NULL OR pg_catalog.jsonb_typeof(p_config) <> 'object' THEN
    RAISE EXCEPTION '% typography configuration must be a JSON object.', p_scope
      USING ERRCODE = 'P0001';
  END IF;

  FOR v_key IN SELECT pg_catalog.jsonb_object_keys(p_config) LOOP
    IF NOT (v_key = ANY (v_allowed_keys)) THEN
      RAISE EXCEPTION 'Unknown % typography configuration key: %', p_scope, v_key
        USING ERRCODE = 'P0001';
    END IF;
    v_key_count := v_key_count + 1;
  END LOOP;

  IF v_key_count <> pg_catalog.array_length(v_allowed_keys, 1) THEN
    RAISE EXCEPTION '% typography configuration is missing required keys.', p_scope
      USING ERRCODE = 'P0001';
  END IF;

  IF pg_catalog.jsonb_typeof(p_config -> 'fontFamily') <> 'string' THEN
    RAISE EXCEPTION '%.fontFamily must be a string.', p_scope USING ERRCODE = 'P0001';
  END IF;
  v_font_family := p_config ->> 'fontFamily';
  IF v_font_family <> 'alexandria' THEN
    RAISE EXCEPTION '%.fontFamily is not supported: %', p_scope, v_font_family
      USING ERRCODE = 'P0001';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'fontFamily', v_font_family
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cms_validate_typography_scope_config(jsonb, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cms_validate_typography_scope_config(jsonb, text) TO service_role;

CREATE TABLE IF NOT EXISTS public.cms_typography_settings (
  id integer PRIMARY KEY DEFAULT 1,
  CONSTRAINT cms_typography_settings_singleton_chk CHECK (id = 1),
  storefront_config jsonb NOT NULL DEFAULT public.cms_default_typography_scope_config('storefront'),
  cms_config jsonb NOT NULL DEFAULT public.cms_default_typography_scope_config('cms'),
  CONSTRAINT cms_typography_settings_storefront_obj_chk CHECK (pg_catalog.jsonb_typeof(storefront_config) = 'object'),
  CONSTRAINT cms_typography_settings_cms_obj_chk CHECK (pg_catalog.jsonb_typeof(cms_config) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

DROP TRIGGER IF EXISTS cms_typography_settings_set_updated_at
  ON public.cms_typography_settings;
CREATE TRIGGER cms_typography_settings_set_updated_at
  BEFORE UPDATE ON public.cms_typography_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.cms_typography_settings (id, storefront_config, cms_config)
VALUES (
  1,
  public.cms_default_typography_scope_config('storefront'),
  public.cms_default_typography_scope_config('cms')
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.cms_typography_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cms_typography_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.cms_typography_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cms_typography_settings TO service_role;

DROP POLICY IF EXISTS cms_typography_settings_select_public
  ON public.cms_typography_settings;
CREATE POLICY cms_typography_settings_select_public
  ON public.cms_typography_settings
  FOR SELECT
  TO anon, authenticated
  USING (id = 1);

CREATE OR REPLACE FUNCTION public.admin_update_cms_typography_settings(
  p_storefront_config jsonb,
  p_cms_config jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_storefront jsonb;
  v_cms jsonb;
  v_row public.cms_typography_settings%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.typography.manage')
  ) THEN
    RAISE EXCEPTION 'Missing typography management permission.'
      USING ERRCODE = '42501';
  END IF;

  v_storefront := public.cms_validate_typography_scope_config(p_storefront_config, 'storefront');
  v_cms := public.cms_validate_typography_scope_config(p_cms_config, 'cms');

  SELECT p.email INTO v_actor_email
    FROM public.profiles p
   WHERE p.id = v_actor_id;

  INSERT INTO public.cms_typography_settings (
    id,
    storefront_config,
    cms_config,
    updated_at,
    updated_by
  )
  VALUES (1, v_storefront, v_cms, now(), v_actor_id)
  ON CONFLICT (id) DO UPDATE
    SET storefront_config = EXCLUDED.storefront_config,
        cms_config = EXCLUDED.cms_config,
        updated_at = now(),
        updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.typography.update',
    'cms_typography_settings',
    '1',
    pg_catalog.jsonb_build_object(
      'storefront_font', v_row.storefront_config ->> 'fontFamily',
      'cms_font', v_row.cms_config ->> 'fontFamily'
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'storefront_config', v_row.storefront_config,
    'cms_config', v_row.cms_config,
    'updated_at', v_row.updated_at,
    'updated_by', v_row.updated_by
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_cms_typography_settings(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_cms_typography_settings(jsonb, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reset_cms_typography_settings()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_storefront jsonb := public.cms_default_typography_scope_config('storefront');
  v_cms jsonb := public.cms_default_typography_scope_config('cms');
  v_row public.cms_typography_settings%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR public.current_user_has_permission('cms.typography.manage')
  ) THEN
    RAISE EXCEPTION 'Missing typography management permission.'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.email INTO v_actor_email
    FROM public.profiles p
   WHERE p.id = v_actor_id;

  INSERT INTO public.cms_typography_settings (
    id,
    storefront_config,
    cms_config,
    updated_at,
    updated_by
  )
  VALUES (1, v_storefront, v_cms, now(), v_actor_id)
  ON CONFLICT (id) DO UPDATE
    SET storefront_config = EXCLUDED.storefront_config,
        cms_config = EXCLUDED.cms_config,
        updated_at = now(),
        updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.typography.reset',
    'cms_typography_settings',
    '1',
    pg_catalog.jsonb_build_object('reset_to_defaults', true)
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'storefront_config', v_row.storefront_config,
    'cms_config', v_row.cms_config,
    'updated_at', v_row.updated_at,
    'updated_by', v_row.updated_by
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_cms_typography_settings() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_reset_cms_typography_settings() TO authenticated;

-- Preserve selected fontFamily while stripping legacy size/weight/line-height keys.
-- Non-destructive: table and columns retained; only JSONB payload shape is narrowed.
UPDATE public.cms_typography_settings
SET
  storefront_config = pg_catalog.jsonb_build_object(
    'fontFamily',
    COALESCE(
      NULLIF(storefront_config ->> 'fontFamily', ''),
      'alexandria'
    )
  ),
  cms_config = pg_catalog.jsonb_build_object(
    'fontFamily',
    COALESCE(
      NULLIF(cms_config ->> 'fontFamily', ''),
      'alexandria'
    )
  )
WHERE id = 1
  AND (
    storefront_config ?| ARRAY[
      'bodyWeight', 'headingWeight', 'navWeight', 'buttonWeight',
      'bodySizePx', 'smallSizePx', 'h1SizePx', 'h2SizePx', 'h3SizePx', 'h4SizePx',
      'bodyLineHeight', 'headingLineHeight', 'letterSpacingEm'
    ]
    OR cms_config ?| ARRAY[
      'bodyWeight', 'headingWeight', 'navWeight', 'buttonWeight',
      'bodySizePx', 'smallSizePx', 'h1SizePx', 'h2SizePx', 'h3SizePx', 'h4SizePx',
      'bodyLineHeight', 'headingLineHeight', 'letterSpacingEm'
    ]
    OR NOT (storefront_config ? 'fontFamily')
    OR NOT (cms_config ? 'fontFamily')
  );

-- ============================================================================
-- TOUR MANAGER SETTINGS — TOUR CARD REFERENCE PAX TIER
-- ============================================================================
-- Tour Manager-only singleton (NOT engine_global_defaults). Used by Tours Setting
-- page for the Tour Card Reference Pax Tier display setting (default 20).
-- Storefront authorized buyers resolve exact adult_indexed matrix unit prices via
-- storefront_list_tour_card_reference_prices (no booking totals / no silent tier swap).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cms_tour_manager_settings (
  id smallint PRIMARY KEY DEFAULT 1
    CONSTRAINT cms_tour_manager_settings_singleton_chk CHECK (id = 1),
  tour_card_reference_pax_tier integer NOT NULL DEFAULT 20
    CONSTRAINT cms_tour_manager_settings_card_pax_tier_chk
      CHECK (tour_card_reference_pax_tier >= 1 AND tour_card_reference_pax_tier <= 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL
);

DROP TRIGGER IF EXISTS cms_tour_manager_settings_set_updated_at
  ON public.cms_tour_manager_settings;
CREATE TRIGGER cms_tour_manager_settings_set_updated_at
  BEFORE UPDATE ON public.cms_tour_manager_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cms_tour_manager_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cms_tour_manager_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.cms_tour_manager_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cms_tour_manager_settings TO service_role;

DROP POLICY IF EXISTS cms_tour_manager_settings_select_authenticated
  ON public.cms_tour_manager_settings;
CREATE POLICY cms_tour_manager_settings_select_authenticated
  ON public.cms_tour_manager_settings
  FOR SELECT
  TO authenticated
  USING (true);

INSERT INTO public.cms_tour_manager_settings (id, tour_card_reference_pax_tier)
VALUES (1, 20)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.admin_get_cms_tour_manager_settings()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.cms_tour_manager_settings%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'Missing permission to manage tour settings.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row
    FROM public.cms_tour_manager_settings
   WHERE id = 1;

  IF NOT FOUND THEN
    INSERT INTO public.cms_tour_manager_settings (id, tour_card_reference_pax_tier)
    VALUES (1, 20)
    RETURNING * INTO v_row;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'tour_card_reference_pax_tier', v_row.tour_card_reference_pax_tier,
    'updated_at', v_row.updated_at,
    'updated_by', v_row.updated_by
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_cms_tour_manager_settings() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_cms_tour_manager_settings() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_cms_tour_manager_settings(
  p_tour_card_reference_pax_tier integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_before integer;
  v_row public.cms_tour_manager_settings%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.current_user_is_super_admin()
    OR (
      public.current_user_has_cms_access()
      AND public.current_user_has_permission('cms.content.manage')
    )
  ) THEN
    RAISE EXCEPTION 'Missing permission to manage tour settings.'
      USING ERRCODE = '42501';
  END IF;

  IF p_tour_card_reference_pax_tier IS NULL
     OR p_tour_card_reference_pax_tier < 1
     OR p_tour_card_reference_pax_tier > 500 THEN
    RAISE EXCEPTION 'Tour card reference pax tier must be an integer between 1 and 500.'
      USING ERRCODE = '22023';
  END IF;

  SELECT p.email INTO v_actor_email
    FROM public.profiles p
   WHERE p.id = v_actor_id;

  SELECT s.tour_card_reference_pax_tier INTO v_before
    FROM public.cms_tour_manager_settings s
   WHERE s.id = 1;

  INSERT INTO public.cms_tour_manager_settings (
    id,
    tour_card_reference_pax_tier,
    updated_at,
    updated_by
  )
  VALUES (1, p_tour_card_reference_pax_tier, now(), v_actor_id)
  ON CONFLICT (id) DO UPDATE
    SET tour_card_reference_pax_tier = EXCLUDED.tour_card_reference_pax_tier,
        updated_at = now(),
        updated_by = v_actor_id
  RETURNING * INTO v_row;

  PERFORM public.internal_write_audit_log(
    v_actor_id,
    v_actor_email,
    'cms.tour_manager_settings.upsert',
    'cms_tour_manager_settings',
    '1',
    pg_catalog.jsonb_build_object(
      'before', pg_catalog.jsonb_build_object(
        'tour_card_reference_pax_tier', v_before
      ),
      'after', pg_catalog.jsonb_build_object(
        'tour_card_reference_pax_tier', v_row.tour_card_reference_pax_tier
      )
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'tour_card_reference_pax_tier', v_row.tour_card_reference_pax_tier,
    'updated_at', v_row.updated_at,
    'updated_by', v_row.updated_by
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_cms_tour_manager_settings(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_upsert_cms_tour_manager_settings(integer) TO authenticated;

-- Tour-card display prices: direct adult_indexed matrix unit lookup.
-- p_service_date is accepted for call-site compatibility but intentionally unused —
-- card prices must not vary by service date, weekday, or date-validity windows.
CREATE OR REPLACE FUNCTION public.storefront_list_tour_card_reference_prices(
  p_tour_ids uuid[],
  p_service_date date DEFAULT (timezone('utc', now()))::date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_global_tier integer := 20;
  v_base_currency text := 'USD';
  v_results jsonb := '[]'::jsonb;
  v_tour_id uuid;
  v_unique_ids uuid[];
  v_config public.service_pricing_configs%ROWTYPE;
  v_rule public.tour_pricing_rules%ROWTYPE;
  v_level public.tour_pricing_levels%ROWTYPE;
  v_override_enabled boolean := false;
  v_override_tier integer := NULL;
  v_override_tier_num numeric;
  v_effective_tier integer;
  v_currency text;
BEGIN
  -- Keep signature stable; card display ignores service date on purpose.
  PERFORM p_service_date;

  IF auth.uid() IS NULL OR NOT public.current_user_has_verified_mfa() THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.current_user_is_eligible_storefront_buyer() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_tour_ids IS NULL OR pg_catalog.array_length(p_tour_ids, 1) IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('ok', true, 'items', '[]'::jsonb);
  END IF;

  IF pg_catalog.array_length(p_tour_ids, 1) > 100 THEN
    RAISE EXCEPTION 'too_many_tour_ids' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(
    (
      SELECT ARRAY(
        SELECT DISTINCT x
        FROM pg_catalog.unnest(p_tour_ids) AS x
        WHERE x IS NOT NULL
      )
    ),
    ARRAY[]::uuid[]
  )
    INTO v_unique_ids;

  SELECT s.tour_card_reference_pax_tier
    INTO v_global_tier
    FROM public.cms_tour_manager_settings s
   WHERE s.id = 1;
  IF NOT FOUND THEN
    v_global_tier := 20;
  END IF;

  SELECT d.base_currency
    INTO v_base_currency
    FROM public.engine_global_defaults d
   WHERE d.scope = 'global'
   LIMIT 1;
  IF v_base_currency IS NULL OR btrim(v_base_currency) = '' THEN
    v_base_currency := 'USD';
  END IF;

  FOREACH v_tour_id IN ARRAY v_unique_ids LOOP
    -- Published-only
    IF NOT EXISTS (
      SELECT 1 FROM public.tours t
       WHERE t.id = v_tour_id AND t.status = 'published'
    ) THEN
      v_results := v_results || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'tourId', v_tour_id,
          'ok', false,
          'code', 'tour_unavailable'
        )
      );
      CONTINUE;
    END IF;

    SELECT *
      INTO v_config
      FROM public.service_pricing_configs c
     WHERE c.service_type = 'tour'
       AND c.service_id = v_tour_id
     LIMIT 1;

    IF NOT FOUND OR v_config.is_active IS NOT TRUE THEN
      v_results := v_results || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'tourId', v_tour_id,
          'ok', false,
          'code', 'pricing_inactive'
        )
      );
      CONTINUE;
    END IF;

    -- Display-only override keys in override_settings (ignored by booking quotes).
    -- cardReferencePaxTier must be a JSON number that is mathematically integral in 1..500.
    -- Invalid/fractional/out-of-range values fall back to the Tour Manager global tier.
    v_override_enabled := false;
    v_override_tier := NULL;
    v_override_tier_num := NULL;
    IF pg_catalog.jsonb_typeof(v_config.override_settings) = 'object' THEN
      IF (v_config.override_settings -> 'cardReferencePaxTierOverrideEnabled') = 'true'::jsonb THEN
        v_override_enabled := true;
      END IF;
      IF pg_catalog.jsonb_typeof(v_config.override_settings -> 'cardReferencePaxTier') = 'number' THEN
        v_override_tier_num := (v_config.override_settings ->> 'cardReferencePaxTier')::numeric;
        IF v_override_tier_num IS NOT NULL
           AND v_override_tier_num = floor(v_override_tier_num)
           AND v_override_tier_num >= 1
           AND v_override_tier_num <= 500 THEN
          v_override_tier := v_override_tier_num::integer;
        END IF;
      END IF;
    END IF;

    IF v_override_enabled AND v_override_tier IS NOT NULL THEN
      v_effective_tier := v_override_tier;
    ELSE
      v_effective_tier := v_global_tier;
    END IF;

    v_currency := COALESCE(NULLIF(btrim(v_config.currency_code), ''), v_base_currency);

    -- Single active adult_indexed matrix (enforced by
    -- tour_pricing_rules_one_active_adult_indexed_uidx).
    -- Intentionally ignores valid_from/valid_to, days_of_week, and min/max pax.
    SELECT r.*
      INTO v_rule
      FROM public.tour_pricing_rules r
     WHERE r.tour_id = v_tour_id
       AND r.pricing_config_id = v_config.id
       AND r.is_active = true
       AND r.pricing_model = 'adult_indexed'
     LIMIT 1;

    IF NOT FOUND THEN
      v_results := v_results || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'tourId', v_tour_id,
          'ok', false,
          'code', 'no_matching_rule',
          'paxTier', v_effective_tier
        )
      );
      CONTINUE;
    END IF;

    -- Exact stored matrix unit at the effective reference pax index (no booking math).
    SELECT l.*
      INTO v_level
      FROM public.tour_pricing_levels l
     WHERE l.pricing_rule_id = v_rule.id
       AND l.pax_index = v_effective_tier
     LIMIT 1;

    IF NOT FOUND THEN
      v_results := v_results || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'tourId', v_tour_id,
          'ok', false,
          'code', 'missing_pricing_level',
          'paxTier', v_effective_tier
        )
      );
      CONTINUE;
    END IF;

    v_results := v_results || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'tourId', v_tour_id,
        'ok', true,
        'paxTier', v_effective_tier,
        'currencyCode', v_currency,
        'adultUnitMinor', v_level.adult_price_minor
      )
    );
  END LOOP;

  RETURN pg_catalog.jsonb_build_object('ok', true, 'items', v_results);
END;
$$;

REVOKE ALL ON FUNCTION public.storefront_list_tour_card_reference_prices(uuid[], date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.storefront_list_tour_card_reference_prices(uuid[], date) TO authenticated;

NOTIFY pgrst, 'reload schema';

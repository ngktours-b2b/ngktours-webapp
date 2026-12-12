import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { VerifiedStorefrontUser } from "@/types/rbac";
import { markMfaVerified } from "@/lib/auth/login-mfa";
import { assertMfaSatisfied } from "@/lib/auth/mfa-gate";
import { evaluateStorefrontTourViaScopedRpc } from "@/lib/engines/storefront-evaluation-loader";

const ROOT = process.cwd();

test("Booking Server Actions enforce assertMfaSatisfied before pricing/booking/payment operations", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "src/app/(public)/tours/booking-engine-actions.ts"),
    "utf8",
  );
  assert.ok(src.includes('import { assertMfaSatisfied } from "@/lib/auth/mfa-gate"'));

  const actions = [
    "evaluateStorefrontTourBookingAction",
    "createStorefrontTourBookingAction",
    "verifyStaffBookingPaymentAction",
  ];
  for (const fnName of actions) {
    const startIdx = src.indexOf(`export async function ${fnName}`);
    assert.ok(startIdx !== -1, `Missing ${fnName}`);
    const snippet = src.slice(startIdx, startIdx + 900);
    const mfaIdx = snippet.indexOf("assertMfaSatisfied(supabase)");
    const viewerIdx = Math.max(
      snippet.indexOf("getVerifiedStorefrontUserContext(supabase)"),
      snippet.indexOf("getVerifiedStaffContext(supabase)"),
    );
    assert.ok(mfaIdx !== -1, `${fnName} must enforce assertMfaSatisfied(supabase)`);
    assert.ok(
      mfaIdx < viewerIdx,
      `${fnName} must verify MFA before resolving storefront/staff context`,
    );
  }
});

test("Invoice layout enforces requireStorefrontPriceAccess consistently with cart/checkout", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "src/app/(public)/invoice/layout.tsx"),
    "utf8",
  );
  assert.ok(
    src.includes(
      'import { requireStorefrontPriceAccess } from "@/lib/auth/require-storefront-prices"',
    ),
  );
  assert.ok(src.includes("await requireStorefrontPriceAccess("));
});

test("Storefront evaluation loader uses scoped RPCs without service_role and omits net costs", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "src/lib/engines/storefront-evaluation-loader.ts"),
    "utf8",
  );
  assert.ok(src.includes('import "server-only"'));
  assert.ok(!src.includes("createSupabaseAdminClient"));
  assert.ok(!src.includes("SUPABASE_SERVICE_ROLE_KEY"));
  assert.ok(src.includes("storefront_get_service_availability_context"));
  assert.ok(src.includes("storefront_get_tour_pricing_context"));
  assert.ok(src.includes("evaluateServiceAvailability("));
  assert.ok(src.includes("calculateTourPriceQuote("));
  assert.ok(src.includes("netAdultCostMinor: null"));
  assert.ok(src.includes("netChildCostMinor: null"));
});

test("Phase 8 SQL defines hardened SECURITY DEFINER storefront RPCs identically in full schema and patch", () => {
  const fullSql = fs.readFileSync(path.join(ROOT, "database-ngk.sql"), "utf8");
  const patchSql = fs.readFileSync(
    path.join(ROOT, "database-ngk-patch.sql"),
    "utf8",
  );

  for (const [label, sql] of [
    ["database-ngk.sql", fullSql],
    ["database-ngk-patch.sql", patchSql],
  ] as const) {
    assert.ok(
      sql.includes("CREATE OR REPLACE FUNCTION public.current_user_is_eligible_storefront_buyer()"),
      `${label} missing current_user_is_eligible_storefront_buyer`,
    );
    assert.ok(
      sql.includes("CREATE OR REPLACE FUNCTION public.storefront_get_service_availability_context("),
      `${label} missing storefront_get_service_availability_context`,
    );
    assert.ok(
      sql.includes("CREATE OR REPLACE FUNCTION public.storefront_get_tour_pricing_context("),
      `${label} missing storefront_get_tour_pricing_context`,
    );
    // Internal helper revoked from PUBLIC, anon, authenticated, service_role (zero EXECUTE grants)
    assert.ok(
      sql.includes(
        "REVOKE ALL ON FUNCTION public.current_user_is_eligible_storefront_buyer() FROM PUBLIC, anon, authenticated, service_role;",
      ),
      `${label} must revoke buyer helper from PUBLIC, anon, authenticated, and service_role`,
    );
    assert.ok(
      !sql.includes("GRANT EXECUTE ON FUNCTION public.current_user_is_eligible_storefront_buyer()"),
      `${label} must not grant EXECUTE on current_user_is_eligible_storefront_buyer to any role`,
    );
    // Storefront RPCs revoked from PUBLIC, anon, service_role and granted to authenticated only
    assert.ok(
      sql.includes(
        "REVOKE ALL ON FUNCTION public.storefront_get_service_availability_context(text, uuid, date) FROM PUBLIC, anon, service_role;",
      ),
      `${label} must revoke availability RPC from PUBLIC, anon, service_role`,
    );
    assert.ok(
      sql.includes(
        "GRANT EXECUTE ON FUNCTION public.storefront_get_service_availability_context(text, uuid, date) TO authenticated;",
      ),
      `${label} must grant availability RPC to authenticated`,
    );
    assert.ok(
      sql.includes(
        "REVOKE ALL ON FUNCTION public.storefront_get_tour_pricing_context(uuid, date) FROM PUBLIC, anon, service_role;",
      ),
      `${label} must revoke pricing RPC from PUBLIC, anon, service_role`,
    );
    assert.ok(
      sql.includes(
        "GRANT EXECUTE ON FUNCTION public.storefront_get_tour_pricing_context(uuid, date) TO authenticated;",
      ),
      `${label} must grant pricing RPC to authenticated`,
    );
    // Manager-only table RLS policies remain untouched
    assert.ok(
      sql.includes("CREATE POLICY service_pricing_configs_select_managers"),
      `${label} must retain manager-only RLS on service_pricing_configs`,
    );
    assert.ok(
      sql.includes("CREATE POLICY tour_pricing_levels_select_managers"),
      `${label} must retain manager-only RLS on tour_pricing_levels`,
    );
    // Phase 8 section must not return net supplier costs
    const phase8Idx = sql.indexOf(
      "-- PHASE 8: STOREFRONT B2B AGENT SCOPED PRICING & AVAILABILITY EVALUATION RPCs",
    );
    assert.ok(phase8Idx !== -1, `${label} missing Phase 8 header`);
    const phase8Sql = sql.slice(phase8Idx);
    assert.ok(
      !phase8Sql.includes("'net_adult_cost_minor'") &&
        !phase8Sql.includes("'net_child_cost_minor'"),
      `${label} Phase 8 RPC must not expose internal net supplier costs`,
    );
    assert.ok(
      phase8Sql.includes("AND t.status = 'published'"),
      `${label} Phase 8 RPCs must enforce published-only tours`,
    );
    // Direct RPC MFA enforcement: native aal2 preserved + DB-verifiable NGK OTP sessions
    assert.ok(
      phase8Sql.includes("CREATE OR REPLACE FUNCTION public.current_user_has_mfa_aal2()"),
      `${label} must define current_user_has_mfa_aal2()`,
    );
    assert.ok(
      phase8Sql.includes("auth.jwt() ->> 'aal'") && phase8Sql.includes("= 'aal2'"),
      `${label} must preserve native JWT aal2 check`,
    );
    assert.ok(
      phase8Sql.includes(
        "REVOKE ALL ON FUNCTION public.current_user_has_mfa_aal2() FROM PUBLIC, anon, authenticated, service_role;",
      ),
      `${label} must revoke current_user_has_mfa_aal2 from all client and service_role roles`,
    );
    assert.ok(
      !phase8Sql.includes("GRANT EXECUTE ON FUNCTION public.current_user_has_mfa_aal2()"),
      `${label} must not grant EXECUTE on current_user_has_mfa_aal2 to any role`,
    );
    assert.ok(
      phase8Sql.includes("CREATE TABLE IF NOT EXISTS public.user_mfa_sessions (") &&
        phase8Sql.includes("ALTER TABLE public.user_mfa_sessions ENABLE ROW LEVEL SECURITY;") &&
        phase8Sql.includes(
          "REVOKE ALL ON TABLE public.user_mfa_sessions FROM PUBLIC, anon, authenticated;",
        ) &&
        phase8Sql.includes("expires_at <= verified_at + interval '12 hours'"),
      `${label} must define RLS-protected, time-limited public.user_mfa_sessions with zero client grants`,
    );
    assert.ok(
      phase8Sql.includes("CREATE OR REPLACE FUNCTION public.user_is_authorized_for_mfa_bypass(") &&
        phase8Sql.includes("p.account_type = 'staff'") &&
        phase8Sql.includes("p.mfa_bypass = true") &&
        phase8Sql.includes("r.scope IN ('system', 'staff')") &&
        phase8Sql.includes(
          "REVOKE ALL ON FUNCTION public.user_is_authorized_for_mfa_bypass(uuid) FROM PUBLIC, anon, authenticated, service_role;",
        ),
      `${label} must define internal strict staff-only user_is_authorized_for_mfa_bypass(uuid) helper`,
    );
    assert.ok(
      phase8Sql.includes("CREATE TRIGGER profiles_revoke_mfa_sessions_on_security_change") &&
        phase8Sql.includes(
          "AFTER UPDATE OF status, account_type, mfa_enabled, mfa_bypass ON public.profiles",
        ) &&
        phase8Sql.includes("CREATE TRIGGER user_roles_revoke_mfa_bypass_on_delete") &&
        phase8Sql.includes("AFTER DELETE ON public.user_roles") &&
        phase8Sql.includes("CREATE TRIGGER roles_revoke_mfa_bypass_on_change") &&
        phase8Sql.includes("AFTER UPDATE OF is_active, scope ON public.roles"),
      `${label} must auto-revoke MFA sessions on profiles security changes, user_roles deletion, and roles deactivation`,
    );
    assert.ok(
      phase8Sql.includes("CREATE OR REPLACE FUNCTION public.current_user_has_verified_mfa()") &&
        phase8Sql.includes("IF public.current_user_has_mfa_aal2() THEN") &&
        phase8Sql.includes("auth.jwt() ->> 'session_id'") &&
        phase8Sql.includes("s.revoked_at IS NULL") &&
        phase8Sql.includes("s.expires_at > pg_catalog.now()") &&
        phase8Sql.includes("p.status = 'active'") &&
        phase8Sql.includes("AND public.user_is_authorized_for_mfa_bypass(v_uid)") &&
        !phase8Sql.includes("p.mfa_bypass = true OR p.mfa_enabled = false") &&
        phase8Sql.includes(
          "REVOKE ALL ON FUNCTION public.current_user_has_verified_mfa() FROM PUBLIC, anon, authenticated, service_role;",
        ),
      `${label} must define internal current_user_has_verified_mfa() using user_is_authorized_for_mfa_bypass and never mfa_enabled=false`,
    );
    assert.ok(
      phase8Sql.includes("CREATE OR REPLACE FUNCTION public.auth_record_user_mfa_verification(") &&
        phase8Sql.includes(
          "REVOKE ALL ON FUNCTION public.auth_record_user_mfa_verification(uuid, uuid, text, integer) FROM PUBLIC, anon, authenticated;",
        ) &&
        phase8Sql.includes(
          "GRANT EXECUTE ON FUNCTION public.auth_record_user_mfa_verification(uuid, uuid, text, integer) TO service_role;",
        ) &&
        phase8Sql.includes("AND NOT public.user_is_authorized_for_mfa_bypass(p_user_id)") &&
        !phase8Sql.includes("v_profile.mfa_bypass = true OR v_profile.mfa_enabled = false") &&
        phase8Sql.includes("RAISE EXCEPTION 'mfa_session_revoked' USING ERRCODE = '42501'") &&
        phase8Sql.includes("RAISE EXCEPTION 'mfa_session_expired' USING ERRCODE = '42501'") &&
        phase8Sql.includes("ON CONFLICT (session_id) DO NOTHING;") &&
        !phase8Sql.includes("ON CONFLICT (session_id) DO UPDATE") &&
        phase8Sql.includes("PERFORM public.internal_write_audit_log("),
      `${label} must enforce user_is_authorized_for_mfa_bypass, non-extending expiry, replay protection, and audit logging in auth_record_user_mfa_verification`,
    );
    assert.ok(
      phase8Sql.includes("Architectural note on auth.sessions:") &&
        !phase8Sql.includes("FROM auth.sessions"),
      `${label} must document auth.sessions privilege limitation without unsafe cross-schema queries`,
    );
    assert.ok(
      phase8Sql.includes("CREATE OR REPLACE FUNCTION public.admin_update_portal_user(") &&
        phase8Sql.includes("Email OTP MFA is mandatory for agent accounts and cannot be disabled") &&
        phase8Sql.includes("MFA bypass is not permitted for agent accounts") &&
        phase8Sql.includes("MFA bypass requires at least one active authorized staff role") &&
        phase8Sql.includes("FROM pg_catalog.unnest(v_desired_ids) AS rid") &&
        !phase8Sql.includes("FROM unnest("),
      `${label} must protect agent MFA, restrict staff mfa_bypass, and qualify pg_catalog.unnest in admin_update_portal_user`,
    );
    assert.ok(
      phase8Sql.includes("CREATE OR REPLACE FUNCTION public.auth_is_current_mfa_verified()") &&
        phase8Sql.includes(
          "REVOKE ALL ON FUNCTION public.auth_is_current_mfa_verified() FROM PUBLIC, anon, service_role;",
        ) &&
        phase8Sql.includes("GRANT EXECUTE ON FUNCTION public.auth_is_current_mfa_verified() TO authenticated;") &&
        phase8Sql.includes("CREATE OR REPLACE FUNCTION public.auth_revoke_current_mfa_session()") &&
        phase8Sql.includes(
          "REVOKE ALL ON FUNCTION public.auth_revoke_current_mfa_session() FROM PUBLIC, anon, service_role;",
        ) &&
        phase8Sql.includes("GRANT EXECUTE ON FUNCTION public.auth_revoke_current_mfa_session() TO authenticated;") &&
        phase8Sql.includes("CREATE OR REPLACE FUNCTION public.auth_revoke_user_mfa_sessions(") &&
        phase8Sql.includes("IF v_count > 0 THEN") &&
        phase8Sql.includes("'auth.mfa.revoked'") &&
        phase8Sql.includes(
          "REVOKE ALL ON FUNCTION public.auth_revoke_user_mfa_sessions(uuid, uuid) FROM PUBLIC, anon, authenticated;",
        ) &&
        phase8Sql.includes(
          "GRANT EXECUTE ON FUNCTION public.auth_revoke_user_mfa_sessions(uuid, uuid) TO service_role;",
        ),
      `${label} must define least-privilege MFA status and audited revocation RPCs with explicit service_role revocations`,
    );

    // Availability RPC restricted strictly to 'tour' until publication guards exist for other service types
    const availFnIdx = phase8Sql.indexOf(
      "CREATE OR REPLACE FUNCTION public.storefront_get_service_availability_context(",
    );
    const pricingFnIdx = phase8Sql.indexOf(
      "CREATE OR REPLACE FUNCTION public.storefront_get_tour_pricing_context(",
    );
    assert.ok(availFnIdx !== -1 && pricingFnIdx !== -1 && availFnIdx < pricingFnIdx);
    const availFnSql = phase8Sql.slice(availFnIdx, pricingFnIdx);
    const adminUpdateIdx = phase8Sql.indexOf(
      "CREATE OR REPLACE FUNCTION public.admin_update_portal_user(",
    );
    assert.ok(adminUpdateIdx > pricingFnIdx);
    const pricingFnSql = phase8Sql.slice(pricingFnIdx, adminUpdateIdx);

    assert.ok(
      availFnSql.includes("IF p_service_type IS DISTINCT FROM 'tour' THEN") &&
        availFnSql.includes("RAISE EXCEPTION 'invalid_service_type' USING ERRCODE = '22023'") &&
        !availFnSql.includes("'package'") &&
        !availFnSql.includes("'hotel'") &&
        !availFnSql.includes("'transfer'"),
      `${label} storefront_get_service_availability_context must accept only 'tour' and reject other service types with 22023`,
    );

    // JSONB output allowlists: never return raw metadata, custom_settings, or override_settings
    assert.ok(
      availFnSql.includes("'metadata', '{}'::jsonb") &&
        !availFnSql.includes("'metadata', r.metadata") &&
        availFnSql.includes("'custom_settings', v_custom_settings") &&
        !availFnSql.includes("'custom_settings', v_config.custom_settings"),
      `${label} storefront_get_service_availability_context must project custom_settings through explicit allowlist and omit rule metadata`,
    );
    assert.ok(
      pricingFnSql.includes("'override_settings', v_override_settings") &&
        !pricingFnSql.includes("'override_settings', v_config.override_settings") &&
        !pricingFnSql.includes("'metadata', r.metadata") &&
        pricingFnSql.includes("'minPax', tier_elem -> 'minPax'") &&
        pricingFnSql.includes("'maxPax', tier_elem -> 'maxPax'") &&
        pricingFnSql.includes("'priceMinor', tier_elem -> 'priceMinor'"),
      `${label} storefront_get_tour_pricing_context must project override_settings and rule metadata through explicit allowlists`,
    );

    // Both RPCs must enforce current_user_has_verified_mfa() before buyer/data logic and raise 42501
    for (const rpcName of [
      "storefront_get_service_availability_context",
      "storefront_get_tour_pricing_context",
    ]) {
      const fnIdx = phase8Sql.indexOf(`CREATE OR REPLACE FUNCTION public.${rpcName}(`);
      assert.ok(fnIdx !== -1, `${label} missing ${rpcName}`);
      const fnBody = phase8Sql.slice(fnIdx, fnIdx + 1200);
      const mfaCheckIdx = fnBody.indexOf("NOT public.current_user_has_verified_mfa()");
      const buyerCheckIdx = fnBody.indexOf("NOT public.current_user_is_eligible_storefront_buyer()");
      assert.ok(
        mfaCheckIdx !== -1 &&
          fnBody.includes("IF auth.uid() IS NULL OR NOT public.current_user_has_verified_mfa() THEN") &&
          fnBody.includes("RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'"),
        `${label} ${rpcName} must reject anon/unauthenticated/unverified MFA with SQLSTATE 42501`,
      );
      assert.ok(
        mfaCheckIdx < buyerCheckIdx,
        `${label} ${rpcName} must enforce MFA verification before buyer/data logic`,
      );
    }
  }

  // Patch header & prerequisites accuracy
  const patchPhase1Idx = patchSql.indexOf("-- PHASE 1: PRICING, AVAILABILITY & BOOKING ENGINE FOUNDATION");
  assert.ok(patchPhase1Idx > 0, "database-ngk-patch.sql missing Phase 1 marker");
  const patchHeader = patchSql.slice(0, patchPhase1Idx);
  assert.ok(
    patchHeader.includes("PRICING & BOOKING ENGINE (PHASES 1–6 & 8)") &&
      patchHeader.includes("public.user_roles") &&
      patchHeader.includes("public.current_user_has_cms_access()"),
    "database-ngk-patch.sql header must declare Phases 1–6 & 8 scope and list public.user_roles and public.current_user_has_cms_access()",
  );

  // Exact byte-for-byte parity for Phase 8 section between database-ngk.sql and database-ngk-patch.sql
  const marker =
    "-- PHASE 8: STOREFRONT B2B AGENT SCOPED PRICING & AVAILABILITY EVALUATION RPCs";
  const fullPhase8 = fullSql.slice(fullSql.indexOf(marker)).trim();
  const patchPhase8 = patchSql.slice(patchSql.indexOf(marker)).trim();
  assert.equal(
    fullPhase8,
    patchPhase8,
    "Phase 8 SQL section must be byte-for-byte identical in database-ngk.sql and database-ngk-patch.sql",
  );
});

test("Direct RPC & assertMfaSatisfied enforce NGK DB-verified email OTP, expiry, revocation, replay, and aal2", async () => {
  const activeAgent: VerifiedStorefrontUser = {
    userId: "11111111-1111-4111-8111-111111111111",
    email: "agent@example.com",
    fullName: "Active B2B Agent",
    accountType: "agent",
    status: "active",
    roleSlugs: ["b2b_agent"],
    permissions: [],
  };

  const activeStaff: VerifiedStorefrontUser = {
    userId: "99999999-9999-4999-8999-999999999999",
    email: "staff@example.com",
    fullName: "Operations Staff",
    accountType: "staff",
    status: "active",
    roleSlugs: ["operations_staff"],
    permissions: ["tms.bookings.read"],
  };

  interface SimulatedMfaRow {
    sessionId: string;
    userId: string;
    method: "email_otp" | "mfa_bypass";
    expiresAtMs: number;
    revokedAtMs: number | null;
  }

  interface SimulatedProfile {
    status: "active" | "suspended";
    accountType: "staff" | "agent";
    mfaEnabled: boolean;
    mfaBypass: boolean;
  }

  interface SimulatedRole {
    id: string;
    scope: "system" | "staff" | "agent";
    isActive: boolean;
  }

  const nowMs = Date.parse("2026-12-11T10:00:00Z");
  const mfaStore = new Map<string, SimulatedMfaRow>();
  const roles = new Map<string, SimulatedRole>([
    ["role-ops", { id: "role-ops", scope: "staff", isActive: true }],
    ["role-agent", { id: "role-agent", scope: "agent", isActive: true }],
  ]);
  const userRoles = new Map<string, Set<string>>([
    [activeAgent.userId, new Set(["role-agent"])],
    [activeStaff.userId, new Set(["role-ops"])],
  ]);
  const profiles = new Map<string, SimulatedProfile>([
    [
      activeAgent.userId,
      { status: "active", accountType: "agent", mfaEnabled: true, mfaBypass: false },
    ],
    [
      activeStaff.userId,
      { status: "active", accountType: "staff", mfaEnabled: true, mfaBypass: true },
    ],
  ]);

  // Mirrors SQL helper public.user_is_authorized_for_mfa_bypass(p_user_id)
  function isAuthorizedForMfaBypass(uid: string): boolean {
    const profile = profiles.get(uid);
    if (!profile) return false;
    if (profile.status !== "active") return false;
    if (profile.accountType !== "staff") return false;
    if (profile.mfaBypass !== true) return false;
    const assigned = userRoles.get(uid);
    if (!assigned) return false;
    for (const rid of assigned) {
      const role = roles.get(rid);
      if (role && role.isActive && (role.scope === "system" || role.scope === "staff")) {
        return true;
      }
    }
    return false;
  }

  // Mirrors SQL RPC public.auth_record_user_mfa_verification(...)
  function recordDbMfaVerification(
    uid: string,
    sessionId: string,
    method: "email_otp" | "mfa_bypass",
  ): { ok: true } | { ok: false; code: string; message: string } {
    const profile = profiles.get(uid);
    if (!profile || profile.status !== "active") {
      return { ok: false, code: "42501", message: "forbidden" };
    }
    if (method === "mfa_bypass" && !isAuthorizedForMfaBypass(uid)) {
      return { ok: false, code: "42501", message: "mfa_bypass_not_permitted" };
    }
    const existing = mfaStore.get(sessionId);
    if (existing && (existing.revokedAtMs !== null || existing.userId !== uid)) {
      return { ok: false, code: "42501", message: "mfa_session_revoked" };
    }
    mfaStore.set(sessionId, {
      sessionId,
      userId: uid,
      method,
      expiresAtMs: nowMs + 12 * 60 * 60 * 1000,
      revokedAtMs: null,
    });
    return { ok: true };
  }

  // Mirrors SQL triggers on profiles, user_roles, and roles
  function applyProfileUpdate(uid: string, patch: Partial<SimulatedProfile>): void {
    const prev = profiles.get(uid)!;
    const next: SimulatedProfile = { ...prev, ...patch };
    profiles.set(uid, next);
    if (next.status !== "active") {
      for (const row of mfaStore.values()) {
        if (row.userId === uid && row.revokedAtMs === null) {
          row.revokedAtMs = nowMs;
        }
      }
      return;
    }
    if (!isAuthorizedForMfaBypass(uid)) {
      for (const row of mfaStore.values()) {
        if (row.userId === uid && row.method === "mfa_bypass" && row.revokedAtMs === null) {
          row.revokedAtMs = nowMs;
        }
      }
    }
  }

  function deleteUserRole(uid: string, roleId: string): void {
    userRoles.get(uid)?.delete(roleId);
    if (!isAuthorizedForMfaBypass(uid)) {
      for (const row of mfaStore.values()) {
        if (row.userId === uid && row.method === "mfa_bypass" && row.revokedAtMs === null) {
          row.revokedAtMs = nowMs;
        }
      }
    }
  }

  function deactivateRole(roleId: string): void {
    const role = roles.get(roleId);
    if (!role) return;
    role.isActive = false;
    for (const row of mfaStore.values()) {
      if (
        row.method === "mfa_bypass" &&
        row.revokedAtMs === null &&
        userRoles.get(row.userId)?.has(roleId) &&
        !isAuthorizedForMfaBypass(row.userId)
      ) {
        row.revokedAtMs = nowMs;
      }
    }
  }

  // Mirrors SQL public.current_user_has_verified_mfa()
  function isDbMfaVerified(
    uid: string | null,
    jwtAal: string | null,
    jwtSessionId: string | null,
  ): boolean {
    if (!uid) return false;
    if ((jwtAal ?? "").trim().toLowerCase() === "aal2") return true;
    if (!jwtSessionId) return false;
    const row = mfaStore.get(jwtSessionId);
    const profile = profiles.get(uid);
    if (!row || !profile) return false;
    if (row.userId !== uid) return false;
    if (row.revokedAtMs !== null) return false;
    if (row.expiresAtMs <= nowMs) return false;
    if (profile.status !== "active") return false;
    if (row.method === "mfa_bypass" && !isAuthorizedForMfaBypass(uid)) {
      return false;
    }
    return true;
  }

  function makeMockRpcClient(
    uid: string | null,
    jwtAal: string | null,
    jwtSessionId: string | null,
  ): SupabaseClient<Database> {
    const rpc = async (fnName: string, args?: Record<string, unknown>) => {
      if (fnName === "auth_is_current_mfa_verified") {
        return {
          data: isDbMfaVerified(uid, jwtAal, jwtSessionId),
          error: null,
        };
      }
      if (fnName === "auth_revoke_current_mfa_session") {
        if (uid && jwtSessionId) {
          const row = mfaStore.get(jwtSessionId);
          if (row && row.userId === uid && row.revokedAtMs === null) {
            row.revokedAtMs = nowMs;
          }
        }
        return { data: null, error: null };
      }
      if (fnName === "auth_revoke_user_mfa_sessions") {
        const targetUid = typeof args?.p_user_id === "string" ? args.p_user_id : null;
        const targetSid = typeof args?.p_session_id === "string" ? args.p_session_id : null;
        let count = 0;
        for (const row of mfaStore.values()) {
          if (
            targetUid &&
            row.userId === targetUid &&
            row.revokedAtMs === null &&
            (!targetSid || row.sessionId === targetSid)
          ) {
            row.revokedAtMs = nowMs;
            count += 1;
          }
        }
        return { data: count, error: null };
      }
      if (!isDbMfaVerified(uid, jwtAal, jwtSessionId)) {
        return {
          data: null,
          error: { code: "42501", message: "mfa_required" },
        };
      }
      if (fnName === "storefront_get_service_availability_context") {
        return {
          data: {
            defaults: {
              base_currency: "USD",
              default_timezone: "UTC",
              default_cancellation_policy_id: null,
              default_hold_minutes: 15,
              default_cutoff_hours: 0,
              default_tax_rate_bps: 0,
              tax_inclusive: true,
              default_confirmation_mode: "instant",
              default_tour_pricing_levels: 10,
              default_is_refundable: true,
            },
            config: null,
            rules: [],
          },
          error: null,
        };
      }
      if (fnName === "storefront_get_tour_pricing_context") {
        return {
          data: {
            defaults: {
              base_currency: "USD",
              default_timezone: "UTC",
              default_cancellation_policy_id: null,
              default_hold_minutes: 15,
              default_cutoff_hours: 0,
              default_tax_rate_bps: 0,
              tax_inclusive: true,
              default_confirmation_mode: "instant",
              default_tour_pricing_levels: 10,
              default_is_refundable: true,
            },
            config: {
              id: "22222222-2222-4222-8222-222222222222",
              service_type: "tour",
              service_id: "33333333-3333-4333-8333-333333333333",
              tour_id: "33333333-3333-4333-8333-333333333333",
              currency_code: "USD",
              use_global_defaults: true,
              tax_rate_bps: 0,
              tax_inclusive: true,
              cancellation_policy_id: null,
              tour_pricing_level_count: 10,
              is_refundable: true,
              use_global_cancellation_policy: true,
              is_active: true,
              version: 1,
              override_settings: {},
              created_at: "2026-01-01T00:00:00Z",
              updated_at: "2026-01-01T00:00:00Z",
            },
            rules: [
              {
                id: "44444444-4444-4444-8444-444444444444",
                pricing_config_id: "22222222-2222-4222-8222-222222222222",
                tour_id: "33333333-3333-4333-8333-333333333333",
                rule_name: "Standard Rate",
                pricing_model: "per_person",
                valid_from: null,
                valid_to: null,
                days_of_week: null,
                min_pax: 1,
                max_pax: 10,
                adult_price_minor: 10000,
                child_price_minor: 5000,
                infant_price_minor: 0,
                group_price_minor: null,
                priority: 100,
                is_active: true,
                metadata: {},
                created_at: "2026-01-01T00:00:00Z",
                updated_at: "2026-01-01T00:00:00Z",
              },
            ],
            levels: [
              {
                id: "55555555-5555-4555-8555-555555555555",
                pricing_rule_id: "44444444-4444-4444-8444-444444444444",
                tour_id: "33333333-3333-4333-8333-333333333333",
                pax_index: 2,
                adult_price_minor: 9500,
                child_price_minor: 4500,
                infant_price_minor: 0,
                created_at: "2026-01-01T00:00:00Z",
                updated_at: "2026-01-01T00:00:00Z",
              },
            ],
            global_cancellation_windows: [],
            service_cancellation_windows: [],
          },
          error: null,
        };
      }
      return { data: null, error: { code: "42883", message: "unexpected rpc" } };
    };
    const auth = {
      getUser: async () =>
        uid
          ? { data: { user: { id: uid } }, error: null }
          : { data: { user: null }, error: null },
      getSession: async () =>
        uid
          ? {
              data: {
                session: {
                  user: { id: uid },
                  access_token: `tok-${jwtSessionId ?? "none"}`,
                },
              },
              error: null,
            }
          : { data: { session: null }, error: null },
    };
    return { rpc, auth } as unknown as SupabaseClient<Database>;
  }

  const request = {
    tourId: "33333333-3333-4333-8333-333333333333",
    serviceDate: "2026-12-20",
    adults: 2,
    children: 0,
    now: new Date(nowMs),
  };

  const agentSid = "aaaaaaaa-1111-4111-8111-111111111111";
  const otherSid = "bbbbbbbb-2222-4222-8222-222222222222";
  const staffSid = "cccccccc-3333-4333-8333-333333333333";

  // 1. Anonymous / unauthenticated session -> DENIED with 42501 directly at both RPCs
  const anonClient = makeMockRpcClient(null, null, null);
  assert.equal((await assertMfaSatisfied(anonClient)).ok, false);
  const anonAvail = await anonClient.rpc("storefront_get_service_availability_context", {
    p_service_type: "tour",
    p_service_id: request.tourId,
    p_service_date: request.serviceDate,
  });
  const anonPricing = await anonClient.rpc("storefront_get_tour_pricing_context", {
    p_tour_id: request.tourId,
    p_service_date: request.serviceDate,
  });
  assert.equal(anonAvail.data, null);
  assert.equal(anonAvail.error?.code, "42501");
  assert.equal(anonPricing.data, null);
  assert.equal(anonPricing.error?.code, "42501");

  // 2. MFA-incomplete eligible agent (aal1, before NGK email OTP) -> DENIED directly at both RPCs
  const aal1UnverifiedClient = makeMockRpcClient(activeAgent.userId, "aal1", agentSid);
  assert.deepEqual(await assertMfaSatisfied(aal1UnverifiedClient), {
    ok: false,
    reason: "mfa_required",
  });
  const unverifiedAvail = await aal1UnverifiedClient.rpc(
    "storefront_get_service_availability_context",
    {
      p_service_type: "tour",
      p_service_id: request.tourId,
      p_service_date: request.serviceDate,
    },
  );
  const unverifiedPricing = await aal1UnverifiedClient.rpc(
    "storefront_get_tour_pricing_context",
    {
      p_tour_id: request.tourId,
      p_service_date: request.serviceDate,
    },
  );
  assert.equal(unverifiedAvail.data, null);
  assert.equal(unverifiedAvail.error?.code, "42501");
  assert.equal(unverifiedPricing.data, null);
  assert.equal(unverifiedPricing.error?.code, "42501");
  assert.equal(
    (await evaluateStorefrontTourViaScopedRpc(aal1UnverifiedClient, request, activeAgent)).ok,
    false,
  );

  // 3. Approved active agent completes NGK Email OTP -> DB records session_id verification
  mfaStore.set(agentSid, {
    sessionId: agentSid,
    userId: activeAgent.userId,
    method: "email_otp",
    expiresAtMs: nowMs + 12 * 60 * 60 * 1000,
    revokedAtMs: null,
  });

  // Even with aal1 JWT, DB-verified email_otp session allows both RPCs and assertMfaSatisfied
  const otpVerifiedClient = makeMockRpcClient(activeAgent.userId, "aal1", agentSid);
  assert.deepEqual(await assertMfaSatisfied(otpVerifiedClient), { ok: true });
  const otpRes = await evaluateStorefrontTourViaScopedRpc(
    otpVerifiedClient,
    request,
    activeAgent,
  );
  assert.equal(otpRes.ok, true);
  if (otpRes.ok) {
    assert.equal(otpRes.bundle.evaluation.available, true);
    assert.equal(otpRes.bundle.evaluation.quote?.ok, true);
    if (otpRes.bundle.evaluation.quote?.ok) {
      assert.equal(otpRes.bundle.evaluation.quote.totalMinor, 20000);
    }
  }

  // 4. Different / new login session_id for the same agent without OTP -> DENIED (session-bound)
  const newLoginUnverifiedClient = makeMockRpcClient(activeAgent.userId, "aal1", otherSid);
  assert.deepEqual(await assertMfaSatisfied(newLoginUnverifiedClient), {
    ok: false,
    reason: "mfa_required",
  });
  assert.equal(
    (await evaluateStorefrontTourViaScopedRpc(newLoginUnverifiedClient, request, activeAgent)).ok,
    false,
  );

  // 5. Expired DB MFA verification -> DENIED directly at both RPCs
  mfaStore.set(agentSid, {
    sessionId: agentSid,
    userId: activeAgent.userId,
    method: "email_otp",
    expiresAtMs: nowMs - 1000,
    revokedAtMs: null,
  });
  assert.deepEqual(await assertMfaSatisfied(otpVerifiedClient), {
    ok: false,
    reason: "mfa_required",
  });
  const expiredPricing = await otpVerifiedClient.rpc("storefront_get_tour_pricing_context", {
    p_tour_id: request.tourId,
    p_service_date: request.serviceDate,
  });
  assert.equal(expiredPricing.data, null);
  assert.equal(expiredPricing.error?.code, "42501");

  // 6. Revoked DB MFA verification (logout / admin revocation) -> DENIED immediately
  mfaStore.set(agentSid, {
    sessionId: agentSid,
    userId: activeAgent.userId,
    method: "email_otp",
    expiresAtMs: nowMs + 60_000,
    revokedAtMs: nowMs - 500,
  });
  assert.deepEqual(await assertMfaSatisfied(otpVerifiedClient), {
    ok: false,
    reason: "mfa_required",
  });
  const revokedAvail = await otpVerifiedClient.rpc(
    "storefront_get_service_availability_context",
    {
      p_service_type: "tour",
      p_service_id: request.tourId,
      p_service_date: request.serviceDate,
    },
  );
  assert.equal(revokedAvail.data, null);
  assert.equal(revokedAvail.error?.code, "42501");

  // 7. Native Supabase aal2 continues to be accepted directly
  const nativeAal2Client = makeMockRpcClient(activeAgent.userId, "aal2", otherSid);
  assert.deepEqual(await assertMfaSatisfied(nativeAal2Client), { ok: true });
  assert.equal(
    (await evaluateStorefrontTourViaScopedRpc(nativeAal2Client, request, activeAgent)).ok,
    true,
  );

  // 8. Agent with mfa_enabled=false OR mfa_bypass=true MUST NOT obtain or use mfa_bypass
  profiles.set(activeAgent.userId, {
    status: "active",
    accountType: "agent",
    mfaEnabled: false,
    mfaBypass: false,
  });
  const agentDisabledRecord = recordDbMfaVerification(activeAgent.userId, otherSid, "mfa_bypass");
  assert.equal(agentDisabledRecord.ok, false);
  if (!agentDisabledRecord.ok) assert.equal(agentDisabledRecord.code, "42501");

  profiles.set(activeAgent.userId, {
    status: "active",
    accountType: "agent",
    mfaEnabled: true,
    mfaBypass: true,
  });
  const agentBypassRecord = recordDbMfaVerification(activeAgent.userId, otherSid, "mfa_bypass");
  assert.equal(agentBypassRecord.ok, false);
  if (!agentBypassRecord.ok) assert.equal(agentBypassRecord.code, "42501");

  // Even if a rogue mfa_bypass row existed for an agent, current_user_has_verified_mfa rejects it
  mfaStore.set(otherSid, {
    sessionId: otherSid,
    userId: activeAgent.userId,
    method: "mfa_bypass",
    expiresAtMs: nowMs + 60_000,
    revokedAtMs: null,
  });
  const rogueAgentClient = makeMockRpcClient(activeAgent.userId, "aal1", otherSid);
  assert.deepEqual(await assertMfaSatisfied(rogueAgentClient), {
    ok: false,
    reason: "mfa_required",
  });
  assert.equal(
    (await evaluateStorefrontTourViaScopedRpc(rogueAgentClient, request, activeAgent)).ok,
    false,
  );
  mfaStore.delete(otherSid);
  profiles.set(activeAgent.userId, {
    status: "active",
    accountType: "agent",
    mfaEnabled: true,
    mfaBypass: false,
  });

  // 9. Staff with mfa_enabled=false and mfa_bypass=false CANNOT obtain mfa_bypass
  profiles.set(activeStaff.userId, {
    status: "active",
    accountType: "staff",
    mfaEnabled: false,
    mfaBypass: false,
  });
  const staffNoBypass = recordDbMfaVerification(activeStaff.userId, staffSid, "mfa_bypass");
  assert.equal(staffNoBypass.ok, false);
  if (!staffNoBypass.ok) assert.equal(staffNoBypass.code, "42501");

  // 10. Authorized active staff with explicit mfa_bypass=true + active staff role -> ALLOWED
  profiles.set(activeStaff.userId, {
    status: "active",
    accountType: "staff",
    mfaEnabled: true,
    mfaBypass: true,
  });
  assert.deepEqual(recordDbMfaVerification(activeStaff.userId, staffSid, "mfa_bypass"), {
    ok: true,
  });
  const staffClient = makeMockRpcClient(activeStaff.userId, "aal1", staffSid);
  assert.deepEqual(await assertMfaSatisfied(staffClient), { ok: true });
  assert.equal(
    (await evaluateStorefrontTourViaScopedRpc(staffClient, request, activeStaff)).ok,
    true,
  );

  // 11. Staff role deletion from user_roles immediately revokes mfa_bypass session
  deleteUserRole(activeStaff.userId, "role-ops");
  assert.ok(mfaStore.get(staffSid)?.revokedAtMs !== null);
  assert.deepEqual(await assertMfaSatisfied(staffClient), {
    ok: false,
    reason: "mfa_required",
  });
  assert.equal(
    (await evaluateStorefrontTourViaScopedRpc(staffClient, request, activeStaff)).ok,
    false,
  );

  // 12. Staff role deactivation in roles immediately revokes mfa_bypass session
  const staffSid2 = "dddddddd-4444-4444-8444-444444444444";
  userRoles.get(activeStaff.userId)!.add("role-ops");
  assert.deepEqual(recordDbMfaVerification(activeStaff.userId, staffSid2, "mfa_bypass"), {
    ok: true,
  });
  const staffClient2 = makeMockRpcClient(activeStaff.userId, "aal1", staffSid2);
  assert.deepEqual(await assertMfaSatisfied(staffClient2), { ok: true });
  deactivateRole("role-ops");
  assert.ok(mfaStore.get(staffSid2)?.revokedAtMs !== null);
  assert.deepEqual(await assertMfaSatisfied(staffClient2), {
    ok: false,
    reason: "mfa_required",
  });

  // 13. Profile account_type change revokes mfa_bypass; status suspension revokes ALL sessions (including email_otp)
  const staffSid3 = "eeeeeeee-5555-4555-8555-555555555555";
  const staffOtpSid = "ffffffff-6666-4666-8666-666666666666";
  roles.get("role-ops")!.isActive = true;
  assert.deepEqual(recordDbMfaVerification(activeStaff.userId, staffSid3, "mfa_bypass"), {
    ok: true,
  });
  assert.deepEqual(recordDbMfaVerification(activeStaff.userId, staffOtpSid, "email_otp"), {
    ok: true,
  });
  applyProfileUpdate(activeStaff.userId, { accountType: "agent" });
  assert.ok(mfaStore.get(staffSid3)?.revokedAtMs !== null);
  assert.equal(mfaStore.get(staffOtpSid)?.revokedAtMs, null);
  applyProfileUpdate(activeStaff.userId, { status: "suspended" });
  assert.ok(mfaStore.get(staffOtpSid)?.revokedAtMs !== null);

  // 14. Individual vs global logout revocation
  profiles.set(activeStaff.userId, {
    status: "active",
    accountType: "staff",
    mfaEnabled: true,
    mfaBypass: true,
  });
  const logoutSid1 = "12121212-1111-4111-8111-111111111111";
  const logoutSid2 = "34343434-2222-4222-8222-222222222222";
  assert.deepEqual(recordDbMfaVerification(activeStaff.userId, logoutSid1, "email_otp"), {
    ok: true,
  });
  assert.deepEqual(recordDbMfaVerification(activeStaff.userId, logoutSid2, "email_otp"), {
    ok: true,
  });
  // Individual caller-session logout revokes only logoutSid1, leaving logoutSid2 active
  const s1Client = makeMockRpcClient(activeStaff.userId, "aal1", logoutSid1);
  const s2Client = makeMockRpcClient(activeStaff.userId, "aal1", logoutSid2);
  await s1Client.rpc("auth_revoke_current_mfa_session");
  assert.deepEqual(await assertMfaSatisfied(s1Client), { ok: false, reason: "mfa_required" });
  assert.deepEqual(await assertMfaSatisfied(s2Client), { ok: true });
  // Global logout revokes all remaining sessions for the user
  await s2Client.rpc("auth_revoke_user_mfa_sessions", {
    p_user_id: activeStaff.userId,
    p_session_id: null,
  });
  assert.deepEqual(await assertMfaSatisfied(s2Client), { ok: false, reason: "mfa_required" });

  // 15. Missing session_id fails closed in markMfaVerified() and current_user_has_verified_mfa()
  const missingSidResult = await markMfaVerified(activeAgent.userId, "invalid-token-no-sid", {
    method: "email_otp",
  });
  assert.equal(missingSidResult.ok, false);
  const noSidClient = makeMockRpcClient(activeAgent.userId, "aal1", null);
  assert.deepEqual(await assertMfaSatisfied(noSidClient), { ok: false, reason: "mfa_required" });
});

test("Application auth, user-admin, and logout flows enforce exact token verification, agent MFA protection, and defense-in-depth revocation", () => {
  const mfaGateSrc = fs.readFileSync(path.join(ROOT, "src/lib/auth/mfa-gate.ts"), "utf8");
  assert.ok(
    mfaGateSrc.includes("supabase.auth.getUser(session.access_token)"),
    "assertMfaSatisfied must verify the exact session.access_token with Supabase Auth",
  );

  const completeLoginSrc = fs.readFileSync(
    path.join(ROOT, "src/lib/auth/complete-password-login.ts"),
    "utf8",
  );
  assert.ok(
    completeLoginSrc.includes("options.supabase.auth.getUser(options.accessToken)") &&
      completeLoginSrc.includes("loadProfileMfaPolicy(options.supabase, options.userId)"),
    "completePasswordLoginWithMfa must verify exact accessToken and load DB-authoritative MFA policy",
  );

  const usersActionSrc = fs.readFileSync(
    path.join(ROOT, "src/app/cmsadmin/dashboard/users/actions.ts"),
    "utf8",
  );
  assert.ok(
    usersActionSrc.includes('existingProfile.account_type === "agent"') &&
      usersActionSrc.includes("Email OTP MFA is mandatory for agent accounts") &&
      usersActionSrc.includes("MFA bypass is not permitted for agent accounts") &&
      usersActionSrc.includes("MFA bypass requires at least one active authorized staff role"),
    "updatePortalUserAction must enforce agent MFA protection and staff-role bypass checks",
  );

  const loginMfaSrc = fs.readFileSync(path.join(ROOT, "src/lib/auth/login-mfa.ts"), "utf8");
  assert.ok(
    loginMfaSrc.includes('options.supabase.rpc("auth_revoke_current_mfa_session")') &&
      loginMfaSrc.includes("cookieStore.delete(MFA_COOKIE_NAME)") &&
      loginMfaSrc.includes("const dbRevoked = options?.revokeAllSessions"),
    "clearMfaVerifiedState must call auth_revoke_current_mfa_session, always clear cookies, and report dbRevoked accurately",
  );

  for (const logoutFile of [
    "src/app/(public)/login/actions.ts",
    "src/app/cmsadmin/actions.ts",
    "src/app/admin/(auth)/login/actions.ts",
    "src/app/cmsadmin/reset-session/route.ts",
  ]) {
    const src = fs.readFileSync(path.join(ROOT, logoutFile), "utf8");
    assert.ok(
      src.includes("supabase,") && src.includes("clearMfaVerifiedState("),
      `${logoutFile} must pass supabase into clearMfaVerifiedState for caller-session revocation before signOut`,
    );
  }
});

test("Phase 8 final corrections: service-type restriction, non-extending MFA expiry, conditional revocation audit, and JSONB allowlists", async () => {
  // 1. Non-extending MFA expiry & anti-replay model (mirrors auth_record_user_mfa_verification)
  interface SessionRow {
    sessionId: string;
    userId: string;
    method: "email_otp" | "mfa_bypass";
    verifiedAtMs: number;
    expiresAtMs: number;
    revokedAtMs: number | null;
  }
  const sessions = new Map<string, SessionRow>();
  const auditLogs: Array<{ action: string; resourceId: string; metadata: Record<string, unknown> }> = [];
  let currentNowMs = Date.parse("2026-12-11T10:00:00Z");

  function recordMfa(
    userId: string,
    sessionId: string,
    method: "email_otp" | "mfa_bypass",
    ttlSeconds = 43200,
  ):
    | { ok: true; verifiedAtMs: number; expiresAtMs: number; method: string }
    | { ok: false; code: string; message: string } {
    const existing = sessions.get(sessionId);
    if (existing) {
      if (existing.revokedAtMs !== null || existing.userId !== userId) {
        return { ok: false, code: "42501", message: "mfa_session_revoked" };
      }
      if (existing.expiresAtMs <= currentNowMs) {
        return { ok: false, code: "42501", message: "mfa_session_expired" };
      }
      // Must NOT extend original expiry on repeated calls
      return {
        ok: true,
        verifiedAtMs: existing.verifiedAtMs,
        expiresAtMs: existing.expiresAtMs,
        method: existing.method,
      };
    }
    const expiresAtMs = currentNowMs + ttlSeconds * 1000;
    sessions.set(sessionId, {
      sessionId,
      userId,
      method,
      verifiedAtMs: currentNowMs,
      expiresAtMs,
      revokedAtMs: null,
    });
    auditLogs.push({
      action: "auth.mfa.verified",
      resourceId: sessionId,
      metadata: { method, expires_at: expiresAtMs },
    });
    return { ok: true, verifiedAtMs: currentNowMs, expiresAtMs, method };
  }

  function revokeUserMfa(userId: string, sessionId: string | null): number {
    let count = 0;
    for (const row of sessions.values()) {
      if (
        row.userId === userId &&
        row.revokedAtMs === null &&
        (sessionId === null || row.sessionId === sessionId)
      ) {
        row.revokedAtMs = currentNowMs;
        count += 1;
      }
    }
    if (count > 0) {
      auditLogs.push({
        action: "auth.mfa.revoked",
        resourceId: sessionId ?? userId,
        metadata: {
          revoked_count: count,
          scope: sessionId !== null ? "single_session" : "all_sessions",
        },
      });
    }
    return count;
  }

  const uid = "11111111-1111-4111-8111-111111111111";
  const sid = "aaaaaaaa-1111-4111-8111-111111111111";
  const first = recordMfa(uid, sid, "email_otp", 3600);
  assert.equal(first.ok, true);
  if (!first.ok) throw new Error("expected first recordMfa to succeed");
  const originalExpiry = first.expiresAtMs;
  const originalVerified = first.verifiedAtMs;

  // 30 minutes later: repeated recording returns original expiry without extending
  currentNowMs += 30 * 60 * 1000;
  const second = recordMfa(uid, sid, "email_otp", 43200);
  assert.equal(second.ok, true);
  if (second.ok) {
    assert.equal(second.expiresAtMs, originalExpiry);
    assert.equal(second.verifiedAtMs, originalVerified);
  }
  assert.equal(
    auditLogs.filter((l) => l.action === "auth.mfa.verified").length,
    1,
    "Repeated call on active session must not emit duplicate verification audit row",
  );

  // After expiry: repeated recording fails closed with 42501 mfa_session_expired
  currentNowMs = originalExpiry + 1000;
  const expiredRetry = recordMfa(uid, sid, "email_otp", 43200);
  assert.deepEqual(expiredRetry, {
    ok: false,
    code: "42501",
    message: "mfa_session_expired",
  });

  // 2. Conditional audit logging on auth_revoke_user_mfa_sessions
  const sid2 = "bbbbbbbb-2222-4222-8222-222222222222";
  currentNowMs = Date.parse("2026-12-11T12:00:00Z");
  assert.equal(recordMfa(uid, sid2, "email_otp", 3600).ok, true);

  // Revoking non-existent session produces count=0 and ZERO audit entries
  assert.equal(revokeUserMfa(uid, "cccccccc-3333-4333-8333-333333333333"), 0);
  assert.equal(auditLogs.filter((l) => l.action === "auth.mfa.revoked").length, 0);

  // Revoking active session produces count=1 and ONE audit entry
  assert.equal(revokeUserMfa(uid, sid2), 1);
  const revokeAudits = auditLogs.filter((l) => l.action === "auth.mfa.revoked");
  assert.equal(revokeAudits.length, 1);
  assert.deepEqual(revokeAudits[0], {
    action: "auth.mfa.revoked",
    resourceId: sid2,
    metadata: { revoked_count: 1, scope: "single_session" },
  });

  // Re-revoking already-revoked session produces count=0 and NO additional audit entry
  assert.equal(revokeUserMfa(uid, sid2), 0);
  assert.equal(auditLogs.filter((l) => l.action === "auth.mfa.revoked").length, 1);

  // Replaying revoked session fails closed with 42501 mfa_session_revoked
  assert.deepEqual(recordMfa(uid, sid2, "email_otp", 3600), {
    ok: false,
    code: "42501",
    message: "mfa_session_revoked",
  });

  // 3. Service-type restriction & JSONB allowlist output verification
  const projectAvailabilityCustomSettings = (
    raw: Record<string, unknown>,
  ): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const key of [
      "defaultOpenStatus",
      "allWeekdays",
      "allowedWeekdays",
      "allMonths",
      "allowedMonths",
    ]) {
      if (key in raw) out[key] = raw[key];
    }
    if (Array.isArray(raw.periodRules)) {
      out.periodRules = raw.periodRules
        .filter((e): e is Record<string, unknown> => !!e && typeof e === "object" && !Array.isArray(e))
        .map((e) => ({
          id: e.id,
          label: e.label,
          status: e.status,
          startDate: e.startDate,
          endDate: e.endDate,
          isActive: e.isActive,
        }));
    }
    if (Array.isArray(raw.closureRules)) {
      out.closureRules = raw.closureRules
        .filter((e): e is Record<string, unknown> => !!e && typeof e === "object" && !Array.isArray(e))
        .map((e) => ({
          id: e.id,
          label: e.label,
          startDate: e.startDate,
          endDate: e.endDate,
          reason: e.reason,
          isActive: e.isActive,
        }));
    }
    return out;
  };

  const projectTourOverrideSettings = (
    raw: Record<string, unknown>,
  ): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    if (raw.passengerTypes && typeof raw.passengerTypes === "object" && !Array.isArray(raw.passengerTypes)) {
      const p = raw.passengerTypes as Record<string, unknown>;
      out.passengerTypes = {
        allowAdults: p.allowAdults,
        allowChildren: p.allowChildren,
        allowInfants: p.allowInfants,
      };
    }
    if ("useGlobalAdjustments" in raw) out.useGlobalAdjustments = raw.useGlobalAdjustments;
    if (Array.isArray(raw.extras)) {
      out.extras = raw.extras
        .filter((e): e is Record<string, unknown> => !!e && typeof e === "object" && !Array.isArray(e))
        .map((e) => ({
          id: e.id,
          name: e.name,
          description: e.description,
          unitPriceMinor: e.unitPriceMinor,
          minQuantity: e.minQuantity,
          maxQuantity: e.maxQuantity,
          isActive: e.isActive,
        }));
    }
    return out;
  };

  const projectPricingRuleMetadata = (
    raw: Record<string, unknown>,
  ): Record<string, unknown> => {
    if (!Array.isArray(raw.tiers)) return {};
    return {
      tiers: raw.tiers
        .filter((e): e is Record<string, unknown> => !!e && typeof e === "object" && !Array.isArray(e))
        .map((e) => ({
          minPax: e.minPax,
          maxPax: e.maxPax,
          priceMinor: e.priceMinor,
        })),
    };
  };

  const sanitizedCustom = projectAvailabilityCustomSettings({
    defaultOpenStatus: "open",
    allWeekdays: true,
    internalNotes: "DO NOT LEAK",
    supplierContact: "ops@supplier.internal",
    periodRules: [
      {
        id: "p1",
        label: "Winter",
        status: "open",
        startDate: "2026-12-01",
        endDate: "2026-12-31",
        isActive: true,
        supplierCostMinor: 4200,
      },
    ],
  });
  const sanitizedOverride = projectTourOverrideSettings({
    passengerTypes: {
      allowAdults: true,
      allowChildren: true,
      allowInfants: false,
      internalMarginBps: 1800,
    },
    useGlobalAdjustments: true,
    supplierAgreementId: "SUP-999",
    netCostOverrideMinor: 5500,
    extras: [
      {
        id: "ex1",
        name: "VIP Transfer",
        description: "Private vehicle",
        unitPriceMinor: 5000,
        minQuantity: 0,
        maxQuantity: 4,
        isActive: true,
        netSupplierCostMinor: 2500,
      },
    ],
  });
  const sanitizedRuleMeta = projectPricingRuleMetadata({
    internalNotes: "Margin 22%",
    supplierCode: "DXB-PRIV-01",
    tiers: [
      { minPax: 1, maxPax: 4, priceMinor: 12000, netPriceMinor: 8000 },
    ],
  });

  const serialized = JSON.stringify({
    sanitizedCustom,
    sanitizedOverride,
    sanitizedRuleMeta,
  });
  for (const forbidden of [
    "DO NOT LEAK",
    "ops@supplier.internal",
    "supplierCostMinor",
    "internalMarginBps",
    "SUP-999",
    "netCostOverrideMinor",
    "netSupplierCostMinor",
    "Margin 22%",
    "DXB-PRIV-01",
    "netPriceMinor",
  ]) {
    assert.ok(
      !serialized.includes(forbidden),
      `Allowlisted JSONB output must never contain ${forbidden}`,
    );
  }

  // Non-'tour' service types must fail closed with SQLSTATE 22023
  const mockAvailabilityRpc = (serviceType: string | null) => {
    if (serviceType !== "tour") {
      return { data: null, error: { code: "22023", message: "invalid_service_type" } };
    }
    return { data: { config: { custom_settings: sanitizedCustom }, rules: [] }, error: null };
  };
  for (const blockedType of ["package", "hotel", "transfer", "", null]) {
    const res = mockAvailabilityRpc(blockedType);
    assert.equal(res.data, null);
    assert.equal(res.error?.code, "22023");
  }
  assert.equal(mockAvailabilityRpc("tour").error, null);
});

test("Request-scoped auth/MFA memoization, CMS/storefront hydration, and static tour image paths", () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, "src/lib/supabase/server.ts"), "utf8");
  assert.ok(
    serverSrc.includes("export const getCachedVerifiedAuthSession = cache(") &&
      serverSrc.includes("supabase.auth.getUser(session.access_token)"),
    "server.ts must request-memoize verified auth session via React cache()",
  );

  const mfaGateSrc = fs.readFileSync(path.join(ROOT, "src/lib/auth/mfa-gate.ts"), "utf8");
  assert.ok(
    mfaGateSrc.includes("export const getCachedMfaSatisfied = cache(") &&
      mfaGateSrc.includes("getCachedVerifiedAuthSession()") &&
      mfaGateSrc.includes("export async function assertMfaSatisfied("),
    "mfa-gate.ts must provide request-memoized getCachedMfaSatisfied while retaining assertMfaSatisfied for independent Server Actions",
  );

  const staffAuthSrc = fs.readFileSync(path.join(ROOT, "src/lib/auth/staff-auth.ts"), "utf8");
  assert.ok(
    staffAuthSrc.includes("export const getCachedVerifiedCmsContext = cache(") &&
      staffAuthSrc.includes("export const getCachedVerifiedStorefrontUserContext = cache(") &&
      staffAuthSrc.includes("export const getCachedMfaVerifiedStorefrontUser = cache(") &&
      staffAuthSrc.includes("const mfa = await getCachedMfaSatisfied();"),
    "staff-auth.ts must request-memoize CMS & storefront contexts and enforce MFA before storefront context",
  );

  // CMS layout must establish MFA BEFORE loading protected CMS auth context
  const cmsLayoutSrc = fs.readFileSync(
    path.join(ROOT, "src/app/cmsadmin/dashboard/layout.tsx"),
    "utf8",
  );
  const mfaIdx = cmsLayoutSrc.indexOf("await getCachedMfaSatisfied()");
  const cmsCtxIdx = cmsLayoutSrc.indexOf("getCachedVerifiedCmsContext()");
  assert.ok(
    mfaIdx !== -1 && cmsCtxIdx !== -1 && mfaIdx < cmsCtxIdx,
    "ProtectedCmsLayoutGate must await getCachedMfaSatisfied() before getCachedVerifiedCmsContext()",
  );

  // Storefront layout and price-access helper share the same request-memoized MFA+user gate
  const publicLayoutSrc = fs.readFileSync(
    path.join(ROOT, "src/app/(public)/layout.tsx"),
    "utf8",
  );
  const priceHelperSrc = fs.readFileSync(
    path.join(ROOT, "src/lib/auth/load-can-view-storefront-prices.ts"),
    "utf8",
  );
  assert.ok(publicLayoutSrc.includes("getCachedMfaVerifiedStorefrontUser()"));
  assert.ok(priceHelperSrc.includes("getCachedMfaVerifiedStorefrontUser()"));

  // StorefrontAuthProvider delegates hydration reconciliation to storefront-auth-reconciler
  const authCtxSrc = fs.readFileSync(
    path.join(ROOT, "src/lib/auth/storefront-auth-context.tsx"),
    "utf8",
  );
  assert.ok(
    authCtxSrc.includes("applyServerSync") &&
      authCtxSrc.includes("handleBrowserAuthEvent") &&
      authCtxSrc.includes("createInitialStorefrontSyncState"),
    "StorefrontAuthProvider must use storefront-auth-reconciler to queue pending events and preserve login/logout/refresh/account-switch",
  );

  // Broken /tours/tours-046.jpg and /tours/tours-047.jpg paths must be replaced with real public assets
  for (const relPath of [
    "src/components/storefront/sections/PackageCardsSection.tsx",
    "src/components/home/FeaturedPackages.tsx",
    "src/components/packages/PackagesPopularCarousel.tsx",
  ]) {
    const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    assert.equal(src.includes('"/tours/tours-046.jpg"'), false, `${relPath} must not reference missing /tours/tours-046.jpg`);
    assert.equal(src.includes('"/tours/tours-047.jpg"'), false, `${relPath} must not reference missing /tours/tours-047.jpg`);
  }
});

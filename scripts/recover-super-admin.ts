/**
 * Local-only CLI break-glass script for controlled Super Admin recovery.
 *
 * Usage:
 *   RECOVERY_NEW_SUPER_ADMIN_EMAIL=new-owner@ngktours.com \
 *   RECOVERY_NEW_SUPER_ADMIN_NAME="New Owner" \
 *   RECOVERY_REVOKE_EMAIL=old-owner@ngktours.com \
 *   RECOVERY_REVOKE_STATUS=suspended \
 *   RECOVERY_REASON="Lost credentials on primary owner account" \
 *   npm run recover:super-admin -- --confirm-recovery --delivery=email
 *
 * Options:
 *   --confirm-recovery     Required safety acknowledgement flag.
 *   --delivery=email       (default) Send recovery email via publishable-key resetPasswordForEmail().
 *   --delivery=local-link  Local workstation only (refuses CI/Vercel/production); prints action_link.
 *   --resend-link          Retry recovery link delivery for the replacement Super Admin only.
 *   --complete-auth-ban    Retry secondary Auth banning via updateUserById() for RECOVERY_REVOKE_EMAIL.
 */

import {
  createCliAdminClient,
  createCliPublicAuthClient,
  deliverRecoveryLink,
  findAuthUserIdByEmail,
  isConfirmedDatabaseRollback,
  listActiveSuperAdmins,
  normalizeEmail,
  parseDeliveryMode,
  requireCliEnv,
  requireNonBlank,
  verifySuperAdminProvisioning,
} from "./lib/supabase-cli-helpers";

async function banRevokedAccount(
  adminClient: ReturnType<typeof createCliAdminClient>,
  revokeUserId: string,
  revokeEmail: string,
): Promise<void> {
  const { error } = await adminClient.auth.admin.updateUserById(revokeUserId, {
    ban_duration: "876000h",
  });

  if (error) {
    throw new Error(
      `Secondary Auth ban failed for ${revokeEmail} (${revokeUserId}): ${error.message}. ` +
        "Note: Database profile suspension and role revocation are ALREADY active and immediately enforced by RLS. " +
        "Retry the Auth ban with --confirm-recovery --complete-auth-ban.",
    );
  }

  console.log(
    `[OK] Applied secondary Auth ban (ban_duration=876000h) to ${revokeEmail} (${revokeUserId}).`,
  );
  console.log(
    "     Primary protection is immediate PostgreSQL/RLS revocation; verify live refresh-token behavior in Supabase Auth.",
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (!args.includes("--confirm-recovery")) {
    throw new Error("Refusing to run Super Admin recovery without explicit --confirm-recovery flag.");
  }

  const deliveryMode = parseDeliveryMode(args);
  const resendOnly = args.includes("--resend-link");
  const completeBanOnly = args.includes("--complete-auth-ban");

  const env = requireCliEnv();
  const adminClient = createCliAdminClient(env);
  const publicAuthClient = createCliPublicAuthClient(env);

  const newEmail = normalizeEmail(
    process.env.RECOVERY_NEW_SUPER_ADMIN_EMAIL,
    "RECOVERY_NEW_SUPER_ADMIN_EMAIL",
  );
  const revokeEmailRaw = process.env.RECOVERY_REVOKE_EMAIL?.trim().toLowerCase() || null;

  if (resendOnly) {
    const activeSuperAdmins = await listActiveSuperAdmins(adminClient);
    const matching = activeSuperAdmins.find((sa) => sa.email === newEmail);
    if (!matching) {
      throw new Error(
        `Cannot resend link: ${newEmail} is not currently an active Super Admin.`,
      );
    }
    await deliverRecoveryLink({
      mode: deliveryMode,
      email: newEmail,
      siteUrl: env.siteUrl,
      publicAuthClient,
      adminClient,
    });
    return;
  }

  if (completeBanOnly) {
    if (!revokeEmailRaw) {
      throw new Error("RECOVERY_REVOKE_EMAIL is required when using --complete-auth-ban.");
    }
    const revokeUserId = await findAuthUserIdByEmail(adminClient, revokeEmailRaw);
    if (!revokeUserId) {
      throw new Error(`Could not find Auth user for RECOVERY_REVOKE_EMAIL=${revokeEmailRaw}.`);
    }
    await banRevokedAccount(adminClient, revokeUserId, revokeEmailRaw);
    return;
  }

  const newFullName = requireNonBlank(
    process.env.RECOVERY_NEW_SUPER_ADMIN_NAME,
    "RECOVERY_NEW_SUPER_ADMIN_NAME",
  );
  const reason = requireNonBlank(process.env.RECOVERY_REASON, "RECOVERY_REASON");
  const revokeStatusRaw = (process.env.RECOVERY_REVOKE_STATUS ?? "suspended").trim().toLowerCase();
  if (revokeStatusRaw !== "suspended" && revokeStatusRaw !== "deactivated") {
    throw new Error("RECOVERY_REVOKE_STATUS must be 'suspended' or 'deactivated'.");
  }

  if (revokeEmailRaw && revokeEmailRaw === newEmail) {
    throw new Error("RECOVERY_NEW_SUPER_ADMIN_EMAIL and RECOVERY_REVOKE_EMAIL cannot match.");
  }

  // Step 1: Resolve optional user to revoke
  let revokeUserId: string | null = null;
  if (revokeEmailRaw) {
    revokeUserId = await findAuthUserIdByEmail(adminClient, revokeEmailRaw);
    if (!revokeUserId) {
      throw new Error(`Could not find account for RECOVERY_REVOKE_EMAIL=${revokeEmailRaw}.`);
    }
  }

  // Step 2: Locate existing replacement Auth user or create silently (no email sent yet)
  let newUserId = await findAuthUserIdByEmail(adminClient, newEmail);
  let createdFreshAuthUser = false;

  if (!newUserId) {
    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email: newEmail,
      email_confirm: true,
    });
    if (createError || !created.user) {
      throw new Error(
        `Failed creating replacement Auth user for ${newEmail}: ${createError?.message ?? "unknown error"}`,
      );
    }
    newUserId = created.user.id;
    createdFreshAuthUser = true;
    console.log(`[INFO] Created replacement Auth user ${newUserId} for ${newEmail}.`);
  }

  // Step 3: Execute atomic recover_super_admin RPC with ambiguous-result reconciliation
  let rpcSucceeded = false;
  let confirmedRollback = false;
  let rpcFailureReason = "";

  try {
    const { error: rpcError } = await adminClient.rpc("recover_super_admin", {
      p_new_user_id: newUserId,
      p_new_email: newEmail,
      p_new_full_name: newFullName,
      p_revoke_user_id: revokeUserId,
      p_revoke_status: revokeStatusRaw,
      p_reason: reason,
    });

    if (!rpcError) {
      rpcSucceeded = true;
    } else if (isConfirmedDatabaseRollback(rpcError)) {
      confirmedRollback = true;
      rpcFailureReason = `${rpcError.code}: ${rpcError.message}`;
    } else {
      rpcFailureReason = `${rpcError.code ?? "AMBIGUOUS"}: ${rpcError.message}`;
    }
  } catch (thrown: unknown) {
    rpcFailureReason = thrown instanceof Error ? thrown.message : String(thrown);
  }

  if (!rpcSucceeded && !confirmedRollback) {
    console.warn(
      `[WARN] Ambiguous RPC outcome during recovery (${rpcFailureReason}). Reconciling ${newUserId}...`,
    );
    const check = await verifySuperAdminProvisioning(
      adminClient,
      newUserId,
      newEmail,
      "super_admin.recovered",
    );
    if (check.profileValid && check.hasSuperAdminRole && check.hasAuditRecord) {
      console.log(`[OK] Reconciliation confirmed recovery committed for ${newUserId}.`);
      rpcSucceeded = true;
    } else if (!check.hasSuperAdminRole && !check.hasAuditRecord) {
      confirmedRollback = true;
    } else {
      throw new Error(
        `Uncertain recovery state for ${newUserId}. Stopping safely without deleting any Auth user.`,
      );
    }
  }

  if (confirmedRollback) {
    if (createdFreshAuthUser) {
      const check = await verifySuperAdminProvisioning(
        adminClient,
        newUserId,
        newEmail,
        "super_admin.recovered",
      );
      if (!check.hasSuperAdminRole) {
        await adminClient.auth.admin.deleteUser(newUserId);
      }
    }
    throw new Error(`Recovery RPC rolled back cleanly: ${rpcFailureReason}`);
  }

  console.log(
    `[OK] Database recovery committed: ${newEmail} (${newUserId}) is now an active Super Admin.`,
  );

  // Step 4: Secondary Auth ban via supported updateUserById() API (never calls invalid signOut(uuid))
  if (revokeUserId && revokeEmailRaw) {
    await banRevokedAccount(adminClient, revokeUserId, revokeEmailRaw);
  }

  // Step 5: Retryable recovery link delivery via publishable-key client or guarded local-link
  await deliverRecoveryLink({
    mode: deliveryMode,
    email: newEmail,
    siteUrl: env.siteUrl,
    publicAuthClient,
    adminClient,
  });
}

main().catch((err: unknown) => {
  console.error("[ERROR]", err instanceof Error ? err.message : String(err));
  process.exit(1);
});

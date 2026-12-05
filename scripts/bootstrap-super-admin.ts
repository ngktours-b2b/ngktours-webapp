/**
 * Local-only CLI script to bootstrap NGK Tours' first Super Admin.
 *
 * Usage:
 *   BOOTSTRAP_SUPER_ADMIN_EMAIL=owner@ngktours.com \
 *   BOOTSTRAP_SUPER_ADMIN_NAME="NGK Owner" \
 *   npm run bootstrap:super-admin -- --delivery=email
 *
 * Options:
 *   --delivery=email       (default) Send recovery email via publishable-key resetPasswordForEmail().
 *   --delivery=local-link  Local workstation only (refuses CI/Vercel/production); prints action_link.
 *   --resend-link          Retry recovery link delivery only; never creates another user or Super Admin.
 *   --reconcile-user-id=<uuid> Reconcile an ambiguous prior RPC outcome for an existing Auth UUID.
 */

import {
  createCliAdminClient,
  createCliPublicAuthClient,
  deliverRecoveryLink,
  isConfirmedDatabaseRollback,
  isValidUuid,
  listActiveSuperAdmins,
  normalizeEmail,
  parseDeliveryMode,
  readFlagValue,
  requireCliEnv,
  requireNonBlank,
  verifySuperAdminProvisioning,
} from "./lib/supabase-cli-helpers";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const deliveryMode = parseDeliveryMode(args);
  const resendOnly = args.includes("--resend-link");
  const reconcileUserId = readFlagValue(args, "--reconcile-user-id");

  if (reconcileUserId && !isValidUuid(reconcileUserId)) {
    throw new Error(`Invalid UUID provided to --reconcile-user-id: ${reconcileUserId}`);
  }

  const env = requireCliEnv();
  const email = normalizeEmail(process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL, "BOOTSTRAP_SUPER_ADMIN_EMAIL");
  const fullName = requireNonBlank(
    process.env.BOOTSTRAP_SUPER_ADMIN_NAME,
    "BOOTSTRAP_SUPER_ADMIN_NAME",
  );

  const adminClient = createCliAdminClient(env);
  const publicAuthClient = createCliPublicAuthClient(env);

  // Step 1: Pre-flight check & duplicate-safe retry handling
  const activeSuperAdmins = await listActiveSuperAdmins(adminClient);

  if (resendOnly) {
    const matching = activeSuperAdmins.find((sa) => sa.email === email);
    if (!matching) {
      throw new Error(
        `Cannot resend link: ${email} is not currently an active Super Admin. ` +
          "Run bootstrap without --resend-link first.",
      );
    }
    await deliverRecoveryLink({
      mode: deliveryMode,
      email,
      siteUrl: env.siteUrl,
      publicAuthClient,
      adminClient,
    });
    return;
  }

  if (activeSuperAdmins.length > 0) {
    const matching = activeSuperAdmins.find((sa) => sa.email === email);
    if (matching) {
      console.log(
        `[OK] Super Admin ${email} (${matching.userId}) is already provisioned. ` +
          "No duplicate user was created and no existing user was deleted.",
      );
      console.log(
        "     If you need another password setup link, re-run with --resend-link.",
      );
      return;
    }

    throw new Error(
      "BOOTSTRAP_ALREADY_COMPLETED: An active Super Admin already exists for a different email. " +
        "Use npm run recover:super-admin for controlled break-glass replacement.",
    );
  }

  // Step 2: Locate reconciliation UUID or silently create a new Auth user (no email sent yet)
  let targetUserId: string;
  let createdFreshAuthUser = false;

  if (reconcileUserId) {
    targetUserId = reconcileUserId;
    console.log(`[INFO] Reconciling existing Auth UUID ${targetUserId} for ${email}...`);
  } else {
    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      email_confirm: true,
    });

    if (createError || !created.user) {
      throw new Error(
        `Failed creating Auth user for ${email}: ${createError?.message ?? "unknown error"}`,
      );
    }

    targetUserId = created.user.id;
    createdFreshAuthUser = true;
    console.log(`[INFO] Created Auth user ${targetUserId} for ${email} (no password set yet).`);
  }

  // Step 3: Execute atomic DB RPC with strict 3-way outcome classification
  let rpcSucceeded = false;
  let confirmedRollback = false;
  let rpcFailureReason = "";

  try {
    const { error: rpcError } = await adminClient.rpc("bootstrap_first_super_admin", {
      p_user_id: targetUserId,
      p_email: email,
      p_full_name: fullName,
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
    // Network timeout, aborted socket, or unexpected transport error -> AMBIGUOUS result.
    rpcFailureReason = thrown instanceof Error ? thrown.message : String(thrown);
  }

  // Outcome C: Ambiguous / Uncertain result -> NEVER auto-delete; reconcile by UUID first.
  if (!rpcSucceeded && !confirmedRollback) {
    console.warn(
      `[WARN] Ambiguous RPC outcome for ${targetUserId} (${rpcFailureReason}). ` +
        "Running UUID reconciliation before taking any cleanup action...",
    );

    try {
      const check = await verifySuperAdminProvisioning(
        adminClient,
        targetUserId,
        email,
        "super_admin.bootstrapped",
      );

      if (check.profileValid && check.hasSuperAdminRole && check.hasAuditRecord) {
        console.log(
          `[OK] Reconciliation confirmed Super Admin ${targetUserId} committed cleanly in Postgres.`,
        );
        rpcSucceeded = true;
      } else if (!check.hasSuperAdminRole && !check.hasAuditRecord) {
        console.log(
          `[INFO] Reconciliation confirmed transaction did not commit for ${targetUserId}.`,
        );
        confirmedRollback = true;
      } else {
        throw new Error(
          `Reconciliation observed an uncertain partial state for ${targetUserId}. ` +
            "Stopping safely without deleting the Auth user. Inspect database state and re-run with: " +
            `npm run bootstrap:super-admin -- --reconcile-user-id=${targetUserId}`,
        );
      }
    } catch (reconcileError: unknown) {
      const message =
        reconcileError instanceof Error ? reconcileError.message : String(reconcileError);
      throw new Error(
        `Unable to confirm commit state for Auth UUID ${targetUserId}: ${message}\n` +
          "Stopped safely without deleting the Auth user. Retry reconciliation with:\n" +
          `  npm run bootstrap:super-admin -- --reconcile-user-id=${targetUserId}`,
      );
    }
  }

  // Step 4: Verified compensation ONLY after confirmed DB rollback
  if (confirmedRollback) {
    if (createdFreshAuthUser) {
      try {
        const verification = await verifySuperAdminProvisioning(
          adminClient,
          targetUserId,
          email,
          "super_admin.bootstrapped",
        );
        if (!verification.hasSuperAdminRole) {
          const { error: deleteError } = await adminClient.auth.admin.deleteUser(targetUserId);
          if (deleteError) {
            console.error(
              `[WARN] Compensation deleteUser(${targetUserId}) failed: ${deleteError.message}. ` +
                "Clean up this unused Auth user manually.",
            );
          } else {
            console.log(
              `[INFO] Verified rollback and cleanly deleted unused Auth user ${targetUserId}.`,
            );
          }
        }
      } catch (compError: unknown) {
        const message = compError instanceof Error ? compError.message : String(compError);
        console.error(
          `[WARN] Could not complete verified compensation for ${targetUserId}: ${message}. ` +
            "Auth user was left untouched for safety.",
        );
      }
    }

    throw new Error(`Bootstrap RPC rolled back cleanly: ${rpcFailureReason}`);
  }

  console.log(`[OK] Bootstrapped first Super Admin: ${email} (${targetUserId}).`);

  // Step 5: Retryable recovery link delivery (only after confirmed DB commit)
  await deliverRecoveryLink({
    mode: deliveryMode,
    email,
    siteUrl: env.siteUrl,
    publicAuthClient,
    adminClient,
  });
}

main().catch((err: unknown) => {
  console.error("[ERROR]", err instanceof Error ? err.message : String(err));
  process.exit(1);
});

/**
 * Local-only: create/update a CMS Super Admin Auth user with a known password,
 * then attach the Super Admin role via bootstrap_first_super_admin (or reconcile).
 *
 * Prerequisites:
 *   1. Apply database-ngk.sql in the Supabase SQL Editor on the target project.
 *   2. Configure .env.local with the new project's Supabase URL + keys.
 *
 * Usage:
 *   BOOTSTRAP_SUPER_ADMIN_EMAIL=admin@example.com \
 *   BOOTSTRAP_SUPER_ADMIN_NAME="CMS Admin" \
 *   BOOTSTRAP_SUPER_ADMIN_PASSWORD='***' \
 *   npm run seed:cms-admin
 *
 * Never commit real passwords. Pass them only via environment variables.
 */

import {
  createCliAdminClient,
  listActiveSuperAdmins,
  normalizeEmail,
  requireCliEnv,
  requireNonBlank,
  verifySuperAdminProvisioning,
} from "./lib/supabase-cli-helpers";

async function main(): Promise<void> {
  const env = requireCliEnv();
  const email = normalizeEmail(process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL, "BOOTSTRAP_SUPER_ADMIN_EMAIL");
  const fullName = requireNonBlank(
    process.env.BOOTSTRAP_SUPER_ADMIN_NAME,
    "BOOTSTRAP_SUPER_ADMIN_NAME",
  );
  const password = requireNonBlank(
    process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD,
    "BOOTSTRAP_SUPER_ADMIN_PASSWORD",
  );

  if (password.length < 10) {
    throw new Error("BOOTSTRAP_SUPER_ADMIN_PASSWORD must be at least 10 characters.");
  }

  const adminClient = createCliAdminClient(env);

  // Fail fast if schema is missing (head:true can be ambiguous on empty projects).
  const { data: roleProbe, error: rolesProbeError } = await adminClient
    .from("roles")
    .select("id")
    .eq("slug", "super_admin")
    .maybeSingle();
  if (rolesProbeError || !roleProbe) {
    throw new Error(
      `Database schema is not ready (${rolesProbeError?.message ?? "super_admin role missing"}). ` +
        "Apply database-ngk.sql in the Supabase SQL Editor, then re-run this command.",
    );
  }

  const { data: listed, error: listError } = await adminClient.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  if (listError) {
    throw new Error(`Failed listing Auth users: ${listError.message}`);
  }

  const existing = (listed.users ?? []).find(
    (user) => (user.email ?? "").trim().toLowerCase() === email,
  );

  let userId: string;
  if (existing) {
    const { data, error } = await adminClient.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error || !data.user) {
      throw new Error(`Failed updating Auth user: ${error?.message ?? "unknown error"}`);
    }
    userId = data.user.id;
    console.log(`[OK] Updated Auth password for ${email} (${userId}).`);
  } else {
    const { data, error } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error || !data.user) {
      throw new Error(`Failed creating Auth user: ${error?.message ?? "unknown error"}`);
    }
    userId = data.user.id;
    console.log(`[OK] Created Auth user ${email} (${userId}).`);
  }

  const activeSuperAdmins = await listActiveSuperAdmins(adminClient);
  const alreadySuperAdmin = activeSuperAdmins.some((row) => row.userId === userId);

  if (!alreadySuperAdmin) {
    if (activeSuperAdmins.length > 0) {
      throw new Error(
        "Another active Super Admin already exists. Use npm run recover:super-admin for break-glass replacement.",
      );
    }

    const { error: rpcError } = await adminClient.rpc("bootstrap_first_super_admin", {
      p_user_id: userId,
      p_email: email,
      p_full_name: fullName,
    });

    if (rpcError) {
      throw new Error(
        `bootstrap_first_super_admin failed: ${rpcError.message}. ` +
          "Confirm database-ngk.sql is fully applied.",
      );
    }
  }

  const check = await verifySuperAdminProvisioning(
    adminClient,
    userId,
    email,
    "super_admin.bootstrapped",
  );

  if (!check.profileValid || !check.hasSuperAdminRole) {
    throw new Error(
      `Provisioning incomplete for ${email}. profileValid=${check.profileValid} hasSuperAdminRole=${check.hasSuperAdminRole}`,
    );
  }

  console.log(`[OK] CMS Super Admin ready: ${email}`);
  console.log("     Sign in at /cmsadmin with the password from BOOTSTRAP_SUPER_ADMIN_PASSWORD.");
}

main().catch((err: unknown) => {
  console.error("[ERROR]", err instanceof Error ? err.message : String(err));
  process.exit(1);
});

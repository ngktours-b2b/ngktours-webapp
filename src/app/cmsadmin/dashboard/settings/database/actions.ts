"use server";

import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  canManageDatabaseSettings,
  getDatabaseEnvStatus,
  testDatabaseConnection,
  type DatabaseConnectionTestResult,
  type DatabaseEnvStatus,
} from "@/lib/cms/database-settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type DatabaseSettingsActionState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  envStatus?: DatabaseEnvStatus;
  test?: DatabaseConnectionTestResult;
};

export async function testDatabaseConnectionAction(): Promise<DatabaseSettingsActionState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageDatabaseSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to test database settings.",
      envStatus: getDatabaseEnvStatus(),
    };
  }

  try {
    const test = await testDatabaseConnection();
    return {
      ok: test.ok,
      message: test.ok ? test.message : null,
      error: test.ok ? null : test.message,
      envStatus: getDatabaseEnvStatus(),
      test,
    };
  } catch (error: unknown) {
    return {
      ok: false,
      message: null,
      error: error instanceof Error ? error.message : "Database connection test failed.",
      envStatus: getDatabaseEnvStatus(),
    };
  }
}

export async function refreshDatabaseSettingsAction(): Promise<DatabaseSettingsActionState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageDatabaseSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to view database settings.",
      envStatus: getDatabaseEnvStatus(),
    };
  }

  const test = await testDatabaseConnection();
  return {
    ok: test.ok,
    message: "Status refreshed.",
    error: null,
    envStatus: getDatabaseEnvStatus(),
    test,
  };
}

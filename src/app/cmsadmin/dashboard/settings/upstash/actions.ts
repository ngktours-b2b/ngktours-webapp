"use server";

import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  canManageUpstashSettings,
  getUpstashEnvStatus,
  testUpstashConnection,
} from "@/lib/cms/upstash-settings";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  UpstashConnectionTestResult,
  UpstashEnvStatus,
} from "@/types/upstash";

export type UpstashSettingsActionState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  envStatus?: UpstashEnvStatus;
  test?: UpstashConnectionTestResult;
};

export async function testUpstashConnectionAction(): Promise<UpstashSettingsActionState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  const envStatus = getUpstashEnvStatus();

  if (!canManageUpstashSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to test Upstash settings.",
      envStatus,
    };
  }

  const rate = await enforceRateLimit({
    key: `upstash-test:${staff!.userId}`,
    limit: 10,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      message: null,
      error: "Too many Upstash connection tests. Please wait a moment and try again.",
      envStatus,
    };
  }

  try {
    const test = await testUpstashConnection();
    return {
      ok: test.ok,
      message: test.ok ? test.message : null,
      error: test.ok ? null : test.message,
      envStatus,
      test,
    };
  } catch {
    return {
      ok: false,
      message: null,
      error: "Upstash Redis connection test failed.",
      envStatus,
    };
  }
}

export async function refreshUpstashSettingsAction(): Promise<UpstashSettingsActionState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  const envStatus = getUpstashEnvStatus();

  if (!canManageUpstashSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to view Upstash settings.",
      envStatus,
    };
  }

  return {
    ok: true,
    message: "Environment status refreshed from this server runtime.",
    error: null,
    envStatus,
  };
}

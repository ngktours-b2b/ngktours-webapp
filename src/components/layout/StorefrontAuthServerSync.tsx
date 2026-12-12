"use client";

import { useEffect } from "react";
import { useStorefrontAuth } from "@/lib/auth/storefront-auth-context";
import type { VerifiedStorefrontUser } from "@/types/rbac";

/**
 * Streams server-verified auth into the stable client provider without remounting
 * the public layout tree (header/main stay mounted while this island resolves).
 */
export function StorefrontAuthServerSync({
  user,
  checkedAuthUserId = null,
}: {
  user: VerifiedStorefrontUser | null;
  checkedAuthUserId?: string | null;
}) {
  const { syncServerUser } = useStorefrontAuth();

  useEffect(() => {
    syncServerUser(user, checkedAuthUserId);
  }, [user, checkedAuthUserId, syncServerUser]);

  return null;
}

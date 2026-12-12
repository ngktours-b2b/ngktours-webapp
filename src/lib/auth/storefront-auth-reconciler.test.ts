import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  applyServerSync,
  createInitialStorefrontSyncState,
  handleBrowserAuthEvent,
} from "@/lib/auth/storefront-auth-reconciler";

const ROOT = process.cwd();

test("Storefront auth hydration race: queues initial SIGNED_IN while pending and skips redundant POST on exact match", () => {
  // Approved storefront user: browser SIGNED_IN fires BEFORE StorefrontAuthServerSync
  let state = createInitialStorefrontSyncState(null);
  assert.equal(state.status, "pending");

  const earlySignIn = handleBrowserAuthEvent(state, "SIGNED_IN", "agent-1");
  assert.equal(earlySignIn.action, "noop");
  assert.deepEqual(earlySignIn.nextState.pendingEvent, {
    type: "SIGNED_IN",
    userId: "agent-1",
  });
  state = earlySignIn.nextState;

  // Server finishes streaming the exact same verified storefront user
  const synced = applyServerSync(state, "agent-1", "agent-1");
  assert.equal(synced.action, "noop");
  assert.equal(synced.nextState.status, "synced");
  assert.equal(synced.nextState.storefrontUserId, "agent-1");
  assert.equal(synced.nextState.checkedAuthUserId, "agent-1");
  state = synced.nextState;

  // Duplicate SIGNED_IN for same user after sync also stays noop
  const dupSignIn = handleBrowserAuthEvent(state, "SIGNED_IN", "agent-1");
  assert.equal(dupSignIn.action, "noop");
});

test("Storefront auth hydration: CMS-only staff (storefrontUser=null) avoids redundant POST when cookie user matches checkedAuthUserId", () => {
  let state = createInitialStorefrontSyncState(null);

  // Browser cookie holds CMS-only staff user; SIGNED_IN fires before SSR finishes
  const early = handleBrowserAuthEvent(state, "SIGNED_IN", "cms-staff-1");
  assert.equal(early.action, "noop");
  state = early.nextState;

  // SSR checked cms-staff-1 and authoritatively resolved storefrontUser=null
  const synced = applyServerSync(state, null, "cms-staff-1");
  assert.equal(synced.action, "noop");
  assert.equal(synced.nextState.status, "synced");
  assert.equal(synced.nextState.storefrontUserId, null);
  assert.equal(synced.nextState.checkedAuthUserId, "cms-staff-1");
  state = synced.nextState;

  // Account switch in another tab to an approved agent MUST trigger server refresh
  const switched = handleBrowserAuthEvent(state, "SIGNED_IN", "agent-2");
  assert.equal(switched.action, "refresh");
});

test("Storefront auth hydration: anonymous visitor, login, logout, token refresh, user update, and account switch", () => {
  // Anonymous visitor SSR completes with (null, null)
  let state = createInitialStorefrontSyncState(null);
  const anonSynced = applyServerSync(state, null, null);
  assert.equal(anonSynced.action, "noop");
  assert.equal(anonSynced.nextState.status, "synced");
  state = anonSynced.nextState;

  // New login (same tab or cross-tab) after anonymous SSR MUST trigger server refresh
  const loginEvt = handleBrowserAuthEvent(state, "SIGNED_IN", "agent-9");
  assert.equal(loginEvt.action, "refresh");

  // Pending event mismatch during streaming (SSR saw null, browser signed in as agent-9) MUST refresh
  let raceState = createInitialStorefrontSyncState(null);
  raceState = handleBrowserAuthEvent(raceState, "SIGNED_IN", "agent-9").nextState;
  const raceSynced = applyServerSync(raceState, null, null);
  assert.equal(raceSynced.action, "refresh");

  // TOKEN_REFRESHED and USER_UPDATED MUST trigger refresh (both pending and synced)
  let pendingRefresh = createInitialStorefrontSyncState(null);
  const queuedRefresh = handleBrowserAuthEvent(pendingRefresh, "TOKEN_REFRESHED", "agent-1");
  assert.equal(queuedRefresh.action, "noop");
  pendingRefresh = queuedRefresh.nextState;
  const flushedRefresh = applyServerSync(pendingRefresh, "agent-1", "agent-1");
  assert.equal(flushedRefresh.action, "refresh");

  const syncedState = flushedRefresh.nextState;
  assert.equal(handleBrowserAuthEvent(syncedState, "TOKEN_REFRESHED", "agent-1").action, "refresh");
  assert.equal(handleBrowserAuthEvent(syncedState, "USER_UPDATED", "agent-1").action, "refresh");

  // SIGNED_OUT clears user and checkedAuthUserId so logging back in as same user refreshes
  const signedOut = handleBrowserAuthEvent(syncedState, "SIGNED_OUT", null);
  assert.equal(signedOut.action, "clear_user");
  assert.equal(signedOut.nextState.checkedAuthUserId, null);
  assert.equal(handleBrowserAuthEvent(signedOut.nextState, "SIGNED_IN", "agent-1").action, "refresh");
});

test("Static regression locks: no session.user getter accesses, single HomePage render, io() boundary, and structured error logging", () => {
  for (const relPath of [
    "src/lib/supabase/server.ts",
    "src/lib/auth/mfa-gate.ts",
    "src/app/auth/verify-otp/actions.ts",
    "src/app/cmsadmin/actions.ts",
    "src/app/(public)/login/actions.ts",
    "src/app/admin/(auth)/login/actions.ts",
    "src/app/cmsadmin/reset-session/route.ts",
  ]) {
    const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    assert.equal(
      /session\??\.user\b/.test(src),
      false,
      `${relPath} must not access unverified session.user getter`,
    );
  }

  // PublicLayout must NOT render {children} inside Suspense fallback, and must fetch tours in parallel with auth
  const publicLayoutSrc = fs.readFileSync(
    path.join(ROOT, "src/app/(public)/layout.tsx"),
    "utf8",
  );
  const fallbackStart = publicLayoutSrc.indexOf("fallback={");
  const frameStart = publicLayoutSrc.indexOf("<PublicStorefrontFrame>");
  assert.ok(fallbackStart > 0 && frameStart > fallbackStart);
  const fallbackBlock = publicLayoutSrc.slice(fallbackStart, frameStart);
  assert.equal(
    fallbackBlock.includes("{children}"),
    false,
    "PublicLayout Suspense fallback must not render {children} (prevents duplicate HomePage render & prerender errors)",
  );
  assert.ok(
    publicLayoutSrc.includes("loadCachedPublishedCmsTours()") &&
      publicLayoutSrc.includes("buildStorefrontFeaturedCatalog("),
    "PublicLayout must load published CMS tours in parallel and apply canViewPrices projection afterward",
  );

  // CMS layout must establish request-time boundary via io() before auth/MFA/branding
  const cmsLayoutSrc = fs.readFileSync(
    path.join(ROOT, "src/app/cmsadmin/dashboard/layout.tsx"),
    "utf8",
  );
  const ioIdx = cmsLayoutSrc.indexOf("await io();");
  const mfaIdx = cmsLayoutSrc.indexOf("await getCachedMfaSatisfied()");
  assert.ok(
    ioIdx !== -1 && mfaIdx !== -1 && ioIdx < mfaIdx,
    "ProtectedCmsLayoutGate must call await io() before auth/MFA/branding reads",
  );

  // loadPublishedPageLayout must log structured error diagnostics and still throw on genuine DB failure
  const pageLoaderSrc = fs.readFileSync(
    path.join(ROOT, "src/lib/cms/pages/load-published-page.ts"),
    "utf8",
  );
  assert.ok(
    pageLoaderSrc.includes('operation: "public_get_published_page_layout"') &&
      pageLoaderSrc.includes('throw new Error("Unable to load published page layout.")'),
    "loadPublishedPageLayout must log structured server error metadata without hiding genuine DB errors",
  );
});

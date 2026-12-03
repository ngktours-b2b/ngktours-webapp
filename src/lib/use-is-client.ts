import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * Returns false during server rendering and hydration, then true on the client.
 * Use it to gate reads from browser-only storage so the server and first client
 * render match, without calling setState inside an effect.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

"use client";

import { useBackendReachable } from "@behindthemusictree/grow-core/transport";

// Bottom edge, above the mobile nav and player: the top bar (BANNER_HEIGHT) and popups stay clear.
// Non-blocking and outside the blurred layer, so it never covers the page or intercepts clicks.
export default function OfflineBanner() {
  const reachable = useBackendReachable();
  if (reachable) return null;
  return (
    <div
      role="status"
      className="pointer-events-none fixed left-0 right-[var(--mobile-player-w,0px)] bottom-[calc(env(safe-area-inset-bottom)+var(--mobile-nav-h)+var(--mobile-player-h,0px))] z-30 flex justify-center px-4 py-2"
    >
      <p className="rounded-md bg-[var(--color-surface)] px-4 py-2 text-body text-[var(--color-text)] shadow ring-1 ring-black/10">
        Can&apos;t reach the server. Some content may be out of date until the connection returns.
      </p>
    </div>
  );
}

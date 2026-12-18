"use client";

import { useEffect, useRef, useState } from "react";

export type GenreTreeWheelHandoffProps = {
  skeleton: React.ReactNode;
  children: React.ReactNode;
  /** Called with `true` once `children` is revealed, and with `false` when the handoff unmounts. */
  onRevealedChange?: (revealed: boolean) => void;
};

/**
 * Keeps `skeleton` fully opaque over `children` for the first two animation frames after
 * `children` mounts, then cross-fades to `children`.
 *
 * `children` is genre-tree-view's `GenreTreeWheelRadialPopCore`, which computes its own pan/zoom
 * "fit to frame" in a passive effect (`hasInitialFitRef`) that runs *after* its first paint.
 * Without this handoff, that first paint — unfit, `translate(0,0) scale(1)` — is briefly visible
 * the instant the skeleton is swapped out, which reads as a flash/jump right as loading finishes. Two nested
 * `requestAnimationFrame` calls reliably span that effect's own render-commit-paint cycle, so
 * `children` has had time to begin layout before it is revealed. Viewport restoration waits for
 * measurable geometry independently of this visual handoff.
 *
 * Remounting this component (e.g. via a `key` change, or the parent unmounting/remounting the
 * branch that renders it) restarts the handoff, which is what's wanted any time `children` itself
 * is about to mount fresh and re-run its own fit-to-frame effect.
 */
export function GenreTreeWheelHandoff({ skeleton, children, onRevealedChange }: GenreTreeWheelHandoffProps) {
  const [revealed, setRevealed] = useState(false);
  const onRevealedChangeRef = useRef(onRevealedChange);
  onRevealedChangeRef.current = onRevealedChange;

  useEffect(() => {
    let innerFrame = 0;
    const outerFrame = requestAnimationFrame(() => {
      innerFrame = requestAnimationFrame(() => {
        setRevealed(true);
        onRevealedChangeRef.current?.(true);
      });
    });
    return () => {
      onRevealedChangeRef.current?.(false);
      cancelAnimationFrame(outerFrame);
      cancelAnimationFrame(innerFrame);
    };
  }, []);

  return (
    <div className="relative w-full h-full">
      <div
        className="absolute inset-0 transition-opacity duration-150 ease-out"
        style={{ opacity: revealed ? 1 : 0, pointerEvents: revealed ? "auto" : "none" }}
        aria-hidden={!revealed}
      >
        {children}
      </div>
      {!revealed && (
        <div className="absolute inset-0" aria-hidden="true">
          {skeleton}
        </div>
      )}
    </div>
  );
}

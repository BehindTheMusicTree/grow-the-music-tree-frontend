"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FloatingToggle, RingLoader } from "@behindthemusictree/ui";
import { RegionGlobeIcon } from "./RegionGlobeIcon";

interface WorldSubtreeToggleProps {
  expanded: boolean;
  onToggle: () => void;
}

/**
 * Either direction re-lays out the wheel, so the busy state has to paint for two frames before the toggle runs.
 * flushSync commits the wheel's D3 redraw before the pending state clears.
 */
export function WorldSubtreeToggle({ expanded, onToggle }: WorldSubtreeToggleProps) {
  const [pending, setPending] = useState<boolean | null>(null);
  const latest = useRef({ expanded, onToggle });
  useLayoutEffect(() => {
    latest.current = { expanded, onToggle };
  });

  useEffect(() => {
    if (pending === null) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        try {
          flushSync(() => {
            if (latest.current.expanded !== pending) latest.current.onToggle();
          });
        } finally {
          setPending(null);
        }
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [pending]);

  const handlePressedChange = (next: boolean) => {
    if (pending !== null) return;
    setPending(next);
  };

  return (
    <>
      <FloatingToggle
        aria-label="World subtree"
        pressed={expanded}
        title={expanded ? "Hide subtree" : "Show subtree"}
        onPressedChange={handlePressedChange}
      >
        {pending === null ? <RegionGlobeIcon className="h-5 w-5" /> : <RingLoader size={20} />}
      </FloatingToggle>
      {pending !== null && (
        <span role="status" className="sr-only">
          Updating World subtree…
        </span>
      )}
    </>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { FloatingToggle, RingLoader } from "@behindthemusictree/ui";
import { RegionGlobeIcon } from "./RegionGlobeIcon";

interface WorldSubtreeToggleProps {
  expanded: boolean;
  onToggle: () => void;
}

/**
 * Opening World re-lays out the whole wheel, so the busy state has to paint before the toggle runs.
 * Closing is immediate: it only removes nodes. The pending state clears once the expanded projection
 * reaches the wheel, which commits after its synchronous D3 draw.
 */
export function WorldSubtreeToggle({ expanded, onToggle }: WorldSubtreeToggleProps) {
  const [opening, setOpening] = useState(false);
  const latest = useRef({ expanded, onToggle });
  latest.current = { expanded, onToggle };

  useEffect(() => {
    if (expanded) setOpening(false);
  }, [expanded]);

  useEffect(() => {
    if (!opening) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        if (!latest.current.expanded) latest.current.onToggle();
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [opening]);

  const handlePressedChange = (next: boolean) => {
    if (opening) return;
    if (next) setOpening(true);
    else onToggle();
  };

  return (
    <>
      <FloatingToggle
        aria-label="World subtree"
        pressed={expanded}
        title={expanded ? "Hide subtree" : "Show subtree"}
        onPressedChange={handlePressedChange}
      >
        {opening ? <RingLoader size={20} /> : <RegionGlobeIcon className="h-5 w-5" />}
      </FloatingToggle>
      {opening && (
        <span role="status" className="sr-only">
          Opening World subtree…
        </span>
      )}
    </>
  );
}

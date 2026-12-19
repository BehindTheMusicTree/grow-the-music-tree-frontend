import { useSyncExternalStore, type ReactNode } from "react";
import { ZoomControls } from "@behindthemusictree/ui";

import { BusyIndicator } from "./BusyIndicator";
import type { ZoomControlsVisibility } from "./types";
import type { UsePanZoomResult } from "./use-pan-zoom";

interface FloatingControlsProps {
  panZoom: Pick<UsePanZoomResult, "zoomIn" | "zoomOut" | "canZoomIn" | "canZoomOut">;
  onFit: () => void;
  zoomControls: ZoomControlsVisibility;
  /** Host content laid out beside the zoom buttons (above them on narrow containers). */
  leading?: ReactNode;
  busy?: boolean;
}

const COARSE_POINTER = "(pointer: coarse)";

// Some environments (jsdom, older embedded webviews) have no matchMedia: they count as a fine pointer.
function subscribeCoarsePointer(onChange: () => void) {
  const media = window.matchMedia?.(COARSE_POINTER);
  if (!media) return () => {};
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function isCoarsePointer() {
  return window.matchMedia?.(COARSE_POINTER).matches ?? false;
}

/** The bottom-right zoom in / zoom out / fit-to-frame buttons, shared by every tree layout. */
export function FloatingControls({ panZoom, onFit, zoomControls, leading, busy }: FloatingControlsProps) {
  // Under "auto", a touch screen keeps only fit: pinch replaces zoom in and zoom out.
  const coarsePointer = useSyncExternalStore(subscribeCoarsePointer, isCoarsePointer, () => false);
  const fitOnly = zoomControls === "auto" && coarsePointer;
  return (
    <div className={fitOnly ? "gtv-wheel-floating-controls gtv-wheel-floating-controls--fit-only" : "gtv-wheel-floating-controls"}>
      {busy && <BusyIndicator />}
      {leading && <div className="gtv-floating-controls-leading">{leading}</div>}
      {zoomControls !== "never" && (
        <ZoomControls
          onZoomIn={panZoom.zoomIn}
          onZoomOut={panZoom.zoomOut}
          onFit={onFit}
          canZoomIn={panZoom.canZoomIn}
          canZoomOut={panZoom.canZoomOut}
          fitOnly={fitOnly}
          className="gtv-zoom-controls"
        />
      )}
    </div>
  );
}

"use client";

import { GenreTreeWheelSkeleton } from "./GenreTreeWheelSkeleton";

// Single source of truth for the loading shape, so a consumer's next/dynamic
// `loading` fallback (rendered before GenreTreeView's own chunk downloads) never
// disagrees with the Pop/Core view GenreTreeView renders once mounted.
export function GenreTreeViewSkeleton() {
  return (
    <div className="gtv-view-skeleton-wheel-wrapper">
      <GenreTreeWheelSkeleton />
    </div>
  );
}

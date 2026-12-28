import { useEffect, useState } from "react";

/** The row this far from the end triggers the next page, so it loads before the user reaches the bottom. */
export const LOAD_AHEAD_ROWS = 5;

/**
 * Calls `loadMore` when either returned ref's element scrolls into view: the row `LOAD_AHEAD_ROWS` from the end, or
 * the end marker, for a view too short to show that row at the bottom. `loadMore` must be stable.
 */
export function useLoadNearEnd(enabled: boolean, loadMore: () => void) {
  // State, not ref objects: a collapsed list unmounts its rows, so the observer must re-attach when they remount.
  const [row, setRow] = useState<HTMLElement | null>(null);
  const [end, setEnd] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!enabled || !end) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMore();
    });
    if (row) observer.observe(row);
    observer.observe(end);
    return () => observer.disconnect();
  }, [enabled, loadMore, row, end]);
  return { nearEndRowRef: setRow, endRef: setEnd };
}

import { Skeleton } from "@behindthemusictree/ui";

/** Full-view placeholder that reserves a view's area and exposes it as busy until its content replaces it. */
export function ViewSkeleton({ label, className }: { label: string; className: string }) {
  return <Skeleton role="region" aria-label={label} aria-busy="true" className={`h-full w-full ${className}`} />;
}

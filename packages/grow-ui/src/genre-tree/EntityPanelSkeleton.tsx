import { Skeleton } from "@behindthemusictree/ui";

/** Placeholder for an entity detail panel while its record loads; `withDiscography` reserves the artist's extra sections. */
export function EntityPanelSkeleton({ withDiscography = false }: { withDiscography?: boolean }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-2.5">
      <Skeleton className="h-3 w-16" />
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-3 w-16" />
      <Skeleton className="h-4 w-24" />
      {withDiscography && (
        <>
          <Skeleton className="h-16 mt-2.5" />
          <Skeleton className="h-16" />
        </>
      )}
    </div>
  );
}

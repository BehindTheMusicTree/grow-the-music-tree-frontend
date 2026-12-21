"use client";

import { forwardRef, type ComponentProps } from "react";
import { DetailPanel, cn } from "@behindthemusictree/ui";
import { useFetchGenreOverview, type CriteriaOverview, type GenreScope, type GenreUuid } from "@behindthemusictree/grow-core/genre-tree";
import type { z } from "zod";
import { CommonsCover } from "./CommonsPhoto";

type Props = ComponentProps<typeof DetailPanel> & {
  genreUuid: GenreUuid | null;
  scope: GenreScope;
  getBackendBaseUrl: () => string;
  criteriaOverviewSchema?: z.ZodType<CriteriaOverview, unknown>;
};

// Keep overview transitions inside the panel so loading a cover never rerenders the tree.
export const GenreOverviewDetailPanel = forwardRef<HTMLDivElement, Props>(function GenreOverviewDetailPanel(
  { genreUuid, scope, getBackendBaseUrl, criteriaOverviewSchema, cover, expanded, headerClassName, ...props }, ref,
) {
  const { data: overview } = useFetchGenreOverview(genreUuid, scope, getBackendBaseUrl, criteriaOverviewSchema);
  // The compact portrait sheet drops its vertical header padding; an expanded panel keeps its search-clear top inset,
  // and the landscape phone sheet keeps the library's padding (its viewport is below md for narrow phones).
  const compactHeaderClassName = cn(!expanded && "max-md:[&:not([data-sheet-viewport]_*)]:py-0", headerClassName);
  return (
    <DetailPanel {...props} ref={ref} expanded={expanded} headerClassName={compactHeaderClassName} cover={genreUuid && overview?.image ? <CommonsCover image={overview.image} alt={overview.name} creditLabel="Image" /> : cover} />
  );
});

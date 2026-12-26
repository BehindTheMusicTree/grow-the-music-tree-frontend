"use client";

import { PanelSection, Skeleton } from "@behindthemusictree/ui";
import { INLINE_ERROR_META, useFetchWrapper, useQueryWithParse } from "@behindthemusictree/grow-core/transport";
import { InlineError } from "@behindthemusictree/grow-ui/feedback";
import { GenreHistorySchema, type GenreHistoryEntry } from "@schemas/api/genre-history";
import { getGrowBackendBaseUrl } from "@lib/site-urls";

function describeEntry({ action, oldValue, newValue }: GenreHistoryEntry): string {
  switch (action) {
    case "renamed":
      return `Renamed ${oldValue ?? "—"} → ${newValue ?? "—"}`;
    case "parent_changed":
      return `Moved from ${oldValue ?? "root"} to ${newValue ?? "root"}`;
    case "side_changed":
      return `Side changed ${oldValue ?? "—"} → ${newValue ?? "—"}`;
    case "created":
      return "Created";
    case "excluded":
      return "Excluded";
    case "genre_changed":
      return "Genre changed";
    case "updated":
      return "Updated";
    case "deleted":
      return "Deleted";
    case "name_conflict_resolved":
      return "Name conflict resolved";
    case "root_accepted":
      return "Accepted as root";
    default:
      return "Modified";
  }
}

export default function GenreHistory({ genreUuid }: { genreUuid: string }) {
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  const { data: entries, isPending, isError, refetch, isFetching } = useQueryWithParse({
    queryKey: ["referenceGenres", "history", genreUuid],
    queryFn: () => fetch(`genres/${genreUuid}/history/`, true),
    schema: GenreHistorySchema,
    context: "GenreHistory",
    meta: INLINE_ERROR_META,
  });

  return (
    <PanelSection title="Modifications">
      <div aria-busy={isPending}>
        {isPending ? (
          <Skeleton className="h-4 w-3/4" />
        ) : isError ? (
          <InlineError message="Could not load modifications." onRetry={() => void refetch()} retrying={isFetching} />
        ) : entries.length === 0 ? (
          <p>—</p>
        ) : (
          <ol>
            {entries.map((entry) => (
              <li key={entry.uuid}>
                {describeEntry(entry)} by {entry.actorPseudo ?? "Pipeline"},{" "}
                <time dateTime={entry.createdOn}>{new Date(entry.createdOn).toLocaleDateString("en-GB")}</time>
              </li>
            ))}
          </ol>
        )}
      </div>
    </PanelSection>
  );
}

"use client";

import { useState } from "react";
import { z } from "zod";
import { keepPreviousData } from "@tanstack/react-query";
import { Button, Pagination, Skeleton } from "@behindthemusictree/ui";
import { INLINE_ERROR_META, PaginatedResponseSchema, usePlaybackQuery } from "@behindthemusictree/grow-core/transport";
import { InlineError } from "@behindthemusictree/grow-ui/feedback";
import GenrePicker from "@components/features/curation/GenrePicker";
import { useAssignSongGenre } from "@hooks/curation/useAssignSongGenre";
import { getGrowBackendBaseUrl } from "@lib/site-urls";

const ToRefineSongSchema = z.object({
  uuid: z.string().uuid(),
  title: z.string(),
  genre: z.object({ name: z.string() }).nullable(),
});

type ToRefineSong = z.infer<typeof ToRefineSongSchema>;

const ToRefinePageSchema = PaginatedResponseSchema(ToRefineSongSchema);

function ToRefineRow({ song }: { song: ToRefineSong }) {
  const [target, setTarget] = useState<{ uuid: string; name: string } | null>(null);
  const { mutate, isPending } = useAssignSongGenre("refined");

  return (
    <li className="flex flex-wrap items-end gap-4 rounded-md border p-4">
      <div className="flex min-w-48 flex-col">
        <span className="font-medium">{song.title}</span>
        <span className="text-body text-gray-600">{song.genre?.name}</span>
      </div>
      <div className="min-w-64 flex-1">
        <GenrePicker
          label={`Sous-genre de ${song.title}`}
          value={target?.name ?? ""}
          defaultText=""
          warnUmbrellas
          onChange={(_itemId, name, uuid) => setTarget(uuid && name ? { uuid, name } : null)}
        />
      </div>
      <Button
        type="button"
        className="rounded border bg-white px-3 py-2 text-body hover:bg-gray-100"
        disabled={!target}
        pending={isPending}
        onClick={() => target && mutate({ songs: [song.uuid], genre: target.uuid })}
      >
        Affiner
      </Button>
    </li>
  );
}

export default function ToRefineList() {
  const [page, setPage] = useState(1);
  const { data, isPending, isError, isPlaceholderData, refetch } = usePlaybackQuery({
    queryKey: ["toRefineSongs", page],
    getBackendBaseUrl: getGrowBackendBaseUrl,
    queryFn: (fetch) => fetch("library/songs/", true, false, undefined, { genreIsUmbrella: true, page }),
    schema: ToRefinePageSchema,
    placeholderData: keepPreviousData,
    context: "ToRefineList",
    meta: INLINE_ERROR_META,
  });

  if (isPending) return <Skeleton className="h-14" aria-busy="true" />;
  if (isError) {
    return (
      <InlineError message="Impossible de charger les chansons." retryLabel="Réessayer" onRetry={() => void refetch()} />
    );
  }
  if (data.results.length === 0) return <p>Rien à affiner</p>;

  return (
    <div className="flex flex-col gap-4">
      <ul
        aria-busy={isPlaceholderData}
        className="flex flex-col gap-3 transition-opacity motion-reduce:transition-none aria-busy:opacity-60"
      >
        {data.results.map((song) => (
          <ToRefineRow key={song.uuid} song={song} />
        ))}
      </ul>
      <Pagination currentPage={page} totalPages={data.totalPages} onPageChange={setPage} />
    </div>
  );
}

"use client";

import { Textarea } from "@behindthemusictree/ui";
import { useEffect, useRef, useState } from "react";
import type { CriteriaOverview } from "@behindthemusictree/grow-core/genre-tree";
import { useGenreCuration } from "@components/features/genre-curation/GenreCurationProvider";
import { useUpdateGenreSummary } from "@hooks/curation/useUpdateGenreSummary";

export default function GenreSummaryEditor({ overview }: { overview: CriteriaOverview }) {
  const { setGenre } = useGenreCuration();
  const [text, setText] = useState(overview.summary ?? "");
  const { mutate, isPending } = useUpdateGenreSummary();
  const focused = useRef(false);

  useEffect(() => setGenre({ uuid: overview.uuid, name: overview.name }), [overview.uuid, overview.name, setGenre]);
  useEffect(() => {
    if (!focused.current) setText(overview.summary ?? "");
  }, [overview.summary]);

  return (
    <>
      <Textarea
        aria-label="Genre summary"
        aria-busy={isPending}
        value={text}
        rows={4}
        onChange={(event) => setText(event.target.value)}
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
          if (text !== (overview.summary ?? ""))
            mutate({ uuid: overview.uuid, summary: text, previous: overview.summary ?? "" });
        }}
      />
      <p role="status" className="min-h-5 text-caption">
        {isPending ? "Saving…" : ""}
      </p>
    </>
  );
}

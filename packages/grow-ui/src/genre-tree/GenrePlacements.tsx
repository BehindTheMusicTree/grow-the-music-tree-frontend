"use client";

import { useState } from "react";

const VISIBLE_PLACEMENTS = 5;

export type GenrePlacement = {
  /** Occurrence id. */
  id: string;
  /** Genres from the root to the selected one. */
  genres: readonly { uuid: string; name: string }[];
};

/** Every root-to-genre path of a genre with several parents, none preferred. */
export function GenrePlacements({
  placements,
  currentId,
  onSelect,
}: {
  placements: readonly GenrePlacement[];
  currentId: string | null;
  /** Omit it where a placement cannot be picked apart from the others (merged layout). */
  onSelect?: (occurrenceId: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? placements : placements.slice(0, VISIBLE_PLACEMENTS);

  return (
    <section aria-label="Placements" className="flex flex-col gap-1 py-2 text-body">
      <h3 className="text-caption text-[var(--color-text-muted)]">{placements.length} placements</h3>
      <ul className="flex flex-col gap-1">
        {shown.map(({ id, genres }) => {
          const trail = genres.map(({ name }) => name).join(" › ");
          return (
            <li key={id} aria-current={id === currentId ? "true" : undefined} className={id === currentId ? "font-semibold" : undefined}>
              {onSelect ? (
                <button type="button" onClick={() => onSelect(id)} className="text-left hover:underline">
                  {trail}
                </button>
              ) : (
                trail
              )}
            </li>
          );
        })}
      </ul>
      {!showAll && placements.length > VISIBLE_PLACEMENTS && (
        <button type="button" onClick={() => setShowAll(true)} className="self-start text-[var(--color-primary)] hover:underline">
          Show all ({placements.length})
        </button>
      )}
    </section>
  );
}

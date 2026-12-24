"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Button, Input } from "@behindthemusictree/ui";
import { useFetchWrapper, useValidatedMutation } from "@behindthemusictree/grow-core/transport";
import { curationGenreHref } from "@components/features/curation/GenreRef";
import type { ConflictingGenre, GenreNameConflictGroup } from "@schemas/api/genre-name-conflicts";
import { getGrowBackendBaseUrl } from "@lib/site-urls";

const ValidateGroupInputSchema = z.object({
  genres: z.array(z.object({ uuid: z.string(), name: z.string() })),
});

function initialName(genre: ConflictingGenre): string {
  if (!genre.hasNameConflict || !genre.wikidataId || !genre.parent?.name.trim()) return genre.name;
  const suffix = ` (${genre.wikidataId})`;
  if (!genre.name.endsWith(suffix)) return genre.name;
  return `${genre.name.slice(0, -suffix.length)} (${genre.parent.name})`;
}

function GenreConflictGroupCard({ group }: { group: GenreNameConflictGroup }) {
  const router = useRouter();
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  const [names, setNames] = useState(() =>
    Object.fromEntries(group.genres.map((genre) => [genre.uuid, initialName(genre)])),
  );
  const { mutate, formErrors, isPending } = useValidatedMutation({
    inputSchema: ValidateGroupInputSchema,
    outputSchema: z.null(),
    meta: { blocking: false },
    mutationFn: (data) =>
      fetch("genres/name-conflicts/validate/", true, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => router.refresh(),
  });

  const validate = () => mutate({ genres: Object.entries(names).map(([uuid, name]) => ({ uuid, name })) });
  const groupErrors = formErrors.filter((error) => !(error.field in names));

  return (
    <section className="flex flex-col gap-3 rounded-md border p-4" aria-label={group.name}>
      <h2 className="text-heading">{group.name}</h2>
      {group.genres.map((genre) => (
        <div key={genre.uuid} className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-4">
            <Input
              type="text"
              className="w-72"
              aria-label={`Name of ${genre.name}`}
              value={names[genre.uuid]}
              onChange={(e) => setNames((current) => ({ ...current, [genre.uuid]: e.target.value }))}
            />
            <span>Parent: {genre.parent?.name ?? "—"}</span>
            {genre.wikidataId?.startsWith("Q") ? (
              <a
                href={`https://www.wikidata.org/wiki/${genre.wikidataId}`}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                {genre.wikidataId}
              </a>
            ) : (
              genre.wikidataId && <span>{genre.wikidataId}</span>
            )}
            {genre.wikidataId && (
              <Link href={curationGenreHref(genre.wikidataId)} className="underline">
                Règles de curation
              </Link>
            )}
            {genre.hasNameConflict && <span className="text-body text-amber-600">flagged</span>}
          </div>
          {formErrors
            .filter((error) => error.field === genre.uuid)
            .map((error, index) => (
              <p key={index} className="text-red-500">
                {error.code === "name_duplicate" ? "Ce nom est déjà utilisé." : error.message}
              </p>
            ))}
        </div>
      ))}
      {groupErrors.map((error, index) => (
        <p key={index} className="text-red-500">
          {error.message}
        </p>
      ))}
      <div>
        <Button onClick={validate} pending={isPending}>
          Validate
        </Button>
      </div>
    </section>
  );
}

export default function GenreReviewList({ groups }: { groups: GenreNameConflictGroup[] }) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <GenreConflictGroupCard key={group.genres.map((genre) => genre.uuid).join()} group={group} />
      ))}
    </div>
  );
}

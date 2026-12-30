"use client";

import { useEffect, useMemo, useState } from "react";

import {
  GenreSelectionNode,
  GenreUuidSchema,
  type GenreUuid,
  getReparentCandidates,
  getReparentSource,
  type GenreClassification,
  toGenreUuid,
  useUpdateGenre,
} from "@behindthemusictree/grow-core/genre-tree";
import type { GenreScope } from "@behindthemusictree/grow-core/genre-tree";
import { Button } from "@behindthemusictree/ui";
import BasePopup from "../popup/BasePopup";
import { PopupButtons } from "../popup/PopupButtons";
import GenreSearch from "./GenreSearch";

export type ParentChange = { genre: GenreUuid; from: GenreUuid | null; to: GenreUuid | null };

type ChangeParentPopupProps = {
  node: GenreSelectionNode;
  classification: GenreClassification;
  scope: GenreScope;
  getBackendBaseUrl: () => string;
  onClose: () => void;
  onParentChanged?: (change: ParentChange) => void;
};

export default function ChangeParentPopup({
  node,
  classification,
  scope,
  getBackendBaseUrl,
  onClose,
  onParentChanged,
}: ChangeParentPopupProps) {
  const { mutate, isPending, formErrors } = useUpdateGenre(scope, getBackendBaseUrl);
  const candidates = useMemo(
    () => getReparentCandidates(classification, GenreUuidSchema.parse(node.uuid)),
    [classification, node.uuid],
  );
  const source = getReparentSource(classification, node.uuid);
  const parent = source.kind === "parent" ? classification.nodesByUuid.get(source.uuid) : undefined;

  const [confirmingRoot, setConfirmingRoot] = useState(false);

  const handleMove = (to: GenreUuid | null) => {
    const genre = GenreUuidSchema.parse(node.uuid);
    const from = source.kind === "parent" ? toGenreUuid(source.uuid) : null;
    mutate(
      { uuid: genre, data: { parent: to } },
      {
        onSuccess: () => {
          onClose();
          onParentChanged?.({ genre, from, to });
        },
      },
    );
  };

  const handleSelect = (newParent: GenreSelectionNode) => handleMove(GenreUuidSchema.parse(newParent.uuid));

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (source.kind === "disabled") {
    return (
      <BasePopup title={`Change parent of ${node.name}`} onClose={onClose} showCancelButton fitContent>
        <p className="text-body text-[var(--color-text-muted)]">{source.reason}</p>
      </BasePopup>
    );
  }

  return (
    <BasePopup title={`Change parent of ${node.name}`} onClose={onClose} showCancelButton fitContent>
      <p className="mb-3 text-body text-[var(--color-text-muted)]">
        Current parent: {parent?.name ?? "none"}. The tree changes after the next graph import.
        {parent && ` To cancel a pending move, pick ${parent.name} again.`}
      </p>
      {parent &&
        (confirmingRoot ? (
          <div className="mb-3 text-sm">
            <p className="mb-2">
              {node.name} and its descendants will no longer be under {parent.name} after the next graph import.
            </p>
            <PopupButtons alignment="left">
              <Button pending={isPending} onClick={() => handleMove(null)}>
                Confirm
              </Button>
              <Button variant="secondary" disabled={isPending} onClick={() => setConfirmingRoot(false)}>
                Back
              </Button>
            </PopupButtons>
          </div>
        ) : (
          <div className="mb-3">
            <Button variant="secondary" onClick={() => setConfirmingRoot(true)}>
              Make root
            </Button>
          </div>
        ))}
      <div aria-busy={isPending} className={isPending ? "pointer-events-none opacity-60" : undefined}>
        <GenreSearch nodes={candidates} onSelect={handleSelect} placeholder="Search a new parent…" />
      </div>
      {formErrors.length > 0 && (
        <p role="alert" className="mt-3 text-body text-[var(--color-red-500)]">
          {formErrors.map(({ message }) => message).join(" ")}
        </p>
      )}
    </BasePopup>
  );
}

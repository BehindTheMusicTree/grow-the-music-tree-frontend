"use client";

import { useState } from "react";
import { useDeleteGenre, type GenreUuid } from "@behindthemusictree/grow-core/genre-tree";
import { ActionBand, ActionButton, PanelBleed, Select } from "@behindthemusictree/ui";
import { ArrowUpToLine, Ban, Trash2, type LucideIcon } from "lucide-react";
import { BasePopup } from "@behindthemusictree/grow-ui/popup";
import { useGenreCuration } from "@components/features/genre-curation/GenreCurationProvider";
import { useExcludeGenre } from "@hooks/curation/useExcludeGenre";
import { useSetGenreRoot } from "@hooks/curation/useSetGenreRoot";
import { BANNER_HEIGHT } from "@lib/constants/layout";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { EXCLUDE_CATEGORIES } from "@schemas/api/curation";

type ExcludeCategory = keyof typeof EXCLUDE_CATEGORIES;

interface Genre {
  uuid: GenreUuid;
  name: string;
}

interface PopupProps {
  genre: Genre;
  onClose: () => void;
}

interface DangerZoneProps {
  genre: Genre;
  parent?: { uuid: string; name: string } | null;
  onRemoved?: () => void;
}

function SetRootPopup({ genre, parent, onClose }: PopupProps & { parent: { name: string } }) {
  const { mutate, isPending } = useSetGenreRoot();

  return (
    <BasePopup
      title={`Set ${genre.name} as root`}
      type="warning"
      topOffset={BANNER_HEIGHT}
      isDismissable
      showOkButton
      showCancelButton
      okButtonText="Set as root"
      okButtonPending={isPending}
      onOk={() => mutate({ uuid: genre.uuid, name: genre.name }, { onSuccess: onClose })}
      onCancel={onClose}
      onClose={onClose}
    >
      <p className="max-w-md">
        {genre.name} and its descendants will no longer be under {parent.name} after the next graph import. It then stays a root on every import.
      </p>
    </BasePopup>
  );
}

function ExcludePopup({ genre, onClose, onRemoved }: PopupProps & Pick<DangerZoneProps, "onRemoved">) {
  const [category, setCategory] = useState<ExcludeCategory>("theme");
  const { mutate, isPending } = useExcludeGenre();

  return (
    <BasePopup
      title={`Exclude ${genre.name}`}
      type="warning"
      topOffset={BANNER_HEIGHT}
      isDismissable
      showOkButton
      showCancelButton
      okButtonText="Exclude"
      okButtonPending={isPending}
      onOk={() => {
        mutate(
          { uuid: genre.uuid, category },
          {
            onSuccess: () => {
              onClose();
              onRemoved?.();
            },
          },
        );
      }}
      onCancel={onClose}
      onClose={onClose}
    >
      <label className="flex flex-col gap-1 text-body font-medium">
        Category
        <Select value={category} onChange={(event) => setCategory(event.target.value as ExcludeCategory)}>
          {(Object.entries(EXCLUDE_CATEGORIES) as [ExcludeCategory, string][]).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </label>
    </BasePopup>
  );
}

function DeletePopup({ genre, onClose, onRemoved }: PopupProps & Pick<DangerZoneProps, "onRemoved">) {
  const { mutate, isPending, formErrors } = useDeleteGenre("reference", getGrowBackendBaseUrl);

  return (
    <BasePopup
      title={`Delete ${genre.name}`}
      type="warning"
      topOffset={BANNER_HEIGHT}
      isDismissable
      showOkButton
      showCancelButton
      okButtonText="Delete"
      okButtonPending={isPending}
      onOk={() =>
        mutate(
          { uuid: genre.uuid },
          {
            onSuccess: () => {
              onClose();
              onRemoved?.();
            },
          },
        )
      }
      onCancel={onClose}
      onClose={onClose}
    >
      <p>This permanently deletes the genre.</p>
      {formErrors.map((error, index) => (
        <p key={index} role="alert" className="text-red-600">
          {error.message}
        </p>
      ))}
    </BasePopup>
  );
}

export default function GenreDangerZone({ genre, parent, onRemoved }: DangerZoneProps) {
  const { openDialog } = useGenreCuration();
  const icon = (Icon: LucideIcon) => <Icon size={18} className="text-red-600" />;

  return (
    <PanelBleed>
      <ActionBand
        section={{
          title: "Danger zone",
          children: (
            <>
              {parent && (
                <ActionButton
                  icon={icon(ArrowUpToLine)}
                  label="Root"
                  aria-label="Set as root…"
                  onClick={() => openDialog((close) => <SetRootPopup genre={genre} parent={parent} onClose={close} />)}
                />
              )}
              <ActionButton
                icon={icon(Ban)}
                label="Exclude"
                aria-label="Exclude…"
                onClick={() =>
                  openDialog((close) => <ExcludePopup genre={genre} onClose={close} onRemoved={onRemoved} />)
                }
              />
              <ActionButton
                icon={icon(Trash2)}
                label="Delete"
                onClick={() =>
                  openDialog((close) => <DeletePopup genre={genre} onClose={close} onRemoved={onRemoved} />)
                }
              />
            </>
          ),
        }}
      />
    </PanelBleed>
  );
}

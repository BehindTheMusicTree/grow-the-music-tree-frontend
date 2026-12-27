"use client";

import { GenreDetailPanel } from "@behindthemusictree/grow-ui/genre-tree";
import { InlineError } from "@behindthemusictree/grow-ui/feedback";
import { ActionBand, ActionButton, Button, DetailPanel, FieldList, PanelBleed } from "@behindthemusictree/ui";
import { ZoomIn } from "lucide-react";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { collapseEdgeTab } from "@utils/collapseEdgeTab";
import type { Region } from "@schemas/api/region-map";
import { useRegionLexiconEntry } from "./useRegionLexiconEntry";
import { useRegionOverview } from "./useRegionOverview";

type Props = {
  region: Region;
  onSelectGenre: (genreUuid: string) => void;
  onZoomTo: (region: Region) => void;
  onClose: () => void;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
};

export default function RegionDetailPanel({
  region,
  onSelectGenre,
  onZoomTo,
  onClose,
  collapsed,
  onCollapsedChange,
  expanded,
  onExpandedChange,
}: Props) {
  const { overviewId, uuid, failed } = useRegionOverview(region);
  const edgeTab = collapseEdgeTab(collapsed, onCollapsedChange);
  const boundaryNote = region.boundaryStatus === "missing" ? <BoundaryNote name={region.name} /> : null;
  const onZoomIn = region.drillable && region.boundaryStatus !== "missing" ? () => onZoomTo(region) : undefined;

  if (overviewId === null && !uuid) {
    return (
      <DetailPanel titleInSearch title={region.name} onClose={onClose} side="left" collapsed={collapsed} expanded={expanded} onExpandedChange={onExpandedChange} edgeTab={edgeTab}>
        {onZoomIn && (
          <PanelBleed>
            <ActionBand>
              <ActionButton icon={<ZoomIn size={18} />} label="Zoom" aria-label={`Zoom to ${region.name}`} onClick={onZoomIn} />
            </ActionBand>
          </PanelBleed>
        )}
        {boundaryNote}
        <FieldList
          items={[
            { label: "Songs", value: region.songCount },
            { label: "Genres", value: region.genreCount },
          ]}
        />
        <ul className="flex flex-col gap-3" aria-label="Region genres">
          {region.genres
            .filter((genre) => genre.relation === "global" || genre.relation === "regional")
            .map((genre) => (
              <RegionGenreChoice key={genre.itemId} itemId={genre.itemId} onSelect={onSelectGenre} />
            ))}
        </ul>
      </DetailPanel>
    );
  }

  if (!uuid) {
    return (
      <DetailPanel titleInSearch title={region.name} onClose={onClose} side="left" collapsed={collapsed} expanded={expanded} onExpandedChange={onExpandedChange} edgeTab={edgeTab}>
        {boundaryNote}
        {failed ? (
          <p role="alert" className="text-red-600">
            {`The music genre covering ${region.name} could not be loaded.`}
          </p>
        ) : (
          <div className="h-24 animate-pulse rounded bg-gray-200" aria-busy />
        )}
      </DetailPanel>
    );
  }

  return (
    <GenreDetailPanel
      titleInSearch
      genreUuid={uuid}
      scope="reference"
      getBackendBaseUrl={getGrowBackendBaseUrl}
      onClose={onClose}
      onSelectGenre={onSelectGenre}
      collapsed={collapsed}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      edgeTab={edgeTab}
      extras={boundaryNote ? { renderGenreDetailExtras: () => boundaryNote } : undefined}
    />
  );
}

function BoundaryNote({ name }: { name: string }) {
  return (
    <p role="status" className="text-[var(--color-text-muted)]">
      Boundary unavailable for {name}. Its music remains available below.
    </p>
  );
}

function RegionGenreChoice({ itemId, onSelect }: { itemId: string; onSelect: (uuid: string) => void }) {
  const genre = useRegionLexiconEntry(itemId);
  if (genre.isError) return <li><InlineError message={`Genre ${itemId} could not be loaded.`} onRetry={genre.retry} /></li>;
  if (genre.data === null) return <li>Genre {itemId} is unavailable.</li>;
  if (!genre.data) return <li aria-busy>Loading genre…</li>;
  const resolved = genre.data;
  return (
    <li>
      <Button type="button" onClick={() => onSelect(resolved.uuid)}>
        {resolved.name}
      </Button>
    </li>
  );
}

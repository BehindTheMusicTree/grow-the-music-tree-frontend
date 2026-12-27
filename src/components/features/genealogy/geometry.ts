import type { Genealogy, GenealogyTradition } from "@schemas/api/genealogy";

export const COLUMN_WIDTH = 44;
export const AXIS_WIDTH = 44;
export const HEADER_ROW_HEIGHT = 22;
export const HEADER_HEIGHT = 2 * HEADER_ROW_HEIGHT;
export const TOP_MARGIN = HEADER_HEIGHT + 12;
export const MIN_COLUMN_LABEL_WIDTH = 64;

export const showsColumnLabels = (k: number) => COLUMN_WIDTH * k >= MIN_COLUMN_LABEL_WIDTH;
/** The column-label row only takes space when zoomed in enough to show its labels. */
export const headerHeight = (k: number) => (showsColumnLabels(k) ? HEADER_HEIGHT : HEADER_ROW_HEIGHT);

export const columnX = (position: number) => AXIS_WIDTH + position * COLUMN_WIDTH + COLUMN_WIDTH / 2;

/** Where each lane or band entity sits on the x axis, by the pipeline's column index. */
export type AnchorIndex = {
  lanePosition: Map<string, number>;
  fragments: Map<string, Genealogy["bands"]>;
};

export function buildAnchorIndex({ columns, bands }: Genealogy): AnchorIndex {
  const lanePosition = new Map<string, number>();
  for (const column of columns) for (const lane of column.lanes) lanePosition.set(lane.entityId, column.position);
  const fragments = new Map<string, Genealogy["bands"]>();
  for (const band of bands) fragments.set(band.entityId, [...(fragments.get(band.entityId) ?? []), band]);
  return { lanePosition, fragments };
}

const covers = (year: number | null) => (band: Genealogy["bands"][number]) =>
  year !== null && (band.startYear === null || band.startYear <= year) && (band.endYear === null || year <= band.endYear);

/** The x position of an anchor entity; a band is split in fragments, so the one alive at `year` wins. */
export function anchorPosition({ lanePosition, fragments }: AnchorIndex, anchorId: string, year: number | null) {
  const lane = lanePosition.get(anchorId);
  if (lane !== undefined) return lane;
  const bandFragments = fragments.get(anchorId);
  if (!bandFragments) return null;
  const fragment = bandFragments.find(covers(year)) ?? bandFragments[0]!;
  return (fragment.startPosition + fragment.endPosition) / 2;
}

/** Where a tradition is drawn, or null when it has no known place or year. */
export function traditionPosition(anchors: AnchorIndex, { anchorId, start, end }: GenealogyTradition) {
  const year = start ?? end;
  if (anchorId === null || year === null) return null;
  const position = anchorPosition(anchors, anchorId, year);
  return position === null ? null : { position, year };
}

/** Lowest zoom a pick moves to: column labels show from MIN_COLUMN_LABEL_WIDTH / COLUMN_WIDTH. */
export const FOCUS_MIN_ZOOM = 1.5;

export type VisibleInset = { left?: number; right?: number; bottom?: number };

/** Zoom that centers a chart point in the area left visible by the headers, the year axis and the panel. */
export function focusZoom(
  point: { x: number; y: number },
  k: number,
  viewport: { width: number; height: number },
  inset: VisibleInset,
) {
  const scale = Math.max(k, FOCUS_MIN_ZOOM);
  const top = headerHeight(scale);
  const left = Math.max(AXIS_WIDTH, inset.left ?? 0);
  const right = viewport.width - (inset.right ?? 0);
  const bottom = Math.max(top, viewport.height - (inset.bottom ?? 0));
  return { k: scale, x: (left + right) / 2 - scale * point.x, y: (top + bottom) / 2 - scale * point.y };
}

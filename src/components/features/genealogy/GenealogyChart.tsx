"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { linkVertical, select, zoom, zoomIdentity, zoomTransform, type ZoomBehavior, type ZoomTransform } from "d3";
import { labelHalo, ZoomControls, type ObscuredInset } from "@behindthemusictree/ui";
import { useHoverTooltip } from "@behindthemusictree/region-map/use-hover-tooltip";
import { useIsAdmin } from "@hooks/useIsAdmin";
import { TRADITION_LINK_KINDS, type Genealogy, type GenealogyLane, type GenealogyTradition } from "@schemas/api/genealogy";
import GenealogyColumnHeader from "./GenealogyColumnHeader";
import { formatSpan, formatYear } from "./format";
import { AXIS_WIDTH, buildAnchorIndex, COLUMN_WIDTH, columnX, focusZoom, headerHeight, TOP_MARGIN, traditionPosition } from "./geometry";
import { genealogyLabelLayout, sitelinksRange } from "./labelLayout";
import { BASE_HEIGHT, createYearScale, YEAR_MAX, YEAR_MIN, yearTicks } from "./yearScale";

const LANE_WIDTH = 8;
const MARKER_RADIUS = 5;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 6;
const ARROW_ID = "genealogy-arrow";
// Hex, not a Tailwind class: the halo color is derived from it.
const LABEL_COLOR = "#334155";

// From this many times the fit scale on, every tradition is eligible for a label.
const LABEL_FOCUS_FIT_MULTIPLE = 3;
const ZOOM_STEP = 1.4;
const ZOOM_DURATION = 200;
const FIT_PADDING = 24;
const AXIS_LABEL_CLEARANCE = 6;
const MIN_TICK_GAP = 14;
// Just enough for the first year label to clear the header line.
const FIT_TOP_PADDING = 8;

type Props = {
  data: Genealogy;
  selectedId: string | null;
  onSelect: (wikidataId: string) => void;
  /** A pick to bring into view; a new `seq` repeats it for the same tradition. */
  focus: { id: string; seq: number } | null;
  /** Space the open panel covers, read when the chart moves. */
  getInset: () => ObscuredInset;
};

export default function GenealogyChart({ data, selectedId, onSelect, focus, getInset }: Props) {
  const isAdmin = useIsAdmin();
  const svgRef = useRef<SVGSVGElement>(null);
  const behaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const fittedRef = useRef(false);
  const [fitted, setFitted] = useState(false);
  const [transform, setTransform] = useState<ZoomTransform>(zoomIdentity);
  const [minZoom, setMinZoom] = useState(MIN_ZOOM);
  const [fitScale, setFitScale] = useState(MIN_ZOOM);
  const [height, setHeight] = useState(0);
  const tooltip = useHoverTooltip();
  const [width, setWidth] = useState(0);
  const headerBottom = headerHeight(transform.k);
  const [stretch, setStretch] = useState(1);
  const yearScale = useMemo(() => createYearScale(stretch), [stretch]);
  const ticks = useMemo(yearTicks, []);
  const anchors = useMemo(() => buildAnchorIndex(data), [data]);
  const lanes = useMemo(
    () =>
      new Map(
        data.columns.flatMap(({ position, lanes: columnLanes }) =>
          columnLanes.map((lane): [string, { position: number; lane: GenealogyLane }] => [lane.entityId, { position, lane }]),
        ),
      ),
    [data.columns],
  );
  const markers = useMemo(
    () =>
      data.traditions.flatMap((tradition) => {
        const placed = traditionPosition(anchors, tradition);
        return placed === null ? [] : [{ tradition, x: columnX(placed.position), y: TOP_MARGIN + yearScale(placed.year) }];
      }),
    [data.traditions, anchors, yearScale],
  );
  const markerById = useMemo(() => new Map(markers.map((marker) => [marker.tradition.wikidataId, marker])), [markers]);
  const traditionById = useMemo(() => new Map(markers.map(({ tradition }) => [tradition.wikidataId, tradition])), [markers]);
  const unplacedCount = data.traditions.length - markers.length;
  const labelMarkers = useMemo(
    () =>
      markers.map(({ tradition, x, y }) => ({
        id: tradition.wikidataId,
        label: tradition.label,
        sitelinks: tradition.sitelinks,
        x,
        y,
        radius: tradition.wikidataId === selectedId ? MARKER_RADIUS + 2 : MARKER_RADIUS,
      })),
    [markers, selectedId],
  );
  const labelRange = useMemo(() => (labelMarkers.length > 0 ? sitelinksRange(labelMarkers) : { min: 0, max: 0 }), [labelMarkers]);
  const labels = useMemo(
    () =>
      genealogyLabelLayout(labelMarkers, {
        transform,
        viewport: { width, height },
        headerBottom,
        selectedId,
        sitelinksRange: labelRange,
        minScale: minZoom,
        focusScale: fitScale * LABEL_FOCUS_FIT_MULTIPLE,
      }),
    [labelMarkers, transform, width, height, headerBottom, selectedId, labelRange, minZoom, fitScale],
  );

  const fit = useCallback(
    (animate: boolean, wholeChart: boolean) => {
      const svg = svgRef.current;
      const behavior = behaviorRef.current;
      if (!svg || !behavior || svg.clientWidth === 0 || svg.clientHeight === 0) return false;
      const lastPosition = Math.max(
        ...data.columns.map(({ position }) => position),
        ...data.bands.map(({ endPosition }) => endPosition),
      );
      const x0 = AXIS_WIDTH;
      const x1 = columnX(lastPosition) + COLUMN_WIDTH / 2;
      const y0 = TOP_MARGIN;
      const availableWidth = svg.clientWidth - AXIS_WIDTH - 2 * FIT_PADDING;
      const widthK = availableWidth / (x1 - x0);
      const top = headerHeight(widthK);
      const availableHeight = svg.clientHeight - top - FIT_TOP_PADDING - FIT_PADDING;
      const heightK = availableHeight / BASE_HEIGHT;
      // By default the chart fills the width and may extend beyond the viewport height; "Fit to frame" shows it whole.
      const k = wholeChart ? Math.min(widthK, heightK) : widthK;
      // Spare height is used by spreading the years, so marks and labels keep their proportions.
      const nextStretch = Math.max(1, availableHeight / (k * BASE_HEIGHT));
      const next = zoomIdentity
        .translate(
          AXIS_WIDTH + FIT_PADDING + (availableWidth - k * (x1 - x0)) / 2 - k * x0,
          top + FIT_TOP_PADDING - k * y0,
        )
        .scale(k);
      const fitK = Math.min(widthK, heightK);
      const floor = Math.min(MIN_ZOOM, fitK);
      setStretch(nextStretch);
      behavior.scaleExtent([floor, MAX_ZOOM]);
      setMinZoom(floor);
      setFitScale(fitK);
      const selection = select(svg);
      if (animate) selection.transition().duration(ZOOM_DURATION).call(behavior.transform, next);
      else selection.call(behavior.transform, next);
      return true;
    },
    [data.columns, data.bands],
  );

  // A layout effect, so that the behavior exists when the first fit below runs.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const behavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([MIN_ZOOM, MAX_ZOOM])
      .on("zoom", (event: { transform: ZoomTransform }) => setTransform(event.transform));
    behaviorRef.current = behavior;
    select(svg).call(behavior);
    return () => {
      select(svg).on(".zoom", null);
      behaviorRef.current = null;
    };
  }, []);

  // Layout effect: the first fit must land before paint, or the chart flashes at its unfitted scale.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const fitOnce = () => {
      setWidth(svg.clientWidth);
      setHeight(svg.clientHeight);
      if (!fittedRef.current && fit(false, false)) {
        fittedRef.current = true;
        setFitted(true);
      }
    };
    fitOnce();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fitOnce);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [fit]);

  const focusedSeqRef = useRef<number | null>(null);
  // Waits for `selectedId`: the panel is only mounted, hence measurable, in the commit that selects the tradition.
  // Waits for the first fit, which would otherwise override a pick made while the chart was loading.
  useEffect(() => {
    const svg = svgRef.current;
    const behavior = behaviorRef.current;
    if (!fitted || !focus || focus.id !== selectedId || focus.seq === focusedSeqRef.current) return;
    if (!svg || !behavior || svg.clientWidth === 0 || svg.clientHeight === 0) return;
    focusedSeqRef.current = focus.seq;
    const marker = markerById.get(focus.id);
    if (!marker) return;
    const next = focusZoom(marker, zoomTransform(svg).k, { width: svg.clientWidth, height: svg.clientHeight }, getInset());
    select(svg).transition().duration(ZOOM_DURATION).call(behavior.transform, zoomIdentity.translate(next.x, next.y).scale(next.k));
  }, [fitted, focus, selectedId, markerById, getInset]);

  const zoomBy = (factor: number) => {
    const svg = svgRef.current;
    const behavior = behaviorRef.current;
    if (svg && behavior) select(svg).transition().duration(ZOOM_DURATION).call(behavior.scaleBy, factor);
  };

  const showTooltip = (event: { clientX: number; clientY: number }, text: string) => {
    const box = svgRef.current?.getBoundingClientRect();
    tooltip.show(event.clientX - (box?.left ?? 0) + 12, event.clientY - (box?.top ?? 0) + 12, text);
  };
  const hideTooltip = tooltip.hide;

  const onMarkerKeyDown = (event: KeyboardEvent, { wikidataId }: GenealogyTradition) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onSelect(wikidataId);
  };

  const traditionHandlers = (tradition: GenealogyTradition) => ({
    onClick: () => onSelect(tradition.wikidataId),
    onMouseMove: (event: { clientX: number; clientY: number }) =>
      showTooltip(event, `${tradition.label} · ${formatSpan(tradition.start, tradition.end)}`),
    onMouseLeave: hideTooltip,
  });

  const visibleTicks = ticks.reduce<{ year: number; y: number }[]>((shown, year) => {
    const y = transform.applyY(TOP_MARGIN + yearScale(year));
    const previous = shown[shown.length - 1];
    if (y < headerBottom + AXIS_LABEL_CLEARANCE || (previous && y - previous.y < MIN_TICK_GAP)) return shown;
    return [...shown, { year, y }];
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-white" data-testid="genealogy-chart">
      <svg
        ref={svgRef}
        className="h-full w-full touch-none select-none"
        role="img"
        aria-label="Genealogy of music traditions"
      >
        <defs>
          <marker id={ARROW_ID} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="fill-slate-500" />
          </marker>
        </defs>

        <g transform={transform.toString()}>
          <g data-layer="fragments">
            {data.bands.map((band) => {
              const top = TOP_MARGIN + yearScale(band.startYear ?? YEAR_MIN);
              const bottom = TOP_MARGIN + yearScale(band.endYear ?? YEAR_MAX);
              return (
                <rect
                  key={`${band.entityId}:${band.fragment}`}
                  data-fragment={`${band.entityId}:${band.fragment}`}
                  x={AXIS_WIDTH + band.startPosition * COLUMN_WIDTH + 2}
                  y={top}
                  width={(band.endPosition - band.startPosition + 1) * COLUMN_WIDTH - 4}
                  height={Math.max(bottom - top, 1)}
                  rx={6}
                  className="fill-sky-100 stroke-sky-300"
                  onMouseMove={(event) => showTooltip(event, `${band.label} · ${formatSpan(band.startYear, band.endYear)}`)}
                  onMouseLeave={hideTooltip}
                />
              );
            })}
          </g>

          <g data-layer="lanes">
            {data.columns.flatMap(({ position, lanes: columnLanes }) =>
              columnLanes.map((lane) => {
                const top = TOP_MARGIN + yearScale(lane.startYear ?? YEAR_MIN);
                const bottom = TOP_MARGIN + yearScale(lane.endYear);
                return (
                  <rect
                    key={lane.entityId}
                    data-lane={lane.entityId}
                    x={columnX(position) - LANE_WIDTH / 2}
                    y={top}
                    width={LANE_WIDTH}
                    height={Math.max(bottom - top, 1)}
                    rx={3}
                    className="fill-slate-600"
                    onMouseMove={(event) => showTooltip(event, `${lane.label} · ${formatSpan(lane.startYear, lane.endYear)}`)}
                    onMouseLeave={hideTooltip}
                  />
                );
              }),
            )}
          </g>

          <g data-layer="successions" fill="none">
            {data.successions.map(({ predecessorId, successorId }) => {
              const from = lanes.get(predecessorId);
              const to = lanes.get(successorId);
              if (!from || !to) return null;
              const path = linkVertical()({
                source: [columnX(from.position), TOP_MARGIN + yearScale(from.lane.endYear)],
                target: [columnX(to.position), TOP_MARGIN + yearScale(to.lane.startYear ?? YEAR_MIN)],
              });
              return (
                <path
                  key={`${predecessorId}>${successorId}`}
                  data-succession={`${predecessorId}>${successorId}`}
                  d={path ?? undefined}
                  className="stroke-slate-500"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </g>

          <g data-layer="tradition-links" fill="none">
            {data.traditionLinks.map(({ sourceId, targetId, kind }) => {
              const source = markerById.get(sourceId);
              const target = markerById.get(targetId);
              if (!source || !target || !(TRADITION_LINK_KINDS as readonly string[]).includes(kind)) return null;
              const isLineage = kind === "lineage";
              return (
                <line
                  key={`${sourceId}>${targetId}:${kind}`}
                  data-link={kind}
                  x1={source.x}
                  y1={source.y}
                  x2={target.x}
                  y2={target.y}
                  className="stroke-slate-500"
                  strokeOpacity={0.6}
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray={isLineage ? undefined : "4 3"}
                  markerEnd={isLineage ? `url(#${ARROW_ID})` : undefined}
                />
              );
            })}
          </g>

          <g data-layer="traditions">
            {markers.map(({ tradition, x, y }) => {
              const selected = tradition.wikidataId === selectedId;
              return (
                <circle
                  key={tradition.wikidataId}
                  data-tradition={tradition.wikidataId}
                  data-in-tree={tradition.inCanonicalTree}
                  cx={x}
                  cy={y}
                  r={selected ? MARKER_RADIUS + 2 : MARKER_RADIUS}
                  strokeWidth={selected ? 2 : 1}
                  className={`cursor-pointer ${tradition.inCanonicalTree ? "fill-emerald-600" : "fill-amber-500"} ${selected ? "stroke-slate-900" : "stroke-white"}`}
                  role="button"
                  tabIndex={0}
                  aria-label={tradition.label}
                  aria-pressed={selected}
                  onKeyDown={(event) => onMarkerKeyDown(event, tradition)}
                  {...traditionHandlers(tradition)}
                />
              );
            })}
          </g>
        </g>

        <g data-layer="tradition-labels">
          {labels.map(({ id, text, x, y, anchor, fontSize, selected }) => {
            const tradition = traditionById.get(id);
            const halo = labelHalo(LABEL_COLOR, fontSize);
            return (
              <text
                key={id}
                data-tradition-label={id}
                x={x}
                y={y}
                textAnchor={anchor}
                dominantBaseline="middle"
                fontSize={fontSize}
                fill={LABEL_COLOR}
                stroke={halo.color}
                strokeWidth={2 * halo.width}
                strokeLinejoin="round"
                paintOrder="stroke"
                aria-hidden="true"
                className={`cursor-pointer ${selected ? "font-semibold" : ""}`}
                {...(tradition ? traditionHandlers(tradition) : {})}
              >
                {text}
              </text>
            );
          })}
        </g>

        <GenealogyColumnHeader columns={data.columns} regions={data.regions} transform={transform} width={width} top={0} />

        <g data-layer="year-axis" pointerEvents="none">
          <rect x={0} y={0} width={AXIS_WIDTH} height="100%" className="fill-white" />
          <line x1={0} x2={AXIS_WIDTH} y1={headerBottom} y2={headerBottom} className="stroke-slate-300" />
          {visibleTicks.map(({ year, y }) => (
            <text
              key={year}
              x={AXIS_WIDTH - 6}
              y={y}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-slate-600 text-[length:11px]"
            >
              {formatYear(year)}
            </text>
          ))}
        </g>
      </svg>

      {isAdmin && unplacedCount > 0 && (
        <p className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded bg-white/90 px-2 py-1 text-caption text-slate-600 shadow">
          {unplacedCount} traditions without a place are not shown
        </p>
      )}
      <ZoomControls
        className="absolute bottom-[calc(0.75rem+var(--mobile-player-overlap,0px))] right-3 z-10"
        orientation="horizontal"
        onZoomIn={() => zoomBy(ZOOM_STEP)}
        onZoomOut={() => zoomBy(1 / ZOOM_STEP)}
        onFit={() => fit(true, true)}
        canZoomIn={transform.k < MAX_ZOOM}
        canZoomOut={transform.k > minZoom}
      />
      {tooltip.text !== null && (
        <div
          ref={tooltip.ref}
          role="tooltip"
          className="pointer-events-none absolute z-10 max-w-xs rounded bg-slate-900 px-2 py-1 text-caption text-white shadow"
        >
          {tooltip.text}
        </div>
      )}
    </div>
  );
}

import { PanelSection } from "@behindthemusictree/ui";
import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { miniNodeContent } from "./GenreNodePanelContent";
import { layoutAncestry, type GenreAncestryEdge, type GenreAncestryNode } from "./ancestry-layout";
import { LANE_STEP, LANE_TURN, LANE_WIDTH, routeAncestryLinks } from "./ancestry-routing";

export interface GenreNodeAncestryGraphProps {
  currentId: string;
  currentIcon?: ReactNode;
  nodes: readonly GenreAncestryNode[];
  edges: readonly GenreAncestryEdge[];
  onSelectNode: (id: string) => void;
}

type Layout = ReturnType<typeof layoutAncestry>;

function AncestryDiagram({ currentId, currentIcon, layout, onSelectNode }: Pick<GenreNodeAncestryGraphProps, "currentId" | "currentIcon" | "onSelectNode"> & { layout: Layout }) {
  const { rows, links, parentsByChild, laneCounts, turnSlots } = layout;
  const canvas = useRef<HTMLDivElement>(null);
  const descriptionId = useId();
  const [paths, setPaths] = useState<string[]>([]);
  const columns = Math.max(...rows.map((row) => row.length));
  const names = new Map(rows.flat().map(({ id, name }) => [id, name]));
  const rowGap = Math.max(32, 2 * (LANE_TURN + turnSlots * LANE_STEP));

  useLayoutEffect(() => {
    const diagram = canvas.current!;
    const elements = Array.from(diagram.querySelectorAll<HTMLLIElement>("li[data-ancestry-id]"));
    const measure = () => {
      const anchors = new Map(elements.map((element) => {
        const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = element;
        return [element.dataset.ancestryId!, { left, right: left + width, x: left + width / 2, top, bottom: top + height }];
      }));
      const { paddingLeft, paddingRight } = getComputedStyle(diagram);
      const lanePadding = { left: Number.parseFloat(paddingLeft), right: Number.parseFloat(paddingRight) };
      const next = routeAncestryLinks(links, anchors, lanePadding, diagram.clientWidth);
      setPaths((previous) => previous.length === next.length && previous.every((path, i) => path === next[i]) ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(diagram);
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [links]);

  return (
    <div className="gtv-ancestry-scroll">
      <div className="gtv-ancestry-canvas" ref={canvas} style={{
        "--gtv-ancestry-columns": columns * 2,
        "--gtv-ancestry-left-lanes": `${laneCounts.left * LANE_WIDTH}px`,
        "--gtv-ancestry-right-lanes": `${laneCounts.right * LANE_WIDTH}px`,
      } as CSSProperties}>
        <svg className="gtv-ancestry-links" aria-hidden="true">
          {paths.map((path, index) => <path className="gtv-ancestry-edge" key={index} d={path} />)}
        </svg>
        <ul className="gtv-ancestry-nodes" role="list" aria-label="Genre ancestry" style={{ rowGap }}>
          {rows.flatMap((row, rowIndex) => row.map(({ id, name, fill }, columnIndex) => {
            const current = id === currentId;
            const parents = parentsByChild.get(id)!;
            const description = parents.length ? `${descriptionId}-${rowIndex}-${columnIndex}` : undefined;
            const content = miniNodeContent({ name }, fill, current ? currentIcon : null);
            return (
              <li key={id} data-ancestry-id={id} style={{ gridRow: rowIndex + 1, gridColumn: `${columns - row.length + columnIndex * 2 + 1} / span 2` }}>
                {current ? (
                  <span className="gtv-ancestry-node" aria-current="true" aria-describedby={description}>{content}</span>
                ) : (
                  <button type="button" className="gtv-ancestry-node" aria-describedby={description} onClick={() => onSelectNode(id)}>{content}</button>
                )}
                {description && <span id={description} hidden>Parents: {parents.map((parentId) => names.get(parentId)).join(", ")}</span>}
              </li>
            );
          }))}
        </ul>
      </div>
    </div>
  );
}

/** A vertical graph of direct parent links. Each genre occurs once, including the current genre. */
export function GenreNodeAncestryGraph({ currentId, currentIcon, nodes, edges, onSelectNode }: GenreNodeAncestryGraphProps) {
  const layout = useMemo(() => layoutAncestry(currentId, nodes, edges), [currentId, nodes, edges]);
  if (layout.links.length === 0) return null;
  return (
    <PanelSection title="Ancestors">
      <AncestryDiagram currentId={currentId} currentIcon={currentIcon} layout={layout} onSelectNode={onSelectNode} />
    </PanelSection>
  );
}

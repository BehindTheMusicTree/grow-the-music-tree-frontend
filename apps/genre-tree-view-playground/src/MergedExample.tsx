import { useMemo, useState } from "react";
import { GenreTreeMergedRadial, type ObscuredInset } from "@behindthemusictree/genre-tree-view";
import type { MergedGraph } from "./merged-graph";

const PANEL_WIDTH = 320;
const PANEL_INSET: ObscuredInset = { right: PANEL_WIDTH };

export function MergedExample({ nodes, links }: MergedGraph) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const names = useMemo(() => new Map(nodes.map(({ id, name }) => [id, name])), [nodes]);
  const scaleMax = useMemo(() => Math.max(...nodes.map(({ itemCount }) => itemCount)), [nodes]);
  return (
    <main style={{ position: "relative", height: "100dvh", background: "#f4f4f5", fontFamily: "Inter, system-ui, sans-serif" }}>
      <GenreTreeMergedRadial
        nodes={nodes}
        links={links}
        itemCountScaleMax={scaleMax}
        selectedNodeId={selectedId}
        onSelectedNodeChange={(node) => setSelectedId(node?.id ?? null)}
        focusNodeId={focusId}
        onFocusChange={setFocusId}
        obscuredInset={selectedId === null ? undefined : PANEL_INSET}
        showZoomControls="always"
      />
      {selectedId !== null && (
        <aside
          aria-label="Selected genre"
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, width: PANEL_WIDTH, padding: 16, boxSizing: "border-box", background: "#fff" }}
        >
          <h2>{names.get(selectedId)}</h2>
          <ul aria-label="Parents">
            {links.filter(({ childId }) => childId === selectedId).map(({ parentId }) => <li key={parentId}>{names.get(parentId)}</li>)}
          </ul>
          <button type="button" onClick={() => setSelectedId(null)}>Close</button>
        </aside>
      )}
    </main>
  );
}

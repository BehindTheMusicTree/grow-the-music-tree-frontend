import { useCallback, useMemo, useState } from "react";
import {
  GenreTreeWheelRadialPopCore,
  type GenreTreeNode,
  type GenreTreePlayState,
  type GenreTreeViewport,
} from "@behindthemusictree/genre-tree-view";
import { version as genreTreeViewVersion } from "@behindthemusictree/genre-tree-view/package.json";
import { MusicNoteIcon, PublicIcon, VisibilityIcon } from "./icons";
import type { PlaygroundFixture } from "./playground-fixture";
import { buildMuseDemoNodes } from "./muse-demo";

type SizeMetric = "songs" | "views";

const SIZE_METRICS: { id: SizeMetric; label: string; tip: string; Icon: typeof MusicNoteIcon }[] = [
  { id: "songs", label: "Size by songs", tip: "Node size by song count", Icon: MusicNoteIcon },
  { id: "views", label: "Size by views", tip: "Node size by song views", Icon: VisibilityIcon },
];

function SizeMetricToggle({ value, onChange }: { value: SizeMetric; onChange: (next: SizeMetric) => void }) {
  return (
    <div
      role="group"
      aria-label="Size nodes by"
      style={{ display: "flex", gap: 2, padding: 3, background: "#fff", border: "1px solid #e4e4e7", borderRadius: 8 }}
    >
      {SIZE_METRICS.map(({ id, label, tip, Icon }) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          aria-pressed={value === id}
          title={tip}
          onClick={() => onChange(id)}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 28,
            height: 28,
            borderRadius: 6,
            border: 0,
            cursor: "pointer",
            background: value === id ? "#18181b" : "transparent",
            color: value === id ? "#fff" : "#18181b",
          }}
        >
          <Icon size={18} />
        </button>
      ))}
    </div>
  );
}

function WorldToggle({ expanded, onChange }: { expanded: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      aria-label="World subtree"
      aria-pressed={expanded}
      title={expanded ? "Fold World" : "Unfold World"}
      onClick={() => onChange(!expanded)}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: 36,
        height: 36,
        border: "1px solid #e4e4e7",
        borderRadius: 8,
        cursor: "pointer",
        background: expanded ? "#18181b" : "#fff",
        color: expanded ? "#fff" : "#18181b",
      }}
    >
      <PublicIcon size={18} />
    </button>
  );
}

/** Fake views: each node's subtree total scaled by a deterministic per-node factor so the size order differs from songs. */
function withDemoViews(nodes: GenreTreeNode[]): GenreTreeNode[] {
  return nodes.map((n) => {
    let hash = 0;
    for (const char of n.id) hash = (hash * 31 + char.charCodeAt(0)) % 9973;
    return { ...n, itemCount: n.itemCount * (1 + (hash % 60)) * 1000 };
  });
}

/** Mutes a deterministic ~half of the nodes (roots included) to preview the greyed-out look. */
function withDemoMuted(nodes: GenreTreeNode[]): GenreTreeNode[] {
  return nodes.map((n) => {
    let hash = 0;
    for (const char of n.id) hash = (hash * 17 + char.charCodeAt(0)) % 9973;
    return hash % 2 === 0 ? { ...n, muted: true } : n;
  });
}

// The pop/core wheel's data comes from main.tsx (playground-fixture.ts). GenreTreeWheelRadialPopCore
// itself throws if the fixture lacks a root literally named "Mainstream Pop" (its pivot node).
let nextId = 1;

/** CRUD callbacks bound to one node list/setter pair. */
function createNodeCallbacks(
  nodes: GenreTreeNode[],
  setNodes: React.Dispatch<React.SetStateAction<GenreTreeNode[]>>,
  appendLog: (message: string) => void,
  setReparentingNodeId: React.Dispatch<React.SetStateAction<string | null>>,
) {
  return {
    onAddChild: (parentId: string) => {
      const id = `new-${nextId++}`;
      setNodes((prev) => [...prev, { id, parentId, name: "New sub-genre", itemCount: 0 }]);
      appendLog(`added child ${id} under ${parentId}`);
    },
    onRenameRequest: (node: GenreTreeNode) => {
      const name = window.prompt("Rename to:", node.name);
      if (name) {
        setNodes((prev) => prev.map((n) => (n.id === node.id ? { ...n, name } : n)));
        appendLog(`renamed ${node.id} -> ${name}`);
      }
    },
    onDeleteRequest: (node: GenreTreeNode) => {
      if (window.confirm(`Delete "${node.name}" and its sub-genres?`)) {
        const idsToRemove = new Set<string>([node.id]);
        let grew = true;
        while (grew) {
          grew = false;
          for (const n of nodes) {
            if (n.parentId && idsToRemove.has(n.parentId) && !idsToRemove.has(n.id)) {
              idsToRemove.add(n.id);
              grew = true;
            }
          }
        }
        setNodes((prev) => prev.filter((n) => !idsToRemove.has(n.id)));
        appendLog(`deleted ${node.id} (+${idsToRemove.size - 1} descendants)`);
      }
    },
    onReparentRequest: (node: GenreTreeNode) => {
      setReparentingNodeId(node.id);
      appendLog(`reparent requested for ${node.id}`);
    },
    onReparent: (nodeId: string, newParentId: string) => {
      setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, parentId: newParentId } : n)));
      setReparentingNodeId(null);
      appendLog(`reparented ${nodeId} -> ${newParentId}`);
    },
    additionalActions: (node: GenreTreeNode) => [
      {
        key: "upload",
        icon: () => "↑",
        label: () => "Upload files",
        placement: "primary" as const,
        onClick: () => {
          const input = document.createElement("input");
          input.type = "file";
          input.multiple = true;
          input.onchange = () => {
            const files = Array.from(input.files ?? []);
            if (files.length === 0) return;
            setNodes((prev) => {
              const parentById = new Map(prev.map((n) => [n.id, n.parentId]));
              const affectedIds = new Set<string>();
              for (let id: string | null | undefined = node.id; id; id = parentById.get(id)) affectedIds.add(id);
              return prev.map((n) => (affectedIds.has(n.id) ? { ...n, itemCount: n.itemCount + files.length } : n));
            });
            appendLog(`uploaded ${files.length} file(s) to ${node.id}`);
          };
          input.click();
        },
      },
    ],
  };
}

export function App({ fixture, initialPopCoreNodes }: { fixture: PlaygroundFixture; initialPopCoreNodes: GenreTreeNode[] }) {
  const [popCoreNodes, setPopCoreNodes] = useState<GenreTreeNode[]>(initialPopCoreNodes);
  // The regional export's World Music root (Wikidata Q205049): folded by default and anchored at the bottom, absent from older fixtures.
  const popCoreWorldRootId = useMemo(
    () => initialPopCoreNodes.find((node) => !node.parentId && node.genreId === "Q205049")?.id,
    [initialPopCoreNodes],
  );
  const [worldCollapsed, setWorldCollapsed] = useState(true);
  const [popCoreSelectedNodeId, setPopCoreSelectedNodeId] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("genre"),
  );
  const [popCoreFocusNodeId, setPopCoreFocusNodeId] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("zoom"),
  );
  const [popCoreDefaultViewport] = useState<GenreTreeViewport | undefined>(() => {
    const [x, y, zoom] = (new URLSearchParams(window.location.search).get("view") ?? "").split(",").map(Number);
    return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(zoom) && zoom > 0 ? { x, y, zoom } : undefined;
  });
  const writePopCoreUrl = useCallback((key: "genre" | "zoom" | "view", value: string | null, method: "push" | "replace") => {
    const url = new URL(window.location.href);
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
    if (url.href === window.location.href) return;
    if (method === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }, []);
  const [playingNodeId, setPlayingNodeId] = useState<string | null>(null);
  const [playState, setPlayState] = useState<GenreTreePlayState>("paused");
  const [reparentingNodeId, setReparentingNodeId] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [sizeMetric, setSizeMetric] = useState<SizeMetric>("songs");
  const [museFilterEnabled, setMuseFilterEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mutedDemo, setMutedDemo] = useState(false);
  const [allowWheelRotation, setAllowWheelRotation] = useState(false);

  const appendLog = (message: string) => setLog((prev) => [message, ...prev].slice(0, 8));

  const filteredPopCoreNodes = useMemo(() => {
    const base = museFilterEnabled
      ? buildMuseDemoNodes(popCoreNodes)
      : popCoreNodes;
    return mutedDemo ? withDemoMuted(base) : base;
  }, [museFilterEnabled, mutedDemo, popCoreNodes]);
  const metricPopCoreNodes = useMemo(
    () => (sizeMetric === "views" ? withDemoViews(filteredPopCoreNodes) : filteredPopCoreNodes),
    [sizeMetric, filteredPopCoreNodes],
  );
  const popCoreItemCountScaleMax = useMemo(
    () => metricPopCoreNodes
      .filter((node) => node.parentId === null)
      .reduce((total, node) => total + node.itemCount, 0),
    [metricPopCoreNodes],
  );

  const popCoreCallbacks = {
    playingNodeId,
    playState,
    reparentingNodeId,
    onPlayPause: (nodeId: string) => {
      if (playingNodeId === nodeId) {
        setPlayState((s) => (s === "playing" ? "paused" : "playing"));
      } else {
        setPlayingNodeId(nodeId);
        setPlayState("playing");
      }
      appendLog(`play/pause ${nodeId}`);
    },
    ...createNodeCallbacks(popCoreNodes, setPopCoreNodes, appendLog, setReparentingNodeId),
  };

  return (
    <div style={{ padding: 24, fontFamily: "system-ui, sans-serif" }} data-pop-core-fixture={fixture} data-source-rows={initialPopCoreNodes.length}>
      <h1>genre-tree-view playground <small>v{genreTreeViewVersion}</small></h1>

      <p>
        {reparentingNodeId
          ? `Reparenting "${popCoreNodes.find((n) => n.id === reparentingNodeId)?.name}" — hover a node and click "Select as new parent".`
          : "Hover a node to reveal an inline light icon row; the kebab holds the rest."}
      </p>
      {reparentingNodeId && (
        <button onClick={() => setReparentingNodeId(null)}>Cancel reparent</button>
      )}

      <label style={{ display: "block", marginBottom: 12 }}>
        <input type="checkbox" checked={busy} onChange={(e) => setBusy(e.target.checked)} /> busy
      </label>

      <label style={{ display: "block", marginBottom: 12 }}>
        <input type="checkbox" checked={mutedDemo} onChange={(e) => setMutedDemo(e.target.checked)} /> muted (demo subset)
      </label>

      <label style={{ display: "block", marginBottom: 12 }}>
        <input
          type="checkbox"
          checked={allowWheelRotation}
          onChange={(e) => setAllowWheelRotation(e.target.checked)}
        />{" "}
        allowWheelRotation
      </label>

      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <input
            type="checkbox"
            checked={museFilterEnabled}
            onChange={(event) => {
              setMuseFilterEnabled(event.target.checked);
              setPopCoreSelectedNodeId(null);
              setPopCoreFocusNodeId(null);
              writePopCoreUrl("genre", null, "replace");
              writePopCoreUrl("zoom", null, "replace");
              writePopCoreUrl("view", null, "replace");
            }}
          />
          Muse filter (demo)
        </label>
        <span style={{ color: "#71717a", fontSize: 13 }}>
          {metricPopCoreNodes.length} nodes · total {popCoreItemCountScaleMax.toLocaleString()} {sizeMetric}
        </span>
      </div>

      <div
        style={{
          width: "100%",
          height: "70dvh",
          border: "1px solid #e4e4e7",
          background: "#f4f4f5",
          marginBottom: 32,
        }}
      >
        <GenreTreeWheelRadialPopCore
          floatingControlsLeading={
            <div style={{ display: "flex", gap: 8 }}>
              <SizeMetricToggle value={sizeMetric} onChange={setSizeMetric} />
              {popCoreWorldRootId && (
                <WorldToggle
                  expanded={!worldCollapsed}
                  onChange={(expanded) => {
                    setWorldCollapsed(!expanded);
                    writePopCoreUrl("view", null, "replace");
                  }}
                />
              )}
            </div>
          }
          busy={busy}
          itemCountScaleMax={popCoreItemCountScaleMax}
          nodes={metricPopCoreNodes}
          {...popCoreCallbacks}
          allowWheelRotation={allowWheelRotation}
          collapsibleRootId={popCoreWorldRootId}
          collapsibleRootCollapsed={worldCollapsed}
          onCollapsibleRootCollapsedChange={setWorldCollapsed}
          bottomRootId={popCoreWorldRootId}
          onRootSelect={(rootId) => appendLog(`wheel-radial-pop-core selected root ${rootId}`)}
          selectedNodeId={popCoreSelectedNodeId}
          onSelectedNodeChange={(node, details) => {
            setPopCoreSelectedNodeId(node?.id ?? null);
            writePopCoreUrl("genre", node?.id ?? null, details?.reason === "collapse" ? "replace" : "push");
          }}
          focusNodeId={popCoreFocusNodeId}
          onFocusChange={(id, reason) => {
            setPopCoreFocusNodeId(id);
            writePopCoreUrl("view", null, "replace");
            writePopCoreUrl("zoom", id, reason === "collapse" ? "replace" : "push");
          }}
          defaultViewport={popCoreDefaultViewport}
          // `?controls=auto` shows the library default, whose touch layout the browser checks cover.
          showZoomControls={new URLSearchParams(window.location.search).get("controls") === "auto" ? "auto" : "always"}
          onViewportChange={({ x, y, zoom }) =>
            writePopCoreUrl("view", `${x.toFixed(1)},${y.toFixed(1)},${zoom.toFixed(2)}`, "replace")
          }
        />
      </div>

      <h2 style={{ marginTop: 32 }}>Action log</h2>
      <ul>
        {log.map((entry, i) => (
          <li key={i}>{entry}</li>
        ))}
      </ul>
    </div>
  );
}

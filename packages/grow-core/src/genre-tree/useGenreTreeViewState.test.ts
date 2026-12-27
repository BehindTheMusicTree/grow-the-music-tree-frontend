import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { useVisibleGenresMock, prefetchMock } = vi.hoisted(() => ({
  useVisibleGenresMock: vi.fn(),
  prefetchMock: vi.fn(),
}));

vi.mock("./useVisibleGenres", () => ({
  useVisibleGenres: (...args: unknown[]) => useVisibleGenresMock(...args),
}));

vi.mock("./useGenre", () => ({
  usePrefetchGenreOverview: () => prefetchMock,
}));

import { useGenreTreeViewState } from "./useGenreTreeViewState";
import type { GenreSelectionEdge, GenreSelectionNode } from "./useGenreSelection";
import type { GenreUuid } from "./schemas/ids";
import { classificationEdges, classificationNodes, classificationUuid, occurrenceOf } from "./classification-fixture";

const POP = "00000000-0000-4000-8000-000000000001";
const ROCK = "00000000-0000-4000-8000-000000000002";
const PENDING_ROOT = "00000000-0000-4000-8000-000000000003";
const PENDING_CHILD = "00000000-0000-4000-8000-000000000004";

const node = (uuid: string, name: string, overrides: Partial<GenreSelectionNode> = {}): GenreSelectionNode => ({
  uuid, name, treeName: "global", displayParentId: null, rootId: null, classificationRootId: uuid, scene: null, isUnacceptedRoot: false,
  tmtId: null, side: null, isUmbrella: false, wikidataId: null, viewsCount: 0, ...overrides,
});

const pop = node(POP, "Mainstream Pop");
const rock = node(ROCK, "Rock", { classificationRootId: POP });
const pending = node(PENDING_ROOT, "Pending", { isUnacceptedRoot: true });
const pendingChild = node(PENDING_CHILD, "Child", { classificationRootId: PENDING_ROOT });

const refetchMock = vi.fn();
const options = { scope: "reference" as const, getBackendBaseUrl: () => "https://b.example.com" };

const mockVisible = (overrides: Partial<ReturnType<typeof visibleState>> = {}) => {
  useVisibleGenresMock.mockReturnValue({ ...visibleState(), ...overrides });
};

function visibleState() {
  return {
    nodes: [pop, rock, pending, pendingChild],
    edges: [
      { parentId: POP, childId: ROCK, type: "classification" },
      { parentId: PENDING_ROOT, childId: PENDING_CHILD, type: "classification" },
    ] as GenreSelectionEdge[],
    revision: "r1",
    countsByGenreId: new Map(),
    focusUuids: undefined,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: refetchMock,
  };
}

describe("useGenreTreeViewState", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mockVisible();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("hides unaccepted roots and their subtrees", () => {
    const { result } = renderHook(() => useGenreTreeViewState(options));
    expect(result.current.nodes.map((n) => n.uuid)).toEqual([POP, ROCK]);
  });

  it("reports the Pop core only when the Mainstream Pop root is visible", () => {
    const { result } = renderHook(() => useGenreTreeViewState(options));
    expect(result.current.canShowPopCore).toBe(true);
    mockVisible({ nodes: [node(ROCK, "Rock")], edges: [] });
    const { result: withoutPop } = renderHook(() => useGenreTreeViewState(options));
    expect(withoutPop.current.canShowPopCore).toBe(false);
  });

  it("passes loading, error and refetch through", () => {
    mockVisible({ isLoading: true, nodes: [], edges: [] });
    const { result, rerender } = renderHook(() => useGenreTreeViewState(options));
    expect(result.current.isLoading).toBe(true);
    expect(result.current.nodes).toEqual([]);
    mockVisible({ isError: true, nodes: [], edges: [] });
    rerender();
    expect(result.current.isError).toBe(true);
    result.current.refetch();
    expect(refetchMock).toHaveBeenCalledTimes(1);
  });

  it("manages an internal selection by genre UUID and reports it", () => {
    const onSelectedGenreUuidChange = vi.fn();
    const { result } = renderHook(() => useGenreTreeViewState({ ...options, onSelectedGenreUuidChange }));
    act(() => result.current.selectNode({ id: ROCK }));
    expect(result.current.selectedGenreUuid).toBe(ROCK);
    expect(result.current.selectedNode?.name).toBe("Rock");
    expect(onSelectedGenreUuidChange).toHaveBeenLastCalledWith(ROCK);
    act(() => result.current.clearSelection());
    expect(result.current.selectedGenreUuid).toBeNull();
  });

  it("ignores node selection for nodes outside the visible tree", () => {
    const onSelectedGenreUuidChange = vi.fn();
    const { result } = renderHook(() => useGenreTreeViewState({ ...options, onSelectedGenreUuidChange }));
    act(() => result.current.selectNode({ id: PENDING_CHILD }));
    expect(onSelectedGenreUuidChange).not.toHaveBeenCalled();
  });

  it("does not change a controlled selection but still reports", () => {
    const onSelectedGenreUuidChange = vi.fn();
    const { result } = renderHook(() => useGenreTreeViewState({ ...options, selectedGenreUuid: POP, onSelectedGenreUuidChange }));
    act(() => result.current.selectGenre(ROCK as GenreUuid));
    expect(result.current.selectedGenreUuid).toBe(POP);
    expect(onSelectedGenreUuidChange).toHaveBeenCalledWith(ROCK);
  });

  it("keeps a selection absent from the tree without a selected node", () => {
    const { result } = renderHook(() => useGenreTreeViewState({ ...options, selectedGenreUuid: "missing" }));
    expect(result.current.selectedGenreUuid).toBe("missing");
    expect(result.current.selectedNode).toBeUndefined();
  });

  it("toggles wheel rotation", () => {
    const { result } = renderHook(() => useGenreTreeViewState(options));
    expect(result.current.allowWheelRotation).toBe(false);
    act(() => result.current.toggleWheelRotation());
    expect(result.current.allowWheelRotation).toBe(true);
  });

  it("prefetches a visible hovered genre once the pointer rests", () => {
    const { result } = renderHook(() => useGenreTreeViewState(options));
    act(() => result.current.onNodeHover({ id: ROCK }));
    act(() => vi.advanceTimersByTime(100));
    expect(prefetchMock).toHaveBeenCalledTimes(1);
    expect(prefetchMock).toHaveBeenCalledWith(ROCK);
  });

  it("does not prefetch a node outside the visible tree", () => {
    const { result } = renderHook(() => useGenreTreeViewState(options));
    act(() => result.current.onNodeHover({ id: PENDING_CHILD }));
    act(() => vi.advanceTimersByTime(100));
    expect(prefetchMock).not.toHaveBeenCalled();
  });

  it("restarts the prefetch timer on each hover", () => {
    const { result } = renderHook(() => useGenreTreeViewState(options));
    act(() => result.current.onNodeHover({ id: POP }));
    act(() => vi.advanceTimersByTime(60));
    act(() => result.current.onNodeHover({ id: ROCK }));
    act(() => vi.advanceTimersByTime(60));
    expect(prefetchMock).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(40));
    expect(prefetchMock).toHaveBeenCalledWith(ROCK);
  });
});

describe("useGenreTreeViewState world subtree", () => {
  const WORLD_QID = "Q205049";
  const WORLD = "00000000-0000-4000-8000-0000000000b0";
  const ANDES = "00000000-0000-4000-8000-0000000000b1";
  const CHILD = "00000000-0000-4000-8000-0000000000b2";
  const world = node(WORLD, "World", { wikidataId: WORLD_QID });
  const andes = node(ANDES, "Andes", { classificationRootId: WORLD });
  const child = node(CHILD, "Child", { classificationRootId: WORLD });
  const worldNodes = [pop, rock, world, andes, child];
  const worldEdges = [
    { parentId: POP, childId: ROCK, type: "classification" },
    { parentId: WORLD, childId: ANDES, type: "classification" },
    { parentId: ANDES, childId: CHILD, type: "classification" },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockVisible({ nodes: worldNodes, edges: worldEdges });
  });

  const worldOptions = { ...options, worldSubtreeRootWikidataId: WORLD_QID };

  it("starts folded and keeps every node, World included", () => {
    const { result } = renderHook(() => useGenreTreeViewState(worldOptions));

    expect(result.current.worldSubtreeExpanded).toBe(false);
    expect(result.current.nodes.map((n) => n.uuid)).toEqual([POP, ROCK, WORLD, ANDES, CHILD]);
  });

  it("starts with the remembered World state at mount, without notifying the host", () => {
    const onWorldSubtreeToggle = vi.fn();
    const { result } = renderHook(() =>
      useGenreTreeViewState({ ...worldOptions, defaultWorldSubtreeExpanded: true, onWorldSubtreeToggle }),
    );

    expect(result.current.worldSubtreeExpanded).toBe(true);
    expect(onWorldSubtreeToggle).not.toHaveBeenCalled();
  });

  it("reports the effective World state on mount and on each change", () => {
    const onWorldSubtreeExpandedChange = vi.fn();
    const { result } = renderHook(() => useGenreTreeViewState({ ...worldOptions, onWorldSubtreeExpandedChange }));
    expect(onWorldSubtreeExpandedChange).toHaveBeenLastCalledWith(false);

    act(() => result.current.setWorldSubtreeExpanded(true));
    expect(result.current.worldSubtreeExpanded).toBe(true);
    expect(onWorldSubtreeExpandedChange).toHaveBeenLastCalledWith(true);
  });

  it("flips the state and notifies the host on each manual toggle", () => {
    const onWorldSubtreeToggle = vi.fn();
    const { result } = renderHook(() => useGenreTreeViewState({ ...worldOptions, onWorldSubtreeToggle }));

    act(() => result.current.toggleWorldSubtree());
    expect(result.current.worldSubtreeExpanded).toBe(true);
    expect(onWorldSubtreeToggle).toHaveBeenLastCalledWith();

    act(() => result.current.toggleWorldSubtree());
    expect(result.current.worldSubtreeExpanded).toBe(false);
    expect(onWorldSubtreeToggle).toHaveBeenCalledTimes(2);
  });

  // Unfolding for a target inside World is GTV's call (`onCollapsibleRootCollapsedChange`), not the hook's.
  it("does not unfold on its own when a World descendant is selected", () => {
    const { result } = renderHook(() => useGenreTreeViewState({ ...worldOptions, selectedGenreUuid: CHILD }));

    expect(result.current.worldSubtreeExpanded).toBe(false);
  });

  it("keeps an unaccepted World root and its subtree out of the tree and the control", () => {
    mockVisible({ nodes: [pop, rock, node(WORLD, "World", { wikidataId: WORLD_QID, isUnacceptedRoot: true }), andes, child], edges: worldEdges });
    const { result } = renderHook(() => useGenreTreeViewState(worldOptions));

    expect(result.current.nodes.map((n) => n.uuid)).toEqual([POP, ROCK]);
    expect(result.current.hasWorldSubtree).toBe(false);
  });

  it("does nothing without a World root", () => {
    const { result } = renderHook(() => useGenreTreeViewState(options));

    expect(result.current.hasWorldSubtree).toBe(false);
    expect(result.current.worldRootId).toBeNull();
  });

  it("exposes the World root's UUID while the subtree is folded or unfolded", () => {
    mockVisible({ nodes: [pop, rock, node(WORLD, "World", { wikidataId: WORLD_QID }), andes, child], edges: worldEdges });
    const { result } = renderHook(() => useGenreTreeViewState(worldOptions));
    expect(result.current.worldRootId).toBe(WORLD);

    act(() => result.current.toggleWorldSubtree());
    expect(result.current.worldRootId).toBe(WORLD);
  });
});

describe("useGenreTreeViewState occurrences", () => {
  const FUSION = classificationUuid("X");

  beforeEach(() => {
    vi.clearAllMocks();
    mockVisible({ nodes: classificationNodes(), edges: classificationEdges() });
  });

  it("selects no occurrence for a uuid of a genre with several", () => {
    const { result } = renderHook(() => useGenreTreeViewState({ ...options, selectedGenreUuid: FUSION }));
    expect(result.current.selectedOccurrenceId).toBeNull();
    expect(result.current.occurrences.idsByGenre.get(FUSION)).toHaveLength(2);
  });

  it("selects the only occurrence of a genre", () => {
    const { result } = renderHook(() => useGenreTreeViewState({ ...options, selectedGenreUuid: classificationUuid("Q") }));
    expect(result.current.selectedOccurrenceId).toBe(occurrenceOf("R", "K", "Q"));
  });

  it("selects the genre then the path of a clicked occurrence", () => {
    const calls: unknown[] = [];
    const { result } = renderHook(() => useGenreTreeViewState({
      ...options,
      onSelectedGenreUuidChange: (uuid) => calls.push(uuid),
      onSelectedPathChange: (path) => calls.push(path),
    }));
    act(() => result.current.selectNode({ id: occurrenceOf("W", "B", "X") }));
    expect(result.current.selectedGenreUuid).toBe(FUSION);
    expect(result.current.selectedOccurrenceId).toBe(occurrenceOf("W", "B", "X"));
    expect(calls).toEqual([FUSION, occurrenceOf("W", "B", "X")]);
  });

  it("ignores a path that does not end at the selected genre", () => {
    const { result } = renderHook(() =>
      useGenreTreeViewState({ ...options, selectedGenreUuid: FUSION, selectedPath: occurrenceOf("R", "K") }),
    );
    expect(result.current.selectedOccurrenceId).toBeNull();
  });
});

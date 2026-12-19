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
import type { GenreSelectionNode } from "./useGenreSelection";
import type { GenreUuid } from "./schemas/ids";

const POP = "00000000-0000-4000-8000-000000000001";
const ROCK = "00000000-0000-4000-8000-000000000002";
const PENDING_ROOT = "00000000-0000-4000-8000-000000000003";
const PENDING_CHILD = "00000000-0000-4000-8000-000000000004";

const node = (uuid: string, name: string, overrides: Partial<GenreSelectionNode> = {}): GenreSelectionNode => ({
  uuid, name, treeName: "global", displayParentId: null, rootId: uuid, scene: null, isUnacceptedRoot: false,
  tmtId: null, side: null, isUmbrella: false, wikidataId: null, viewsCount: 0, ...overrides,
});

const pop = node(POP, "Mainstream Pop");
const rock = node(ROCK, "Rock", { displayParentId: POP, rootId: POP });
const pending = node(PENDING_ROOT, "Pending", { isUnacceptedRoot: true });
const pendingChild = node(PENDING_CHILD, "Child", { displayParentId: PENDING_ROOT, rootId: PENDING_ROOT });

const refetchMock = vi.fn();
const options = { scope: "reference" as const, getBackendBaseUrl: () => "https://b.example.com" };

const mockVisible = (overrides: Partial<ReturnType<typeof visibleState>> = {}) => {
  useVisibleGenresMock.mockReturnValue({ ...visibleState(), ...overrides });
};

function visibleState() {
  return {
    nodes: [pop, rock, pending, pendingChild],
    edges: [{ parentId: POP, childId: ROCK }],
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
    mockVisible({ nodes: [rock] });
    const { result: withoutPop } = renderHook(() => useGenreTreeViewState(options));
    expect(withoutPop.current.canShowPopCore).toBe(false);
  });

  it("passes loading, error and refetch through", () => {
    mockVisible({ isLoading: true, nodes: [] });
    const { result, rerender } = renderHook(() => useGenreTreeViewState(options));
    expect(result.current.isLoading).toBe(true);
    expect(result.current.nodes).toEqual([]);
    mockVisible({ isError: true, nodes: [] });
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
  const andes = node(ANDES, "Andes", { displayParentId: WORLD, rootId: WORLD });
  const child = node(CHILD, "Child", { displayParentId: ANDES, rootId: WORLD });
  const worldNodes = [pop, rock, world, andes, child];

  beforeEach(() => {
    vi.clearAllMocks();
    mockVisible({ nodes: worldNodes, edges: [] });
  });

  const worldOptions = { ...options, worldSubtreeRootWikidataId: WORLD_QID };

  it("draws World collapsed at maximum radius without its descendants", () => {
    const { result } = renderHook(() => useGenreTreeViewState(worldOptions));

    expect(result.current.worldSubtreeExpanded).toBe(false);
    expect(result.current.maxRadiusRootId).toBe(WORLD);
    expect(result.current.displayNodes.map((n) => n.uuid)).toEqual([POP, ROCK, WORLD]);
    expect(result.current.nodes.map((n) => n.uuid)).toEqual([POP, ROCK, WORLD, ANDES, CHILD]);
  });

  it("starts with the remembered World state at mount, without notifying the host", () => {
    const onWorldSubtreeToggle = vi.fn();
    const { result } = renderHook(() =>
      useGenreTreeViewState({ ...worldOptions, defaultWorldSubtreeExpanded: true, onWorldSubtreeToggle }),
    );

    expect(result.current.worldSubtreeExpanded).toBe(true);
    expect(result.current.displayNodes.map((n) => n.uuid)).toContain(ANDES);
    expect(onWorldSubtreeToggle).not.toHaveBeenCalled();

    act(() => result.current.toggleWorldSubtree());
    expect(result.current.displayNodes.map((n) => n.uuid)).not.toContain(ANDES);
  });

  it("reports the effective World state, including an opening by a World descendant target", () => {
    const onWorldSubtreeExpandedChange = vi.fn();
    const { result, rerender } = renderHook(
      (props: { focus: string | null }) =>
        useGenreTreeViewState({ ...worldOptions, focusGenreUuid: props.focus, onWorldSubtreeExpandedChange }),
      { initialProps: { focus: null as string | null } },
    );
    expect(onWorldSubtreeExpandedChange).toHaveBeenLastCalledWith(false);

    rerender({ focus: ANDES });
    expect(result.current.worldSubtreeExpanded).toBe(true);
    expect(onWorldSubtreeExpandedChange).toHaveBeenLastCalledWith(true);
  });

  it("restores the full tree and notifies the host on each manual toggle", () => {
    const onWorldSubtreeToggle = vi.fn();
    const { result } = renderHook(() => useGenreTreeViewState({ ...worldOptions, onWorldSubtreeToggle }));

    act(() => result.current.toggleWorldSubtree());
    expect(result.current.worldSubtreeExpanded).toBe(true);
    expect(result.current.maxRadiusRootId).toBeNull();
    expect(result.current.displayNodes).toHaveLength(5);
    expect(onWorldSubtreeToggle).toHaveBeenLastCalledWith(true, { selection: false, focus: false });

    act(() => result.current.toggleWorldSubtree());
    expect(result.current.worldSubtreeExpanded).toBe(false);
    expect(onWorldSubtreeToggle).toHaveBeenLastCalledWith(false, { selection: false, focus: false });
    expect(onWorldSubtreeToggle).toHaveBeenCalledTimes(2);
  });

  it("opens when a descendant is selected and stays open until collapsed", () => {
    const { result, rerender } = renderHook((props: { selected: string | null }) => useGenreTreeViewState({ ...worldOptions, selectedGenreUuid: props.selected }), {
      initialProps: { selected: null as string | null },
    });
    expect(result.current.worldSubtreeExpanded).toBe(false);

    rerender({ selected: CHILD });
    expect(result.current.worldSubtreeExpanded).toBe(true);

    rerender({ selected: null });
    expect(result.current.worldSubtreeExpanded).toBe(true);
  });

  it("reports the selected descendant it hides on collapse", () => {
    const onWorldSubtreeToggle = vi.fn();
    const { result } = renderHook(() => useGenreTreeViewState({ ...worldOptions, selectedGenreUuid: CHILD, onWorldSubtreeToggle }));

    act(() => result.current.toggleWorldSubtree());
    expect(result.current.worldSubtreeExpanded).toBe(false);
    expect(onWorldSubtreeToggle).toHaveBeenLastCalledWith(false, { selection: true, focus: false });
  });

  it("does not open when only World is selected", () => {
    const { result } = renderHook(() => useGenreTreeViewState({ ...worldOptions, selectedGenreUuid: WORLD }));

    expect(result.current.worldSubtreeExpanded).toBe(false);
    expect(result.current.maxRadiusRootId).toBe(WORLD);
  });

  it("opens when zoomed into World or below, including a zoom link present at mount", () => {
    const { result, rerender } = renderHook((props: { focus: string | null }) => useGenreTreeViewState({ ...worldOptions, focusGenreUuid: props.focus }), {
      initialProps: { focus: ANDES as string | null },
    });
    expect(result.current.worldSubtreeExpanded).toBe(true);

    rerender({ focus: null });
    rerender({ focus: WORLD });
    expect(result.current.worldSubtreeExpanded).toBe(true);
  });

  it("reports a zoom left on World or below on collapse and does not reopen on the stale zoom", () => {
    const onWorldSubtreeToggle = vi.fn();
    const { result, rerender } = renderHook((props: { focus: string | null }) => useGenreTreeViewState({ ...worldOptions, focusGenreUuid: props.focus, onWorldSubtreeToggle }), {
      initialProps: { focus: CHILD as string | null },
    });

    act(() => result.current.toggleWorldSubtree());
    expect(onWorldSubtreeToggle).toHaveBeenLastCalledWith(false, { selection: false, focus: true });

    rerender({ focus: CHILD });
    expect(result.current.worldSubtreeExpanded).toBe(false);
  });

  it("reports no focus change when the zoom is outside World", () => {
    const onWorldSubtreeToggle = vi.fn();
    const { result } = renderHook(() => useGenreTreeViewState({ ...worldOptions, focusGenreUuid: POP, onWorldSubtreeToggle }));

    act(() => result.current.toggleWorldSubtree());
    expect(onWorldSubtreeToggle).toHaveBeenLastCalledWith(true, { selection: false, focus: false });
  });

  it("keeps an unaccepted World root and its subtree out of the tree and the control", () => {
    mockVisible({ nodes: [pop, rock, node(WORLD, "World", { wikidataId: WORLD_QID, isUnacceptedRoot: true }), andes, child] });
    const { result } = renderHook(() => useGenreTreeViewState(worldOptions));

    expect(result.current.nodes.map((n) => n.uuid)).toEqual([POP, ROCK]);
    expect(result.current.hasWorldSubtree).toBe(false);
  });

  it("does nothing without a World root", () => {
    const { result } = renderHook(() => useGenreTreeViewState(options));

    expect(result.current.maxRadiusRootId).toBeNull();
    expect(result.current.hasWorldSubtree).toBe(false);
    expect(result.current.worldRootId).toBeNull();
    expect(result.current.displayNodes).toEqual(result.current.nodes);
  });

  it("exposes the World root's UUID while the subtree is collapsed or expanded", () => {
    mockVisible({ nodes: [pop, rock, node(WORLD, "World", { wikidataId: WORLD_QID }), andes, child] });
    const { result } = renderHook(() => useGenreTreeViewState(worldOptions));
    expect(result.current.worldRootId).toBe(WORLD);

    act(() => result.current.toggleWorldSubtree());
    expect(result.current.worldRootId).toBe(WORLD);
  });
});

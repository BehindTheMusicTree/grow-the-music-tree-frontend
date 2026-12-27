import { describe, expect, it } from "vitest";
import { grayscaleHex, linkStrokeOpacity } from "../constants";
import {
  getGenreTreeColorByTmtId,
  getTextColorOnFill,
  getGenreNodeColor,
  calculateNodeDimensions,
  calculateNodeDotRadius,
  calculateSelectedNodeBorderWidth,
  SELECTED_BORDER_TO_RADIUS_RATIO,
  calculateLabelFontSizeAtZoom,
  calculateNodeFontSize,
  isLabelRankedForZoom,
  calculateLabelRank,
  getSceneWashFill,
  getSectorWashFill,
  MUTED_SECTOR_FILL,
  ROOT_SECTOR_FILL_OPACITY,
  calculateRootLabelFontSize,
  ROOT_LABEL_MIN_SCREEN_PX,
  LABEL_SCREEN_MAX_PX,
  LABEL_SCREEN_MIN_PX,
  ZOOM_FOCUS_SCALE,
  ZOOM_MAX_SCALE,
  ZOOM_MIN_SCALE,
  NODE_DOT_MIN_RADIUS,
  NODE_DOT_MAX_RADIUS,
  calculateLinkWidth,
  LINK_TO_NODE_HEIGHT_RATIO,
  calculateNodeBorderWidth,
  NODE_MIN_BORDER_WIDTH,
  NODE_MAX_BORDER_WIDTH,
  SELECTED_BORDER_WIDTH_RATIO,
  getItemCountRange,
  ROOT_GENRE_COLORS_BY_TMT_ID,
  FALLBACK_ROOT_COLOR,
  MIN_NODE_WIDTH,
  MAX_NODE_WIDTH,
  MIN_NODE_HEIGHT,
  MAX_NODE_HEIGHT,
  getGenreNodeStyle,
  CENTER_NODE_NAME,
  tintSurface,
  shadeSurface,
  POP_SECTOR_TINT_RATIO,
  TEXT_COLOR,
  ACCENT_TEXT_COLOR,
} from "../constants";
import { buildTreeIndex } from "../tree-index";

// Size of a node whose range can't rank it: the middle of [MIN, MAX], rounded like calculateNodeDimensions.
const MID_NODE_WIDTH = Math.round(MIN_NODE_WIDTH + 0.5 * (MAX_NODE_WIDTH - MIN_NODE_WIDTH));
const MID_NODE_HEIGHT = Math.round(MIN_NODE_HEIGHT + 0.5 * (MAX_NODE_HEIGHT - MIN_NODE_HEIGHT));

describe("getGenreTreeColorByTmtId", () => {
  it("returns the fixed color mapped to a root's tmtId", () => {
    expect(getGenreTreeColorByTmtId("tmtg_gma585mc9s")).toBe("#8A2BE2");
    expect(getGenreTreeColorByTmtId("tmtg_zs7ty43dt0")).toBe("#DC2626");
  });

  it("falls back for a missing or unmapped tmtId", () => {
    expect(getGenreTreeColorByTmtId("tmtg_unknown")).toBe(FALLBACK_ROOT_COLOR);
    expect(getGenreTreeColorByTmtId(null)).toBe(FALLBACK_ROOT_COLOR);
    expect(getGenreTreeColorByTmtId(undefined)).toBe(FALLBACK_ROOT_COLOR);
  });

  it("gives every mapped root a distinct color", () => {
    const colors = Object.values(ROOT_GENRE_COLORS_BY_TMT_ID);
    expect(new Set(colors).size).toBe(colors.length);
  });
});

describe("getTextColorOnFill", () => {
  it("is dark on white, whatever the hex case", () => {
    expect(getTextColorOnFill("#FFFFFF")).toBe(TEXT_COLOR);
    expect(getTextColorOnFill("#ffffff")).toBe(TEXT_COLOR);
  });

  it("is the accent text on any other fill", () => {
    expect(getTextColorOnFill(FALLBACK_ROOT_COLOR)).toBe(ACCENT_TEXT_COLOR);
  });
});

describe("getItemCountRange", () => {
  it("returns the min and max itemCount across the nodes", () => {
    const nodes = [{ itemCount: 5 }, { itemCount: 1 }, { itemCount: 10 }];
    expect(getItemCountRange(nodes)).toEqual({ min: 1, max: 10 });
  });

  it("falls back to a zero/zero range for an empty node list", () => {
    expect(getItemCountRange([])).toEqual({ min: 0, max: 0 });
  });

  it("draws non-muted dots against their own count while the layout cap stays the whole tree's", () => {
    const focus = Array.from({ length: 10 }, () => ({ itemCount: 100 }));
    const rest = Array.from({ length: 2000 }, () => ({ itemCount: 0 }));
    const unmuted = getItemCountRange([...focus, ...rest], { itemCountScaleMax: 1000 });
    const muted = getItemCountRange([...focus, ...rest.map((node) => ({ ...node, muted: true }))], {
      itemCountScaleMax: 1000,
    });
    expect(unmuted.maxDrawnDotRadius).toBeUndefined();
    expect(muted.maxDotRadius).toBe(unmuted.maxDotRadius);
    expect(muted.maxDrawnDotRadius).toBe(NODE_DOT_MAX_RADIUS);
    expect(calculateNodeDotRadius(100, muted)).toBeGreaterThan(3 * calculateNodeDotRadius(100, unmuted));
  });
});

describe("calculateLinkWidth", () => {
  it("is the target node's height × LINK_TO_NODE_HEIGHT_RATIO at the range's min, max, and for a degenerate range", () => {
    const range = { min: 10, max: 10000 };
    expect(calculateLinkWidth(10, range)).toBeCloseTo(MIN_NODE_HEIGHT * LINK_TO_NODE_HEIGHT_RATIO, 5);
    expect(calculateLinkWidth(10000, range)).toBeCloseTo(MAX_NODE_HEIGHT * LINK_TO_NODE_HEIGHT_RATIO, 5);
    expect(calculateLinkWidth(5, { min: 5, max: 5 })).toBeCloseTo(MID_NODE_HEIGHT * LINK_TO_NODE_HEIGHT_RATIO, 5);
  });
});

describe("calculateNodeBorderWidth", () => {
  it("spans min to max border width over the range, scaled up when selected", () => {
    const range = { min: 10, max: 10000 };
    expect(calculateNodeBorderWidth(10, range)).toBe(NODE_MIN_BORDER_WIDTH);
    expect(calculateNodeBorderWidth(10000, range)).toBe(NODE_MAX_BORDER_WIDTH);
    expect(calculateNodeBorderWidth(500, range)).toBeGreaterThan(NODE_MIN_BORDER_WIDTH);
    expect(calculateNodeBorderWidth(500, range)).toBeLessThan(NODE_MAX_BORDER_WIDTH);
    expect(calculateNodeBorderWidth(10, range, true)).toBe(NODE_MIN_BORDER_WIDTH * SELECTED_BORDER_WIDTH_RATIO);
  });
});

describe("calculateSelectedNodeBorderWidth", () => {
  it("is proportional to the radius", () => {
    expect(calculateSelectedNodeBorderWidth(50)).toBe(50 * SELECTED_BORDER_TO_RADIUS_RATIO);
    expect(calculateSelectedNodeBorderWidth(10)).toBe(2 * SELECTED_BORDER_TO_RADIUS_RATIO * 5);
  });
});

describe("calculateNodeDimensions", () => {
  it("renders the lowest itemCount in range at the minimum size", () => {
    const range = { min: 0, max: 50 };
    const dims = calculateNodeDimensions(0, range);
    expect(dims.WIDTH).toBe(MIN_NODE_WIDTH);
    expect(dims.HEIGHT).toBe(MIN_NODE_HEIGHT);
  });

  it("renders the highest itemCount in range at the maximum size", () => {
    const range = { min: 0, max: 50 };
    const dims = calculateNodeDimensions(50, range);
    expect(dims.WIDTH).toBe(MAX_NODE_WIDTH);
    expect(dims.HEIGHT).toBe(MAX_NODE_HEIGHT);
  });

  it("grows width and height with item count between the range's min and max", () => {
    const range = { min: 0, max: 50 };
    const small = calculateNodeDimensions(1, range);
    const large = calculateNodeDimensions(40, range);
    expect(large.WIDTH).toBeGreaterThan(small.WIDTH);
    expect(large.HEIGHT).toBeGreaterThan(small.HEIGHT);
  });

  it("renders every node at the middle size when every node in range shares the same itemCount", () => {
    const range = { min: 7, max: 7 };
    const dims = calculateNodeDimensions(7, range);
    expect(dims.WIDTH).toBe(MID_NODE_WIDTH);
    expect(dims.HEIGHT).toBe(MID_NODE_HEIGHT);
  });

  it("renders an all-zero range at the middle size instead of the minimum", () => {
    const dims = calculateNodeDimensions(0, { min: 0, max: 0 });
    expect(dims.WIDTH).toBe(MID_NODE_WIDTH);
    expect(dims.HEIGHT).toBe(MID_NODE_HEIGHT);
  });

  it("scales logarithmically — equal ratios above the minimum grow size by roughly equal amounts", () => {
    // Under linear scaling a value just 10x above a realistic track-count minimum would render
    // barely above MIN_NODE_WIDTH in a [50, 10000] range. Log scaling keeps it well clear of MIN.
    const range = { min: 50, max: 10000 };
    const dims = calculateNodeDimensions(500, range);
    expect(dims.WIDTH).toBeGreaterThan(MIN_NODE_WIDTH + (MAX_NODE_WIDTH - MIN_NODE_WIDTH) * 0.3);
  });
});

describe("calculateNodeDotRadius", () => {
  const range = { min: 0, max: 400 };

  it("grows the dot in step with the label font size", () => {
    const counts = [0, 3, 20, 100, 400];
    const radii = counts.map((count) => calculateNodeDotRadius(count, range));
    const fonts = counts.map((count) => calculateNodeFontSize(count, range));
    expect(radii[4]).toBe(NODE_DOT_MAX_RADIUS);
    for (let i = 1; i < counts.length; i++) {
      expect(radii[i]).toBeGreaterThan(radii[i - 1]);
      expect(fonts[i]).toBeGreaterThanOrEqual(fonts[i - 1]);
    }
  });

  it("floors near-empty genres at the minimum radius", () => {
    expect(calculateNodeDotRadius(0, range)).toBe(NODE_DOT_MIN_RADIUS);
  });

  it("renders an all-zero range at the middle radius instead of the minimum", () => {
    const midRadius = Math.sqrt((NODE_DOT_MIN_RADIUS ** 2 + NODE_DOT_MAX_RADIUS ** 2) / 2);
    expect(calculateNodeDotRadius(0, { min: 0, max: 0 })).toBeCloseTo(midRadius, 6);
  });

  it("renders a zero itemCountScaleMax range at the middle radius capped by maxDotRadius", () => {
    const nodes = [{ itemCount: 0 }, { itemCount: 0 }];
    const scaled = getItemCountRange(nodes, { itemCountScaleMax: 0 });
    const midRadius = Math.sqrt((NODE_DOT_MIN_RADIUS ** 2 + scaled.maxDotRadius! ** 2) / 2);
    expect(calculateNodeDotRadius(0, scaled)).toBeCloseTo(midRadius, 6);
  });
});

describe("calculateLabelFontSizeAtZoom", () => {
  it("keeps labels at their fixed on-screen size whatever the zoom", () => {
    const range = { min: 1, max: 100 };
    for (const zoom of [0.05, 0.2, 3]) {
      expect(calculateLabelFontSizeAtZoom(1, range, zoom) * zoom).toBeCloseTo(LABEL_SCREEN_MIN_PX);
      expect(calculateLabelFontSizeAtZoom(100, range, zoom) * zoom).toBeCloseTo(LABEL_SCREEN_MAX_PX);
    }
  });
});

describe("isLabelRankedForZoom", () => {
  const range = { min: 1, max: 1000 };

  it("names the first level from the focus zoom, deeper levels only further in", () => {
    expect(isLabelRankedForZoom(0, ZOOM_FOCUS_SCALE)).toBe(true);
    expect(isLabelRankedForZoom(-0.5, 3)).toBe(true);
  });

  it("names only the main genres fully zoomed out", () => {
    expect(isLabelRankedForZoom(calculateLabelRank(5, range, 1), ZOOM_MIN_SCALE)).toBe(false);
    expect(isLabelRankedForZoom(calculateLabelRank(1000, range, 1), ZOOM_MIN_SCALE / 2)).toBe(true);
  });

  it("leaves no depth unnamed at the maximum zoom", () => {
    for (let depth = 1; depth <= 13; depth++) {
      expect(isLabelRankedForZoom(calculateLabelRank(1, range, depth), ZOOM_MAX_SCALE)).toBe(true);
    }
  });

  it("ranks a deeper genre below a same-size shallower one", () => {
    expect(calculateLabelRank(1, range, 3)).toBeLessThan(calculateLabelRank(1, range, 1));
    expect(isLabelRankedForZoom(calculateLabelRank(1, range, 3), ZOOM_FOCUS_SCALE)).toBe(false);
    expect(isLabelRankedForZoom(calculateLabelRank(1, range, 3), 3)).toBe(true);
  });
});

describe("calculateRootLabelFontSize", () => {
  it("floors a root label at ROOT_LABEL_MIN_SCREEN_PX on screen", () => {
    expect(calculateRootLabelFontSize(14, ZOOM_MIN_SCALE) * ZOOM_MIN_SCALE).toBeCloseTo(ROOT_LABEL_MIN_SCREEN_PX);
    expect(calculateRootLabelFontSize(14, 3)).toBe(14);
  });
});

describe("getGenreNodeColor", () => {
  const node = (id: string, parentId: string | null, tmtId: string | null = null) => ({
    id,
    parentId,
    tmtId,
    name: id,
  });
  const nodes = [node("root", null, "tmtg_76mdb52ay6"), node("a", "root"), node("b", "root"), node("c", "root"), node("a1", "a")];
  const childrenByParentId = new Map<string, ReturnType<typeof node>[]>();
  nodes.forEach((n) => {
    if (n.parentId) childrenByParentId.set(n.parentId, [...(childrenByParentId.get(n.parentId) ?? []), n]);
  });
  const index = {
    byId: new Map(nodes.map((n) => [n.id, n])),
    childrenByParentId,
  } as unknown as Parameters<typeof getGenreNodeColor>[0];

  it("keeps a top-level root's fixed color", () => {
    expect(getGenreNodeColor(index, "root")).toBe(getGenreTreeColorByTmtId("tmtg_76mdb52ay6"));
  });

  it("gives siblings distinct variations of the parent color, and their children variations of those", () => {
    const [a, b, c] = ["a", "b", "c"].map((id) => getGenreNodeColor(index, id));
    expect(new Set([a, b, c, getGenreTreeColorByTmtId("tmtg_76mdb52ay6")]).size).toBe(4);
    expect(getGenreNodeColor(index, "a1")).not.toBe(a);
  });

  it("falls back for an unknown node", () => {
    expect(getGenreNodeColor(index, "missing")).toBe(FALLBACK_ROOT_COLOR);
  });

  it("does not reuse colors across tree indexes holding the same ids", () => {
    const tree = (ids: string[]) =>
      buildTreeIndex([
        { id: "root", parentId: null, name: "Root", itemCount: 1, tmtId: "tmtg_76mdb52ay6" },
        ...ids.map((id) => ({ id, parentId: "root", name: id, itemCount: 1 })),
      ]);
    const before = tree(["a", "b"]);
    const after = tree(["b", "a"]);

    expect(getGenreNodeColor(before, "a")).not.toBe(getGenreNodeColor(before, "b"));
    expect(getGenreNodeColor(after, "b")).toBe(getGenreNodeColor(before, "a"));
    expect(getGenreNodeColor(after, "a")).toBe(getGenreNodeColor(before, "b"));
  });
});

describe("getGenreNodeStyle", () => {
  const index = buildTreeIndex([
    { id: "rock", parentId: null, name: "Rock", itemCount: 1, tmtId: "tmtg_zs7ty43dt0" },
    { id: "hard-rock", parentId: "rock", name: "Hard Rock", itemCount: 1 },
    { id: "pop-rock", parentId: "rock", name: "Pop Rock", itemCount: 1, side: "pop" },
    { id: "power-pop", parentId: "pop-rock", name: "Power Pop", itemCount: 1 },
    { id: "pop", parentId: null, name: CENTER_NODE_NAME, itemCount: 1 },
    { id: "dance-pop", parentId: "pop", name: "Dance Pop", itemCount: 1 },
  ]);
  const mainstreamStyle = { fill: tintSurface("#ffffff", POP_SECTOR_TINT_RATIO), textColor: TEXT_COLOR };

  it("paints a top-level root and its core descendants their own solid genre color", () => {
    expect(getGenreNodeStyle(index, "rock")).toEqual({ fill: getGenreTreeColorByTmtId("tmtg_zs7ty43dt0"), textColor: ACCENT_TEXT_COLOR });
    expect(getGenreNodeStyle(index, "hard-rock")).toEqual({
      fill: getGenreNodeColor(index, "hard-rock"),
      textColor: ACCENT_TEXT_COLOR,
    });
  });

  it("tints a pop branch and everything below it", () => {
    for (const id of ["pop-rock", "power-pop"]) {
      expect(getGenreNodeStyle(index, id)).toEqual({
        fill: tintSurface(getGenreNodeColor(index, id), POP_SECTOR_TINT_RATIO),
        textColor: ACCENT_TEXT_COLOR,
      });
    }
  });

  it("paints the Mainstream Pop lineage a white tint with dark text", () => {
    expect(getGenreNodeStyle(index, "pop")).toEqual(mainstreamStyle);
    expect(getGenreNodeStyle(index, "dance-pop")).toEqual(mainstreamStyle);
  });
});

describe("shadeSurface", () => {
  it("mixes a color toward black by the given ratio", () => {
    expect(shadeSurface("#ffffff", 0.5)).toBe("#808080");
    expect(shadeSurface("#102030", 1)).toBe("#102030");
    expect(shadeSurface("#ff8000", 0)).toBe("#000000");
  });
});

describe("density-aware item count sizing", () => {
  it("uses the supplied total as a shared domain for filtered counts", () => {
    const range = getItemCountRange([{ itemCount: 10 }, { itemCount: 50 }], { itemCountScaleMax: 100 });
    expect(range.min).toBe(0);
    expect(range.max).toBe(100);
    expect(calculateNodeDotRadius(50, range)).toBeLessThan(calculateNodeDotRadius(100, range));
  });

  it("reduces maximum sizes for denser trees while keeping a usable floor", () => {
    const nodes = [{ itemCount: 0 }, { itemCount: 100 }];
    const sparse = getItemCountRange(nodes, { nodeCountForSizing: 10 });
    const dense = getItemCountRange(nodes, { nodeCountForSizing: 10000 });
    expect(calculateNodeDotRadius(100, sparse)).toBeGreaterThan(calculateNodeDotRadius(100, dense));
    expect(calculateNodeDotRadius(100, dense)).toBeGreaterThan(NODE_DOT_MIN_RADIUS);
    expect(calculateNodeDimensions(100, dense).WIDTH).toBeLessThan(calculateNodeDimensions(100, sparse).WIDTH);
  });

  it("falls back to observed counts for invalid totals", () => {
    expect(getItemCountRange([{ itemCount: 4 }, { itemCount: 8 }], { itemCountScaleMax: -1 })).toEqual({ min: 4, max: 8 });
  });
});

describe("getSectorWashFill", () => {
  it("keeps the root color for a focused root", () => {
    expect(getSectorWashFill("#E11D48", false)).toBe(`rgba(225, 29, 72, ${ROOT_SECTOR_FILL_OPACITY})`);
    expect(getSectorWashFill("#E11D48", undefined)).toBe(getSectorWashFill("#E11D48", false));
  });

  it("gives every muted root the same grey wash", () => {
    expect(getSectorWashFill("#E11D48", true)).toBe(getSectorWashFill("#2563EB", true));
    expect(getSectorWashFill("#E11D48", true)).toBe(MUTED_SECTOR_FILL);
  });
});

describe("getSceneWashFill", () => {
  it("gives a muted root's rings the muted grey whatever the color", () => {
    expect(getSceneWashFill("#E11D48", true)).toBe(MUTED_SECTOR_FILL);
    expect(getSceneWashFill("#2563EB", true)).toBe(MUTED_SECTOR_FILL);
  });

  it("composites the darkened root color over the sector wash into one rgba", () => {
    // alpha = 1 - 0.85 * 0.85 = 0.2775; red = (0x9e * 0.15 + 0xff * 0.15 * 0.85) / 0.2775 = 203, #FF0000 shaded to #9e0000.
    expect(getSceneWashFill("#FF0000", false)).toBe("rgba(203, 0, 0, 0.2775)");
  });
});

describe("link fade", () => {
  it("desaturates a link colour to the luminance CSS grayscale(1) keeps", () => {
    expect(grayscaleHex("#FF0000")).toBe("#363636");
    expect(grayscaleHex("#FFFFFF")).toBe("#ffffff");
  });

  it("fades a muted link past a dimmed one, and a dimmed link past its base opacity", () => {
    expect(linkStrokeOpacity(1, true, true)).toBe(0.2);
    expect(linkStrokeOpacity(1, false, true)).toBe(0.35);
    expect(linkStrokeOpacity(1, false, false)).toBe(1);
  });
});

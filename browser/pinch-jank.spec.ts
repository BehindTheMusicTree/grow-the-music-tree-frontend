import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { openControl } from "./control-fixture";

import { background, frame, matrix, touch, viewportSelector } from "./gesture-geometry";

// Phone pinch jank (#465): on a Redmi Note 9 Pro, ~500 ms after each pinch the compositor re-creates
// hundreds of layers and re-rasters 13-50 of them (250-500 ms), and the next pinch starts by
// re-rastering the stage (50-130 tiles, WaitForCommitCompletion up to 436 ms). The cause is layer
// identity, not timing: commitView drops the stage's will-change to repaint at the new scale, so the
// stage layer (37 462 px square at the fitted wheel) is destroyed and rebuilt, and the wheel backdrop
// gets promoted into a new layer of the same size at every settle.
//
// Desktop Chromium re-creates exactly the same layers (headless or GPU, identical ids run to run), but
// it rasters them fast enough that presented frames stay clean even with CPU throttling x6: frame
// ratios and throttled timings do not reproduce the phone, so this guard asserts on the cause. Layers
// no larger than the viewport (gesture shield, floating controls) are cheap to raster and ignored.
// A fix re-rasters the same layer at the new scale instead of re-creating it (#466).

interface Layer { layerId: string; backendNodeId?: number; width: number; height: number }
interface Change { phase: string; layer: Layer; kind: "created" | "destroyed" }

test.use({ hasTouch: true });

test.beforeEach(async ({ page, isMobile }, info) => {
  test.skip(!isMobile && info.project.name !== "chromium-gpu", "touch pinch only");
  await openControl(page);
  await page.locator(viewportSelector).scrollIntoViewIfNeeded();
  await expect(page.locator(".gtv-node-dot").first()).toBeAttached();
  await expect.poll(async () => (await matrix(page)).k).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
});

async function layerOwner(cdp: CDPSession, backendNodeId?: number) {
  if (!backendNodeId) return "?";
  try {
    const { node } = await cdp.send("DOM.describeNode", { backendNodeId });
    const attributes = node.attributes ?? [];
    const classIndex = attributes.indexOf("class");
    return classIndex >= 0 ? `${node.nodeName}.${attributes[classIndex + 1]}` : node.nodeName;
  } catch {
    return `node ${backendNodeId}`;
  }
}

// Pinches outward from an empty point, reads the scale with the fingers still down, then waits out the
// settle, including the phone's layer burst ~500 ms after release.
async function pinch(page: Page, cdp: CDPSession, track: { phase: string }, steps: number, px: number) {
  const point = await background(page);
  track.phase = "pinch";
  await touch(cdp, "touchStart", [{ x: point.x - 20, y: point.y, id: 1 }, { x: point.x + 20, y: point.y, id: 2 }]);
  for (let step = 1; step <= steps; step++) {
    await touch(cdp, "touchMove", [{ x: point.x - 20, y: point.y, id: 1 }, { x: point.x + 20 + step * px, y: point.y, id: 2 }]);
    await frame(page);
  }
  const held = (await matrix(page)).k;
  track.phase = "settle";
  await touch(cdp, "touchEnd", []);
  await page.waitForTimeout(1500);
  track.phase = "idle";
  return held;
}

test("a pinch keeps the large composited layers across the gesture and its settle", async ({ page, context }) => {
  test.setTimeout(60_000);
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("pinch-jank needs a fixed viewport size");
  const large = (layer: Layer) => layer.width > viewport.width || layer.height > viewport.height;
  const cdp = await context.newCDPSession(page);

  const track = { phase: "idle", measuring: false, snapshots: 0 };
  const seen = new Set<string>();
  let latest = new Map<string, Layer>();
  const changes: Change[] = [];
  cdp.on("LayerTree.layerTreeDidChange", ({ layers }) => {
    const next = new Map((layers ?? []).map((layer) => [layer.layerId, layer] as const));
    if (track.measuring) {
      track.snapshots++;
      for (const layer of next.values()) if (!seen.has(layer.layerId) && large(layer)) changes.push({ phase: track.phase, layer, kind: "created" });
      for (const layer of latest.values()) if (!next.has(layer.layerId) && large(layer)) changes.push({ phase: track.phase, layer, kind: "destroyed" });
    }
    for (const id of next.keys()) seen.add(id);
    latest = next;
  });
  await cdp.send("DOM.getDocument", { depth: -1 });
  await cdp.send("LayerTree.enable");

  // Warm-up: LayerTree reports nothing until the tree changes, so the first pinch builds the baseline.
  await pinch(page, cdp, track, 30, 3);
  await page.waitForTimeout(1000);
  const baseline = await Promise.all([...latest.values()].filter(large).map((layer) => layerOwner(cdp, layer.backendNodeId)));
  expect(baseline.some((owner) => owner.includes("gtv-stage")), `large layers at rest: ${baseline.join(", ")}`).toBe(true);

  // From k~0.17 to ~0.9 (past Chrome's 4x will-change re-raster threshold), then to ZOOM_MAX_SCALE.
  track.measuring = true;
  for (let pass = 0; pass < 2; pass++) {
    const before = (await matrix(page)).k;
    const held = await pinch(page, cdp, track, 40, 5);
    // Read with the fingers down: a fix that deferred the zoom to release would not pass.
    expect(held).toBeGreaterThan(before * 1.5);
  }
  track.measuring = false;
  await cdp.send("LayerTree.disable");

  expect(track.snapshots, "LayerTree reported no change during the measured pinches").toBeGreaterThan(0);
  const report = await Promise.all(changes.map(async ({ phase, layer, kind }) =>
    `${kind} during ${phase}: ${await layerOwner(cdp, layer.backendNodeId)} layer ${layer.layerId} ${Math.round(layer.width)}x${Math.round(layer.height)}`));
  expect(report, "composited layers larger than the viewport must survive a pinch and its settle").toEqual([]);
});

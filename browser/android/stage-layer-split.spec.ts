import type { CDPSession, Page } from "@playwright/test";
import { test, expect } from "./fixture";
import { frame, matrix, touch, viewportSelector } from "../gesture-geometry";
import { openControl } from "../control-fixture";

// Missing overlay and white tiles during a pinch (#471). On Android Chrome 158 (Redmi Note 9 Pro, Grow
// and the playground alike), the composited stage (will-change plus the held transform animation of
// #468) does not absorb the pop layer's <text> chunks once their stage-local font size exceeds ~44-52
// px; labels are counter-scaled (screen px / k), so they reach hundreds of px at the fitted wheel.
// Each later-painted element then gets its own "Overlap" layer: node groups up to 16 838 px square,
// chip anchors, and above them the host's overlay (Grow's search bar). At rest that is 41 layers and
// 764 Mpx outside the stage, against 13 layers and 6 Mpx with labels capped at 40 px; during a pinch
// the tile manager runs out of GPU memory (missing tiles up to 1 127 per frame), so the overlay and
// parts of the tree are not painted.
//
// Desktop Chromium does not split the stage, headless or on a real GPU, with Pixel 5 emulation and
// Android compositor flags, even with 1 113 px labels: the browser/ projects cannot see the cause.
// This guard runs on Android Chrome and asserts on the cause: no wheel element larger than the viewport
// may be composited for overlap, measured in device pixels as LayerTree reports them. Viewport-sized
// ones (gesture shield, floating controls, the screen-label overlay) are cheap to raster; host content painted after the stage overlaps it whatever the labels, so it is not counted.

interface Layer { layerId: string; backendNodeId?: number; width: number; height: number; drawsContent: boolean }

async function insideWheel(cdp: CDPSession, backendNodeId?: number) {
  if (!backendNodeId) return false;
  const { object } = await cdp.send("DOM.resolveNode", { backendNodeId });
  const { result } = await cdp.send("Runtime.callFunctionOn", {
    objectId: object.objectId,
    functionDeclaration: `function () { return !!this.closest?.(${JSON.stringify(viewportSelector)}); }`,
    returnByValue: true,
  });
  return result.value === true;
}

async function owner(cdp: CDPSession, backendNodeId?: number) {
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

async function pinchIn(page: Page, cdp: CDPSession) {
  const point = await page.locator(viewportSelector).evaluate((viewport) => {
    const rect = viewport.getBoundingClientRect();
    return { x: (Math.max(0, rect.left) + Math.min(innerWidth, rect.right)) / 2,
      y: (Math.max(0, rect.top) + Math.min(innerHeight, rect.bottom)) / 2 };
  });
  await touch(cdp, "touchStart", [{ x: point.x - 80, y: point.y, id: 1 }, { x: point.x + 80, y: point.y, id: 2 }]);
  for (let step = 1; step <= 12; step++) {
    await touch(cdp, "touchMove", [{ x: point.x - 80 + step * 5, y: point.y, id: 1 }, { x: point.x + 80 - step * 5, y: point.y, id: 2 }]);
    await frame(page);
  }
  await touch(cdp, "touchEnd", []);
}

test("no oversized wheel layer is composited for overlap after a pinch", async ({ androidPage: page, cdp }) => {
  await openControl(page, "http://127.0.0.1:4173");
  await page.locator(viewportSelector).scrollIntoViewIfNeeded();
  await expect(page.locator(".gtv-node-dot").first()).toBeAttached();
  await expect.poll(async () => (await matrix(page)).k).toBeGreaterThan(0);

  let layers: Layer[] = [];
  cdp.on("LayerTree.layerTreeDidChange", (event) => { if (event.layers) layers = event.layers as Layer[]; });
  await cdp.send("DOM.getDocument", { depth: -1 });
  await cdp.send("LayerTree.enable");
  // LayerTree reports nothing until the tree changes; the pinch also takes the labels to their largest.
  const fitted = (await matrix(page)).k;
  await page.getByRole("button", { name: "Zoom in", exact: true }).tap();
  await expect.poll(async () => (await matrix(page)).k).toBeGreaterThan(fitted);
  await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
  const before = (await matrix(page)).k;
  await pinchIn(page, cdp);
  await expect.poll(async () => (await matrix(page)).k).toBeLessThan(before);
  await page.waitForTimeout(2000);
  expect(layers.length, "LayerTree reported no layer tree").toBeGreaterThan(0);

  // LayerTree reports layer bounds in device pixels.
  const viewport = await page.evaluate(() => ({ width: Math.ceil(innerWidth * devicePixelRatio), height: Math.ceil(innerHeight * devicePixelRatio) }));
  const large = layers.filter((layer) => layer.drawsContent && (layer.width > viewport.width || layer.height > viewport.height));
  const rows = await Promise.all(large.map(async (layer) => {
    const { compositingReasonIds = [] } = await cdp.send("LayerTree.compositingReasons", { layerId: layer.layerId });
    return { reasons: compositingReasonIds, wheel: await insideWheel(cdp, layer.backendNodeId), label: `${await owner(cdp, layer.backendNodeId)} ${Math.round(layer.width)}x${Math.round(layer.height)}` };
  }));
  expect(rows.some((row) => row.label.includes("gtv-stage--composited")), `large layers: ${rows.map((row) => row.label).join(", ")}`).toBe(true);
  expect(rows.filter((row) => row.wheel && row.reasons.includes("Overlap")).map((row) => row.label), "layers split off the stage by overlap").toEqual([]);
});

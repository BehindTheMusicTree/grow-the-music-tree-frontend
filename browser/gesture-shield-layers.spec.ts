import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { openControl } from "./control-fixture";
import { background, frame, matrix, touch, viewportSelector } from "./gesture-geometry";

// Missing tiles on the first pass of a pinch (#1120): a gesture shield without its own layer makes
// Chrome merge everything painted above it (controls, breadcrumb, host overlays) into a new
// viewport-sized layer that must raster on the first gesture frame. A missing tile needs a phone to
// reproduce, so this guard asserts on the cause: a pinch creates and destroys no painted layer.

interface Layer { layerId: string; backendNodeId?: number; drawsContent: boolean }

const scenes: { name: string; path?: string; hostOverlay?: boolean; breadcrumb?: boolean }[] = [
  { name: "the wheel" },
  { name: "a focused wheel with its breadcrumb", path: "/?fixture=control&zoom=rock-music", breadcrumb: true },
  { name: "the merged layout", path: "/?merged" },
  { name: "the wheel under a host overlay", hostOverlay: true },
];

test.use({ hasTouch: true });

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

async function pinchOut(page: Page, cdp: CDPSession, whileHeld: () => Promise<void>) {
  const point = await background(page);
  await touch(cdp, "touchStart", [{ x: point.x - 20, y: point.y, id: 1 }, { x: point.x + 20, y: point.y, id: 2 }]);
  for (let step = 1; step <= 40; step++) {
    await touch(cdp, "touchMove", [{ x: point.x - 20, y: point.y, id: 1 }, { x: point.x + 20 + step * 5, y: point.y, id: 2 }]);
    await frame(page);
  }
  await whileHeld();
  await touch(cdp, "touchEnd", []);
  await page.waitForTimeout(1500);
}

for (const { name, path, hostOverlay, breadcrumb } of scenes) {
  test(`a pinch creates and destroys no layer on ${name}`, async ({ page, context, isMobile }) => {
    test.skip(!isMobile, "touch pinch only");
    if (path) await page.goto(path);
    else await openControl(page);
    const viewport = page.locator(viewportSelector);
    await viewport.scrollIntoViewIfNeeded();
    await expect(page.locator(".gtv-node-dot").first()).toBeAttached();
    if (breadcrumb) await expect(page.locator(".gtv-wheel-breadcrumb")).toBeVisible();
    await expect.poll(async () => (await matrix(page)).k).toBeGreaterThan(0);
    if (hostOverlay) {
      await viewport.evaluate((element) => {
        const overlay = document.createElement("div");
        overlay.className = "host-overlay";
        overlay.textContent = "Search";
        overlay.style.cssText = "position:absolute;top:8px;left:8px;z-index:20;padding:8px;background:white";
        const parent = element.parentElement as HTMLElement;
        parent.style.position ||= "relative";
        parent.append(overlay);
      });
    }
    await page.waitForTimeout(1500);

    const cdp = await context.newCDPSession(page);
    let latest = new Map<string, Layer>();
    let snapshots = 0;
    let measuring = false;
    const changes: { layer: Layer; kind: "created" | "destroyed" }[] = [];
    cdp.on("LayerTree.layerTreeDidChange", ({ layers }) => {
      if (!layers) return;
      const next = new Map(layers.map((layer) => [layer.layerId, layer] as const));
      if (measuring) {
        snapshots++;
        for (const layer of next.values()) if (layer.drawsContent && !latest.has(layer.layerId)) changes.push({ layer, kind: "created" });
        for (const layer of latest.values()) if (layer.drawsContent && !next.has(layer.layerId)) changes.push({ layer, kind: "destroyed" });
      }
      latest = next;
    });
    await cdp.send("DOM.getDocument", { depth: -1 });
    await cdp.send("LayerTree.enable");
    // Warm-up: LayerTree reports nothing until the tree changes, so the first pinch builds the baseline.
    await pinchOut(page, cdp, async () => {});

    measuring = true;
    const before = (await matrix(page)).k;
    await pinchOut(page, cdp, async () => {
      await expect(page.locator(".gtv-gesture-shield")).toBeVisible();
      expect((await matrix(page)).k).toBeGreaterThan(before * 1.5);
    });
    measuring = false;

    expect(snapshots, "LayerTree reported no change during the measured pinch").toBeGreaterThan(0);
    const report = await Promise.all(changes.map(async ({ layer, kind }) => `${kind} ${await layerOwner(cdp, layer.backendNodeId)} layer ${layer.layerId}`));
    expect(report).toEqual([]);
  });
}

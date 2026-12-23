import { expect, test } from "@playwright/test";
import { openControl } from "./control-fixture";

import { viewportSelector, matrix } from "./gesture-geometry";
import { traceFirstDragFrame } from "./trace";

test.beforeEach(async ({ page, context, isMobile }) => {
  test.skip(isMobile, "mouse drag only");
  await openControl(page);
  await page.locator(viewportSelector).scrollIntoViewIfNeeded();
  await expect(page.locator(".gtv-node-dot").first()).toBeAttached();
  await expect.poll(async () => (await matrix(page)).k).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  // The first traced drag of a browser pays a cold-start cost (GPU pipeline setup) unrelated to #444.
  await traceFirstDragFrame(page, context);
});

// Cause (#444): a fresh compositing layer at gesture start forces a raster before the first frame.
test("starting a drag does not re-raster the stage", async ({ page, context }) => {
  const { rasterMs, rasterTasks } = await traceFirstDragFrame(page, context);
  expect(rasterTasks).toBeLessThanOrEqual(2);
  expect(rasterMs).toBeLessThan(2);
});

// The one re-raster a zoom needs (for sharpness at the new scale) must finish before the next drag.
test("a drag after a zoom does not re-raster the stage", async ({ page, context }) => {
  const before = (await matrix(page)).k;
  await page.locator(viewportSelector).getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect.poll(async () => (await matrix(page)).k).toBeGreaterThan(before);
  await page.waitForTimeout(1500);
  const { rasterMs, rasterTasks } = await traceFirstDragFrame(page, context);
  expect(rasterTasks).toBeLessThanOrEqual(2);
  expect(rasterMs).toBeLessThan(2);
});

// Symptom (#444): needs a real GPU compositor, so only the macOS `chromium-gpu` project runs it.
test("first drag frame is presented quickly on a GPU compositor", async ({ page, context }, info) => {
  test.skip(info.project.name !== "chromium-gpu", "requires full Chromium on a GPU");
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl");
    const debug = gl?.getExtension("WEBGL_debug_renderer_info");
    return debug ? String(gl!.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : "unknown";
  });
  // Fail rather than skip: a software compositor would make this job pass without testing anything.
  expect(renderer, "GPU tests need a hardware renderer").not.toMatch(/SwiftShader|llvmpipe|unknown/i);
  const { firstDragLatency } = await traceFirstDragFrame(page, context);
  expect(firstDragLatency).toBeLessThan(50);
});

import { expect, test } from "@playwright/test";
import { openControl } from "./control-fixture";
import { frame, touch } from "./gesture-geometry";

for (const renderer of ["Genre wheel (radial, pop/core)", "Genre wheel (radial)", "Genre wheel (bottom)", "Genre wheel (right)", "Genre tree (cards)"]) {
  test(`${renderer} returns to its initial frame after zoom (or touch pan) and repeated fits`, async ({ page, context, isMobile }, info) => {
    // Under the default showZoomControls="auto", a touch screen keeps only fit: move the frame with one finger instead.
    const touchPanOnly = isMobile && renderer !== "Genre wheel (radial, pop/core)";
    await openControl(page);
    await page.getByRole("button", { name: renderer, exact: true }).click();
    const viewport = page.locator('div[style*="touch-action"]').first();
    await viewport.scrollIntoViewIfNeeded();
    const stage = viewport.locator(":scope > div").first();
    const matrix = () => stage.evaluate((element) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(element).transform);
      return { x: m.e, y: m.f, k: m.a };
    });
    await expect.poll(async () => (await matrix()).k).toBeGreaterThan(0);
    // Initial fit and deferred collision placement must both finish before the baseline.
    await page.waitForTimeout(700);
    const initial = await matrix();
    const frames = [initial];
    if (renderer === "Genre wheel (radial, pop/core)") {
      await info.attach("initial-fit", { body: await viewport.screenshot(), contentType: "image/png" });
    }
    const cdp = touchPanOnly ? await context.newCDPSession(page) : undefined;
    for (let cycle = 0; cycle < 2; cycle++) {
      if (cdp) {
        await expect(viewport.getByRole("button", { name: "Zoom in", exact: true })).toHaveCount(0);
        // A point on the viewport background: no node, label, chip or control under the finger.
        const point = await viewport.evaluate((element) => {
          const r = element.getBoundingClientRect();
          for (let y = r.top + 40; y < r.bottom - 40; y += 20) {
            for (let x = r.left + 40; x < r.right - 40; x += 20) {
              const target = document.elementFromPoint(x, y);
              if (target && element.contains(target) && !target.closest("g.node, foreignObject, .gtv-zoom-controls, .gtv-wheel-chip, button, a")) return { x, y };
            }
          }
          throw new Error("No background point to pan from");
        });
        await touch(cdp, "touchStart", [{ ...point, id: 1 }]);
        for (let step = 1; step <= 8; step++) {
          await touch(cdp, "touchMove", [{ x: point.x + step * 6, y: point.y + step * 4, id: 1 }]);
          await frame(page);
        }
        await touch(cdp, "touchEnd", []);
        await expect.poll(async () => Math.abs((await matrix()).x - initial.x)).toBeGreaterThan(20);
      } else {
        await viewport.getByRole("button", { name: "Zoom in", exact: true }).click();
        await expect.poll(async () => (await matrix()).k).toBeGreaterThan(initial.k);
      }
      await page.waitForTimeout(700);
      await viewport.getByRole("button", { name: "Fit to frame", exact: true }).click();
      // CSS matrices round translations to thousandths of a pixel.
      await expect.poll(async () => {
        const fitted = await matrix();
        return Math.max(Math.abs(fitted.x - initial.x), Math.abs(fitted.y - initial.y), Math.abs(fitted.k - initial.k) * 10_000);
      }).toBeLessThan(0.01);
      await page.waitForTimeout(700);
      frames.push(await matrix());
      expect(frames.at(-1)?.k).toBeCloseTo(initial.k, 5);
    }
    if (renderer === "Genre wheel (radial, pop/core)") {
      await info.attach("repeated-fit", { body: await viewport.screenshot(), contentType: "image/png" });
    }
    await info.attach("fit-frames", { body: JSON.stringify(frames), contentType: "application/json" });
  });
}

test("radial pop/core keeps visible labels inside a narrow fitted viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openControl(page);
  const viewport = page.locator('div[style*="touch-action"]').first();
  const centerLabel = viewport.locator(".gtv-root-label text").filter({ hasText: /^Mainstream Pop$/ });
  await expect(centerLabel).toBeVisible();
  await expect.poll(() => viewport.evaluate((element) => {
    const frame = element.getBoundingClientRect();
    const labels = element.querySelectorAll("[data-gtv-radial-label]:not(.gtv-node-label--hidden)");
    const overflow = Array.from(labels, (label) => {
      const box = label.getBoundingClientRect();
      return Math.max(frame.left - box.left, box.right - frame.right, frame.top - box.top, box.bottom - frame.bottom);
    });
    return Math.max(...overflow);
  })).toBeLessThanOrEqual(0);
});

// The pop/core fit measures its content group as one box; it must match the union of the rendered content it replaces.
test("radial pop/core fits its content group to the same box as the union of its rendered content", async ({ page }) => {
  await openControl(page);
  await page.getByRole("button", { name: "Genre wheel (radial, pop/core)", exact: true }).click();
  const viewport = page.locator('div[style*="touch-action"]').first();
  await viewport.scrollIntoViewIfNeeded();
  const boxes = () => viewport.evaluate((element) => {
    const svg = element.querySelector(".gtv-wheel-pop-layer")!;
    const content = ".gtv-node-rect, .gtv-node-dot, text.gtv-node-label:not([data-gtv-radial-label]), .gtv-radial-fit-bounds, .gtv-link";
    const rects = Array.from(svg.querySelectorAll(content), (node) => node.getBoundingClientRect());
    const group = svg.querySelector(":scope > g")!.getBoundingClientRect();
    return {
      group: [group.left, group.top, group.right, group.bottom],
      union: [
        Math.min(...rects.map((r) => r.left)),
        Math.min(...rects.map((r) => r.top)),
        Math.max(...rects.map((r) => r.right)),
        Math.max(...rects.map((r) => r.bottom)),
      ],
    };
  });
  const expectSameBox = async () => {
    const { group, union } = await boxes();
    group.forEach((edge, i) => expect(Math.abs(edge - union[i])).toBeLessThanOrEqual(0.5));
  };
  await expectSameBox();
  await page.getByRole("button", { name: "Zoom in", exact: true }).first().click();
  await expectSameBox();
});

import { expect, test } from "@playwright/test";
import { openControl } from "./control-fixture";

for (const renderer of ["Genre wheel (radial, pop/core)", "Genre wheel (radial)", "Genre wheel (bottom)", "Genre wheel (right)", "Genre tree (cards)"]) {
  test(`${renderer} returns to its initial frame after zoom and repeated fits`, async ({ page, isMobile }, info) => {
    test.skip(isMobile && renderer !== "Genre wheel (radial, pop/core)", "Other playground renderers hide fit controls on touch screens");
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
    for (let cycle = 0; cycle < 2; cycle++) {
      await viewport.getByRole("button", { name: "Zoom in", exact: true }).click();
      await expect.poll(async () => (await matrix()).k).toBeGreaterThan(initial.k);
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

import { expect, test, type Page } from "@playwright/test";
import { openControl } from "./control-fixture";

import { viewportSelector, frame, matrix, touch, dragTarget, background } from "./gesture-geometry";

test.beforeEach(async ({ page }) => {
  await openControl(page);
  await page.locator(viewportSelector).scrollIntoViewIfNeeded();
  await expect(page.locator(".gtv-node-dot").first()).toBeAttached();
  await expect.poll(async () => (await matrix(page)).k).toBeGreaterThan(0);
  // Let initial fitting and debounced label placement finish before measuring input.
  await page.waitForTimeout(700);
});

test("real drag preserves its transform through a pause and commits on release", async ({ page, context, isMobile }, info) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(({ name, value }) => [name, value]));
  const phases: Record<string, Record<string, number>> = {};
  const point = await background(page);
  const before = await matrix(page);
  phases.before = await metrics();
  if (isMobile) await touch(cdp, "touchStart", [{ ...point, id: 1 }]);
  else { await page.mouse.move(point.x, point.y); await page.mouse.down(); }
  for (let step = 1; step <= 12; step++) {
    const next = { x: point.x + step * 3, y: point.y + step * 2 };
    if (isMobile) await touch(cdp, "touchMove", [{ ...next, id: 1 }]);
    else await page.mouse.move(next.x, next.y);
    await frame(page);
    if (step === 1) phases.start = await metrics();
  }
  await expect(page.locator(".gtv-gesture-shield")).toBeVisible();
  // The hit-test shield must not disable thousands of SVG descendants as a side effect.
  expect(await page.locator(".gtv-hover-hit-area").first().evaluate((element) => getComputedStyle(element).pointerEvents)).toBe("all");
  const moved = await matrix(page);
  expect(moved.x).toBeGreaterThan(before.x + 20);
  expect(moved.k).toBeCloseTo(before.k);
  phases.moving = await metrics();
  await page.waitForTimeout(500);
  expect(await matrix(page)).toEqual(moved);
  await expect(page.locator(".gtv-stage--composited")).toHaveCount(1);
  phases.pause = await metrics();
  expect(await page.locator(".node:hover, .gtv-wheel-chip:hover").count()).toBe(0);
  if (isMobile) await touch(cdp, "touchEnd", []);
  else await page.mouse.up();
  await frame(page);
  await expect(page.locator(".gtv-stage--composited")).toHaveCount(1);
  expect(await matrix(page)).toEqual(moved);
  phases.release = await metrics();
  await page.waitForTimeout(700);
  phases.settled = await metrics();
  expect(new URL(page.url()).searchParams.get("genre")).toBeNull();
  await info.attach("gesture-metrics", { body: JSON.stringify({ browser: context.browser()?.version(), before, moved, phases }, null, 2), contentType: "application/json" });
});

for (const selector of [".gtv-wheel-chip", "g.node .gtv-node-label:not(.gtv-node-label--hidden)"]) {
  test(`${selector} drag pans without selecting and the next tap still selects`, async ({ page, context, isMobile }) => {
    if (selector.includes("node")) {
      const nodePoint = await page.locator(".gtv-node-dot").evaluateAll((dots) => {
        for (const dot of dots) {
          const r = dot.getBoundingClientRect();
          const x = r.left + r.width / 2, y = r.top + r.height / 2;
          if (x > 70 && x < innerWidth - 100 && y > 100 && y < innerHeight - 100) return { x, y };
        }
        return null;
      });
      if (!nodePoint) throw new Error("No visible node to magnify");
      await page.mouse.move(nodePoint.x, nodePoint.y);
      // Font metrics and collision culling vary by platform. Zoom around a node until a
      // label is actually actionable, allowing both the gesture and label placement to settle.
      for (let tick = 0; tick < 12 && !(await dragTarget(page, selector)); tick++) {
        await page.mouse.wheel(0, -50);
        await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
        await page.waitForTimeout(250);
      }
    }
    await expect.poll(() => dragTarget(page, selector)).not.toBeNull();
    const point = await dragTarget(page, selector);
    if (!point) throw new Error("No visible drag target");
    const before = await matrix(page);
    const cdp = await context.newCDPSession(page);
    if (isMobile) await touch(cdp, "touchStart", [{ ...point, id: 1 }]);
    else { await page.mouse.move(point.x, point.y); await page.mouse.down(); }
    for (let step = 1; step <= 8; step++) {
      const next = { x: point.x + step * 5, y: point.y + step * 3 };
      if (isMobile) await touch(cdp, "touchMove", [{ ...next, id: 1 }]);
      else await page.mouse.move(next.x, next.y);
      await frame(page);
    }
    if (isMobile) await touch(cdp, "touchEnd", []);
    else await page.mouse.up();
    expect((await matrix(page)).x).toBeGreaterThan(before.x);
    await page.waitForTimeout(500);
    expect(new URL(page.url()).searchParams.get("genre")).toBeNull();
    if (isMobile) {
      await touch(cdp, "touchStart", [{ x: point.x + 40, y: point.y + 24, id: 1 }]);
      await touch(cdp, "touchEnd", []);
    } else await page.mouse.click(point.x + 40, point.y + 24);
    await expect.poll(() => new URL(page.url()).searchParams.get("genre")).not.toBeNull();
  });
}

/** A dot whose collision-hidden label is not mounted yet, with its center in the viewport. */
async function hoverableHiddenDot(page: Page) {
  return page.locator(".gtv-node-dot").evaluateAll((dots) => {
    for (const dot of dots) {
      const owner = dot.closest<SVGGElement>("g.node");
      const id = owner?.id.slice("group-".length);
      if (!owner || !id || document.querySelector(`.gtv-wheel-screen-labels [data-gtv-node-id="${id}"] text`)) continue;
      const { x, y, width, height } = dot.getBoundingClientRect();
      const point = { x: x + width / 2, y: y + height / 2 };
      if (owner.contains(document.elementFromPoint(point.x, point.y))) return { id, ...point };
    }
    throw new Error("No hoverable dot without a mounted label");
  });
}

test("a double-tap on background zooms in around the tap", async ({ page, context, isMobile }) => {
  test.skip(!isMobile, "CDP touch gesture");
  const cdp = await context.newCDPSession(page);
  const point = await background(page);
  const viewport = await page.locator(viewportSelector).boundingBox();
  if (!viewport) throw new Error("No viewport box");
  const before = await matrix(page);
  for (const id of [1, 2]) {
    await touch(cdp, "touchStart", [{ ...point, id }]);
    await touch(cdp, "touchEnd", []);
    await page.waitForTimeout(100);
  }
  await expect.poll(async () => (await matrix(page)).k).toBeGreaterThan(before.k);
  await page.waitForTimeout(700);
  const after = await matrix(page);
  expect(after.k / before.k).toBeCloseTo(1.5, 1);
  // The content point under the second tap stays under it: its viewport-local coordinates map to the same spot.
  const localX = point.x - viewport.x;
  const localY = point.y - viewport.y;
  expect(after.x + ((localX - before.x) / before.k) * after.k).toBeCloseTo(localX, 0);
  expect(after.y + ((localY - before.y) / before.k) * after.k).toBeCloseTo(localY, 0);
});

// A dot whose centre hits its own node, and a background point close enough to pair with it.
async function dotWithNearbyBackground(page: Page) {
  return page.locator(".gtv-node-dot").evaluateAll((dots) => {
    const blocked = "g.node, .gtv-wheel-chip, .gtv-root-label, button";
    for (const dot of dots) {
      const owner = dot.closest<SVGGElement>("g.node");
      if (!owner?.id.startsWith("group-")) continue;
      const { x, y, width, height } = dot.getBoundingClientRect();
      const center = { x: x + width / 2, y: y + height / 2 };
      if (!owner.contains(document.elementFromPoint(center.x, center.y))) continue;
      for (const [dx, dy] of [[14, 0], [-14, 0], [0, 14], [0, -14]]) {
        const point = { x: center.x + dx, y: center.y + dy };
        const hit = document.elementFromPoint(point.x, point.y);
        if (hit && !hit.closest(blocked)) return { dot: center, backgroundPoint: point };
      }
    }
    throw new Error("No dot with a background point within reach");
  });
}

test("a double-tap that touches a dot zooms without selecting it, in either order", async ({ page, context, isMobile }) => {
  test.skip(!isMobile, "CDP touch gesture");
  const cdp = await context.newCDPSession(page);
  for (const dotFirst of [true, false]) {
    const { dot, backgroundPoint } = await dotWithNearbyBackground(page);
    const [first, second] = dotFirst ? [dot, backgroundPoint] : [backgroundPoint, dot];
    const before = await matrix(page);
    await touch(cdp, "touchStart", [{ ...first, id: 1 }]);
    await touch(cdp, "touchEnd", []);
    await page.waitForTimeout(100);
    await touch(cdp, "touchStart", [{ ...second, id: 2 }]);
    await touch(cdp, "touchEnd", []);
    await expect.poll(async () => (await matrix(page)).k).toBeGreaterThan(before.k);
    // Outwait the 250 ms deferred click a lone tap on the dot would have run.
    await page.waitForTimeout(700);
    expect(new URL(page.url()).searchParams.get("genre")).toBeNull();
    await expect(page.locator(".gtv-info-panel")).toHaveCount(0);
  }
});

test("hovering a dot mounts its collision-hidden label until the pointer leaves", async ({ page, isMobile }) => {
  test.skip(isMobile, "requires mouse hover");
  // Hidden labels are not mounted, so pick a dot whose overlay has no label text yet.
  const target = await hoverableHiddenDot(page);
  const label = page.locator(`.gtv-wheel-screen-labels [data-gtv-node-id="${target.id}"] .gtv-node-label`);
  await expect(label).toHaveCount(0);
  await page.mouse.move(target.x, target.y);
  await expect(label).toHaveCSS("visibility", "visible");
  await expect(label).toHaveCSS("pointer-events", "all");
  await page.mouse.move(0, 0);
  await expect(label).toHaveCount(0);
});

test("moving from a hidden dot onto its revealed label keeps the label past the grace period", async ({ page, isMobile }) => {
  test.skip(isMobile, "requires mouse hover");
  const target = await hoverableHiddenDot(page);
  await page.mouse.move(target.x, target.y);
  const label = page.locator(`.gtv-wheel-screen-labels [data-gtv-node-id="${target.id}"] .gtv-node-label`);
  await expect(label).toHaveCount(1);
  // Other labels can overlap this one; aim at a point where the revealed text is the element under the pointer.
  const point = await label.evaluate((text) => {
    const { left, top, width, height } = text.getBoundingClientRect();
    for (let i = 1; i < 8; i++) for (let j = 1; j < 4; j++) {
      const x = left + (width * i) / 8;
      const y = top + (height * j) / 4;
      if (document.elementFromPoint(x, y) === text) return { x, y };
    }
    return null;
  });
  if (!point) throw new Error("The revealed label has no point where it is the element under the pointer");
  // One move, so the transfer completes inside the grace period; a slow pointer path is the 150 ms limit itself.
  await page.mouse.move(point.x, point.y);
  await expect(label).toHaveCount(1);
  // Dwell past the grace period: the label must stay mounted while the pointer is on it.
  await page.waitForTimeout(300);
  await expect(label).toHaveCount(1);
  await expect(label).toHaveCSS("pointer-events", "all");
  expect(await label.evaluate((text, p) => document.elementFromPoint(p.x, p.y) === text, point)).toBe(true);
});

test("a pan brings a projected label from outside the settled viewport into view", async ({ page, isMobile }) => {
  test.skip(isMobile, "uses a desktop wheel zoom and mouse drag");
  const viewport = page.locator(viewportSelector);
  const rect = (await viewport.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const before = await matrix(page);
  for (let i = 0; i < 16; i++) await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await matrix(page)).k, { timeout: 15_000 }).toBeGreaterThan(before.k * 2);
  await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
  const label = await viewport.evaluate((element) => {
    const view = element.getBoundingClientRect();
    const labels = element.querySelectorAll(".gtv-wheel-screen-labels [data-gtv-node-id] .gtv-node-label:not(.gtv-node-label--hidden)");
    for (const text of labels) {
      const box = text.getBoundingClientRect();
      const y = box.top + box.height / 2;
      if (box.right < view.left - 4 && box.left > view.left - 200 && y > view.top + 50 && y < Math.min(view.bottom, innerHeight) - 50) {
        return { id: text.parentElement!.getAttribute("data-gtv-node-id"), targetX: box.left + box.width / 2, y, dx: Math.ceil(view.left + 64 - box.left) };
      }
    }
    throw new Error("No projected label just outside the wheel viewport");
  });

  const point = await background(page);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + label.dx, point.y, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
  const hit = await page.evaluate(({ targetX, y, dx }) =>
    document.elementFromPoint(targetX + dx, y)?.closest("[data-gtv-node-id]")?.getAttribute("data-gtv-node-id"), label);
  expect(hit).toBe(label.id);
});

/** A background point at the viewport's left or right edge, so a drag from it can pan by most of the viewport width. */
async function edgeBackground(page: Page, edge: "left" | "right") {
  return page.locator(viewportSelector).evaluate((viewport, edge) => {
    const r = viewport.getBoundingClientRect();
    const xs: number[] = [];
    for (let x = r.left + 40; x < Math.min(innerWidth - 60, r.right - 60); x += 20) xs.push(x);
    if (edge === "right") xs.reverse();
    for (const x of xs) {
      for (let y = Math.max(10, r.top + 45); y < Math.min(innerHeight - 100, r.bottom - 45); y += 20) {
        const target = document.elementFromPoint(x, y);
        if (target && viewport.contains(target) && !target.closest("g.node, foreignObject, .gtv-zoom-controls, .gtv-wheel-chip, button")) return { x, y };
      }
    }
    throw new Error(`No ${edge} background available for a real drag`);
  }, edge);
}

/** Pans the content by `dx` CSS px with the mouse, in drags that each stay inside the viewport. */
/** `whileDown` runs once the content has moved, with the pointer still pressed, so it must fit a single drag:
 * an earlier release could change the label on its own. */
async function panContentBy(page: Page, dx: number, whileDown?: () => Promise<void>) {
  const rect = (await page.locator(viewportSelector).boundingBox())!;
  const chunk = rect.width - 160;
  if (whileDown && Math.abs(dx) > chunk) throw new Error(`a pan of ${dx} px needs several drags; whileDown requires one`);
  let remaining = dx;
  for (let drag = 0; drag < 8 && Math.abs(remaining) > 1; drag++) {
    const step = Math.sign(remaining) * Math.min(Math.abs(remaining), chunk);
    const from = await edgeBackground(page, step > 0 ? "left" : "right");
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + step, from.y, { steps: 12 });
    if (whileDown && Math.abs(remaining - step) <= 1) await whileDown();
    await page.mouse.up();
    await frame(page);
    remaining -= step;
  }
}

test("a pan moves a mounted label beyond the overscan so its text leaves, and a pan back restores its hit target", async ({ page, isMobile }) => {
  test.skip(isMobile, "uses a desktop wheel zoom and mouse drag");
  const viewport = page.locator(viewportSelector);
  const rect = (await viewport.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const before = await matrix(page);
  for (let i = 0; i < 16; i++) await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await matrix(page)).k, { timeout: 15_000 }).toBeGreaterThan(before.k * 2);
  await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
  // The rightmost mounted label well inside the viewport, so the outward pan fits a single drag.
  const target = await viewport.evaluate((element) => {
    const view = element.getBoundingClientRect();
    let best: { id: string; x: number } | undefined;
    for (const text of element.querySelectorAll(".gtv-wheel-screen-labels [data-gtv-node-id] .gtv-node-label:not(.gtv-node-label--hidden)")) {
      const box = text.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      if (x > view.left + 100 && x < view.right - 100 && y > view.top + 100 && y < view.bottom - 100 && (!best || x > best.x)) {
        best = { id: text.parentElement!.getAttribute("data-gtv-node-id")!, x };
      }
    }
    if (!best) throw new Error("No mounted label well inside the wheel viewport");
    return { id: best.id };
  });
  const label = page.locator(`.gtv-wheel-screen-labels [data-gtv-node-id="${target.id}"] .gtv-node-label`);
  await expect(label).toHaveCount(1);
  // The owner dot stays in the stage, so its position tracks the label's anchor while the text is unmounted.
  const dotX = () => page.locator(`#group-${target.id} .gtv-node-dot`).first().evaluate((dot) => {
    const r = dot.getBoundingClientRect();
    return r.left + r.width / 2;
  });
  const startX = await dotX();

  // Past the 256 px overscan on the right, with room for a label extending up to 344 px from its dot.
  // The removal and the return are checked while the pointer is still down, so a refresh only at gesture end would fail.
  await panContentBy(page, rect.x + rect.width + 600 - startX, async () => {
    await frame(page);
    await expect(label).toHaveCount(0);
  });
  await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
  expect(await dotX()).toBeGreaterThan(rect.x + rect.width + 500);
  await expect(label).toHaveCount(0);

  await panContentBy(page, startX - (await dotX()), async () => {
    await frame(page);
    await expect(label).toHaveCount(1);
  });
  await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
  await expect(label).toHaveCount(1);
  const point = await label.evaluate((text) => {
    const { left, top, width, height } = text.getBoundingClientRect();
    for (let i = 1; i < 8; i++) for (let j = 1; j < 4; j++) {
      const x = left + (width * i) / 8;
      const y = top + (height * j) / 4;
      if (document.elementFromPoint(x, y) === text) return { x, y };
    }
    return null;
  });
  if (!point) throw new Error("The returned label has no point where it is the element under the pointer");
  const hit = await page.evaluate(({ x, y }) =>
    document.elementFromPoint(x, y)?.closest("[data-gtv-node-id]")?.getAttribute("data-gtv-node-id"), point);
  expect(hit).toBe(target.id);
});

const centerRoot = "root:center";

/** Labels whose text the screen overlay holds now, and the center root's under `centerRoot`: it alone is forced
 * past the collision pass on this fixture. */
const mountedLabels = (page: Page) => page.locator(viewportSelector).evaluate((viewport, centerRoot) =>
  [...viewport.querySelectorAll<SVGGElement>(".gtv-wheel-screen-labels > g:has(.gtv-node-label:not(.gtv-node-label--hidden))")].flatMap((group) => {
    if (!group.classList.contains("gtv-root-label")) return [group.dataset.gtvNodeId!];
    return (group as unknown as { __data__: { alwaysShown?: boolean } }).__data__.alwaysShown ? [centerRoot] : [];
  }), centerRoot);

/** Runs `gesture` and returns the `known` labels that held no text on some frame while their dot was in the
 * viewport. The gesture must not settle at another scale: a new collision pass could rightly hide them. */
async function missingDuring(page: Page, known: string[], gesture: () => Promise<void>) {
  await page.locator(viewportSelector).evaluate((viewport, { known, centerRoot }) => {
    const root = [...viewport.querySelectorAll(".gtv-root-label-anchor")].find((element) =>
      (element as unknown as { __data__: { alwaysShown?: boolean } }).__data__.alwaysShown);
    const anchors = known.map((id) => {
      const anchor = id === centerRoot ? root : document.getElementById(`group-${id}`)?.querySelector(".gtv-node-dot");
      if (!anchor) throw new Error(`No anchor for label ${id}`);
      return { id, anchor };
    });
    const probe = { missing: new Set<string>(), seen: new Set<string>(), request: 0 };
    const sample = () => {
      const view = viewport.getBoundingClientRect();
      const mounted = new Set<string>();
      for (const group of viewport.querySelectorAll<SVGGElement>(".gtv-wheel-screen-labels > g")) {
        if (!group.classList.contains("gtv-root-label")) mounted.add(group.dataset.gtvNodeId!);
        else if ((group as unknown as { __data__: { alwaysShown?: boolean } }).__data__.alwaysShown) mounted.add(centerRoot);
      }
      for (const { id, anchor } of anchors) {
        const box = anchor.getBoundingClientRect();
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        if (x <= view.left || x >= view.right || y <= view.top || y >= view.bottom) continue;
        probe.seen.add(id);
        if (!mounted.has(id)) probe.missing.add(id);
      }
      probe.request = requestAnimationFrame(sample);
    };
    sample();
    Object.assign(window, { labelProbe: probe });
  }, { known, centerRoot });
  await gesture();
  await frame(page);
  return page.evaluate(() => {
    const { labelProbe: probe } = window as unknown as { labelProbe: { missing: Set<string>; seen: Set<string>; request: number } };
    cancelAnimationFrame(probe.request);
    return { missing: [...probe.missing], seen: [...probe.seen] };
  });
}

async function zoomInOnCenter(page: Page) {
  const rect = (await page.locator(viewportSelector).boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const before = await matrix(page);
  for (let i = 0; i < 16; i++) await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await matrix(page)).k, { timeout: 15_000 }).toBeGreaterThan(before.k * 2);
  await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
  return rect;
}

test("a drag that reverses with the pointer down remounts the labels it brings back, the forced center root included", async ({ page, isMobile }) => {
  test.skip(isMobile, "uses a desktop wheel zoom and mouse drag");
  const rect = await zoomInOnCenter(page);
  const start = await mountedLabels(page);
  expect(start).toContain(centerRoot);
  const from = await background(page);
  const away = rect.width + 900;

  const { missing, seen } = await missingDuring(page, start, async () => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + away, from.y, { steps: 20 });
    await frame(page);
    // Unmounted here, so the way back has to mount them again.
    const far = await mountedLabels(page);
    expect(far).not.toContain(centerRoot);
    expect(start.filter((id) => far.includes(id)).length).toBeLessThan(start.length / 2);
    // Not the same set as at the start: the last window refresh may be centred up to its guard away.
    await page.mouse.move(from.x, from.y, { steps: 20 });
    await frame(page);
    expect(await mountedLabels(page)).toContain(centerRoot);
  });
  await page.mouse.up();

  expect(seen).toContain(centerRoot);
  expect(missing).toEqual([]);
});

test("a zoom-out in progress mounts the labels it uncovers before it settles", async ({ page, isMobile }) => {
  test.skip(isMobile, "uses a desktop wheel zoom and mouse drag");
  const rect = await zoomInOnCenter(page);
  const start = await mountedLabels(page);
  const from = await background(page);
  // Panning at a fixed scale keeps one collision pass, so it lists the labels that pass shows around the view.
  const known = new Set(start);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const dx of [-1, 0, 1]) {
    for (const dy of [-1, 0, 1]) {
      await page.mouse.move(from.x + dx * rect.width * 0.8, from.y + dy * rect.height * 0.8, { steps: 4 });
      await frame(page);
      for (const id of await mountedLabels(page)) known.add(id);
    }
  }
  await page.mouse.move(from.x, from.y, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
  expect(await mountedLabels(page)).toEqual(expect.arrayContaining(start));

  const before = await matrix(page);
  const atZoomStart = await mountedLabels(page);
  const { missing, seen } = await missingDuring(page, [...known], async () => {
    await page.mouse.move(from.x, from.y);
    // A held button keeps a trackpad zoom from settling, so no new collision pass can mount the labels instead.
    // A mouse wheel's larger notches would commit at the end of their glide even while it is held.
    await page.mouse.down();
    for (let i = 0; i < 200 && (await matrix(page)).k > before.k * 0.5; i++) {
      await page.mouse.wheel(0, 3);
      await frame(page);
    }
    expect((await matrix(page)).k).toBeLessThan(before.k * 0.55);
    // Still shielded: nothing has settled.
    await expect(page.locator(".gtv-gesture-shield")).toBeVisible();
  });
  await page.mouse.up();

  expect(seen.filter((id) => !atZoomStart.includes(id)).length).toBeGreaterThan(0);
  expect(missing).toEqual([]);
});

test("pinch starting on content captures both fingers and cancellation ends the gesture", async ({ page, context, isMobile }) => {
  test.skip(!isMobile, "CDP touch gesture");
  const cdp = await context.newCDPSession(page);
  const point = await page.locator(".gtv-wheel-chip").evaluateAll((chips) => {
    for (const chip of chips) {
      const r = chip.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x > 60 && x < innerWidth - 60 && y > 70 && y < innerHeight - 70 && chip.contains(document.elementFromPoint(x, y))) return { x, y };
    }
    throw new Error("No visible chip for content-start pinch");
  });
  // The text anchor expressed in the wheel's coordinates follows both fingers until settlement.
  const labelAnchor = () => page.locator(".gtv-wheel-screen-labels .gtv-root-label text").first().evaluate((element) => {
    const text = element as SVGTextElement;
    const origin = document.querySelector<SVGGElement>(".gtv-wheel-pop-layer > g")!;
    const anchor = new DOMPoint(text.x.baseVal[0].value, text.y.baseVal[0].value)
      .matrixTransform(text.getScreenCTM()!).matrixTransform(origin.getScreenCTM()!.inverse());
    return { x: anchor.x, y: anchor.y };
  });
  const start = await labelAnchor();
  const before = await matrix(page);
  await touch(cdp, "touchStart", [{ ...point, id: 1 }]);
  await touch(cdp, "touchStart", [{ ...point, id: 1 }, { x: point.x + 30, y: point.y + 30, id: 2 }]);
  for (const offset of [35, 45, 55]) {
    await touch(cdp, "touchMove", [{ ...point, id: 1 }, { x: point.x + offset, y: point.y + offset, id: 2 }]);
    await frame(page);
  }
  expect((await matrix(page)).k).toBeGreaterThan(before.k);
  const held = await labelAnchor();
  const liveScale = (await matrix(page)).k;
  expect(Math.hypot(held.x - start.x, held.y - start.y) * liveScale).toBeLessThan(1);
  await touch(cdp, "touchEnd", [{ x: point.x + 55, y: point.y + 55, id: 2 }]);
  const oneFinger = await matrix(page);
  await touch(cdp, "touchMove", [{ x: point.x + 35, y: point.y + 35, id: 1 }]);
  await frame(page);
  // Content-start pinch resumes as a pan when one finger remains.
  expect(await matrix(page)).not.toEqual(oneFinger);
  await touch(cdp, "touchCancel", []);
  await expect(page.locator(".gtv-stage--composited")).toHaveCount(1);
  await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
  await page.waitForTimeout(500);
  expect(new URL(page.url()).searchParams.get("genre")).toBeNull();
});


test("wheel input shields hover, then restores node taps", async ({ page }) => {
  const point = await background(page);
  await page.mouse.move(point.x, point.y);
  const before = await matrix(page);
  await page.mouse.wheel(0, -50);
  await expect.poll(async () => (await matrix(page)).k).toBeGreaterThan(before.k);
  await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
  const chip = await page.locator(".gtv-wheel-chip").evaluateAll((chips) => {
    for (const chip of chips) {
      const r = chip.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x > 0 && x < innerWidth && y > 0 && y < innerHeight && chip.contains(document.elementFromPoint(x, y))) return { x, y };
    }
    throw new Error("No visible chip after wheel zoom");
  });
  await page.mouse.click(chip.x, chip.y);
  await expect.poll(() => new URL(page.url()).searchParams.get("genre")).not.toBeNull();
});

test("pen drag captures the pointer and commits without selecting a node", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  const point = await background(page);
  const before = await matrix(page);
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", buttons: 1, clickCount: 1, pointerType: "pen" });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x + 35, y: point.y + 20, buttons: 1, pointerType: "pen" });
  await frame(page);
  expect((await matrix(page)).x).toBeGreaterThan(before.x + 20);
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x + 35, y: point.y + 20, button: "left", buttons: 0, clickCount: 1, pointerType: "pen" });
  await expect(page.locator(".gtv-gesture-shield")).toBeHidden();
  expect(new URL(page.url()).searchParams.get("genre")).toBeNull();
});

test("a single tap on a chip selects its node", async ({ page, context, isMobile }) => {
  test.skip(!isMobile, "CDP touch gesture");
  const cdp = await context.newCDPSession(page);
  await expect.poll(() => dragTarget(page, ".gtv-wheel-chip")).not.toBeNull();
  const chip = await dragTarget(page, ".gtv-wheel-chip");
  if (!chip) throw new Error("No visible chip to tap");
  await touch(cdp, "touchStart", [{ ...chip, id: 3 }]);
  await touch(cdp, "touchEnd", []);
  await expect.poll(() => new URL(page.url()).searchParams.get("genre")).not.toBeNull();
});

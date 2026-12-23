import { expect, test } from "@playwright/test";

for (const width of [320, 900]) {
  test(`shows all ancestry branches in a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await page.goto("/?ancestry");
    const graph = page.getByRole("list", { name: "Genre ancestry" });
    await expect(graph.getByRole("listitem")).toHaveCount(7);
    await expect(page.locator(".gtv-ancestry-edge")).toHaveCount(8);
    const shared = graph.getByRole("button", { name: "Shared ancestor" });
    await expect(shared).toHaveCount(1);
    await expect(graph.getByRole("button", { name: "Second parent" })).toHaveAccessibleDescription("Parents: Another ancestor, Shared ancestor");

    const geometry = await page.locator(".gtv-ancestry-scroll").evaluate((scroller) => {
      const bounds = (id: string) => scroller.querySelector(`[data-ancestry-id="${id}"]`)!.getBoundingClientRect();
      const roots = ["C", "D", "E", "F"].map(bounds);
      const [a, b, g] = ["A", "B", "G"].map(bounds);
      return {
        scrolls: scroller.scrollWidth > scroller.clientWidth,
        noPageOverflow: document.documentElement.scrollWidth <= window.innerWidth,
        rootsAligned: roots.every((root) => root.top === roots[0].top),
        ordered: roots.every((root) => root.bottom < Math.min(a.top, b.top)) && Math.max(a.bottom, b.bottom) < g.top,
        noOverlap: roots.every((root) => roots.every((other) => root === other || root.right <= other.left || other.right <= root.left)) && a.right <= b.left,
        drawsLinks: Array.from(scroller.querySelectorAll("path")).every((path) => path.getTotalLength() > 0),
      };
    });
    expect(geometry).toEqual({ scrolls: width === 320, noPageOverflow: true, rootsAligned: true, ordered: true, noOverlap: true, drawsLinks: true });
    await shared.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Selected UUID: D")).toBeVisible();
  });

  test(`routes long ancestry links around cards in a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await page.goto("/?ancestry=routing");
    const graph = page.getByRole("list", { name: "Genre ancestry" });
    await expect(graph.getByRole("listitem")).toHaveCount(7);
    await expect(page.locator(".gtv-ancestry-edge")).toHaveCount(7);

    const geometry = await page.locator(".gtv-ancestry-scroll").evaluate((scroller) => {
      const svg = scroller.querySelector<SVGSVGElement>(".gtv-ancestry-links")!;
      const origin = svg.getBoundingClientRect();
      const card = (id: string) => {
        const box = scroller.querySelector(`[data-ancestry-id="${id}"]`)!.getBoundingClientRect();
        return { left: box.left - origin.left, right: box.right - origin.left, x: (box.left + box.right) / 2 - origin.left, top: box.top - origin.top, bottom: box.bottom - origin.top };
      };
      const roots = ["L", "M", "R"].map(card);
      const middle = ["A", "B", "C"].map(card);
      const current = card("G");
      const paths = Array.from(svg.querySelectorAll("path"));
      const close = (a: number, b: number) => Math.abs(a - b) <= 1;
      const shortcuts = roots.map((root) => paths.find((path) => {
        const start = path.getPointAtLength(0);
        const end = path.getPointAtLength(path.getTotalLength());
        return close(start.x, root.x) && close(start.y, root.bottom) && close(end.y, current.top);
      })!);
      const ports = shortcuts.map((path) => path.getPointAtLength(path.getTotalLength()).x);
      return {
        ranksAligned: roots.every((root) => root.top === roots[0].top) &&
          [roots[0], ...middle, current].every((row, i, rows) => i === 0 || rows[i - 1].bottom < row.top),
        fits: scroller.scrollWidth === scroller.clientWidth && document.documentElement.scrollWidth <= window.innerWidth &&
          [...roots, ...middle, current].every(({ left, right }) => left >= 0 && right <= origin.width) &&
          paths.every((path) => {
            const { x, y, width, height } = path.getBBox();
            return x > 0 && y > 0 && x + width < origin.width && y + height < origin.height;
          }),
        straightSides: [0, 2].map((index) => {
          const path = shortcuts[index];
          const start = path.getPointAtLength(0);
          const point = path.getPointAtLength(middle[2].bottom - start.y);
          return close(point.x, start.x) && close(point.y, middle[2].bottom);
        }),
        distinctPorts: new Set(ports).size === roots.length && ports.every((x) => x > current.left && x < current.right),
        avoidsCards: shortcuts.every((path) => {
          const length = path.getTotalLength();
          for (let distance = 0; distance < length; distance += 1) {
            const { x, y } = path.getPointAtLength(distance);
            if (middle.some(({ left, right, top, bottom }) => x > left && x < right && y > top && y < bottom)) return false;
          }
          return true;
        }),
        middleIsBlocked: middle.every(({ left, right }) => roots[1].x > left && roots[1].x < right),
      };
    });
    expect(geometry).toEqual({ ranksAligned: true, fits: true, straightSides: [true, true], distinctPorts: true, avoidsCards: true, middleIsBlocked: true });
  });
  test(`never draws two ancestry links on the same horizontal line in a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await page.goto("/?ancestry=crossing");
    await expect(page.locator(".gtv-ancestry-edge")).toHaveCount(6);

    const overlaps = await page.locator(".gtv-ancestry-edge").evaluateAll((paths) => {
      // The component only emits M, V, v, H and C commands; C (adjacent rows) has no horizontal run.
      const horizontals = paths.flatMap((path, link) => {
        const tokens = path.getAttribute("d")!.match(/[MVvHC][^MVvHC]*/g)!;
        let x = 0;
        let y = 0;
        const runs: { link: number; y: number; from: number; to: number }[] = [];
        for (const token of tokens) {
          const values = token.slice(1).trim().split(/[\s,]+/).map(Number);
          if (token[0] === "M") [x, y] = values;
          else if (token[0] === "V") y = values[0];
          else if (token[0] === "v") y += values[0];
          else if (token[0] === "H") {
            runs.push({ link, y, from: Math.min(x, values[0]), to: Math.max(x, values[0]) });
            x = values[0];
          } else if (token[0] === "C") [x, y] = values.slice(-2);
        }
        return runs;
      });
      return horizontals.flatMap((a, i) => horizontals.slice(i + 1).filter((b) =>
        a.link !== b.link && Math.abs(a.y - b.y) < 0.5 && Math.min(a.to, b.to) - Math.max(a.from, b.from) > 1,
      ).map((b) => [a, b]));
    });
    expect(overlaps).toEqual([]);
  });
  test(`keeps the ports of twenty parents apart on the selected genre in a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await page.goto("/?ancestry=fan");
    await expect(page.locator(".gtv-ancestry-edge")).toHaveCount(20);
    const ports = await page.locator(".gtv-ancestry-edge").evaluateAll((paths) =>
      paths.map((path) => (path as SVGPathElement).getPointAtLength((path as SVGPathElement).getTotalLength()).x).sort((a, b) => a - b),
    );
    const gaps = ports.slice(1).map((x, i) => x - ports[i]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2);
  });
}

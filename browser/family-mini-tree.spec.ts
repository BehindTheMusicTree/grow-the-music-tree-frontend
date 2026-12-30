import { expect, test } from "@playwright/test";

test("lays the Family children out as a compact column whose labels use its width", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto("/?family");
  const panel = page.getByRole("region", { name: "Parent + 47 children" });
  await expect(panel.getByRole("list", { name: "Children" }).getByRole("listitem")).toHaveCount(47);

  const geometry = await panel.evaluate((section) => {
    const box = (element: Element) => element.getBoundingClientRect();
    const items = Array.from(section.querySelectorAll(".gtv-info-panel-mini-tree-children li"));
    const dots = items.map((item) => box(item.querySelector(".gtv-info-panel-mini-dot")!));
    const label = (name: string) => {
      const item = items.find((entry) => entry.textContent === name)!;
      const element = item.querySelector(".gtv-info-panel-mini-label")!;
      return { box: box(element), lineHeight: parseFloat(getComputedStyle(element).lineHeight) };
    };
    const short = label("African hip-hop");
    const long = label("Regional hip-hop scenes of the Americas");
    const current = box(section.querySelector(".gtv-info-panel-mini-tree-current .gtv-info-panel-mini-dot")!);
    return {
      shortOnOneLine: Math.round(short.box.height) <= Math.ceil(short.lineHeight),
      longWraps: short.box.height < long.box.height,
      longInsidePanel: long.box.right <= box(section.querySelector(".gtv-info-panel-mini-tree")!).right,
      // 0.25rem above and below each chip; a coarse pointer only grows the chip to its touch target.
      rowPadding: Math.round(box(items[1]).height - box(items[1].querySelector("button")!).height),
      dotsEvenlySpaced: new Set(dots.slice(1, 10).map((dot, i) => Math.round(dot.top - dots[i].top))).size === 1,
      nodeNearTop: current.top > dots[0].top && current.top <= dots[0].top + 120,
    };
  });
  expect(geometry).toEqual({ shortOnOneLine: true, longWraps: true, longInsidePanel: true, rowPadding: 8, dotsEvenlySpaced: true, nodeNearTop: true });
});

test("centers each child's label block on its dot, on one or several lines", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto("/?family");
  const panel = page.getByRole("region", { name: "Parent + 47 children" });
  await expect(panel.getByRole("list", { name: "Children" }).getByRole("listitem")).toHaveCount(47);

  const offsets = await panel.evaluate((section) =>
    Array.from(section.querySelectorAll(".gtv-info-panel-mini-tree-children li"), (item) => {
      const center = (element: Element) => {
        const box = element.getBoundingClientRect();
        return box.top + box.height / 2;
      };
      const label = item.querySelector(".gtv-info-panel-mini-label")!;
      const lines = Math.round(label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight));
      const dot = item.querySelector(".gtv-info-panel-mini-dot")!;
      // The row's top padding is 0.25rem: a one-line child's dot stays there, however tall the touch target is.
      return { lines, offset: center(label) - center(dot), dotFromTop: dot.getBoundingClientRect().top - item.getBoundingClientRect().top };
    }),
  );
  expect(offsets.some((entry) => entry.lines > 1)).toBe(true);
  for (const entry of offsets) {
    expect(Math.abs(entry.offset)).toBeLessThan(1);
    if (entry.lines === 1) expect(entry.dotFromTop).toBeLessThan(8);
  }
});

for (const width of ["grow", "narrow"]) {
  test(`centers the selected dot and connects relatives with curves in a ${width} panel`, async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await page.goto("/?family");
    // Consumers such as Grow load Tailwind's preflight, which makes every box border-box.
    await page.addStyleTag({ content: "*, ::before, ::after { box-sizing: border-box; }" });
    await page.getByLabel("Panel width").selectOption(width);

    const layout = (name: string) =>
      page.getByRole("region", { name }).evaluate((section) => {
        const tree = section.querySelector(".gtv-info-panel-mini-tree")!.getBoundingClientRect();
        const dots = Array.from(section.querySelectorAll("li .gtv-info-panel-mini-dot"), (dot) => dot.getBoundingClientRect());
        const nodeElement = section.querySelector(".gtv-info-panel-mini-tree-node")!;
        const node = nodeElement.getBoundingClientRect();
        const labels = Array.from(section.querySelectorAll(".gtv-info-panel-mini-label")).map((element) =>
          element.getBoundingClientRect(),
        );
        const current = nodeElement.querySelector(".gtv-info-panel-mini-dot")!.getBoundingClientRect();
        const svg = section.querySelector(".gtv-family-links")!;
        const origin = svg.getBoundingClientRect();
        const paths = Array.from(svg.querySelectorAll("path"));
        const meets = (point: DOMPoint, dot: DOMRect) =>
          Math.abs(point.y + origin.top - dot.top - dot.height / 2) < 1 &&
          Math.abs(Math.abs(point.x + origin.left - dot.left - dot.width / 2) - dot.width / 2) < 1;
        const tops = dots.map((dot) => dot.top).sort((a, b) => a - b);
        const middle = (tops[Math.floor(tops.length / 2)] + tops[Math.floor((tops.length - 1) / 2)]) / 2;
        const expected = Math.min(tops[0] + 120, middle);
        return {
          nodeColumn: [Math.round(node.left - tree.left), Math.round(node.width)],
          centered: Math.abs(current.top - expected) < 1,
          connectorsMeetDots: paths.length === dots.length && paths.every((path, i) =>
            path.getAttribute("d")!.includes("C") && meets(path.getPointAtLength(0), dots[i]) && meets(path.getPointAtLength(path.getTotalLength()), current)),
          labelsInside: labels.every((label) => label.left >= tree.left && label.right <= tree.right),
        };
      });

    const names = ["Parent + 47 children", "Root (no parent) + 12 children", "Three parents with long names", "Leaf (parent, no children)"];
    const layouts = await Promise.all(names.map(layout));
    for (const result of layouts) {
      expect(result).toEqual({ nodeColumn: layouts[0].nodeColumn, centered: true, connectorsMeetDots: true, labelsInside: true });
    }
  });
}

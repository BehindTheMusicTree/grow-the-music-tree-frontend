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
      nodeOnFirstChildRow: Math.round(current.top - dots[0].top),
    };
  });
  expect(geometry).toEqual({ shortOnOneLine: true, longWraps: true, longInsidePanel: true, rowPadding: 8, dotsEvenlySpaced: true, nodeOnFirstChildRow: 0 });
});

for (const width of ["grow", "narrow"]) {
  test(`keeps the three columns and the first dots aligned in a ${width} panel`, async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await page.goto("/?family");
    // Consumers such as Grow load Tailwind's preflight, which makes every box border-box.
    await page.addStyleTag({ content: "*, ::before, ::after { box-sizing: border-box; }" });
    await page.getByLabel("Panel width").selectOption(width);

    const layout = (name: string) =>
      page.getByRole("region", { name }).evaluate((section) => {
        const tree = section.querySelector(".gtv-info-panel-mini-tree")!.getBoundingClientRect();
        const dots = Array.from(section.querySelectorAll(".gtv-info-panel-mini-tree li:first-child, .gtv-info-panel-mini-tree-node"))
          .map((element) => element.querySelector(".gtv-info-panel-mini-dot")!.getBoundingClientRect());
        const nodeElement = section.querySelector(".gtv-info-panel-mini-tree-node")!;
        const node = nodeElement.getBoundingClientRect();
        const labels = Array.from(section.querySelectorAll(".gtv-info-panel-mini-label")).map((element) =>
          element.getBoundingClientRect(),
        );
        const connectorMeetsDot = (element: Element, pseudo: "::before" | "::after") => {
          const styles = getComputedStyle(element, pseudo);
          if (styles.content === "none") return true;
          const dot = element.querySelector(".gtv-info-panel-mini-dot")!.getBoundingClientRect();
          return Math.round(element.getBoundingClientRect().top + parseFloat(styles.top)) === Math.round(dot.top + dot.height / 2);
        };
        const connectorsMeetDots = [
          ...Array.from(section.querySelectorAll(".gtv-info-panel-mini-tree-parent li:first-child"), (element) =>
            connectorMeetsDot(element, "::before"),
          ),
          ...["::before", "::after"].map((pseudo) => connectorMeetsDot(nodeElement, pseudo as "::before" | "::after")),
          ...Array.from(section.querySelectorAll(".gtv-info-panel-mini-tree-children li:first-child"), (element) =>
            connectorMeetsDot(element, "::before"),
          ),
        ];
        return {
          nodeColumn: [Math.round(node.left - tree.left), Math.round(node.width)],
          firstDotTops: new Set(dots.map((dot) => Math.round(dot.top))).size,
          connectorsMeetDots: connectorsMeetDots.every(Boolean),
          labelsInside: labels.every((label) => label.left >= tree.left && label.right <= tree.right),
        };
      });

    const names = ["Parent + 47 children", "Root (no parent) + 12 children", "Three parents with long names", "Leaf (parent, no children)"];
    const layouts = await Promise.all(names.map(layout));
    for (const result of layouts) {
      expect(result).toEqual({ nodeColumn: layouts[0].nodeColumn, firstDotTops: 1, connectorsMeetDots: true, labelsInside: true });
    }
  });
}

import { expect, test } from "@playwright/test";

test("lays the Family children out as a compact column whose labels use its width", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto("/?family");
  const panel = page.getByRole("region", { name: "Parent + 47 children" });
  await expect(panel.getByRole("listitem")).toHaveCount(47);

  const geometry = await panel.evaluate((section) => {
    const box = (element: Element) => element.getBoundingClientRect();
    const items = Array.from(section.querySelectorAll(".gtv-info-panel-children-list li"));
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
      childrenOffset: Math.round(box(items[0]).left - current.right),
    };
  });
  expect(geometry).toEqual({ shortOnOneLine: true, longWraps: true, longInsidePanel: true, rowPadding: 8, dotsEvenlySpaced: true, childrenOffset: 36 });
});

for (const width of ["grow", "narrow"]) {
  test(`keeps a parentless node's label inside a ${width} panel beside a wide children column`, async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await page.goto("/?family");
    // Consumers such as Grow load Tailwind's preflight, which makes every box border-box.
    await page.addStyleTag({ content: "*, ::before, ::after { box-sizing: border-box; }" });
    await page.getByLabel("Panel width").selectOption(width);
    const panel = page.getByRole("region", { name: "Root (no parent) + 12 children" });
    await expect(panel.getByRole("listitem")).toHaveCount(12);

    const bounds = await panel.evaluate((section) => {
      const tree = section.querySelector(".gtv-info-panel-mini-tree")!.getBoundingClientRect();
      const label = section.querySelector(".gtv-info-panel-mini-tree-node .gtv-info-panel-mini-label")!.getBoundingClientRect();
      const longest = Array.from(section.querySelectorAll(".gtv-info-panel-children-list .gtv-info-panel-mini-label"))
        .map((element) => element.getBoundingClientRect().right);
      return { labelInside: label.left >= tree.left, childrenInside: Math.max(...longest) <= tree.right };
    });
    expect(bounds).toEqual({ labelInside: true, childrenInside: true });

    const header = panel.getByRole("button", { name: "Family" });
    await header.scrollIntoViewIfNeeded();
    const headerBox = (await header.boundingBox())!;
    const titleBox = (await panel.locator(".gtv-info-panel-mini-tree-children-title").boundingBox())!;
    expect(titleBox.y).toBeGreaterThanOrEqual(headerBox.y + headerBox.height);
    // Real mouse clicks: a locator click would fail on the overlay rather than reproduce it.
    // Each position starts expanded: a collapsed section no longer renders the title that could cover it.
    for (const ratio of [0.98, 0.5]) {
      for (const expanded of ["false", "true"]) {
        const box = (await header.boundingBox())!;
        await page.mouse.click(box.x + box.width * ratio, box.y + box.height / 2);
        await expect(header).toHaveAttribute("aria-expanded", expanded);
      }
    }
  });
}

for (const width of ["grow", "narrow"]) {
  test(`keeps three parents with long names apart and inside a ${width} panel`, async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await page.goto("/?family");
    await page.getByLabel("Panel width").selectOption(width);
    const panel = page.getByRole("region", { name: "Three parents with long names" });
    const parents = panel.getByRole("list", { name: "Parents" }).getByRole("button");
    await expect(parents).toHaveCount(3);

    const geometry = await panel.evaluate((section) => {
      const boxes = Array.from(section.querySelectorAll(".gtv-info-panel-parents-list li")).map((item) =>
        item.getBoundingClientRect(),
      );
      const tree = section.querySelector(".gtv-info-panel-mini-tree")!.getBoundingClientRect();
      const bounds = section.getBoundingClientRect();
      return {
        overlap: boxes.some((a, i) =>
          boxes.slice(i + 1).some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom),
        ),
        inside: boxes.every((box) => box.left >= bounds.left && box.right <= bounds.right),
        aboveNode: boxes.every((box) => box.bottom <= tree.top),
      };
    });
    expect(geometry).toEqual({ overlap: false, inside: true, aboveNode: true });
  });
}

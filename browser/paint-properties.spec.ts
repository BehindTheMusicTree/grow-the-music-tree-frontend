import { expect, test } from "@playwright/test";
import { openControl } from "./control-fixture";

// Phone drag jank of the Grow sheet (grow#870): on a Redmi Note 9 Pro, every presented frame of a drag
// over the pop/core wheel re-paints ~1,700 node groups, each carrying a transform attribute, and
// ~3,400 links and dots under a selection's dimming. Desktop frames stay clean, so this guard asserts
// on the cause: no per-node transform on the groups (positions live on the children), no filter on the
// unmuted groups and links (muted groups keep their CSS filter; the control fixture has none), and no CSS opacity on links and no more opacity-dimmed nodes than the reference (f291284).

// Links fade through stroke-opacity; the nodes still fade through opacity (reference f291284: 1,726).
const MAX_DIMMED_LINKS = 0;
const MAX_DIMMED_NODES = 1726;

test.beforeEach(async ({ page }) => {
  await openControl(page);
  await expect(page.locator("g.node .gtv-node-dot").first()).toBeAttached();
  await page.waitForTimeout(1500);
});

test("the pop/core wheel paints no per-node transform, filter or extra dimmed layer under a selection", async ({ page }) => {
  await page.locator("g.node .gtv-node-dot").nth(40).dispatchEvent("click");
  await page.waitForTimeout(1200);

  const counts = await page.evaluate(() => {
    const count = (elements: Iterable<Element>, predicate: (element: Element) => boolean) =>
      [...elements].filter(predicate).length;
    const nodes = document.querySelectorAll(".gtv-wheel-pop-layer g.node");
    const groups = document.querySelectorAll("g.node, g.gtv-root-label");
    const links = document.querySelectorAll("path.gtv-link");
    const style = (element: Element) => getComputedStyle(element);
    return {
      nodes: nodes.length,
      transformedGroups: count(groups, (element) => element.hasAttribute("transform")),
      filtered: count([...groups, ...links], (element) => style(element).filter !== "none"),
      dimmedLinks: count(links, (element) => style(element).opacity !== "1"),
      dimmedNodes: count(nodes, (element) => style(element).opacity !== "1"),
      dimmedLinkPaths: document.querySelectorAll("path.gtv-link--dimmed").length,
    };
  });

  expect(counts.nodes).toBeGreaterThan(1000);
  expect(counts.transformedGroups).toBe(0);
  expect(counts.filtered).toBe(0);
  expect(counts.dimmedLinkPaths).toBeGreaterThan(0);
  expect(counts.dimmedLinks).toBeLessThanOrEqual(MAX_DIMMED_LINKS);
  expect(counts.dimmedNodes).toBeLessThanOrEqual(MAX_DIMMED_NODES);
});

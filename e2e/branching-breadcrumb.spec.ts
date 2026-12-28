import { expect, test, type Page } from "@playwright/test";
import { installJourneyWorld, journey, journeyNames, zoomableJourneyTree } from "./support/journeys";

let unstubbed: string[] = [];

const occurrencePath = [journey.rock, journey.left, journey.pop].join(".");

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installJourneyWorld(page, { tree: zoomableJourneyTree }));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

async function openZoomed(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto(`/?genre=${journey.pop}&path=${occurrencePath}&zoom=${occurrencePath}`);
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs).toBeVisible();
  return crumbs;
}

async function expectWheelAt(page: Page, point: { x: number; y: number }) {
  await expect.poll(() => page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest(".gtv-wheel-container") != null,
    point,
  )).toBe(true);
}

test("the zoomed wheel draws both paths to a genre and follows the clicked parent", async ({ page }) => {
  const crumbs = await openZoomed(page, 1280, 800);
  await expect(crumbs.getByRole("button", { name: journeyNames.rock })).toHaveCount(1);
  await expect(crumbs.getByRole("button", { name: journeyNames.pop })).toHaveCount(1);
  await expect(crumbs.getByRole("button", { name: journeyNames.left })).toBeVisible();
  const trail = (await crumbs.boundingBox())!;
  await expectWheelAt(page, { x: trail.x + trail.width - 2, y: trail.y + trail.height / 2 });

  await crumbs.getByRole("button", { name: journeyNames.right }).click();
  const zoomedOn = [journey.rock, journey.right].join(".");
  await expect.poll(() => new URL(page.url()).searchParams.get("zoom")).toBe(zoomedOn);
  await expect(crumbs.getByRole("button", { name: journeyNames.right })).toHaveAttribute("aria-current", "page");
  expect(new URL(page.url()).searchParams.get("zoom")).toBe(zoomedOn);
});

test("on a phone the other path opens on demand, below the search", async ({ page }) => {
  const crumbs = await openZoomed(page, 375, 812);
  await expect(crumbs.getByRole("button", { name: journeyNames.left })).toBeVisible();
  await expect(crumbs.getByRole("button", { name: journeyNames.right })).toHaveCount(0);

  await crumbs.getByRole("button", { name: "Alternative paths" }).click();
  await expect(crumbs.getByRole("button", { name: journeyNames.right })).toBeVisible();
  await expect(crumbs.getByRole("button", { name: journeyNames.rock })).toHaveCount(1);
  await expect(crumbs.getByRole("button", { name: journeyNames.pop })).toHaveCount(1);

  const search = (await page.getByRole("combobox").boundingBox())!;
  const trail = (await crumbs.boundingBox())!;
  expect(trail.y).toBeGreaterThanOrEqual(search.y + search.height);
  await expectWheelAt(page, { x: trail.x + trail.width / 2, y: (search.y + search.height + trail.y) / 2 });
});

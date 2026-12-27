import { expect, test, type Page } from "@playwright/test";
import { installApi } from "./support/api";
import { ids, names } from "./support/fixtures";
import { dragSheet, expectSheetPosition } from "./support/touch";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installApi(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

async function openJazz(page: Page, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto(`/?genre=${ids.jazz}`);
}

async function headerPaddingTop(page: Page) {
  return page.locator("[data-detail-panel] header").first()
    .evaluate((el) => getComputedStyle(el).paddingTop);
}

function centerOf(box: { x: number; y: number; width: number; height: number } | null) {
  if (!box) throw new Error("search has no bounding box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

for (const width of [390, 639, 640, 767]) {
  test(`a full sheet covers the search row and keeps the header compact at ${width}px`, async ({ page }) => {
    await openJazz(page, width);
    const search = page.getByRole("combobox");
    const handle = page.getByRole("button", { name: "Resize panel", exact: true });
    const close = page.getByRole("button", { name: "Close", exact: true });
    // Below md the name moves to the panel header, so the search stays empty and the header offers Close.
    await expect(page.getByRole("heading", { name: names.jazz, exact: true })).toBeVisible();
    await expect(search).toHaveValue("");
    await expect(close).toBeVisible();
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    const peekPadding = await headerPaddingTop(page);
    const point = centerOf(await search.boundingBox());
    await handle.click();
    await expect(handle).toHaveAttribute("aria-expanded", "true");
    // The full sheet covers the search row: it stays mounted and visible, and the panel is hit at its former position.
    await expect(search).toBeVisible();
    // The sheet animates its height to full after the click: hit-test only once it has settled.
    await expect.poll(async () => (await page.locator("[data-detail-panel]").boundingBox())!.y).toBeLessThanOrEqual(1);
    expect(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest("[data-detail-panel]")), point)).toBe(true);
    expect(await headerPaddingTop(page)).toBe(peekPadding);
    await expect(page.getByRole("button", { name: "Extend panel", exact: true })).toHaveCount(0);
    await expect(close).toBeVisible();
    await expect(handle).toBeVisible();
    await handle.click();
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    await expect(search).toBeVisible();
  });
}

test("closing a full sheet restores the search row", async ({ page }) => {
  await openJazz(page, 390);
  const search = page.getByRole("combobox");
  await page.getByRole("button", { name: "Resize panel", exact: true }).click();
  await expect(search).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("heading", { name: names.jazz, exact: true })).toBeHidden();
  await expect(search).toBeVisible();
});

test("a full sheet keeps the search row when the viewport passes 768px", async ({ page }) => {
  await openJazz(page, 390);
  const search = page.getByRole("combobox");
  await page.getByRole("button", { name: "Resize panel", exact: true }).click();
  await expect(search).toBeVisible();
  await page.setViewportSize({ width: 800, height: 844 });
  await expect(search).toBeVisible();
  await expect(search).toHaveValue(names.jazz);
  await expect(page.getByRole("button", { name: "Close panel", exact: true })).toBeVisible();
});

test("the selected genre's name stays in the search field from md up", async ({ page }) => {
  await openJazz(page, 768);
  await expect(page.getByRole("combobox")).toHaveValue(names.jazz);
  await expect(page.getByRole("button", { name: "Close panel", exact: true })).toBeVisible();
});

test.describe("touch drag", () => {
  test.use({ hasTouch: true });

  test("dragging the sheet up covers the search field, which keeps its query and focus", async ({ page }) => {
    await page.route("**/api/grow-proxy/artists/search/**", (route) => route.fulfill({ json: { results: [] } }));
    await page.route("**/api/grow-proxy/library/songs/search/**", (route) => route.fulfill({ json: { results: [] } }));
    await openJazz(page, 390);
    const panel = page.locator("[data-detail-panel]");
    const grabber = panel.getByRole("button", { name: "Resize panel", exact: true });
    const search = page.getByRole("combobox");
    await search.fill("jaz");
    await search.focus();
    await expect(search).toBeFocused();
    const point = centerOf(await search.boundingBox());
    const hitPanel = () => page.evaluate(
      ({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest("[data-detail-panel]")),
      point,
    );

    await dragSheet(page, grabber, "top", async () => {
      await expect.poll(hitPanel).toBe(true);
    });
    await expectSheetPosition(page, "full");
    await expect.poll(async () => (await panel.boundingBox())!.y).toBeLessThanOrEqual(1);
    await expect(search).toBeVisible();
    await expect(search).toHaveValue("jaz");
    expect(await hitPanel()).toBe(true);
    await page.screenshot({ path: test.info().outputPath("raised-sheet.png") });

    await dragSheet(page, grabber, 700, async () => {
      await expect.poll(hitPanel).toBe(false);
    });
    await expect(panel).not.toHaveAttribute("data-sheet-position", "full");
    await expect(search).toBeVisible();
    await expect(search).toHaveValue("jaz");
    expect(await hitPanel()).toBe(false);
  });
});

test.describe("touch landscape", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true });

  for (const path of ["/", "/map"]) {
    test(`${path}: a full sheet hides the search field and offers no extend control`, async ({ page }) => {
      await page.goto(`${path}?genre=${ids.punk}`);
      const panel = page.locator("[data-detail-panel]");
      const search = page.getByRole("combobox");
      await expect(search).toBeVisible();
      await panel.getByRole("button", { name: "Resize panel", exact: true }).click();
      await expect(panel).toHaveAttribute("data-sheet-position", "full");
      await expect(panel.getByRole("button", { name: "Extend panel", exact: true })).toHaveCount(0);
      await expect(search).toBeHidden();
    });
  }
});

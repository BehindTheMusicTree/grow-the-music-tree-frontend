import { expect, test, type Page } from "@playwright/test";
import { installApi } from "./support/api";
import { ids, names } from "./support/fixtures";
import { APP_TITLE, expectState } from "./support/invariants";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installApi(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

const worldToggle = (page: Page) => page.getByRole("button", { name: "World subtree", exact: true });
const param = (page: Page, key: string) => new URL(page.url()).searchParams.get(key);
const historyLength = (page: Page) => page.evaluate(() => history.length);

test("the World toggle collapses and expands the subtree without reloading or adding history", async ({ page }) => {
  await page.goto("/");
  await expectState(page, { title: APP_TITLE });
  await page.evaluate(() => {
    (window as unknown as { marker: string }).marker = "kept";
  });
  await expect(worldToggle(page)).toHaveAttribute("aria-pressed", "false");

  const tree = page.locator(".tree-container");
  const box = (await tree.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 60, { steps: 8 });
  await page.mouse.up();
  await page.mouse.wheel(0, -300);
  // The zoom commits its view after its animation settles, so wait until the value stops changing before toggling.
  let previousView: string | null = null;
  await expect
    .poll(
      () => {
        const view = param(page, "view");
        const settled = view !== null && view === previousView;
        previousView = view;
        return settled;
      },
      { message: "view settled after pan and zoom", intervals: [500] },
    )
    .toBe(true);

  const before = await historyLength(page);
  await worldToggle(page).click();
  await expect(worldToggle(page)).toHaveAttribute("aria-pressed", "true");
  expect(param(page, "view")).toBeNull();
  await worldToggle(page).click();
  await expect(worldToggle(page)).toHaveAttribute("aria-pressed", "false");
  expect(param(page, "view")).toBeNull();

  expect(await historyLength(page)).toBe(before);
  expect(await page.evaluate(() => (window as unknown as { marker: string }).marker)).toBe("kept");
});

test("a direct link to a World descendant opens the subtree", async ({ page }) => {
  await page.goto(`/?genre=${ids.andes}`);
  await expectState(page, { title: APP_TITLE, panel: names.andes });
  await expect(worldToggle(page)).toHaveAttribute("aria-pressed", "true");
});

test("collapsing the subtree drops a selected or zoomed descendant from the URL", async ({ page }) => {
  await page.goto(`/?genre=${ids.andes}&zoom=${ids.andes}`);
  await expectState(page, { title: APP_TITLE, panel: names.andes });

  const before = await historyLength(page);
  await worldToggle(page).click();
  await expect(worldToggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => param(page, "genre"), { message: "genre left the URL" }).toBeNull();
  expect(param(page, "zoom")).toBeNull();
  expect(await historyLength(page)).toBe(before);
  await expectState(page, { title: APP_TITLE });
});

test("going back restores a World descendant opened from the URL", async ({ page }) => {
  await page.goto(`/?genre=${ids.andes}`);
  await expectState(page, { title: APP_TITLE, panel: names.andes });

  await page.getByRole("link", { name: "Region map" }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/map");
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("genre") === ids.andes);
  await expect(worldToggle(page)).toHaveAttribute("aria-pressed", "true");
  await expectState(page, { title: APP_TITLE, panel: names.andes });
});

import { expect, test, type Page } from "@playwright/test";
import { installApi } from "./support/api";
import { ids } from "./support/fixtures";
import { APP_TITLE, expectState, expectUrlInvariants } from "./support/invariants";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installApi(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

const worldToggle = (page: Page) => page.getByRole("button", { name: "World subtree", exact: true });
const param = (page: Page, key: string) => new URL(page.url()).searchParams.get(key);
const toMap = (page: Page) => page.getByRole("link", { name: "Region map" }).click();
const toTree = (page: Page) => page.getByRole("link", { name: "GrowTheMusicTree home" }).click();

test("the World subtree choice survives a Tree → Map → Tree round trip", async ({ page }) => {
  await page.goto("/");
  await expectState(page, { title: APP_TITLE });
  await worldToggle(page).click();
  await expect(worldToggle(page)).toHaveAttribute("aria-pressed", "true");

  await toMap(page);
  await expect(page).toHaveURL((url) => url.pathname === "/map");
  await toTree(page);
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect(worldToggle(page)).toHaveAttribute("aria-pressed", "true");

  await worldToggle(page).click();
  await expect(worldToggle(page)).toHaveAttribute("aria-pressed", "false");
  await toMap(page);
  await expect(page).toHaveURL((url) => url.pathname === "/map");
  await toTree(page);
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect(worldToggle(page)).toHaveAttribute("aria-pressed", "false");
});

test("the tree zoom focus and viewport return with the Tree link and stay off the map URL", async ({ page }) => {
  await page.goto(`/?zoom=${ids.rock}&view=0.50,0.50,2.00`);
  await expectState(page, { title: APP_TITLE });
  // Wait until the viewport stops changing, so the value compared below is the settled one.
  let previousView: string | null = null;
  await expect
    .poll(
      () => {
        const view = param(page, "view");
        const settled = view !== null && view === previousView;
        previousView = view;
        return settled;
      },
      { message: "view settled before leaving the tree", intervals: [500] },
    )
    .toBe(true);
  const viewBefore = param(page, "view");

  await toMap(page);
  await expect(page).toHaveURL((url) => url.pathname === "/map");
  await expectUrlInvariants(page);

  await toTree(page);
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect.poll(() => param(page, "zoom"), { message: "zoom focus returned" }).toBe(ids.rock);
  expect(param(page, "view")).toBe(viewBefore);
  await expectUrlInvariants(page);
});

import { expect, test, type Page } from "@playwright/test";
import { installJourneyWorld, journey, journeyNames } from "./support/journeys";

const param = (page: Page, key: string) => new URL(page.url()).searchParams.get(key);
const toMap = async (page: Page) => {
  await page.getByRole("link", { name: "Region map" }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/map");
};
const toTree = async (page: Page) => {
  await page.getByRole("link", { name: "GrowTheMusicTree home" }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
};

test("a genre with two placements keeps the chosen one, then the chosen layout, across the map", async ({ page }) => {
  const { unstubbed } = await installJourneyWorld(page);
  const rightPath = [journey.rock, journey.right, journey.pop].join(".");
  await page.goto(`/?genre=${journey.pop}`);

  const placements = page.getByRole("region", { name: "Placements" });
  await expect(placements.getByRole("listitem")).toHaveCount(2);
  expect(param(page, "path")).toBeNull();
  await placements
    .getByRole("button", { name: [journeyNames.rock, journeyNames.right, journeyNames.pop].join(" › ") })
    .click();
  await expect.poll(() => param(page, "path")).toBe(rightPath);

  await toMap(page);
  await toTree(page);
  await expect.poll(() => param(page, "path")).toBe(rightPath);
  await expect(placements.locator('[aria-current="true"]')).toContainText(journeyNames.right);

  await page.getByRole("button", { name: "Merged layout" }).click();
  await expect.poll(() => param(page, "layout")).toBe("merged");
  expect(param(page, "path")).toBeNull();

  await toMap(page);
  await toTree(page);
  await expect.poll(() => param(page, "layout")).toBe("merged");
  expect(param(page, "genre")).toBe(journey.pop);
  await expect(placements.getByRole("listitem")).toHaveCount(2);
  await expect(placements.getByRole("button")).toHaveCount(0);
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

for (const { screen, width, height, mobile } of [
  { screen: "a wide screen", width: 1280, height: 800, mobile: false },
  { screen: "a narrow screen", width: 390, height: 844, mobile: true },
]) {
  test.describe(`on ${screen}`, () => {
    test.use({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });

    for (const parent of ["left", "right"] as const) {
      test(`the wheel selects the occurrence under the ${parent} branch only`, async ({ page }) => {
        const { unstubbed } = await installJourneyWorld(page);
        const paths = {
          left: [journey.rock, journey.left, journey.pop].join("."),
          right: [journey.rock, journey.right, journey.pop].join("."),
        };
        await page.goto("/");
        for (const path of Object.values(paths)) await expect(page.locator(`[id="group-${path}"]`)).toBeVisible();

        await expect(page.locator(".gtv-wheel-skeleton-svg")).toHaveCount(0);
        // The dot sits under its transparent hit area, which fails Playwright's hit target check.
        const dot = page.locator(`[id="group-${paths[parent]}"] circle`).last();
        await (mobile ? dot.tap({ force: true }) : dot.click({ force: true }));

        await expect.poll(() => param(page, "path")).toBe(paths[parent]);
        expect(param(page, "genre")).toBe(journey.pop);
        const placements = page.getByRole("region", { name: "Placements" });
        await expect(placements.getByRole("listitem")).toHaveCount(2);
        await expect(placements.locator('[aria-current="true"]')).toHaveCount(1);
        await expect(placements.locator('[aria-current="true"]')).toContainText(journeyNames[parent]);
        expect(unstubbed, "API calls with no stub").toEqual([]);
      });
    }
  });
}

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

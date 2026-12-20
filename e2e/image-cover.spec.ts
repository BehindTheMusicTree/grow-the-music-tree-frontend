import { expect, test, type Locator, type Page } from "@playwright/test";
import { installJourneyWorld, journey, journeyNames } from "./support/journeys";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installJourneyWorld(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

async function loadedCover(page: Page, name: string) {
  const cover = page.locator("[data-panel-cover]");
  await expect(cover.getByRole("img", { name, exact: true })).toBeVisible();
  await expect.poll(() => cover.locator("img").evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  const caption = cover.getByRole("figure").locator("figcaption");
  await expect(caption.getByRole("link", { name: journeyNames.credit })).toHaveCount(1);
  await expect(page.getByRole("link", { name: journeyNames.credit })).toHaveCount(1);
  await expect(async () => {
    const gap = await cover.getByRole("figure").evaluate((figure) => {
      const image = figure.querySelector("img");
      const caption = figure.querySelector("figcaption");
      if (!image || !caption) throw new Error("Cover must contain an image and caption");
      return caption.getBoundingClientRect().top - image.getBoundingClientRect().bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(8);
  }).toPass();
  return cover;
}

// Below md the picked name moves to the panel header, so the search field clears.
async function selectGenre(search: Locator, page: Page, name: string, mobile: boolean) {
  await search.fill(name);
  await page.getByRole("option", { name, exact: true }).click();
  await expect(search).toHaveValue(mobile ? "" : name);
}

for (const mobile of [false, true]) {
  test.describe(mobile ? "mobile" : "desktop", () => {
    // The mobile journey was a touch device project before the playground was removed.
    test.use({ isMobile: mobile, hasTouch: mobile });

    test("genre cover scrolls beneath interactive search and clears across cached navigation", async ({ page }) => {
      await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 });
      await page.goto(`/?genre=${journey.pop}`);
      const search = page.getByRole("combobox", { name: /Search/ });
      await expect(search).toHaveValue(mobile ? "" : journeyNames.pop);
      const cover = await loadedCover(page, journeyNames.pop);
      const panel = page.locator("[data-detail-panel]");
      const scroll = page.locator("[data-panel-cover-scroll]");
      if (mobile) {
        const resize = panel.getByRole("button", { name: "Resize panel", exact: true });
        await resize.click();
        await expect(resize).toHaveAttribute("aria-expanded", "true");
      } else {
        await page.getByRole("button", { name: "Extend panel", exact: true }).click();
        await expect(panel).toHaveAttribute("data-expanded", "true");
      }
      const coverBefore = await cover.boundingBox();
      expect(coverBefore).not.toBeNull();
      // A full mobile sheet covers the search row; it is checked again once the sheet is reduced.
      const searchBefore = mobile ? null : await search.boundingBox();
      if (mobile) {
        await expect(search).toBeVisible();
        // Visible is not enough: the sheet must be the element hit at the search centre.
        await expect.poll(async () => {
          const box = await search.boundingBox();
          return page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest("[data-detail-panel]")), {
            x: box!.x + box!.width / 2,
            y: box!.y + box!.height / 2,
          });
        }).toBe(true);
      } else {
        expect(searchBefore).not.toBeNull();
        // From md the cover starts behind the search.
        expect(searchBefore!.y).toBeGreaterThanOrEqual(coverBefore!.y);
        expect(searchBefore!.y + searchBefore!.height).toBeLessThan(coverBefore!.y + coverBefore!.height);
        await search.click();
        await expect(search).toBeFocused();
        await search.press("Escape");
      }

      await panel.getByRole("button", { name: "Show more", exact: true }).click();
      await expect(panel.getByRole("button", { name: "Show less", exact: true })).toBeVisible();
      await scroll.evaluate((element) => { element.scrollTop = 150; });
      await expect.poll(() => scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
      const coverAfter = await cover.boundingBox();
      expect(coverAfter!.y).toBeLessThan(coverBefore!.y - 100);
      if (searchBefore) {
        const searchAfter = await search.boundingBox();
        expect(Math.abs(searchAfter!.y - searchBefore.y)).toBeLessThan(2);
      }
      await scroll.evaluate((element) => { element.scrollTop = 0; });
      const credit = panel.getByRole("link", { name: journeyNames.credit });
      await credit.scrollIntoViewIfNeeded();
      await expect(credit).toBeVisible();
      await expect(credit).toHaveAttribute("href", /commons\.wikimedia\.org/);
      await expect(panel.getByRole("link", { name: "CC BY 4.0" })).toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0/");
      const showLess = panel.getByRole("button", { name: "Show less", exact: true });
      await showLess.scrollIntoViewIfNeeded();
      await expect(showLess).toBeInViewport({ ratio: 1 });
      await showLess.click();
      await expect(panel.getByRole("button", { name: "Show more", exact: true })).toBeVisible();

      if (mobile) {
        const resize = panel.getByRole("button", { name: "Resize panel", exact: true });
        await resize.click();
        await expect(resize).toHaveAttribute("aria-expanded", "false");
      } else {
        await page.getByRole("button", { name: "Shrink panel", exact: true }).click();
        await expect(panel).toHaveAttribute("data-expanded", "false");
      }
      await selectGenre(search, page, journeyNames.rock, mobile);
      await expect(page).toHaveURL(new RegExp(journey.rock));
      await expect(cover).toHaveCount(0);
      await expect(credit).toHaveCount(0);
      await expect(panel.getByText(/Imageless Rock summary/)).toBeVisible();
      await selectGenre(search, page, journeyNames.pop, mobile);
      await loadedCover(page, journeyNames.pop);
      await selectGenre(search, page, journeyNames.rock, mobile);
      await expect(cover).toHaveCount(0);
      await expect(credit).toHaveCount(0);
    });
  });
}

test("artist uses the shared cover and keeps its photo credit reachable", async ({ page }) => {
  await page.goto(`/?artist=${journey.artist}`);
  const cover = await loadedCover(page, journeyNames.artistName);
  const search = page.getByRole("combobox", { name: /Search/ });
  await expect(search).toHaveValue(journeyNames.artistName);
  const box = await cover.boundingBox();
  const searchBox = await search.boundingBox();
  expect(searchBox!.y).toBeGreaterThanOrEqual(box!.y);
  expect(searchBox!.y + searchBox!.height).toBeLessThan(box!.y + box!.height);
  const credit = page.getByRole("link", { name: journeyNames.credit });
  await credit.scrollIntoViewIfNeeded();
  await expect(credit).toBeVisible();
  await expect(page.getByRole("link", { name: "CC BY 4.0" })).toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0/");
});

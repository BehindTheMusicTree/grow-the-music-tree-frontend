import { expect, test } from "@playwright/test";
import { installApi } from "./support/api";
import { genreOverview, ids, selectionSongsPage, song } from "./support/fixtures";

const PLAYER_HEIGHT = 120;

// A cover image switches the panel to a layout where the header overlays the scrolled content.
const cover = {
  url: "https://upload.wikimedia.org/cover.svg",
  width: 600,
  height: 400,
  pageUrl: "https://commons.wikimedia.org/wiki/File:Cover.svg",
  author: "Author",
  license: "CC0",
  licenseUrl: null,
};

const songs = Array.from({ length: 40 }, (_, index) => ({
  ...song,
  uuid: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  title: `Listed song ${index + 1}`,
}));

test.beforeEach(async ({ page }) => {
  await installApi(page);
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: { user: { name: "Admin" }, expires: "2999-01-01T00:00:00.000Z" } }),
  );
  await page.route(/\/api\/grow-proxy\/library\/songs\/selection\/?(\?.*)?$/, (route) =>
    route.fulfill({ json: { ...selectionSongsPage, overallTotal: songs.length, results: songs } }),
  );
});

for (const viewport of [
  { name: "desktop", width: 1280, height: 720, player: 0 },
  // 64px is the mobile bottom navigation, under the docked player.
  { name: "phone", width: 390, height: 844, player: PLAYER_HEIGHT },
]) {
  for (const image of [null, cover]) {
    const layout = `${viewport.name}${image ? ", cover image" : ""}`;
    test(`genre panel: selection actions stay visible while scrolling the songs (${layout})`, async ({ page }) => {
      // The keyboard walk presses Tab a few hundred times.
      test.slow();
      if (image) {
        await page.route(image.url, (route) =>
          route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"/>' }),
        );
        await page.route(new RegExp(`/api/grow-proxy/genres/${ids.jazz}/overview/?(\\?.*)?$`), (route) =>
          route.fulfill({ json: { ...genreOverview("jazz"), image } }),
        );
      }
      await page.setViewportSize(viewport);
      await page.goto(`/?genre=${ids.jazz}`);
      if (viewport.player) {
        await page.evaluate((height) => document.documentElement.style.setProperty("--mobile-player-h", `${height}px`), viewport.player);
        await page.getByRole("button", { name: "Resize panel", exact: true }).press("Home");
      }
      if (image) await expect(page.locator("[data-panel-cover]")).toBeVisible();

      // Selecting a song in the middle of the list leaves songs on both sides of the viewport.
      await page.getByRole("checkbox", { name: `Select Listed song ${songs.length / 2}`, exact: true }).click();

      const visibleBottom = viewport.player ? viewport.height - 64 - viewport.player : viewport.height;
      for (const name of ["+ Link songs", "Move to…", "Unlink", "Clear selection"]) {
        const action = page.getByRole("button", { name, exact: true });
        await expect(action).toBeInViewport({ ratio: 1 });
        // Fails when the panel header, the search field or the player covers the button.
        await action.click({ trial: true });
        const box = (await action.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(visibleBottom);
      }

      // Tabbing down the list must not leave the focused row control behind the bar.
      const bar = (await page.getByRole("button", { name: "Clear selection", exact: true }).locator("..").elementHandle())!;
      await page.getByRole("checkbox", { name: "Select Listed song 1", exact: true }).focus();
      const last = page.getByRole("checkbox", { name: `Select Listed song ${songs.length}`, exact: true });
      const covered: string[] = [];
      for (let presses = 0; presses < songs.length * 8; presses++) {
        await page.keyboard.press("Tab");
        const focused = await bar.evaluate((barElement) => {
          const element = document.activeElement!;
          const name = element.getAttribute("aria-label") ?? element.textContent ?? "";
          return { name, overlap: element.getBoundingClientRect().bottom - barElement.getBoundingClientRect().top };
        });
        // Half a pixel absorbs subpixel layout.
        if (focused.overlap > 0.5) covered.push(`${focused.name}: ${Math.round(focused.overlap)}px`);
        if (focused.name === `Select Listed song ${songs.length}`) break;
      }
      await expect(last).toBeFocused();
      expect(covered).toEqual([]);
    });
  }
}

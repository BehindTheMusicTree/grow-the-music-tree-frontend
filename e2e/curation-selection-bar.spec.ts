import { expect, test } from "@playwright/test";
import { installApi } from "./support/api";
import { ids, selectionSongsPage, song } from "./support/fixtures";

const PLAYER_HEIGHT = 120;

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
  test(`genre panel: selection actions stay visible while scrolling the songs (${viewport.name})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(`/?genre=${ids.jazz}`);
    if (viewport.player) {
      await page.evaluate((height) => document.documentElement.style.setProperty("--mobile-player-h", `${height}px`), viewport.player);
      await page.getByRole("button", { name: "Resize panel", exact: true }).press("Home");
    }

    await page.getByRole("checkbox", { name: `Select Listed song ${songs.length}` }).click();

    const visibleBottom = viewport.player ? viewport.height - 64 - viewport.player : viewport.height;
    for (const name of ["Move to…", "Unlink"]) {
      const action = page.getByRole("button", { name, exact: true });
      await expect(action).toBeInViewport({ ratio: 1 });
      // Fails when the panel header or the player covers the button.
      await action.click({ trial: true });
      const box = (await action.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(visibleBottom);
    }
  });
}

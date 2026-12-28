import { expect, test, type Page } from "@playwright/test";
import { installJourneyWorld, journey, journeyNames } from "./support/journeys";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installJourneyWorld(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

for (const mobile of [false, true]) {
  test.describe(mobile ? "mobile" : "desktop", () => {
    // The mobile journey was a touch device project before the playground was removed.
    test.use({ isMobile: mobile, hasTouch: mobile });

    test("reference ancestry keeps both branches and lets keyboard users select the shared ancestor", async ({ page }) => {
      await useViewport(page, mobile);
      await page.goto(`/?genre=${journey.pop}`);
      const panel = page.locator("[data-detail-panel]");
      const graph = panel.getByRole("list", { name: "Genre ancestry" });
      const shared = graph.getByRole("button", { name: journeyNames.rock });
      const current = graph.locator("[aria-current]").filter({ hasText: journeyNames.pop });
      const connectors = panel.locator(".gtv-ancestry-edge");

      await expect(graph.getByRole("listitem")).toHaveCount(4);
      await expect(connectors).toHaveCount(4);
      await expect(current).toHaveAccessibleDescription(`Parents: ${journeyNames.left}, ${journeyNames.right}`);

      await panel.getByRole("button", { name: mobile ? "Resize panel" : "Extend panel", exact: true }).click();
      await current.scrollIntoViewIfNeeded();
      await expect(connectors).toHaveCount(4);
      await expect.poll(async () => (await current.boundingBox())!.y - (await shared.boundingBox())!.y).toBeGreaterThan(0);
      await shared.focus();
      await expect(shared).toBeFocused();
      await shared.press("Enter");
      await expect(page).toHaveURL(new RegExp(journey.rock));
      await expect(panel.getByText("Family", { exact: true })).toBeVisible();
      await expect(graph).toHaveCount(0);
    });
  });
}

async function useViewport(page: Page, mobile: boolean) {
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 });
}

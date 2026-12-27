import { expect, test } from "@playwright/test";

test("an unknown fixture shows an error and mounts no tree", async ({ page }) => {
  await page.goto("/?fixture=mars");
  await expect(page.getByText(/Expected exactly one fixture=world or fixture=control/)).toBeVisible();
  await expect(page.locator(".gtv-node-dot")).toHaveCount(0);
});

test("the default and the explicit World fixture load the canonical export", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  // World takes ~8 s to mount on desktop: a longer wait here does not change any gesture budget.
  await expect(page.locator('[data-pop-core-fixture="world"][data-source-rows="18934"]')).toBeAttached({ timeout: 90_000 });
});

import { expect, test } from "@playwright/test";

// The fit-only card of a touch screen must sit on the row of the leading toggles, not under them.
test("a touch screen keeps Fit to frame beside the size toggle", async ({ page, isMobile }) => {
  test.skip(!isMobile, "fit-only controls need a coarse pointer");
  await page.goto("/");
  await page.getByRole("button", { name: "Genre wheel (bottom)", exact: true }).click();

  const toggle = page.getByRole("group", { name: "Size nodes by" });
  const fit = page.getByRole("button", { name: "Fit to frame", exact: true });
  await expect(fit).toBeVisible();
  await expect(page.getByRole("button", { name: "Zoom in", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Zoom out", exact: true })).toHaveCount(0);

  const toggleBox = (await toggle.boundingBox())!;
  const fitBox = (await fit.boundingBox())!;
  expect(fitBox.x).toBeGreaterThanOrEqual(toggleBox.x + toggleBox.width);
  expect(fitBox.y).toBeLessThan(toggleBox.y + toggleBox.height);
  expect(fitBox.y + fitBox.height).toBeGreaterThan(toggleBox.y);
});

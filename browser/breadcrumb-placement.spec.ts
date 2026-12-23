import { expect, test, type Page } from "@playwright/test";

// The zoom breadcrumb stays top-centre at every container width, so a host's floating search is
// never covered by it, and `--gtv-breadcrumb-top` moves it below whatever the host floats there.
async function openFocusedWheel(page: Page) {
  await page.goto("/?fixture=control&zoom=rock-music");
  await page.getByRole("button", { name: "Genre wheel (radial, pop/core)", exact: true }).click();
  return page.getByRole("navigation", { name: "Breadcrumb" });
}

test("the breadcrumb sits top-centre in the wheel container at a narrow width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const crumb = await openFocusedWheel(page);
  await expect(crumb).toBeVisible();
  const container = (await page.locator(".gtv-wheel-container").first().boundingBox())!;
  const box = (await crumb.boundingBox())!;
  expect(box.x + box.width / 2).toBeGreaterThan(container.x + container.width / 2 - 2);
  expect(box.x + box.width / 2).toBeLessThan(container.x + container.width / 2 + 2);
  expect(box.y - container.y).toBeLessThan(container.height / 3);
});

test("--gtv-breadcrumb-top on an ancestor moves the breadcrumb below a host offset", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const crumb = await openFocusedWheel(page);
  await expect(crumb).toBeVisible();
  const before = (await crumb.boundingBox())!;
  await page.locator(".gtv-wheel-container").first().evaluate((element) => {
    (element.parentElement as HTMLElement).style.setProperty("--gtv-breadcrumb-top", "80px");
  });
  await expect.poll(async () => (await crumb.boundingBox())!.y - before.y).toBeGreaterThan(60);
});

test("the breadcrumb sits top-centre in a wide desktop container too", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const crumb = await openFocusedWheel(page);
  await expect(crumb).toBeVisible();
  const container = (await page.locator(".gtv-wheel-container").first().boundingBox())!;
  const box = (await crumb.boundingBox())!;
  expect(box.x + box.width / 2).toBeGreaterThan(container.x + container.width / 2 - 2);
  expect(box.x + box.width / 2).toBeLessThan(container.x + container.width / 2 + 2);
  expect(box.y - container.y).toBeLessThan(container.height / 3);
});

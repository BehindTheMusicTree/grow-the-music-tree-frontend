import { expect, test, type Page } from "@playwright/test";

const genre = (page: Page, id: string) => page.locator(`[id="group-${id}"]`);
const dot = (page: Page, id: string) => genre(page, id).locator(".gtv-node-dot");

test("draws each genre once, with a link to every parent", async ({ page }) => {
  await page.goto("/?merged");
  await expect(page.locator(".gtv-node-dot")).toHaveCount(9);
  await expect(genre(page, "dance-punk")).toHaveCount(1);
  await dot(page, "dance-punk").click({ force: true });
  const panel = page.getByRole("complementary", { name: "Selected genre" });
  await expect(panel.getByRole("list", { name: "Parents" }).getByRole("listitem")).toHaveText(["Punk rock", "House"]);
  await expect(page.locator(".gtv-link--ancestor")).toHaveCount(1);
});

test("zooms into a genre and back to the whole graph", async ({ page }) => {
  await page.goto("/?merged");
  await dot(page, "synth-pop").dblclick({ force: true });
  await expect(page.locator(".gtv-node-dot")).toHaveCount(2);
  await page.getByRole("button", { name: "All genres" }).click();
  await expect(page.locator(".gtv-node-dot")).toHaveCount(9);
});

test("keeps the selected genre visible beside the panel", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto("/?merged");
  await page.getByRole("button", { name: "Rock music" }).press("Enter");
  const panel = page.getByRole("complementary", { name: "Selected genre" });
  await expect(panel).toBeVisible();
  // Centered in what the panel leaves, once the glide has ended.
  // Retried as a block: the graph is redrawn on selection, so a box can be missing for a frame.
  await expect(async () => {
    // Centering targets the node's hit area (dot and label), as in the wheel.
    const box = (await genre(page, "rock").locator(".gtv-hover-hit-area").boundingBox())!;
    const tree = (await page.locator(".gtv-wheel-container").boundingBox())!;
    const panelBox = (await panel.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - (tree.x + panelBox.x) / 2)).toBeLessThan(5);
  }).toPass();
});

test("mounts the World fixture merged by genre", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.goto("/?merged=world");
  await expect(page.locator(".gtv-node-dot").first()).toBeAttached({ timeout: 90_000 });
  // The screen-label overlay has its own g.node elements: count those of the graph layer.
  const counts = await page.evaluate(() => ({
    genres: document.querySelectorAll(".gtv-wheel-pop-layer g.node").length,
    distinctGenres: new Set(Array.from(document.querySelectorAll(".gtv-wheel-pop-layer g.node"), (node) => node.id)).size,
    linkPaths: document.querySelectorAll("path.gtv-link").length,
    svgElements: document.querySelectorAll(".gtv-wheel-container svg *").length,
  }));
  testInfo.annotations.push({ type: "element counts", description: JSON.stringify(counts) });
  console.log(testInfo.project.name, JSON.stringify(counts));
  expect(counts.distinctGenres).toBe(counts.genres);
  expect(counts.linkPaths).toBeLessThan(100);
});

test("an unknown merged value shows an error and mounts no graph", async ({ page }) => {
  await page.goto("/?merged=mars");
  await expect(page.getByText(/Expected exactly one merged or merged=world/)).toBeVisible();
  await expect(page.locator(".gtv-node-dot")).toHaveCount(0);
});

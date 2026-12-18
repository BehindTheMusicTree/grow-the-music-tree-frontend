import { test, expect, pop, rock } from "./fixtures";

test("reference ancestry keeps both branches and lets keyboard users select the shared ancestor", async ({ page, isMobile }) => {
  await page.goto(`/?genre=${pop}`);
  const panel = page.locator("[data-detail-panel]");
  const graph = panel.getByRole("list", { name: "Genre ancestry" });
  const shared = graph.getByRole("button", { name: "Imageless Rock" });
  const current = graph.getByText("Picture Pop", { exact: true });
  const connectors = panel.locator(".gtv-ancestry-edge");

  await expect(graph.getByRole("listitem")).toHaveCount(4);
  await expect(connectors).toHaveCount(4);
  await expect(current).toHaveAccessibleDescription("Parents: Left branch, Right branch");

  if (isMobile) {
    await panel.getByRole("button", { name: "Resize panel", exact: true }).click();
  } else {
    await panel.getByRole("button", { name: "Extend panel", exact: true }).click();
  }
  await current.scrollIntoViewIfNeeded();
  await expect(connectors).toHaveCount(4);
  await expect.poll(async () => (await current.boundingBox())!.y - (await shared.boundingBox())!.y).toBeGreaterThan(0);
  await shared.focus();
  await expect(shared).toBeFocused();
  await shared.press("Enter");
  await expect(page).toHaveURL(new RegExp(rock));
  await expect(panel.getByText("Family", { exact: true })).toBeVisible();
  await expect(graph).toHaveCount(0);
});

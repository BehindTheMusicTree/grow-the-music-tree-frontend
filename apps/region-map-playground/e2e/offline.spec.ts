import { expect, test } from "@playwright/test";

test("draws and selects regions from the committed fixture alone", async ({ context, page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const foreign: string[] = [];
  const failed: string[] = [];
  const errors: string[] = [];
  await context.route("**/*", (route) => {
    const url = route.request().url();
    if (new URL(url).origin === origin) return route.continue();
    foreign.push(url);
    return route.abort();
  });
  context.on("response", (response) => {
    if (/\/(regions|fonts)\//.test(response.url()) && response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await expect(page.locator("main")).toHaveAttribute("data-drawn", "true");
  const algeria = page.getByRole("list", { name: "Regions on the map" }).getByRole("button", { name: /^Algeria · / });
  await algeria.press("Enter");
  await expect(algeria).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status", { name: "Selected region" })).toHaveText("Algeria");

  expect({ foreign, failed, errors }).toEqual({ foreign: [], failed: [], errors: [] });
});

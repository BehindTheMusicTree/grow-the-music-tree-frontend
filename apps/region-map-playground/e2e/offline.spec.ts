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
  const attribution = page.getByRole("link", { name: "© OpenStreetMap contributors" });
  await expect(attribution).toBeInViewport();
  await expect(attribution).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");

  const controls = page.getByRole("group", { name: "Zoom controls" });
  await expect(controls).toBeInViewport();
  await expect(controls).toHaveCSS("display", "flex");
  await expect(controls).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const zoomIn = controls.getByRole("button", { name: "Zoom in" });
  const camera = page.getByRole("status", { name: "Camera" });
  const readZoom = async () => Number((await camera.innerText()).split(", zoom ")[1]);
  await zoomIn.click();
  await expect(camera).toHaveText(/zoom \d/);
  const zoom = await readZoom();
  await zoomIn.click();
  await expect.poll(readZoom).toBeGreaterThan(zoom);
  const algeria = page.getByRole("list", { name: "Regions on the map" }).getByRole("button", { name: /^Algeria · / });
  await algeria.press("Enter");
  await expect(algeria).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status", { name: "Selected region" })).toHaveText("Algeria");

  expect({ foreign, failed, errors }).toEqual({ foreign: [], failed: [], errors: [] });
});

test("keeps countries reachable by region when WebGL is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply: (original, canvas, args) =>
        typeof args[0] === "string" && args[0].includes("webgl") ? null : Reflect.apply(original, canvas, args),
    });
  });

  await page.goto("/");
  await expect(page.getByRole("alert")).toHaveText(/Use the region list instead/);
  const europe = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /^Europe · / }) });
  await europe.getByText("Subdivisions of Europe", { exact: true }).click();
  await europe.getByText("Subdivisions of Western Europe", { exact: true }).click();
  await europe.getByRole("button", { name: /^France · / }).click();
  await expect(page.getByRole("status", { name: "Selected region" })).toHaveText("France");
});

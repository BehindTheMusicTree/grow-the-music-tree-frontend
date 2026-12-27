import { expect, test, type BrowserContext } from "@playwright/test";

// A genre directly under World: selecting it unfolds the folded World root during the first render.
const WORLD_GENRE_ID = "59e9bf498973f54e";
const WORLD_DOTS = 18_915;
const LOADS = 3;
// Non-regression guards from the CI baseline in #985 (median of 3 runs: 76,320 elements, 5,641 ms), not product targets (#986 owns those).
// Lower them in the PR that improves the render.
const MAX_SVG_ELEMENTS = 78_000;
const MAX_FIRST_RENDER_MS = 11_500;

async function measureFirstRender(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto(`/?fixture=world&genre=${WORLD_GENRE_ID}`);
  const wheel = page.locator(".gtv-wheel-container");
  await wheel.waitFor({ state: "attached", timeout: 60_000 });
  // The evaluation answers only once the main thread is free, so the time runs to an interactive wheel.
  const render = await wheel.evaluate((container) => ({
    readyMs: performance.now(),
    dots: container.querySelectorAll(".gtv-node-dot").length,
    svgElements: container.querySelectorAll("svg, svg *").length,
  }));
  await page.close();
  return render;
}

test("the unfolded World wheel renders within its ceilings", async ({ context, isMobile }, info) => {
  test.skip(isMobile, "the ceilings are set for the desktop project");
  test.setTimeout(LOADS * 60_000);

  const renders: Awaited<ReturnType<typeof measureFirstRender>>[] = [];
  for (let load = 0; load < LOADS; load++) {
    const render = await measureFirstRender(context);
    // Guards the ceilings themselves: a wheel left folded would pass both.
    expect(render.dots).toBe(WORLD_DOTS);
    renders.push(render);
  }

  // The fastest load discards runner noise; a real regression slows all of them.
  const fastestMs = Math.min(...renders.map((render) => render.readyMs));
  const svgElements = Math.max(...renders.map((render) => render.svgElements));
  const times = renders.map((render) => render.readyMs.toFixed(0)).join(", ");
  const summary = `ready ${times} ms (fastest ${fastestMs.toFixed(0)}); ${svgElements} SVG elements`;
  info.annotations.push({ type: "world first render", description: summary });
  // Printed on success too: the CI log is where the baseline and later drift are read.
  console.log(`world first render: ${summary}`);

  expect.soft(svgElements, summary).toBeLessThanOrEqual(MAX_SVG_ELEMENTS);
  expect.soft(fastestMs, summary).toBeLessThanOrEqual(MAX_FIRST_RENDER_MS);
});

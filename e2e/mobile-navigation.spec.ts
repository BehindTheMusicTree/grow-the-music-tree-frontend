import { expect, test, type Page } from "@playwright/test";
import { installApi } from "./support/api";
import { ids, names } from "./support/fixtures";
import { dragSheet } from "./support/touch";
import { installMapTiles } from "./support/map-tiles";

let unstubbed: string[] = [];

test.beforeEach(async ({ page }) => {
  ({ unstubbed } = await installApi(page));
});

test.afterEach(() => {
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

async function expectFooter(page: Page) {
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  const viewport = page.viewportSize()!;
  const box = (await navigation.boundingBox())!;
  expect(box.x).toBe(0);
  expect(box.width).toBe(viewport.width);
  expect(box.y + box.height).toBe(viewport.height);
  expect(box.height).toBe(64);
  for (const label of ["Tree", "Map", "About"]) {
    await expect(navigation.getByText(label, { exact: true })).toBeVisible();
  }
  const items = navigation.getByRole("link").or(navigation.getByRole("button"));
  await expect(items).toHaveCount(3);
  for (const item of await items.all()) {
    const itemBox = (await item.boundingBox())!;
    expect(itemBox.width).toBeCloseTo(viewport.width / 3, 0);
    expect(itemBox.height).toBeGreaterThanOrEqual(44);
  }
  const main = (await page.getByRole("main").boundingBox())!;
  expect(main.y + main.height).toBeLessThanOrEqual(box.y);
}

for (const width of [375, 390]) {
  test(`mobile footer at ${width}px stays below the tree, map and detail sheets`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/?genre=${ids.punk}`);
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    const tree = navigation.getByRole("link", { name: "GrowTheMusicTree home" });
    const about = navigation.getByRole("link", { name: "About", exact: true });
    const panel = page.getByRole("complementary", { name: names.punk, exact: true });
    await expect(panel).toBeVisible();
    await expectFooter(page);
    await expect(tree).toHaveAttribute("data-active", "true");

    const resize = panel.getByRole("button", { name: "Resize panel" });
    await resize.click();
    await expect(resize).toHaveAttribute("aria-expanded", "true");
    await expectFooter(page);
    const panelBox = (await panel.boundingBox())!;
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual((await navigation.boundingBox())!.y);

    await navigation.getByRole("link", { name: "Region map" }).click();
    await expect(page).toHaveURL(/\/map\?/);
    await expect(panel).toBeVisible();
    await expectFooter(page);
    const map = navigation.getByRole("button", { name: "Region map" });
    await expect(map).toHaveAttribute("data-active", "true");
    await map.click();
    await expect(map).toHaveAttribute("aria-pressed", "true");

    await about.click();
    await expect(about).toHaveAttribute("data-active", "true");
    await expect(tree).toHaveAttribute("data-active", "false");
    await expectFooter(page);
    await about.click();
    await expect(about).toHaveAttribute("data-active", "false");
    await expectFooter(page);

    await page.setViewportSize({ width: 767, height: 375 });
    await expectFooter(page);
    await page.setViewportSize({ width: 768, height: 844 });
    await expect(navigation.getByText("Tree", { exact: true })).toBeHidden();
    expect((await navigation.boundingBox())!.width).toBeLessThan(768);
  });
}

test("the mobile player clears the footer, including a bottom safe area", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?song=${ids.song}`);
  const panel = page.getByRole("complementary", { name: names.song, exact: true });
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Play", exact: true }).click();
  const controls = page.getByRole("region", { name: "Player controls" });
  await expect(controls).toBeVisible();
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  const player = page.locator("#player-panel");
  await expect.poll(async () => {
    const playerBox = (await player.boundingBox())!;
    return playerBox.y + playerBox.height;
  }).toBeLessThanOrEqual((await navigation.boundingBox())!.y);
  await page.setViewportSize({ width: 767, height: 375 });
  await controls.scrollIntoViewIfNeeded();
  const controlsBox = (await controls.boundingBox())!;
  const landscapeNavBox = (await navigation.boundingBox())!;
  expect(controlsBox.y + controlsBox.height).toBeLessThanOrEqual(landscapeNavBox.y);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "/tmp/mobile-bottom-navigation-player.png" });

  // Chromium reports a zero safe area; substitute 34px in the generated rules to exercise the inset arithmetic.
  await page.evaluate(() => {
    for (const sheet of Array.from(document.styleSheets)) {
      for (const rule of Array.from(sheet.cssRules)) {
        if (rule.cssText.includes("env(safe-area-inset-bottom)")) {
          const index = Array.from(sheet.cssRules).indexOf(rule);
          const replacement = rule.cssText.replaceAll("env(safe-area-inset-bottom)", "34px");
          sheet.deleteRule(index);
          sheet.insertRule(replacement, index);
        }
      }
    }
  });
  const navBox = (await navigation.boundingBox())!;
  expect(navBox.height).toBe(98);
  expect(navBox.y + navBox.height).toBe(844);
  const playerBox = (await player.boundingBox())!;
  expect(playerBox.y + playerBox.height).toBeLessThanOrEqual(navBox.y);
  await page.screenshot({ path: "/tmp/mobile-bottom-navigation-safe-area.png" });
});

for (const width of [667, 844]) {
  test(`touch landscape at ${width}px aligns detail above half-width tabs`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 390 }, hasTouch: true });
    const page = await context.newPage();
    const { unstubbed: missing } = await installApi(page);
    await page.goto(`/?genre=${ids.punk}`);
    const panel = page.locator("[data-detail-panel][data-collapsed=false]");
    await expect(panel).toBeVisible();
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    for (const label of ["Tree", "Map", "About"]) {
      await expect(navigation.getByText(label, { exact: true })).toBeVisible();
    }
    const navBox = (await navigation.boundingBox())!;
    expect(navBox.x).toBe(0);
    expect(navBox.width).toBeCloseTo(width / 2, 0);
    const selectedNode = page.locator(`[id="group-${ids.punk}"]`);
    await expect(selectedNode).toBeVisible();
    await expect.poll(async () => {
      const box = (await selectedNode.boundingBox())!;
      return box.x + box.width / 2;
    }).toBeGreaterThan(width / 2);
    const panelBox = (await panel.boundingBox())!;
    expect(panelBox.x).toBe(0);
    expect(panelBox.width).toBeCloseTo(width / 2, 0);
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(navBox.y);
    await panel.getByRole("button", { name: "Resize panel" }).click();
    await expect(panel.getByRole("button", { name: "Resize panel" })).toHaveAttribute("aria-expanded", "true");
    expect((await panel.boundingBox())!.width).toBeCloseTo(width / 2, 0);
    await navigation.getByRole("link", { name: "Region map" }).click();
    await expect(page).toHaveURL(/\/map\?/);
    await expect(panel).toBeVisible();
    expect((await panel.boundingBox())!.width).toBeCloseTo(width / 2, 0);
    await panel.getByRole("button", { name: "Extend panel", exact: true }).click();
    await expect.poll(async () => (await panel.boundingBox())!.width).toBeGreaterThan(width / 2 + 1);
    await panel.getByRole("button", { name: "Shrink panel", exact: true }).click();
    await expect.poll(async () => (await panel.boundingBox())!.width).toBeLessThan(width / 2 + 1);
    await page.setViewportSize({ width: 390, height: 844 });
    await expectFooter(page);
    expect(missing).toEqual([]);
    await context.close();
  });
}

for (const [width, height] of [[844, 390], [932, 430]]) {
  test(`touch landscape at ${width}x${height} drags the half-width sheet through title, full and peek`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true });
    const page = await context.newPage();
    const { unstubbed: missing } = await installApi(page);
    await page.goto(`/map?genre=${ids.punk}`);
    const panel = page.locator("[data-detail-panel]");
    const grabber = panel.getByRole("button", { name: "Resize panel", exact: true });
    const search = page.getByRole("combobox", { includeHidden: true });
    await expect(panel).toHaveAttribute("data-sheet-position", "peek");
    const stop = async (position: "title" | "peek" | "full") => {
      await expect(panel).toHaveAttribute("data-sheet-position", position);
      expect(new URL(page.url()).searchParams.get("genre")).toBe(ids.punk);
      const box = (await panel.boundingBox())!;
      expect(box.x).toBe(0);
      expect(box.width).toBeCloseTo(width / 2, 0);
      if (position === "full") {
        // The position flips at release while the height still animates.
        await expect.poll(async () => (await panel.boundingBox())!.y).toBeLessThanOrEqual(1);
        await expect(search).toBeHidden();
        expect(await search.evaluate((el) => {
          (el as HTMLElement).focus();
          return document.activeElement === el;
        })).toBe(false);
      } else {
        await expect(search).toBeVisible();
      }
      await expect(search).toHaveValue("");
    };

    await dragSheet(page, grabber, 200);
    await stop("title");
    await dragSheet(page, grabber, "top");
    await stop("full");
    await dragSheet(page, grabber, 200);
    await stop("peek");
    await dragSheet(page, grabber, "top");
    await stop("full");
    await dragSheet(page, grabber, 300);
    await stop("title");
    expect(missing).toEqual([]);
    await context.close();
  });
}

test("a full map sheet restores search and zoom controls at desktop width", async ({ page }) => {
  await installMapTiles(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/map?genre=${ids.punk}`);
  const grabber = page.getByRole("button", { name: "Resize panel", exact: true });
  const controls = page.getByRole("group", { name: "Zoom controls" });
  await expect(controls).toBeVisible();
  const panel = page.locator("[data-detail-panel]");
  const expectControlsAboveSheet = async () => {
    await expect(controls).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => {
      const controlsBox = (await controls.boundingBox())!;
      const panelBox = (await panel.boundingBox())!;
      return panelBox.y - controlsBox.y - controlsBox.height;
    }).toBeGreaterThan(0);
  };
  await expectControlsAboveSheet();
  await grabber.press("End");
  await expect(panel).toHaveAttribute("data-sheet-position", "title");
  await expectControlsAboveSheet();
  await grabber.press("Home");
  await expect(page.getByRole("combobox")).toBeHidden();
  await expect(controls).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(panel).toHaveAttribute("data-collapsed", "false");
  await expect(grabber).toBeHidden();
  await expect(controls).toBeVisible();
  await controls.getByRole("button", { name: "Fit to frame" }).click({ trial: true });
  const search = page.getByRole("combobox");
  await expect(search).toHaveValue(names.punk);
  await search.click();
  await expect(search).toBeFocused();
});

for (const width of [667, 844]) {
  test(`touch landscape at ${width}px keeps player controls reachable`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 390 }, hasTouch: true });
    const page = await context.newPage();
    const { unstubbed: missing } = await installApi(page);
    await page.goto(`/?song=${ids.song}`);
    const panel = page.getByRole("complementary", { name: names.song, exact: true });
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Play", exact: true }).click();
    const player = page.locator("#player-panel");
    const controls = page.getByRole("region", { name: "Player controls" });
    await expect(controls).toBeVisible();
    await controls.scrollIntoViewIfNeeded();
    const playerBox = (await player.boundingBox())!;
    const controlsBox = (await controls.boundingBox())!;
    expect(controlsBox.x).toBeGreaterThanOrEqual(playerBox.x);
    expect(controlsBox.x + controlsBox.width).toBeLessThanOrEqual(playerBox.x + playerBox.width);
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    expect(controlsBox.y + controlsBox.height).toBeLessThanOrEqual((await navigation.boundingBox())!.y);
    expect(missing).toEqual([]);
    await context.close();
  });
}

for (const width of [390, 1280]) {
  test(`navigation marks follow the current view at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    const treeImage = navigation.getByRole("link", { name: "GrowTheMusicTree home" }).locator("img");
    const mapLink = navigation.getByRole("link", { name: "Region map" });
    const mapButton = navigation.getByRole("button", { name: "Region map" });
    await expect(treeImage).toHaveCSS("filter", "none");
    const inactiveMark = mapLink.locator("img");
    await expect(inactiveMark).toHaveAttribute("src", /icon-192\.[^/]+\.png$/);
    await expect(inactiveMark).toHaveCSS("filter", "brightness(0) invert(1)");
    await expect.poll(() => inactiveMark.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(192);
    const markSrc = await inactiveMark.getAttribute("src");
    await mapLink.click();
    await expect(treeImage).toHaveCSS("filter", "brightness(0) invert(1)");
    const activeMark = mapButton.locator("img");
    await expect(activeMark).toHaveAttribute("src", markSrc!);
    await expect(activeMark).toHaveCSS("filter", "none");
    await mapButton.click();
    const shade = mapButton.getByTestId("map-mark-night-shade");
    await expect(shade).toBeVisible();
    await expect(shade).toHaveCSS("filter", "brightness(0.5)");
    await expect(shade).toHaveCSS("clip-path", "polygon(71.7% 0px, 100% 0px, 100% 100%, 28.3% 100%)");
    if (width === 1280) {
      await expect(mapButton).toHaveCSS("background-color", "rgba(0, 0, 0, 0.7)");
    }
  });
}

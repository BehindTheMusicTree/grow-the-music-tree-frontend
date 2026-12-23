import { expect, test } from "@playwright/test";
import genealogy from "../src/schemas/api/genealogy.fixture.json";
import { installApi } from "./support/api";
import { ids, names } from "./support/fixtures";
import { dragSheet, expectSheetPosition } from "./support/touch";

test.beforeEach(async ({ page }) => {
  await installApi(page);
});

for (const width of [390, 640]) {
  test(`/map: expanded sheet covers search and stays resizable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/map?genre=${ids.punk}`);
    const handle = page.getByRole("button", { name: "Resize panel", exact: true });
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    const search = page.getByRole("combobox");
    const box = (await search.boundingBox())!;
    await handle.click();
    await expect(handle).toHaveAttribute("aria-expanded", "true");
    await expect(search).toBeHidden();
    await expect.poll(() => page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("[data-detail-panel]") != null,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    )).toBe(true);
    await handle.click();
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    await expect(search).toBeVisible();
  });
}

test("/map: sheet runs under the docked player's rounded corners at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/map?genre=${ids.punk}`);
  const panel = page.locator("[data-detail-panel] > aside");
  const bottom = async () => {
    const box = (await panel.boundingBox())!;
    return Math.round(box.y + box.height);
  };
  await expect.poll(bottom).toBe(844 - 64);
  // What the docked player publishes; its corner radius is 16px.
  await page.evaluate(() => document.documentElement.style.setProperty("--mobile-player-h", "120px"));
  await expect.poll(bottom).toBe(844 - 64 - 120 + 16);
  // At the title position the header must stay above the player.
  await page.getByRole("button", { name: "Resize panel", exact: true }).press("End");
  await expect.poll(async () => {
    const box = (await panel.locator("header").boundingBox())!;
    return Math.round(box.y + box.height);
  }).toBeLessThanOrEqual(844 - 64 - 120);
});

test("/: tree floating controls stay above the docked player at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const controls = page.locator(".gtv-wheel-floating-controls");
  await expect(controls).toBeVisible();
  await page.evaluate(() => document.documentElement.style.setProperty("--mobile-player-h", "120px"));
  await expect.poll(async () => {
    const box = (await controls.boundingBox())!;
    return Math.round(box.y + box.height);
  }).toBeLessThanOrEqual(844 - 64 - 120);
});

for (const path of ["/map", "/genealogy"]) {
  test(`${path}: zoom controls stay above the docked player at 390px`, async ({ page }) => {
    await page.route(/\/api\/grow-proxy\/genealogy\/?$/, (route) => route.fulfill({ json: genealogy }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const controls = page.getByRole("group", { name: "Zoom controls" });
    await expect(controls).toBeVisible();
    await page.evaluate(() => document.documentElement.style.setProperty("--mobile-player-h", "120px"));
    await expect.poll(async () => {
      const box = (await controls.boundingBox())!;
      return Math.round(box.y + box.height);
    }).toBeLessThanOrEqual(844 - 64 - 120);
  });
}

test("/admin: the page keeps its end clear of the docked player at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin");
  const content = page.locator('[data-page="admin"]');
  const padding = () => content.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
  await expect(content).toBeVisible();
  const resting = await padding();
  await page.evaluate(() => document.documentElement.style.setProperty("--mobile-player-h", "120px"));
  await expect.poll(padding).toBe(resting + 16);
});

for (const { kind, query, title, disks } of [
  { kind: "genre", query: `genre=${ids.punk}`, title: names.punk, disks: 4 },
  { kind: "artist", query: `artist=${ids.artist}`, title: names.artist, disks: 2 },
]) {
  test(`/map: ${kind} sheet header and its actions sit at the top at 390px, and extend`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/map?${query}`);
  const handle = page.getByRole("button", { name: "Resize panel", exact: true });
  const header = page.locator("[data-detail-panel]", { has: handle }).locator("header");
  await expect(handle).toHaveAttribute("aria-expanded", "false");
  await expect(header).toHaveCSS("padding-top", "0px");
  await expect(header).toHaveCSS("padding-bottom", "0px");
  const headerBox = (await header.boundingBox())!;
  const titleBox = (await header.getByRole("heading", { name: title, exact: true }).boundingBox())!;
  expect(titleBox.y - headerBox.y).toBeLessThan(2);
  const curve = await handle.evaluate((el) => {
    const aside = el.parentElement!;
    return {
      radius: parseFloat(getComputedStyle(aside).borderTopLeftRadius),
      handleBottom: el.getBoundingClientRect().bottom,
      asideTop: aside.getBoundingClientRect().top,
    };
  });
  expect(curve.handleBottom - curve.asideTop).toBeCloseTo(curve.radius, 0);
  const actions = header.locator("[data-action-circle-group] > button");
  await expect(actions).toHaveCount(disks);
  for (const action of await actions.all()) {
    const actionBox = (await action.boundingBox())!;
    expect(actionBox.height).toBe(44);
    const disk = (await action.locator("> span").boundingBox())!;
    expect(disk.y - headerBox.y).toBeLessThan(2);
  }
  // Expanding removes the handle, so the panel is no longer found through it.
  const panel = page.locator("[data-detail-panel]");
  await panel.getByRole("button", { name: "Extend panel", exact: true }).click();
  await expect(panel).toHaveAttribute("data-expanded", "true");
  await panel.getByRole("button", { name: "Shrink panel", exact: true }).click();
  await expect(panel).toHaveAttribute("data-expanded", "false");
  });
}

test("/map: landscape phone sheet keeps the library header padding below md", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 667, height: 375 }, hasTouch: true });
  const page = await context.newPage();
  await installApi(page);
  await page.goto(`/map?genre=${ids.punk}`);
  const handle = page.getByRole("button", { name: "Resize panel", exact: true });
  const header = page.locator("[data-detail-panel]", { has: handle }).locator("header");
  await expect(header).toHaveCSS("padding-top", "4px");
  await expect(header).toHaveCSS("padding-bottom", "4px");
  await context.close();
});

for (const path of ["/", "/map"]) {
  test(`${path}: search fills the width below 640px and contains the account below 768px`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const search = page.getByRole("combobox");
    await expect(search).toBeVisible();
    for (const width of [390, 639, 640, 767, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      if (width < 640) {
        await expect.poll(async () => (await search.boundingBox())!.width).toBeGreaterThan(width - 64);
      } else {
        await expect.poll(async () => (await search.boundingBox())!.width).toBeLessThan(450);
      }
      const box = (await search.boundingBox())!;
      const account = page.getByRole("button", { name: "Sign in", exact: true });
      await expect(account).toHaveCount(1);
      const accountBox = (await account.boundingBox())!;
      if (width < 768) {
        expect(Math.abs(accountBox.y + accountBox.height / 2 - box.y - box.height / 2)).toBeLessThan(1);
        expect(accountBox.x).toBeGreaterThan(box.x);
        expect(accountBox.x + accountBox.width).toBeLessThanOrEqual(box.x + box.width);
        expect(box.y).toBeLessThan(32);
      } else {
        expect(accountBox.x).toBeGreaterThan(box.x + box.width);
      }
      if (width < 640) expect(box.width).toBeGreaterThan(width - 64);
      else expect(box.width).toBeLessThan(450);
    }
  });

  test(`${path}: mobile account menu stays usable beside the panel Close`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/auth/session", (route) => route.fulfill({ json: {
      user: { name: "Test Admin", email: "admin@example.com" }, expires: "2099-01-01T00:00:00.000Z",
    } }));
    await page.goto(`${path}?genre=${ids.punk}`);
    await expect(page.getByRole("button", { name: "Close", exact: true }).filter({ visible: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Account", exact: true }).filter({ visible: true }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  });
}

for (const hasTouch of [false, true]) {
  test.describe(`navigation clearance, touch=${hasTouch}`, () => {
    test.use({ hasTouch });
    test("keeps tree controls visible above the mobile footer", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      const navigation = page.getByRole("navigation", { name: "Main navigation" });
      const control = hasTouch
        ? page.getByRole("group", { name: "Size nodes by" })
        : page.getByRole("group", { name: "Zoom controls" });
      await expect(control).toBeVisible();
      await expect(navigation).toBeVisible();
      if (hasTouch) {
        const zoom = page.getByRole("group", { name: "Zoom controls" });
        await expect(zoom.getByRole("button", { name: "Zoom in", exact: true })).toHaveCount(0);
        await expect(zoom.getByRole("button", { name: "Zoom out", exact: true })).toHaveCount(0);
        await expect(zoom.getByRole("button", { name: "Fit to frame", exact: true })).toBeVisible();
      } else {
        const floating = await control.evaluate(
          (el) => el.closest(".gtv-wheel-floating-controls") !== null && el.closest(".actions-container") === null,
        );
        expect(floating).toBe(true);
      }
      await expect.poll(async () => {
        const navBox = await navigation.boundingBox();
        const controlBox = await control.boundingBox();
        if (!navBox || !controlBox) return false;
        return navBox.y + navBox.height === 844
          && controlBox.x >= 0 && controlBox.x + controlBox.width <= 390
          && controlBox.y >= 0 && controlBox.y + controlBox.height <= navBox.y;
      }).toBe(true);
    });
  });
}

test("/: account menu stays open when the tree finishes loading after the panel opens", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: {
    user: { name: "Test Admin", email: "admin@example.com" }, expires: "2099-01-01T00:00:00.000Z",
  } }));
  let release!: () => void;
  const released = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/api\/grow-proxy\/genres\/tree\/?(\?.*)?$/, async (route) => {
    await released;
    await route.fallback();
  });
  try {
    await page.goto(`/?genre=${ids.punk}`);
    await expect(page.getByRole("button", { name: "Close", exact: true }).filter({ visible: true }).first()).toBeVisible();
    const account = page.getByRole("button", { name: "Account", exact: true }).filter({ visible: true });
    await account.click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    release();
    await expect(page.getByRole("combobox")).toBeVisible();
    await expect(menu).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  } finally {
    release();
  }
});

for (const path of ["/", "/map"]) {
  for (const width of [390, 640]) {
    test.describe(`${path} touch sheet at ${width}px`, () => {
      test.use({ hasTouch: true });

      test("drags through title, full and peek, and reopens at peek", async ({ page }) => {
        test.setTimeout(90_000);
        await page.setViewportSize({ width, height: 844 });
        await page.goto(`${path}?genre=${ids.punk}`);
        const panel = page.locator("[data-detail-panel]");
        const grabber = panel.getByRole("button", { name: "Resize panel", exact: true });
        const stop = async (position: "title" | "peek" | "full") => {
          await expectSheetPosition(page, position);
          expect(new URL(page.url()).searchParams.get("genre")).toBe(ids.punk);
          await expect(panel.getByRole("heading", { name: names.punk, exact: true })).toBeVisible();
          const body = panel.locator("[data-panel-content]");
          if (position === "title") {
            await expect(body).toBeHidden();
            expect(await body.getByRole("button", { includeHidden: true }).first().evaluate((button) => {
              (button as HTMLButtonElement).focus();
              return document.activeElement === button;
            })).toBe(false);
          } else {
            await expect(body).toBeVisible();
          }
          if (path === "/map") {
            // Tiles are stubbed, so check the measured inset consumed by the map controls.
            await expect.poll(() => panel.evaluate((el) => {
              const inset = parseFloat(getComputedStyle(el).getPropertyValue("--region-sheet-inset"));
              return Math.abs(inset - el.getBoundingClientRect().height);
            })).toBeLessThanOrEqual(1);
          }
        };

        await stop("peek");
        const peekTop = (await panel.boundingBox())!.y;
        await dragSheet(page, grabber, 200, async () => {
          await expect.poll(async () => (await panel.boundingBox())!.y).toBeGreaterThan(peekTop);
          await expectSheetPosition(page, "peek");
        });
        await stop("title");
        await dragSheet(page, grabber, "top");
        await stop("full");
        await dragSheet(page, grabber, 500);
        await stop("peek");
        await dragSheet(page, grabber, "top");
        await stop("full");
        await dragSheet(page, grabber, 700);
        await stop("title");

        await panel.getByRole("button", { name: "Close", exact: true }).filter({ visible: true }).first().click();
        await expect(page.locator("[data-detail-panel][data-collapsed=false]")).toHaveCount(0);
        await page.goBack();
        await stop("peek");
      });
    });
  }
}

test("/genealogy: an expanded tradition keeps its Close button below the account button", async ({ page }) => {
  await page.route(/\/api\/grow-proxy\/genealogy\/?(\?.*)?$/, (route) => route.fulfill({ json: genealogy }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/genealogy?tradition=${genealogy.traditions[0].wikidataId}`);
  const panel = page.getByRole("complementary", { name: genealogy.traditions[0].label });
  await panel.getByRole("button", { name: "Extend panel" }).click();
  // A click fails when another element, here the account button, sits on top of the target.
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page).toHaveURL((url) => !url.searchParams.has("tradition"));
});

test("/map: zoom controls follow a sheet dragged with a mouse", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/map?genre=${ids.punk}`);
  await expectSheetPosition(page, "peek");
  const panel = page.locator("[data-detail-panel]");
  const zoomIn = page.getByRole("button", { name: "Zoom in", exact: true });
  const gap = async () => (await panel.boundingBox())!.y - (await zoomIn.boundingBox())!.y;
  const restGap = await gap();
  const restTop = (await panel.boundingBox())!.y;
  const grabber = (await panel.getByRole("button", { name: "Resize panel", exact: true }).boundingBox())!;
  await page.mouse.move(grabber.x + grabber.width / 2, grabber.y + grabber.height / 2);
  await page.mouse.down();
  await page.mouse.move(grabber.x + grabber.width / 2, grabber.y + 100, { steps: 5 });
  await expect.poll(async () => (await panel.boundingBox())!.y).toBeGreaterThan(restTop + 50);
  await expect.poll(async () => Math.abs((await gap()) - restGap)).toBeLessThanOrEqual(1);
  await page.mouse.up();
});

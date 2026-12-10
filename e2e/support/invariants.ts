import { expect, type Page } from "@playwright/test";

export const APP_TITLE = "GrowTheMusicTree";

/** View-state params belong to one page; they must never show up on the other. */
export async function expectUrlInvariants(page: Page) {
  const url = new URL(page.url());
  if (url.pathname === "/") {
    expect(url.searchParams.has("at"), "`at` leaked onto the tree").toBe(false);
    expect(url.searchParams.has("region"), "`region` leaked onto the tree").toBe(false);
  } else if (url.pathname === "/map") {
    expect(url.searchParams.has("view"), "`view` leaked onto the map").toBe(false);
    expect(url.searchParams.has("zoom"), "`zoom` leaked onto the map").toBe(false);
  }
}

const TITLE_STABLE_MS = 500;

/**
 * Next drops and re-inserts the <head> metadata on every client navigation, so `<title>` can be missing for a moment.
 * A title can also match only briefly (the base title before the artist loads, or the entity title before Next rewrites
 * it), so the expected title must hold for TITLE_STABLE_MS, not just be read once.
 */
export async function expectState(page: Page, { title, panel }: { title: string; panel?: string }) {
  if (panel) await expect(page.getByRole("complementary", { name: panel })).toBeVisible();
  await page.waitForLoadState("networkidle");
  let matchedSince: number | undefined;
  await expect
    .poll(
      async () => {
        const current = await page.title();
        if (current !== title) {
          matchedSince = undefined;
          return current;
        }
        matchedSince ??= Date.now();
        return Date.now() - matchedSince >= TITLE_STABLE_MS ? current : "(not yet stable)";
      },
      { message: "tab title", intervals: [50] },
    )
    .toBe(title);
  await expectUrlInvariants(page);
}

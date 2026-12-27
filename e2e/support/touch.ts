import { expect, type Locator, type Page } from "@playwright/test";

// Synthetic touch through CDP: the browser applies touch-action and pointer capture as it would for a finger.
export async function touchDrag(page: Page, from: { x: number; y: number }, dy: number, beforeRelease?: () => Promise<void>) {
  const { x, y } = from;
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 10; step++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (dy * step) / 10 }] });
    }
    await beforeRelease?.();
  } finally {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
  }
}

// Drags the sheet by its grabber; "top" raises it to the top edge of the viewport.
export async function dragSheet(page: Page, grabber: Locator, dy: number | "top", beforeRelease?: () => Promise<void>) {
  const box = (await grabber.boundingBox())!;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await touchDrag(page, center, dy === "top" ? 10 - center.y : dy, beforeRelease);
}

export async function expectSheetPosition(page: Page, position: "title" | "peek" | "full") {
  await expect(page.locator("[data-detail-panel]")).toHaveAttribute("data-sheet-position", position);
}

import { expect, test } from "@playwright/test";

// Regression for #843: a signed-out server render of /admin failed (HTTP 500) when a shared
// Button passed a handler to a Client Component boundary. Renders the production build only.
test("signed-out /admin renders the Google sign-in form", async ({ page }) => {
  const response = await page.goto("/admin");

  expect(response?.status()).toBe(200);
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toHaveAttribute("type", "submit");
});

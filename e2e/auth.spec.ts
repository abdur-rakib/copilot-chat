import { test, expect } from "@playwright/test";

test.describe("Auth redirects", () => {
  test("redirects /chat to landing when not authenticated", async ({ page }) => {
    await page.goto("/chat");
    // Should redirect to landing page
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("button", { name: /sign in with github/i })).toBeVisible();
  });
});

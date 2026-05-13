import { test, expect } from "@playwright/test";

test.describe("Landing page", () => {
  test("shows sign-in button when not authenticated", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /copilot chat/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in with github/i })).toBeVisible();
  });

  test("has correct page title", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/copilot chat/i);
  });

  test("sign-in button redirects to GitHub OAuth", async ({ page }) => {
    await page.goto("/");
    const [popup] = await Promise.all([
      page.waitForEvent("popup").catch(() => null),
      page.getByRole("button", { name: /sign in with github/i }).click(),
    ]);
    // NextAuth will redirect to GitHub or its own sign-in page
    const url = popup ? popup.url() : page.url();
    expect(url).toMatch(/github\.com\/login|\/api\/auth/);
  });
});

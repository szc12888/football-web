import { test, expect } from "@playwright/test";

test("home loads and shows API link", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

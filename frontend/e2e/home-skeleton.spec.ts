import { test, expect } from "@playwright/test";

test("AC-14: home eventually renders tournament cards", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /示例超级杯/ })).toBeVisible();
});

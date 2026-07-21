import { test, expect } from "@playwright/test";

test("AC-14: home eventually shows tournament cards under delayed API", async ({
  page,
}) => {
  await page.route("**/api/tournaments**", async (route) => {
    await new Promise((r) => setTimeout(r, 300));
    await route.continue();
  });
  await page.goto("/");
  await expect(page.getByRole("link", { name: /示例超级杯/ })).toBeVisible();
});

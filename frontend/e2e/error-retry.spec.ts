import { test, expect } from "@playwright/test";

test("AC-17: home error shows role=alert + retry recovers to tournament link", async ({
  page,
}) => {
  let shouldFail = true;
  await page.route("**/api/tournaments**", async (route) => {
    if (shouldFail) {
      await route.fulfill({
        status: 500,
        body: JSON.stringify({
          error: { code: "INTERNAL_ERROR", message: "boom" },
        }),
      });
    } else {
      await route.continue();
    }
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toHaveText(/暂时无法加载/);
  shouldFail = false;
  await page.getByRole("button", { name: "重试" }).click();
  await expect(page.getByRole("link", { name: /示例超级杯/ })).toBeVisible();
});

test("AC-20: match list error shows role=alert + retry recovers to match card", async ({
  page,
}) => {
  let shouldFail = true;
  await page.route("**/api/matches**", async (route) => {
    if (shouldFail) {
      await route.fulfill({
        status: 500,
        body: JSON.stringify({
          error: { code: "INTERNAL_ERROR", message: "boom" },
        }),
      });
    } else {
      await route.continue();
    }
  });
  await page.goto("/tournaments/1");
  await expect(page.getByRole("alert")).toHaveText(/暂时无法/);
  shouldFail = false;
  await page.getByRole("button", { name: "重试" }).click();
  await expect(page.getByText(/红狼/)).toBeVisible();
});

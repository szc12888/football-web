import { test, expect } from "@playwright/test";

test("AC-15: home renders tournament card with correct href", async ({
  page,
}) => {
  await page.goto("/");
  const link = page.getByRole("link", { name: /示例超级杯/ });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "/tournaments/1");
});

test("AC-18: tournament detail SSR shows name/year and schedule heading", async ({
  page,
}) => {
  await page.goto("/tournaments/1");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "示例超级杯",
  );
  await expect(page.getByText(/2026/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "赛程" })).toBeVisible();
});

test("AC-19: status filter syncs URL, survives reload", async ({ page }) => {
  await page.goto("/tournaments/1");
  await page.getByRole("radio", { name: "已结束" }).click();
  await expect(page).toHaveURL(/status=finished/);
  await page.reload();
  await expect(page.getByRole("radio", { name: "已结束" })).toBeChecked();
});

test("AC-21: team detail shows team name and pagination nav", async ({
  page,
}) => {
  await page.goto("/teams/1");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("红狼");
  await expect(page.getByRole("navigation", { name: "分页" })).toBeVisible();
});

test("AC-22: match detail shows teams, badge, and score aria-label", async ({
  page,
}) => {
  await page.goto("/matches/1");
  await expect(page.getByText("红狼")).toBeVisible();
  await expect(page.getByText("蓝鹰")).toBeVisible();
  await expect(page.getByText("已结束")).toBeVisible();
  await expect(page.getByLabelText("2 比 1")).toBeVisible();
});

test("AC-22: scheduled match shows status without score", async ({ page }) => {
  await page.goto("/matches/4");
  await expect(page.getByText("未开始")).toBeVisible();
  await expect(page.locator('[aria-label$="比"]')).toHaveCount(0);
});

test("AC-23: non-existent tournament renders '赛事不存在'", async ({
  page,
}) => {
  await page.goto("/tournaments/999");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "赛事不存在",
  );
});

test("AC-23: non-existent team renders '球队不存在'", async ({ page }) => {
  await page.goto("/teams/999");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "球队不存在",
  );
});

test("AC-23: non-existent match renders '比赛不存在'", async ({ page }) => {
  await page.goto("/matches/999");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "比赛不存在",
  );
});

test("AC-24: Tab from initial focus shows visible focus ring on home", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const focused = page.locator(":focus");
  // blue-700 outline color when focus-visible applies
  await expect(focused).toHaveCSS("outline-color", "rgb(29, 78, 216)");
});

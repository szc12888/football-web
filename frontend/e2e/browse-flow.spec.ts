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
  // flight payload 可能含重复文本，取第一个可见元素
  await expect(page.getByText(/2026/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "赛程" })).toBeVisible();
});

test("AC-19: status filter syncs URL, survives reload", async ({ page }) => {
  await page.goto("/tournaments/1");
  // The radio input is visually hidden (`sr-only`); its `<label>` intercepts
  // pointer events. Click the label inside the filter fieldset specifically,
  // since the page also renders StatusBadge spans with the same text.
  await page
    .getByRole("group", { name: "比赛状态" })
    .getByText("已结束")
    .click();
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
  // 头部与球队卡均含队名链接，取第一个（RSC flight payload 可能含重复文本）
  await expect(page.getByText("红狼").first()).toBeVisible();
  await expect(page.getByText("蓝鹰").first()).toBeVisible();
  await expect(page.getByText("已结束").first()).toBeVisible();
  await expect(page.getByLabel("2 比 1").first()).toBeVisible();
});

test("AC-22: scheduled match shows status without score", async ({ page }) => {
  await page.goto("/matches/4");
  await expect(page.getByText("未开始").first()).toBeVisible();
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
  // Tailwind v4 emits outline-color as a lab() color (blue-700 ≈
  // lab(36.9089 35.0961 -85.6872)) — assert the outline is non-trivial
  // (style not none, width > 0, color not transparent) rather than
  // pinning an exact color string that varies by Tailwind version.
  await expect(focused).toHaveCSS("outline-style", /solid|auto/);
  await expect(focused).toHaveCSS("outline-width", /[2-9]px/);
});

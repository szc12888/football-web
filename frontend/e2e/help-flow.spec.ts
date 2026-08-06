import { test, expect } from "@playwright/test";

test("AC-04/AC-06: help center navigation and content", async ({ page }) => {
  // Header 帮助入口
  await page.goto("http://localhost:3000/");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "帮助" })
    .click();
  await page.waitForURL("http://localhost:3000/help");
  await expect(page.getByRole("heading", { name: "帮助中心" })).toBeVisible();

  // 入口卡片 → 功能介绍
  await page.getByRole("link", { name: /功能介绍/ }).click();
  await page.waitForURL("http://localhost:3000/help/features");
  await expect(page.getByRole("heading", { name: "功能介绍" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "比分预测" })).toBeVisible();

  // 面包屑返回帮助中心 → MCP 接入
  await page.getByRole("link", { name: "帮助中心" }).click();
  await page.waitForURL("http://localhost:3000/help");
  await page.getByRole("link", { name: /MCP 接入/ }).click();
  await page.waitForURL("http://localhost:3000/help/mcp");
  await expect(
    page.getByRole("heading", { name: "MCP 服务器接入" }),
  ).toBeVisible();
  await expect(page.getByText("4. 工具清单（17 个）")).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "football_submit_prediction" }),
  ).toBeVisible();
  await expect(page.getByText("7. 安全边界")).toBeVisible();
});

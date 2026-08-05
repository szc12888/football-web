import { test, expect } from "@playwright/test";

test("comments flow: guest browse, login, publish, delete", async ({
  page,
}) => {
  // 1. 打开比赛详情页（世界杯决赛 /matches/11 有 seed 评论）
  await page.goto("http://localhost:3000/matches/11");
  await expect(page.getByText("评论区")).toBeVisible();
  // 2. 游客态：可见评论列表，无 textarea，有登录引导
  await expect(page.getByText("登录后可参与评论")).toBeVisible();
  await expect(page.getByLabel("评论内容")).not.toBeVisible();
  // 3. 登录 alice
  await page.getByText("登录", { exact: true }).click();
  await page.getByLabel("用户名").fill("alice");
  await page.getByLabel("密码").fill("alice12345");
  await page.getByRole("button", { name: "登录" }).click();
  await page.waitForURL("http://localhost:3000/");
  // 4. 回到详情页，发布评论
  await page.goto("http://localhost:3000/matches/11");
  await page.getByLabel("评论内容").fill("E2E 测试评论");
  await page.getByRole("button", { name: "发表评论" }).click();
  await expect(page.getByText("E2E 测试评论")).toBeVisible();
  // 5. 删除自己的评论 → 占位
  await page.getByRole("button", { name: "删除" }).first().click();
  await expect(page.getByText("该评论已被删除").first()).toBeVisible();
});

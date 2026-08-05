import { test, expect } from "@playwright/test";

test("comments flow: guest browse, login, publish, delete", async ({
  page,
}) => {
  // 唯一内容：保证测试可重入（失败残留不干扰后续运行的断言）
  const uniqueText = `E2E 测试评论 ${Date.now()}`;

  // 1. 打开比赛详情页（世界杯决赛 /matches/11 有 seed 评论）
  await page.goto("http://localhost:3000/matches/11");
  await expect(page.getByRole("region", { name: "评论区" })).toBeVisible();
  // 2. 游客态：可见评论列表，无 textarea，有登录引导
  await expect(page.getByText("登录后可参与评论")).toBeVisible();
  await expect(page.getByLabel("评论内容")).not.toBeVisible();
  // 3. 登录 alice（点击评论区内的登录引导）
  await page
    .getByRole("region", { name: "评论区" })
    .getByRole("link", { name: "登录" })
    .click();
  await page.getByLabel("用户名").fill("alice");
  await page.getByLabel("密码").fill("alice12345");
  await page.getByRole("button", { name: "登录" }).click();
  await page.waitForURL("http://localhost:3000/");
  // 4. 回到详情页，发布评论
  await page.goto("http://localhost:3000/matches/11");
  await page.getByLabel("评论内容").fill(uniqueText);
  await page.getByRole("button", { name: "发表评论" }).click();
  // 列表出现新评论（发布成功）；textarea 同时清空
  const item = page.getByRole("listitem").filter({ hasText: uniqueText });
  await expect(item).toBeVisible();
  await expect(page.getByLabel("评论内容")).toHaveValue("");
  // 5. 删除自己的评论 → 该条变占位（软删占位不显示内容）
  await item.getByRole("button", { name: "删除" }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "该评论已被删除" }).first(),
  ).toBeVisible();
  await expect(item).not.toBeVisible();
});

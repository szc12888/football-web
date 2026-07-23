import { test, expect } from "@playwright/test";

test("AC-12: login -> change nickname -> logout", async ({ page }) => {
  await page.goto("http://localhost:3000/login");

  await page.getByLabel("用户名").fill("alice");
  await page.getByLabel("密码").fill("alice12345");
  await page.getByRole("button", { name: "登录" }).click();

  await page.waitForURL("http://localhost:3000/");
  await expect(page.getByText("爱丽丝")).toBeVisible();

  await page.getByText("爱丽丝").click();
  await page.getByText("个人中心").click();
  await page.waitForURL("http://localhost:3000/me");

  const nicknameInput = page.getByLabel("昵称");
  await nicknameInput.clear();
  await nicknameInput.fill("新昵称");
  await page
    .locator("form")
    .first()
    .getByRole("button", { name: "保存" })
    .click();
  await expect(page.getByText("昵称修改成功")).toBeVisible();

  await page.getByText("新昵称").click();
  await page.getByText("登出").click();
  await page.waitForURL("http://localhost:3000/");

  await expect(page.getByText("登录")).toBeVisible();
  await expect(page.getByText("注册")).toBeVisible();
});

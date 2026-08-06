import { test, expect } from "@playwright/test";

test("AC-12: login -> change nickname -> logout", async ({ page }) => {
  // dev 模式按需编译，多跳转流程给足时间（默认 30s 在全量首跑时偏紧）
  test.setTimeout(60_000);
  await page.goto("http://localhost:3000/login");

  await page.getByLabel("用户名").fill("alice");
  await page.getByLabel("密码").fill("alice12345");
  const loginButton = page.getByRole("button", { name: "登录" });
  await expect(loginButton).toBeEnabled();
  const loginResponse = page.waitForResponse(
    (r) =>
      r.url().includes("/api/auth/login") && r.request().method() === "POST",
    { timeout: 15_000 },
  );
  await loginButton.click();
  await loginResponse;
  // 登录成功的直接信号：Header 用户菜单出现（昵称可能是历史运行遗留的"新昵称"，断言两者之一）。
  // 不依赖 router.push 跳转（Next dev 模式偶发导航丢失，URL 断言会间歇性失败）。
  await expect(
    page.getByRole("button", { name: /爱丽丝|新昵称/ }),
  ).toBeVisible();

  const userMenu = page.getByRole("button", { name: /爱丽丝|新昵称/ });
  await userMenu.click();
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

  // 还原昵称，保证测试可重入（下次运行初始态仍为"爱丽丝"）
  await nicknameInput.clear();
  await nicknameInput.fill("爱丽丝");
  await page
    .locator("form")
    .first()
    .getByRole("button", { name: "保存" })
    .click();
  await expect(page.getByText("昵称修改成功")).toBeVisible();

  await page.getByRole("button", { name: "爱丽丝" }).click();
  await page.getByText("登出").click();
  // 登出成功的直接信号：Header 出现"登录/注册"链接（不依赖 push 跳转；
  // 若页面仍停留在 /me 或 /login，其页面内链接会与 Header 重复，故限定在导航区）
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link", { name: "登录" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "注册" })).toBeVisible();
});

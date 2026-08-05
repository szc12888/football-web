import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  // E2E 共享同一后端数据库（昵称/评论等持久化数据），必须串行执行，
  // 避免并行 worker 的数据竞态与 dev 编译负载导致的超时
  workers: 1,
  use: {
    baseURL: process.env.FRONTEND_URL ?? "http://localhost:3000",
    headless: true,
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});

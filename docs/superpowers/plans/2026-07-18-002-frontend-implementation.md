# 002 赛事与球队浏览 — 前端实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现 `specs/002-match-browsing.md` 的 AC-14..AC-24（四类浏览页面 + 四态 + 可访问性），消费已稳定的后端契约。

**Architecture:** Next.js 16 App Router；首页与详情页用 RSC + Suspense + `loading.tsx`/`error.tsx` 承接四态，交互区（筛选/分页/重试）独立为 Client Component；`apiGet` 拆 `api.server.ts`（绝对 URL + `server-only`）与 `api.client.ts`（相对路径 + `client-only`）；类型层用 discriminated union 强制 `noStore`/`revalidate` 互斥。测试基建 vitest + jsdom + Testing Library + msw（组件测试）+ Playwright（E2E）。

**Tech Stack:** Next.js 16、React 19、TailwindCSS 4、TypeScript 5.9、vitest、@testing-library/react、msw、@playwright/test。

## Global Constraints

- 仓库根运行检查：`npm run check`；前端单独：`npm run lint --workspace frontend`、`npm run test --workspace frontend`、`npm run test:e2e --workspace frontend`。
- TypeScript 全程；两空格缩进；提交前 `npm run format` 且 `format:check` 全绿。
- 比赛状态枚举：`scheduled`/`in_progress`/`finished`；`finished` 显比分、`scheduled` 不显、`in_progress` 可显可隐。
- 错误信封 `{ error: { code, message, requestId? } }`；响应头 `x-request-id`。
- 状态码：200 查询、400 参数错误、404 不存在、500 内部错误。
- 接口前缀 `/api/*`；前端经 Next.js rewrites 同源代理（客户端），RSC 直连后端绝对 URL（`BACKEND_INTERNAL_URL`，默认 `http://localhost:7001`）。
- OpenAPI 契约权威：`contracts/openapi.yaml`；前端不引入 openapi-codegen，手写 `lib/types.ts` 并注释指明权威来源。
- 时区：`Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai' })` 固定，避免 SSR/client hydration 不匹配。
- 通用 UI 抽到 `src/components/`；状态徽标用纯文本无 role；比分用 `aria-label` 优化朗读；错误区 `role="alert"`，空结果 `role="status"`。
- `useSearchParams` 必须父级 `<Suspense>` 包裹，否则 SSR 抛错。
- 本地不入库（Windows 适配）：`frontend/package.json` 的 `dev` 脚本（`node dev.js`）、未跟踪 `frontend/dev.js`、根 `package.json`/`package-lock.json` 的 `cross-env`。这些文件保持未提交状态，`git add` 前确认未误暂存。
- 现有 `frontend/eslint.config.mjs` 已忽略 `dev.js`，不动。
- 后端 002 已稳定 CI 绿，本计划不动后端代码与契约。

---

## File Structure

- Create: `frontend/vitest.config.ts` — vitest 配置，jsdom 环境，alias `@` → `src`。
- Create: `frontend/playwright.config.ts` — Playwright 配置，baseURL 取 `FRONTEND_URL`，webServer 复用 `npm run dev`。
- Create: `frontend/test/setup.ts` — vitest setup，环境变量前置，jest-dom matchers，msw 启停。
- Create: `frontend/test/server.ts` — msw `setupServer`。
- Create: `frontend/test/handlers.ts` — msw handlers，复用 `@/lib/config` 的 `API_BASE`。
- Create: `frontend/test/sample-data.ts` — 测试用样本数据（与后端种子对齐：1 赛事 / 4 球队 / 6 比赛）。
- Create: `frontend/src/lib/config.ts` — `API_BASE` 单一来源。
- Create: `frontend/src/lib/api-error.ts` — `ApiError` 类。
- Create: `frontend/src/lib/api.server.ts` — 服务端 fetch，`import 'server-only'`，绝对 URL，`CacheOptions` discriminated union。
- Create: `frontend/src/lib/api.client.ts` — 客户端 fetch，`import 'client-only'`，相对路径。
- Create: `frontend/src/lib/types.ts` — `Tournament`/`Team`/`Match`/`MatchStatus`/`Pagination`/`MatchListResponse`。
- Create: `frontend/src/lib/format.ts` — `formatKickoffAt` 固定 `Asia/Shanghai`，`formatStatus` 中文标签。
- Create: `frontend/src/lib/focus-ring.ts` — `focusRing` Tailwind 类常量。
- Create: `frontend/src/components/Skeleton.tsx`
- Create: `frontend/src/components/EmptyState.tsx`
- Create: `frontend/src/components/ErrorState.tsx` — `"use client"`，`role="alert"`，`onRetry` prop。
- Create: `frontend/src/components/StatusBadge.tsx`
- Create: `frontend/src/components/ScoreBoard.tsx`
- Create: `frontend/src/components/Card.tsx`
- Create: `frontend/src/components/Pagination.tsx` — `"use client"`，URL `?page=N` 同步。
- Create: `frontend/src/components/MatchStatusFilter.tsx` — `"use client"`，radio group，URL `?status=` 同步。
- Create: `frontend/src/components/MatchCard.tsx`
- Create: `frontend/src/components/TournamentsSection.tsx` — RSC，首页赛事区。
- Create: `frontend/src/components/MatchListSection.tsx` — `"use client"`，赛程/比赛区，含错误承接边界注释。
- Create: `frontend/src/app/loading.tsx` — 首页骨架（AC-14）。
- Create: `frontend/src/app/error.tsx` — `"use client"`，首页错误 + `reset()` 重试（AC-17）。
- Create: `frontend/src/app/not-found.tsx` — 通用 404。
- Create: `frontend/src/app/tournaments/[id]/page.tsx` — RSC，赛事详情（AC-18）。
- Create: `frontend/src/app/tournaments/[id]/not-found.tsx` — "赛事不存在"（AC-23）。
- Create: `frontend/src/app/teams/[id]/page.tsx` — RSC，球队详情（AC-21）。
- Create: `frontend/src/app/teams/[id]/not-found.tsx` — "球队不存在"（AC-23）。
- Create: `frontend/src/app/matches/[id]/page.tsx` — RSC，比赛详情（AC-22）。
- Create: `frontend/src/app/matches/[id]/not-found.tsx` — "比赛不存在"（AC-23）。
- Modify: `frontend/src/app/page.tsx` — 改为 RSC：`<TournamentsSection/>` + `dynamic(() => CourseDashboard, { ssr:false, loading })`。
- Delete: `frontend/test/smoke.test.mjs` — 迁为 `smoke.test.ts` 并入 vitest。
- Create: `frontend/test/smoke.test.ts`
- Create: `frontend/test/skeleton.test.tsx`、`empty-state.test.tsx`、`error-state.test.tsx`、`status-badge.test.tsx`、`score-board.test.tsx`、`card.test.tsx`、`pagination.test.tsx`、`match-status-filter.test.tsx`、`match-card.test.tsx`、`tournaments-section.test.tsx`、`app-loading.test.tsx`、`app-error.test.tsx`、`match-list-section.test.tsx`、`tournament-detail-page.test.tsx`、`team-detail-page.test.tsx`、`match-detail-page.test.tsx`、`not-found.test.tsx`、`api.test.ts`、`format.test.ts`、`msw-server.test.ts`
- Create: `frontend/e2e/home-skeleton.spec.ts`、`frontend/e2e/browse-flow.spec.ts`、`frontend/e2e/error-retry.spec.ts`
- Modify: `frontend/package.json` — 新增 devDependencies 与 `test:e2e` 脚本；`test` 脚本改为 `vitest run`。
- Modify: `.env.example`（若存在；不存在则不动）— 补 `BACKEND_INTERNAL_URL`/`FRONTEND_URL` 说明。
- Modify: `specs/002-match-browsing.md` — 实现完成后补 AC-14..24 验证映射"结果/证据"列。

## Interfaces（跨任务约定）

- `apiGet<T>(path: string, options?: CacheOptions): Promise<T>`（server）与 `apiGet<T>(path: string): Promise<T>`（client）；`CacheOptions = { noStore: true } | { revalidate: number }`。
- `ApiError`：`new ApiError(status: number, code: string | undefined, message: string)`；`.status`/`.code`/`.message`。
- 类型 `Tournament`/`Team`/`Match`/`MatchStatus`/`Pagination`/`MatchListResponse` 见 `lib/types.ts`，与 `contracts/openapi.yaml` 字段对齐。
- 通用组件 props：`Skeleton` 无 props 或 `{ lines?: number }`；`EmptyState { message: string }`；`ErrorState { message: string; onRetry?: () => void; children?: ReactNode }`；`StatusBadge { status: MatchStatus }`；`ScoreBoard { homeScore: number; awayScore: number }`；`Card { title: ReactNode; children: ReactNode; footer?: ReactNode }`；`Pagination { page: number; pageSize: number; total: number }`；`MatchStatusFilter { current: MatchStatus | undefined; onChange: (s: MatchStatus | undefined) => void }`。
- `MatchListSection { tournamentId?: string; teamId?: string }`：内部用 `useSearchParams` 读 `status`/`page`，`useRouter` 同步 URL；渲染 `<MatchStatusFilter>` + `<MatchCard>` 列表 + `<Pagination>` + `<ErrorState>`（错误时）。
- `TournamentsSection` 无 props，RSC 内部 `apiGet('/api/tournaments', { revalidate: 60 })`。

---

### Task 1: 依赖安装 + vitest 基建 + smoke 迁移

**Files:**

- Modify: `frontend/package.json`
- Create: `frontend/vitest.config.ts`
- Create: `frontend/test/setup.ts`
- Delete: `frontend/test/smoke.test.mjs`
- Create: `frontend/test/smoke.test.ts`

**Interfaces:**

- Produces: vitest 运行环境、`test/setup.ts` 启停 msw 的占位（msw 实际 handlers 在 Task 4 落地）。

- [ ] **Step 1: 安装依赖**

Run:

```bash
npm install --save-dev --workspace frontend vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom msw @playwright/test
```

Expected: 安装成功，`frontend/package.json` devDependencies 含上述包。

- [ ] **Step 2: 写 `frontend/vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    globals: true,
    css: false,
  },
  resolve: { alias: { "@": resolve(__dirname, "src") } },
});
```

- [ ] **Step 3: 写 `frontend/test/setup.ts`（msw handlers 在 Task 4 补全，先做空 server）**

```ts
import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, beforeAll } from "vitest";
import { server } from "./server";

process.env.BACKEND_INTERNAL_URL =
  process.env.BACKEND_INTERNAL_URL ?? "http://localhost:7001";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```

- [ ] **Step 4: 写 `frontend/test/server.ts`（空 handlers，Task 4 填充）**

```ts
import { setupServer } from "msw/node";

export const server = setupServer();
```

- [ ] **Step 5: 删除 `frontend/test/smoke.test.mjs`，写 `frontend/test/smoke.test.ts`**

```ts
import { describe, test, expect } from "vitest";

describe("vitest smoke", () => {
  test("jsdom + fetch available", () => {
    expect(typeof fetch).toBe("function");
    expect(document).toBeDefined();
  });
});
```

- [ ] **Step 6: 改 `frontend/package.json` 的 `test` 脚本**

把 `"test": "node --test test/*.test.mjs"` 改为：

```json
"test": "vitest run",
"test:e2e": "playwright test"
```

- [ ] **Step 7: 跑测试确认 vitest 工作**

Run: `npm run test --workspace frontend`
Expected: PASS（1 个 smoke test 通过）。

- [ ] **Step 8: 跑 lint 确认类型无误**

Run: `npm run lint --workspace frontend`
Expected: PASS。

- [ ] **Step 9: 格式化 + 提交**

```bash
npm run format
git add frontend/vitest.config.ts frontend/test/setup.ts frontend/test/server.ts frontend/test/smoke.test.ts
git add frontend/test/smoke.test.mjs  # 仓库已删，git add 实为删除记录
git add frontend/package.json package-lock.json
git commit -m "chore(frontend): add vitest and migrate smoke test"
```

注意：npm workspaces 用根 `package-lock.json`（无 `frontend/package-lock.json`）。控制器已在派发前 stash 本地 Windows 适配（`frontend/package.json` 的 `dev: node dev.js`、根 `package.json`/`package-lock.json` 的 `cross-env`、未跟踪 `frontend/dev.js`），故当前工作区干净，`git add frontend/package.json package-lock.json` 不会混入本地适配。本 task 完成后控制器会 `git stash pop` 恢复本地适配。

---

### Task 2: lib/config + api-error + api.server + api.client + 单元测试

**Files:**

- Create: `frontend/src/lib/config.ts`
- Create: `frontend/src/lib/api-error.ts`
- Create: `frontend/src/lib/api.server.ts`
- Create: `frontend/src/lib/api.client.ts`
- Create: `frontend/test/api.test.ts`

**Interfaces:**

- Produces: `API_BASE` 常量；`ApiError` 类；`apiGet`（server 与 client 两个版本）。

- [ ] **Step 1: 写失败测试 `frontend/test/api.test.ts`**

```ts
import { describe, test, expect, vi, beforeEach } from "vitest";
import { ApiError } from "@/lib/api-error";

describe("ApiError", () => {
  test("carries status/code/message", () => {
    const e = new ApiError(404, "TOURNAMENT_NOT_FOUND", "赛事不存在");
    expect(e.status).toBe(404);
    expect(e.code).toBe("TOURNAMENT_NOT_FOUND");
    expect(e.message).toBe("赛事不存在");
    expect(e instanceof Error).toBe(true);
  });
});

describe("api.client apiGet", () => {
  beforeEach(() => vi.unstubAllGlobals());

  test("returns parsed body on 200", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: { id: 1 } }), { status: 200 }),
      ),
    );
    const { apiGet } = await import("@/lib/api.client");
    const r = await apiGet<{ data: { id: number } }>("/api/tournaments/1");
    expect(r.data.id).toBe(1);
  });

  test("throws ApiError on 404 with envelope body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: { code: "X_NOT_FOUND", message: "不存在" },
            }),
            { status: 404 },
          ),
      ),
    );
    const { apiGet } = await import("@/lib/api.client");
    await expect(apiGet("/api/x/1")).rejects.toMatchObject({
      status: 404,
      code: "X_NOT_FOUND",
    });
  });

  test("throws ApiError on non-JSON body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not json", { status: 500 })),
    );
    const { apiGet } = await import("@/lib/api.client");
    await expect(apiGet("/api/x")).rejects.toMatchObject({ status: 500 });
  });
});

describe("api.server apiGet CacheOptions type safety", () => {
  test("compiles when only noStore passed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
    const { apiGet } = await import("@/lib/api.server");
    await expect(apiGet("/api/matches", { noStore: true })).resolves.toEqual(
      {},
    );
  });

  test("compiles when only revalidate passed", async () => {
    const calls: RequestInit[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init?: RequestInit) => {
        calls.push(init ?? {});
        return new Response("{}", { status: 200 });
      }),
    );
    const { apiGet } = await import("@/lib/api.server");
    await apiGet("/api/tournaments", { revalidate: 60 });
    expect(calls[0]).toMatchObject({ next: { revalidate: 60 } });
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL（`@/lib/api-error`、`@/lib/api.client`、`@/lib/api.server` 均不存在）。

- [ ] **Step 3: 写 `frontend/src/lib/config.ts`**

```ts
export const API_BASE =
  typeof window === "undefined"
    ? (process.env.BACKEND_INTERNAL_URL ?? "http://localhost:7001")
    : "";
```

- [ ] **Step 4: 写 `frontend/src/lib/api-error.ts`**

```ts
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
```

- [ ] **Step 5: 写 `frontend/src/lib/api.server.ts`**

```ts
import "server-only";
import { API_BASE } from "./config";
import { ApiError } from "./api-error";

type CacheOptions = { noStore: true } | { revalidate: number };

export async function apiGet<T>(
  path: string,
  options?: CacheOptions,
): Promise<T> {
  const init: RequestInit = {};
  if (options && "noStore" in options) {
    init.cache = "no-store";
  } else if (options && "revalidate" in options) {
    (init as RequestInit & { next?: { revalidate: number } }).next = {
      revalidate: options.revalidate,
    };
  }
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      body?.error?.code,
      body?.error?.message ?? "请求失败",
    );
  }
  return (await res.json()) as T;
}
```

- [ ] **Step 6: 写 `frontend/src/lib/api.client.ts`**

```ts
import "client-only";
import { ApiError } from "./api-error";

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      body?.error?.code,
      body?.error?.message ?? "请求失败",
    );
  }
  return (await res.json()) as T;
}
```

- [ ] **Step 7: 跑测试确认通过**

Run: `npm run test --workspace frontend`
Expected: PASS（所有 api 测试通过）。

- [ ] **Step 8: lint + 提交**

```bash
npm run lint --workspace frontend
npm run format
git add frontend/src/lib/config.ts frontend/src/lib/api-error.ts frontend/src/lib/api.server.ts frontend/src/lib/api.client.ts frontend/test/api.test.ts
git commit -m "feat(frontend): add api helpers with type-safe cache options"
```

---

### Task 3: lib/types + lib/format + 单元测试

**Files:**

- Create: `frontend/src/lib/types.ts`
- Create: `frontend/src/lib/format.ts`
- Create: `frontend/test/format.test.ts`

**Interfaces:**

- Produces: `Tournament`/`Team`/`Match`/`MatchStatus`/`Pagination`/`MatchListResponse` 类型；`formatKickoffAt`、`formatStatus`。

- [ ] **Step 1: 写失败测试 `frontend/test/format.test.ts`**

```ts
import { describe, test, expect } from "vitest";
import { formatKickoffAt, formatStatus } from "@/lib/format";

describe("formatKickoffAt", () => {
  test("formats ISO to zh-CN Asia/Shanghai", () => {
    const s = formatKickoffAt("2026-08-01T10:00:00Z");
    expect(s).toMatch(/2026/);
    expect(s).toMatch(/08/);
    expect(s).toMatch(/18/); // 18:00 in Asia/Shanghai
  });
});

describe("formatStatus", () => {
  test("maps scheduled/in_progress/finished to Chinese", () => {
    expect(formatStatus("scheduled")).toBe("未开始");
    expect(formatStatus("in_progress")).toBe("进行中");
    expect(formatStatus("finished")).toBe("已结束");
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL（`@/lib/format` 不存在）。

- [ ] **Step 3: 写 `frontend/src/lib/types.ts`**

字段权威来源：`contracts/openapi.yaml` 的 schemas。前端手写一份与契约对齐。

```ts
export type MatchStatus = "scheduled" | "in_progress" | "finished";

export interface Tournament {
  id: number;
  name: string;
  year: string;
  country: string | null;
  createdAt: string;
}

export interface Team {
  id: number;
  name: string;
  shortName: string;
  logoUrl: string | null;
  createdAt: string;
}

export interface Match {
  id: number;
  tournamentId: number;
  homeTeamId: number;
  awayTeamId: number;
  kickoffAt: string;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  stage: string | null;
  round: string | null;
  createdAt: string;
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
}

export interface MatchListResponse {
  data: Match[];
  pagination: Pagination;
}

export interface ApiErrorBody {
  error: { code: string; message: string; requestId?: string };
}
```

- [ ] **Step 4: 写 `frontend/src/lib/format.ts`**

```ts
import type { MatchStatus } from "./types";

const fmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatKickoffAt(iso: string): string {
  return fmt.format(new Date(iso));
}

export function formatStatus(status: MatchStatus): string {
  return { scheduled: "未开始", in_progress: "进行中", finished: "已结束" }[
    status
  ];
}
```

- [ ] **Step 5: 跑测试确认通过**

Run: `npm run test --workspace frontend`
Expected: PASS。

- [ ] **Step 6: lint + 提交**

```bash
npm run lint --workspace frontend
npm run format
git add frontend/src/lib/types.ts frontend/src/lib/format.ts frontend/test/format.test.ts
git commit -m "feat(frontend): add types and format helpers"
```

---

### Task 4: msw handlers + sample-data + 单元测试

**Files:**

- Create: `frontend/test/sample-data.ts`
- Modify: `frontend/test/server.ts`
- Create: `frontend/test/handlers.ts`
- Create: `frontend/test/msw-server.test.ts`

**Interfaces:**

- Produces: `server`（msw 实例）；`handlers`（按 AC 场景编列）；`SAMPLE_*`（与后端种子对齐：1 赛事 / 4 球队 / 6 比赛）。
- Consumes: `@/lib/config` 的 `API_BASE`。

- [ ] **Step 1: 写 `frontend/test/sample-data.ts`**

与后端种子对齐（见 backend plan Task 3）：

```ts
import type { Match, Team, Tournament } from "@/lib/types";

export const SAMPLE_TOURNAMENT: Tournament = {
  id: 1,
  name: "示例超级杯",
  year: "2026",
  country: "CN",
  createdAt: "2026-07-01T00:00:00.000Z",
};

export const SAMPLE_TEAMS: Team[] = [
  {
    id: 1,
    name: "红狼",
    shortName: "RED",
    logoUrl: null,
    createdAt: "2026-07-01T00:00:00.000Z",
  },
  {
    id: 2,
    name: "蓝鹰",
    shortName: "BLU",
    logoUrl: null,
    createdAt: "2026-07-01T00:00:00.000Z",
  },
  {
    id: 3,
    name: "绿隼",
    shortName: "GRN",
    logoUrl: null,
    createdAt: "2026-07-01T00:00:00.000Z",
  },
  {
    id: 4,
    name: "金狮",
    shortName: "GLD",
    logoUrl: null,
    createdAt: "2026-07-01T00:00:00.000Z",
  },
];

export const SAMPLE_MATCHES: Match[] = [
  {
    id: 1,
    tournamentId: 1,
    homeTeamId: 1,
    awayTeamId: 2,
    kickoffAt: "2026-08-01T10:00:00Z",
    status: "finished",
    homeScore: 2,
    awayScore: 1,
    stage: "Group A",
    round: "1",
    createdAt: "2026-07-01T00:00:00.000Z",
  },
  {
    id: 2,
    tournamentId: 1,
    homeTeamId: 3,
    awayTeamId: 4,
    kickoffAt: "2026-08-01T13:00:00Z",
    status: "finished",
    homeScore: 0,
    awayScore: 0,
    stage: "Group A",
    round: "1",
    createdAt: "2026-07-01T00:00:00.000Z",
  },
  {
    id: 3,
    tournamentId: 1,
    homeTeamId: 1,
    awayTeamId: 3,
    kickoffAt: "2026-08-05T10:00:00Z",
    status: "in_progress",
    homeScore: 1,
    awayScore: 0,
    stage: "Group A",
    round: "2",
    createdAt: "2026-07-01T00:00:00.000Z",
  },
  {
    id: 4,
    tournamentId: 1,
    homeTeamId: 2,
    awayTeamId: 4,
    kickoffAt: "2026-08-05T13:00:00Z",
    status: "scheduled",
    homeScore: null,
    awayScore: null,
    stage: "Group A",
    round: "2",
    createdAt: "2026-07-01T00:00:00.000Z",
  },
  {
    id: 5,
    tournamentId: 1,
    homeTeamId: 1,
    awayTeamId: 4,
    kickoffAt: "2026-08-09T10:00:00Z",
    status: "scheduled",
    homeScore: null,
    awayScore: null,
    stage: "Group A",
    round: "3",
    createdAt: "2026-07-01T00:00:00.000Z",
  },
  {
    id: 6,
    tournamentId: 1,
    homeTeamId: 2,
    awayTeamId: 3,
    kickoffAt: "2026-08-09T13:00:00Z",
    status: "scheduled",
    homeScore: null,
    awayScore: null,
    stage: "Group A",
    round: "3",
    createdAt: "2026-07-01T00:00:00.000Z",
  },
];
```

- [ ] **Step 2: 写 `frontend/test/handlers.ts`**

```ts
import { http, HttpResponse } from "msw";
import { API_BASE } from "@/lib/config";
import { SAMPLE_MATCHES, SAMPLE_TEAMS, SAMPLE_TOURNAMENT } from "./sample-data";

function paged(matches: Match[]) {
  return HttpResponse.json({
    data: matches,
    pagination: { page: 1, pageSize: 20, total: matches.length },
  });
}

export const handlers = [
  http.get(`${API_BASE}/api/tournaments`, () =>
    HttpResponse.json({ data: [SAMPLE_TOURNAMENT] }),
  ),
  http.get(`${API_BASE}/api/tournaments/:id`, ({ params }) => {
    const id = Number(params.id);
    if (id !== 1)
      return HttpResponse.json(
        { error: { code: "TOURNAMENT_NOT_FOUND", message: "赛事不存在" } },
        { status: 404 },
      );
    return HttpResponse.json({ data: SAMPLE_TOURNAMENT });
  }),
  http.get(`${API_BASE}/api/teams/:id`, ({ params }) => {
    const t = SAMPLE_TEAMS.find((x) => x.id === Number(params.id));
    if (!t)
      return HttpResponse.json(
        { error: { code: "TEAM_NOT_FOUND", message: "球队不存在" } },
        { status: 404 },
      );
    return HttpResponse.json({ data: t });
  }),
  http.get(`${API_BASE}/api/matches`, ({ request }) => {
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const tournamentId = url.searchParams.get("tournamentId");
    const teamId = url.searchParams.get("teamId");
    const page = Number(url.searchParams.get("page") ?? "1");
    const pageSize = Math.min(
      Number(url.searchParams.get("pageSize") ?? "20"),
      100,
    );
    let list = SAMPLE_MATCHES;
    if (tournamentId)
      list = list.filter((m) => m.tournamentId === Number(tournamentId));
    if (teamId)
      list = list.filter(
        (m) =>
          m.homeTeamId === Number(teamId) || m.awayTeamId === Number(teamId),
      );
    if (
      status &&
      status !== "scheduled" &&
      status !== "in_progress" &&
      status !== "finished"
    ) {
      return HttpResponse.json(
        { error: { code: "INVALID_QUERY", message: "status 非法" } },
        { status: 400 },
      );
    }
    if (status) list = list.filter((m) => m.status === status);
    const start = (page - 1) * pageSize;
    return HttpResponse.json({
      data: list.slice(start, start + pageSize),
      pagination: { page, pageSize, total: list.length },
    });
  }),
  http.get(`${API_BASE}/api/matches/:id`, ({ params }) => {
    const m = SAMPLE_MATCHES.find((x) => x.id === Number(params.id));
    if (!m)
      return HttpResponse.json(
        { error: { code: "MATCH_NOT_FOUND", message: "比赛不存在" } },
        { status: 404 },
      );
    return HttpResponse.json({ data: m });
  }),
];
```

> 上面的 `Match` 类型在 `import` 块中需补 `import type { Match } from "@/lib/types"`。

- [ ] **Step 3: 修改 `frontend/test/server.ts` 注册 handlers**

```ts
import { setupServer } from "msw/node";
import { handlers } from "./handlers";

export const server = setupServer(...handlers);
```

- [ ] **Step 4: 写失败测试 `frontend/test/msw-server.test.ts`**

```ts
import { describe, test, expect } from "vitest";

describe("msw handlers", () => {
  test("GET /api/tournaments returns sample", async () => {
    const r = await fetch("http://localhost:7001/api/tournaments");
    const body = await r.json();
    expect(body.data[0].name).toBe("示例超级杯");
  });

  test("GET /api/matches?status=finished returns 2", async () => {
    const r = await fetch("http://localhost:7001/api/matches?status=finished");
    const body = await r.json();
    expect(body.data.length).toBe(2);
  });

  test("GET /api/tournaments/999 returns 404", async () => {
    const r = await fetch("http://localhost:7001/api/tournaments/999");
    expect(r.status).toBe(404);
    const body = await r.json();
    expect(body.error.code).toBe("TOURNAMENT_NOT_FOUND");
  });
});
```

- [ ] **Step 5: 跑测试确认通过**

Run: `npm run test --workspace frontend`
Expected: PASS（msw 拦截 + 3 个 handler 测试）。

- [ ] **Step 6: lint + 提交**

```bash
npm run lint --workspace frontend
npm run format
git add frontend/test/sample-data.ts frontend/test/handlers.ts frontend/test/server.ts frontend/test/msw-server.test.ts
git commit -m "test(frontend): add msw handlers aligned with backend seed"
```

---

### Task 5: Playwright 配置 + smoke E2E

**Files:**

- Create: `frontend/playwright.config.ts`
- Create: `frontend/e2e/smoke.spec.ts`

**Interfaces:**

- Produces: Playwright 运行环境，`baseURL` 取 `FRONTEND_URL`，`webServer` 复用 `npm run dev`。

- [ ] **Step 1: 写 `frontend/playwright.config.ts`**

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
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
```

> `webServer.command = "npm run dev"` 在根 `package.json` 启动前后端 concurrently；如本机已在 :3000 跑 dev 则 `reuseExistingServer` 复用。

- [ ] **Step 2: 写 smoke E2E `frontend/e2e/smoke.spec.ts`**

```ts
import { test, expect } from "@playwright/test";

test("home loads and shows API link", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
```

- [ ] **Step 3: 安装 Playwright 浏览器二进制**

Run: `npx playwright install --with-deps chromium`
Expected: 安装成功。

- [ ] **Step 4: 跑 E2E smoke（需后端在 :7001 + 前端在 :3000）**

Run: `npm run test:e2e --workspace frontend`
Expected: PASS（首页可加载，h1 可见）。

> 若本地未启 dev server，Playwright webServer 会自动启动；首次启动需等待 backend 编译 + seed。失败时检查 7001 端口。

- [ ] **Step 5: 提交**

```bash
npm run format
git add frontend/playwright.config.ts frontend/e2e/smoke.spec.ts
git commit -m "chore(frontend): add playwright config and smoke e2e"
```

---

### Task 6: Skeleton + 单元测试

**Files:**

- Create: `frontend/src/components/Skeleton.tsx`
- Create: `frontend/test/skeleton.test.tsx`

**Interfaces:**

- Produces: `<Skeleton>` 占位组件，`aria-busy`/`aria-label="加载中"`。

- [ ] **Step 1: 写失败测试 `frontend/test/skeleton.test.tsx`**

```ts
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Skeleton } from "@/components/Skeleton";

describe("Skeleton", () => {
  test("renders with aria-busy and label", () => {
    const { container } = render(<Skeleton />);
    expect(container.firstChild).toHaveAttribute("aria-busy", "true");
    expect(screen.getByLabelText(/加载中/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL（`@/components/Skeleton` 不存在）。

- [ ] **Step 3: 写 `frontend/src/components/Skeleton.tsx`**

```tsx
export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label="加载中"
      className={`animate-pulse rounded-2xl bg-slate-200 ${className}`}
    />
  );
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npm run test --workspace frontend`
Expected: PASS。

- [ ] **Step 5: lint + 提交**

```bash
npm run lint --workspace frontend
npm run format
git add frontend/src/components/Skeleton.tsx frontend/test/skeleton.test.tsx
git commit -m "feat(frontend): add Skeleton component"
```

---

### Task 7: EmptyState + 单元测试

**Files:**

- Create: `frontend/src/components/EmptyState.tsx`
- Create: `frontend/test/empty-state.test.tsx`

**Interfaces:**

- Produces: `<EmptyState { message }>`，`role="status"` 隐式 polite。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { EmptyState } from "@/components/EmptyState";

describe("EmptyState", () => {
  test("renders message with role=status", () => {
    render(<EmptyState message="暂无赛事" />);
    const el = screen.getByRole("status");
    expect(el).toHaveTextContent("暂无赛事");
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL。

- [ ] **Step 3: 写 `frontend/src/components/EmptyState.tsx`**

```tsx
export function EmptyState({ message }: { message: string }) {
  return (
    <p
      role="status"
      className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-slate-600"
    >
      {message}
    </p>
  );
}
```

- [ ] **Step 4: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/components/EmptyState.tsx frontend/test/empty-state.test.tsx
git commit -m "feat(frontend): add EmptyState component"
```

---

### Task 8: ErrorState + 单元测试

**Files:**

- Create: `frontend/src/components/ErrorState.tsx`
- Create: `frontend/test/error-state.test.tsx`

**Interfaces:**

- Produces: `<ErrorState { message; onRetry?; children? }>`，`"use client"`，`role="alert"`，重试按钮。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ErrorState } from "@/components/ErrorState";

describe("ErrorState", () => {
  test("renders message with role=alert", () => {
    render(<ErrorState message="加载失败" />);
    expect(screen.getByRole("alert")).toHaveTextContent("加载失败");
  });

  test("retry button triggers onRetry", async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    render(<ErrorState message="加载失败" onRetry={onRetry} />);
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test("does not render retry button when onRetry undefined", () => {
    render(<ErrorState message="加载失败" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL。

- [ ] **Step 3: 写 `frontend/src/components/ErrorState.tsx`**

```tsx
"use client";

import type { ReactNode } from "react";
import { focusRing } from "@/lib/focus-ring";

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
  children?: ReactNode;
}

export function ErrorState({ message, onRetry, children }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900"
    >
      <p className="font-semibold">{message}</p>
      {children}
      {onRetry && (
        <button
          onClick={onRetry}
          className={`mt-4 rounded-full bg-rose-700 px-4 py-2 text-sm font-semibold text-white ${focusRing}`}
        >
          重试
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 4: 写 `frontend/src/lib/focus-ring.ts`（被 ErrorState 依赖）**

```ts
export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700";
```

- [ ] **Step 5: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/components/ErrorState.tsx frontend/src/lib/focus-ring.ts frontend/test/error-state.test.tsx
git commit -m "feat(frontend): add ErrorState component with role=alert"
```

---

### Task 9: StatusBadge + 单元测试

**Files:**

- Create: `frontend/src/components/StatusBadge.tsx`
- Create: `frontend/test/status-badge.test.tsx`

**Interfaces:**

- Produces: `<StatusBadge { status }>`，纯文本无 role，颜色辅助。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatusBadge } from "@/components/StatusBadge";

describe("StatusBadge", () => {
  test("renders Chinese label for each status", () => {
    const { rerender } = render(<StatusBadge status="scheduled" />);
    expect(screen.getByText("未开始")).toBeInTheDocument();
    rerender(<StatusBadge status="in_progress" />);
    expect(screen.getByText("进行中")).toBeInTheDocument();
    rerender(<StatusBadge status="finished" />);
    expect(screen.getByText("已结束")).toBeInTheDocument();
  });

  test("no role attribute (let screen reader read text naturally)", () => {
    const { container } = render(<StatusBadge status="finished" />);
    expect(container.firstChild).not.toHaveAttribute("role");
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL。

- [ ] **Step 3: 写 `frontend/src/components/StatusBadge.tsx`**

```tsx
import type { MatchStatus } from "@/lib/types";

const STATUS_LABEL: Record<MatchStatus, string> = {
  scheduled: "未开始",
  in_progress: "进行中",
  finished: "已结束",
};

const STATUS_STYLE: Record<MatchStatus, string> = {
  scheduled: "bg-slate-100 text-slate-700",
  in_progress: "bg-amber-100 text-amber-800",
  finished: "bg-emerald-100 text-emerald-800",
};

export function StatusBadge({ status }: { status: MatchStatus }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}
```

- [ ] **Step 4: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/components/StatusBadge.tsx frontend/test/status-badge.test.tsx
git commit -m "feat(frontend): add StatusBadge component"
```

---

### Task 10: ScoreBoard + 单元测试

**Files:**

- Create: `frontend/src/components/ScoreBoard.tsx`
- Create: `frontend/test/score-board.test.tsx`

**Interfaces:**

- Produces: `<ScoreBoard { homeScore; awayScore }>`，`aria-label` 优化朗读。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScoreBoard } from "@/components/ScoreBoard";

describe("ScoreBoard", () => {
  test("renders visible score with accessible label", () => {
    render(<ScoreBoard homeScore={2} awayScore={1} />);
    const el = screen.getByLabelText("2 比 1");
    expect(el).toHaveTextContent("2");
    expect(el).toHaveTextContent("1");
  });

  test("colon is aria-hidden", () => {
    const { container } = render(<ScoreBoard homeScore={0} awayScore={0} />);
    const colon = container.querySelector('[aria-hidden="true"]');
    expect(colon).toBeInTheDocument();
    expect(colon?.textContent).toBe(":");
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL。

- [ ] **Step 3: 写 `frontend/src/components/ScoreBoard.tsx`**

```tsx
export function ScoreBoard({
  homeScore,
  awayScore,
}: {
  homeScore: number;
  awayScore: number;
}) {
  return (
    <span
      aria-label={`${homeScore} 比 ${awayScore}`}
      className="font-mono text-2xl font-bold text-slate-900"
    >
      {homeScore}
      <span aria-hidden="true">:</span>
      {awayScore}
    </span>
  );
}
```

- [ ] **Step 4: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/components/ScoreBoard.tsx frontend/test/score-board.test.tsx
git commit -m "feat(frontend): add ScoreBoard component"
```

---

### Task 11: Card + 单元测试

**Files:**

- Create: `frontend/src/components/Card.tsx`
- Create: `frontend/test/card.test.tsx`

**Interfaces:**

- Produces: `<Card { title; children; footer? }>` 通用卡片壳。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Card } from "@/components/Card";

describe("Card", () => {
  test("renders title and children", () => {
    render(
      <Card title={<h3 id="t1">示例超级杯</h3>}>
        <p>2026</p>
      </Card>,
    );
    expect(screen.getByText("示例超级杯")).toBeInTheDocument();
    expect(screen.getByText("2026")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL。

- [ ] **Step 3: 写 `frontend/src/components/Card.tsx`**

```tsx
import type { ReactNode } from "react";

export function Card({
  title,
  children,
  footer,
}: {
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      {title}
      <div className="mt-3 text-slate-600">{children}</div>
      {footer && <div className="mt-4">{footer}</div>}
    </article>
  );
}
```

- [ ] **Step 4: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/components/Card.tsx frontend/test/card.test.tsx
git commit -m "feat(frontend): add Card component"
```

---

### Task 12: Pagination + 单元测试

**Files:**

- Create: `frontend/src/components/Pagination.tsx`
- Create: `frontend/test/pagination.test.tsx`

**Interfaces:**

- Produces: `<Pagination { page; pageSize; total }>` Client 组件，URL `?page=N` 同步，`<nav aria-label="分页">`，当前页 `aria-current="page"`。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useSearchParams } from "react-router-dom";
import { Pagination } from "@/components/Pagination";

// 用 react-router-dom 测 URL 同步，因 next/navigation 在 vitest jsdom 难以模拟
// 实际组件用 next/navigation 的 useSearchParams + useRouter，测试时通过适配器 mock
vi.mock("next/navigation", () => {
  const { useSearchParams: useReactSearchParams, useNavigate } = require("react-router-dom");
  return {
    useSearchParams: useReactSearchParams,
    useRouter: () => ({ push: (url: string) => useNavigate()(url) }),
  };
});

function wrap(initialPath: string, children: React.ReactNode) {
  return (
    <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>
  );
}

describe("Pagination", () => {
  test("renders pages with aria-current on active", () => {
    render(
      wrap("/?page=1", <Pagination page={1} pageSize={20} total={50} />),
    );
    expect(screen.getByRole("navigation", { name: "分页" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "第 1 页" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "第 2 页" })).toBeInTheDocument();
  });

  test("clicking page 2 updates URL to ?page=2", async () => {
    const user = userEvent.setup();
    render(
      wrap("/?page=1", <Pagination page={1} pageSize={20} total={50} />),
    );
    await user.click(screen.getByRole("link", { name: "第 2 页" }));
    expect(screen.getByRole("link", { name: "第 2 页" })).toHaveAttribute("aria-current", "page");
  });
});
```

- [ ] **Step 2: 安装 react-router-dom（仅测试用，非生产依赖）**

Run: `npm install --save-dev --workspace frontend react-router-dom`
Expected: 安装成功。

> 注：生产代码仍用 next/navigation；react-router-dom 只在测试中作为 mock 适配器。

- [ ] **Step 3: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL（`@/components/Pagination` 不存在）。

- [ ] **Step 4: 写 `frontend/src/components/Pagination.tsx`**

```tsx
"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { focusRing } from "@/lib/focus-ring";

export function Pagination({
  page,
  pageSize,
  total,
}: {
  page: number;
  pageSize: number;
  total: number;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function goTo(n: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(n));
    router.push(`?${params.toString()}`);
  }

  return (
    <nav aria-label="分页" className="mt-6 flex gap-2">
      {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          onClick={() => goTo(n)}
          aria-label={`第 ${n} 页`}
          aria-current={n === page ? "page" : undefined}
          className={`rounded-full px-3 py-1 text-sm ${
            n === page
              ? "bg-blue-700 text-white"
              : "bg-slate-100 text-slate-700"
          } ${focusRing}`}
        >
          {n}
        </button>
      ))}
    </nav>
  );
}
```

- [ ] **Step 5: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/components/Pagination.tsx frontend/test/pagination.test.tsx frontend/package.json frontend/package-lock.json
git commit -m "feat(frontend): add Pagination component with URL sync"
```

---

### Task 13: MatchStatusFilter + 单元测试

**Files:**

- Create: `frontend/src/components/MatchStatusFilter.tsx`
- Create: `frontend/test/match-status-filter.test.tsx`

**Interfaces:**

- Produces: `<MatchStatusFilter { current; onChange }>` Client 组件，radio group（4 档：全部/未开始/进行中/已结束），`<fieldset><legend>` 包裹。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MatchStatusFilter } from "@/components/MatchStatusFilter";

describe("MatchStatusFilter", () => {
  test("renders 4 radio options inside fieldset", () => {
    render(<MatchStatusFilter current={undefined} onChange={() => {}} />);
    expect(screen.getByRole("group", { name: "比赛状态" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "全部" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "未开始" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "进行中" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "已结束" })).toBeInTheDocument();
  });

  test("clicking 已结束 calls onChange with 'finished'", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<MatchStatusFilter current={undefined} onChange={onChange} />);
    await user.click(screen.getByRole("radio", { name: "已结束" }));
    expect(onChange).toHaveBeenCalledWith("finished");
  });

  test("clicking 全部 calls onChange with undefined", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<MatchStatusFilter current={"finished"} onChange={onChange} />);
    await user.click(screen.getByRole("radio", { name: "全部" }));
    expect(onChange).toHaveBeenCalledWith(undefined);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL。

- [ ] **Step 3: 写 `frontend/src/components/MatchStatusFilter.tsx`**

```tsx
"use client";

import type { MatchStatus } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";

const OPTIONS: Array<{ value: MatchStatus | undefined; label: string }> = [
  { value: undefined, label: "全部" },
  { value: "scheduled", label: "未开始" },
  { value: "in_progress", label: "进行中" },
  { value: "finished", label: "已结束" },
];

export function MatchStatusFilter({
  current,
  onChange,
}: {
  current: MatchStatus | undefined;
  onChange: (s: MatchStatus | undefined) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-slate-700">
        比赛状态
      </legend>
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map((opt) => (
          <label
            key={opt.label}
            className={`cursor-pointer rounded-full px-3 py-1 text-sm ${
              current === opt.value
                ? "bg-blue-700 text-white"
                : "bg-slate-100 text-slate-700"
            } ${focusRing}`}
          >
            <input
              type="radio"
              name="status"
              className="sr-only"
              checked={current === opt.value}
              onChange={() => onChange(opt.value)}
            />
            {opt.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
```

- [ ] **Step 4: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/components/MatchStatusFilter.tsx frontend/test/match-status-filter.test.tsx
git commit -m "feat(frontend): add MatchStatusFilter radio group"
```

---

### Task 14: MatchCard + 单元测试

**Files:**

- Create: `frontend/src/components/MatchCard.tsx`
- Create: `frontend/test/match-card.test.tsx`

**Interfaces:**

- Consumes: `Match`，主队/客队名（由调用方解析后传入或 MatchCard 自行 fetch teams）。
- Produces: `<MatchCard { match; homeTeam; awayTeam }>`，`<li>` 内 `<article>`，含队名、开球时间、StatusBadge、ScoreBoard（条件渲染）。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MatchCard } from "@/components/MatchCard";
import type { Match, Team } from "@/lib/types";

const home: Team = { id: 1, name: "红狼", shortName: "RED", logoUrl: null, createdAt: "2026-07-01T00:00:00.000Z" };
const away: Team = { id: 2, name: "蓝鹰", shortName: "BLU", logoUrl: null, createdAt: "2026-07-01T00:00:00.000Z" };

describe("MatchCard", () => {
  test("finished match shows score", () => {
    const m: Match = {
      id: 1, tournamentId: 1, homeTeamId: 1, awayTeamId: 2,
      kickoffAt: "2026-08-01T10:00:00Z", status: "finished",
      homeScore: 2, awayScore: 1, stage: "Group A", round: "1", createdAt: "2026-07-01T00:00:00.000Z",
    };
    render(<MatchCard match={m} homeTeam={home} awayTeam={away} />);
    expect(screen.getByText("红狼")).toBeInTheDocument();
    expect(screen.getByText("蓝鹰")).toBeInTheDocument();
    expect(screen.getByText("已结束")).toBeInTheDocument();
    expect(screen.getByLabelText("2 比 1")).toBeInTheDocument();
  });

  test("scheduled match hides score", () => {
    const m: Match = {
      id: 4, tournamentId: 1, homeTeamId: 2, awayTeamId: 4,
      kickoffAt: "2026-08-05T13:00:00Z", status: "scheduled",
      homeScore: null, awayScore: null, stage: "Group A", round: "2", createdAt: "2026-07-01T00:00:00.000Z",
    };
    render(<MatchCard match={m} homeTeam={home} awayTeam={away} />);
    expect(screen.getByText("未开始")).toBeInTheDocument();
    expect(screen.queryByLabelText(/比/)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL。

- [ ] **Step 3: 写 `frontend/src/components/MatchCard.tsx`**

```tsx
import type { Match, Team } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";
import { ScoreBoard } from "./ScoreBoard";
import { formatKickoffAt } from "@/lib/format";

export function MatchCard({
  match,
  homeTeam,
  awayTeam,
}: {
  match: Match;
  homeTeam: Team;
  awayTeam: Team;
}) {
  const showScore =
    match.status === "finished" || match.status === "in_progress";
  return (
    <li>
      <article className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <div className="font-semibold text-slate-900">
            {homeTeam.name} <span className="text-slate-400">vs</span>{" "}
            {awayTeam.name}
          </div>
          <StatusBadge status={match.status} />
        </div>
        <div className="mt-2 flex items-center justify-between text-sm text-slate-600">
          <time dateTime={match.kickoffAt}>
            {formatKickoffAt(match.kickoffAt)}
          </time>
          {showScore &&
            match.homeScore !== null &&
            match.awayScore !== null && (
              <ScoreBoard
                homeScore={match.homeScore}
                awayScore={match.awayScore}
              />
            )}
        </div>
      </article>
    </li>
  );
}
```

- [ ] **Step 4: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/components/MatchCard.tsx frontend/test/match-card.test.tsx
git commit -m "feat(frontend): add MatchCard component"
```

---

### Task 15: TournamentsSection（RSC）+ 单元测试

**Files:**

- Create: `frontend/src/components/TournamentsSection.tsx`
- Create: `frontend/test/tournaments-section.test.tsx`

**Interfaces:**

- Consumes: `apiGet` from `@/lib/api.server`。
- Produces: `<TournamentsSection>` RSC，`apiGet('/api/tournaments', { revalidate: 60 })`；非空渲染卡片列表 + 链接；空渲染 `<EmptyState>`。覆盖 AC-15/16。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TournamentsSection } from "@/components/TournamentsSection";

vi.mock("@/lib/api.server", () => ({
  apiGet: vi.fn(),
}));

import { apiGet } from "@/lib/api.server";

describe("TournamentsSection", () => {
  test("AC-15: renders cards with links when non-empty", async () => {
    vi.mocked(apiGet).mockResolvedValue({
      data: [
        {
          id: 1,
          name: "示例超级杯",
          year: "2026",
          country: "CN",
          createdAt: "2026-07-01T00:00:00Z",
        },
      ],
    });
    const { TournamentsSection } =
      await import("@/components/TournamentsSection");
    render(await TournamentsSection());
    const link = screen.getByRole("link", { name: /示例超级杯/ });
    expect(link).toHaveAttribute("href", "/tournaments/1");
    expect(screen.getByText(/2026/)).toBeInTheDocument();
  });

  test("AC-16: renders EmptyState when data:[]", async () => {
    vi.mocked(apiGet).mockResolvedValue({ data: [] });
    const { TournamentsSection } =
      await import("@/components/TournamentsSection");
    render(await TournamentsSection());
    expect(screen.getByRole("status")).toHaveTextContent("暂无赛事");
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL。

- [ ] **Step 3: 写 `frontend/src/components/TournamentsSection.tsx`**

```tsx
import { apiGet } from "@/lib/api.server";
import type { Tournament } from "@/lib/types";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";

interface TournamentsResponse {
  data: Tournament[];
}

export async function TournamentsSection() {
  const res = await apiGet<TournamentsResponse>("/api/tournaments", {
    revalidate: 60,
  });
  if (res.data.length === 0) {
    return <EmptyState message="暂无赛事" />;
  }
  return (
    <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {res.data.map((t) => (
        <li key={t.id}>
          <a href={`/tournaments/${t.id}`} className="block hover:shadow-md">
            <Card
              title={
                <h3 className="text-xl font-bold text-slate-900">{t.name}</h3>
              }
            >
              <p>赛季：{t.year}</p>
              {t.country && <p>主办国：{t.country}</p>}
            </Card>
          </a>
        </li>
      ))}
    </ul>
  );
}
```

- [ ] **Step 4: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/components/TournamentsSection.tsx frontend/test/tournaments-section.test.tsx
git commit -m "feat(frontend): add TournamentsSection RSC for home"
```

---

### Task 16: app/loading.tsx + 单元测试

**Files:**

- Create: `frontend/src/app/loading.tsx`
- Create: `frontend/test/app-loading.test.tsx`

**Interfaces:**

- Produces: 默认 `loading.tsx`，渲染 3 张骨架卡片（AC-14 单元验证：骨架组件结构存在）。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import Loading from "@/app/loading";

describe("app/loading", () => {
  test("AC-14: renders 3 skeleton cards with aria-busy", () => {
    render(<Loading />);
    const skeletons = screen.getAllByLabelText(/加载中/);
    expect(skeletons.length).toBeGreaterThanOrEqual(1);
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL。

- [ ] **Step 3: 写 `frontend/src/app/loading.tsx`**

```tsx
import { Skeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div
      className="grid gap-5 md:grid-cols-2 lg:grid-cols-3"
      aria-label="正在加载赛事"
    >
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-40" />
      ))}
    </div>
  );
}
```

- [ ] **Step 4: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/app/loading.tsx frontend/test/app-loading.test.tsx
git commit -m "feat(frontend): add home loading skeleton"
```

---

### Task 17: app/error.tsx + 单元测试

**Files:**

- Create: `frontend/src/app/error.tsx`
- Create: `frontend/test/app-error.test.tsx`

**Interfaces:**

- Produces: `error.tsx` Client 组件，`reset()` 重试，固定文案，无 stack（AC-17）。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

describe("app/error", () => {
  test("AC-17: shows fixed message and retry button, no stack", async () => {
    const reset = vi.fn();
    const { default: ErrorBoundary } = await import("@/app/error");
    render(<ErrorBoundary error={new Error("internal stack trace")} reset={reset} />);
    expect(screen.getByRole("alert")).toHaveTextContent("暂时无法加载");
    expect(screen.queryByText(/internal stack trace/)).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL。

- [ ] **Step 3: 写 `frontend/src/app/error.tsx`**

```tsx
"use client";

import { ErrorState } from "@/components/ErrorState";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ErrorState message="暂时无法加载，请稍后重试" onRetry={reset} />;
}
```

- [ ] **Step 4: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/app/error.tsx frontend/test/app-error.test.tsx
git commit -m "feat(frontend): add home error boundary with reset"
```

---

### Task 18: app/page.tsx 改造（dynamic CourseDashboard + TournamentsSection）

**Files:**

- Modify: `frontend/src/app/page.tsx`

**Interfaces:**

- Produces: 首页 RSC 外壳，渲染 `<TournamentsSection/>` + `dynamic(() => CourseDashboard, { ssr:false, loading })`。

- [ ] **Step 1: 改 `frontend/src/app/page.tsx`**

```tsx
import dynamic from "next/dynamic";
import { TournamentsSection } from "@/components/TournamentsSection";
import { Skeleton } from "@/components/Skeleton";

const CourseDashboard = dynamic(
  () => import("@/components/course-dashboard").then((m) => m.CourseDashboard),
  {
    ssr: false,
    loading: () => <Skeleton className="h-48" />,
  },
);

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 py-10 sm:px-10 sm:py-16">
      <header className="mb-14 grid gap-8 border-b border-slate-200 pb-12 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <p className="mb-4 font-mono text-sm font-semibold tracking-[0.2em] text-blue-700 uppercase">
            赛事信息服务平台
          </p>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-slate-950 sm:text-6xl">
            浏览赛事、赛程与球队
          </h1>
        </div>
      </header>

      <section aria-labelledby="tournaments-heading" className="mb-16">
        <h2
          id="tournaments-heading"
          className="mb-6 text-2xl font-bold text-slate-900"
        >
          赛事
        </h2>
        <TournamentsSection />
      </section>

      <section aria-labelledby="dashboard-heading">
        <h2
          id="dashboard-heading"
          className="mb-6 text-2xl font-bold text-slate-900"
        >
          课程模块
        </h2>
        <CourseDashboard />
      </section>

      <footer className="mt-auto pt-16 text-sm text-slate-500">
        Next.js · Midway.js · SQLite · OpenAPI
      </footer>
    </main>
  );
}
```

- [ ] **Step 2: 跑 build 确认 RSC + dynamic 编译通过**

Run: `npm run build --workspace frontend`
Expected: PASS（无类型错误，无 RSC 限制违反）。

- [ ] **Step 3: 跑 lint + format + 提交**

```bash
npm run lint --workspace frontend
npm run format
git add frontend/src/app/page.tsx
git commit -m "feat(frontend): rework home page with TournamentsSection and dynamic CourseDashboard"
```

---

### Task 19: MatchListSection（Client）+ 单元测试

**Files:**

- Create: `frontend/src/components/MatchListSection.tsx`
- Create: `frontend/test/match-list-section.test.tsx`

**Interfaces:**

- Consumes: `apiGet` from `@/lib/api.client`；`useSearchParams`/`useRouter` from `next/navigation`；`<MatchStatusFilter>`、`<MatchCard>`、`<Pagination>`、`<ErrorState>`、`<EmptyState>`、`<Skeleton>`。
- Produces: `<MatchListSection { tournamentId?; teamId? }>` Client 组件，覆盖 AC-19（筛选+URL 同步）、AC-20（错误+aria-live+重试）、AC-21（分页）。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("next/navigation", () => {
  const { useSearchParams: useRSP, useNavigate, useRouter } = require("react-router-dom");
  return {
    useSearchParams: () => {
      const [sp] = useRSP();
      return [sp, (fn: (p: URLSearchParams) => void) => {
        const next = new URLSearchParams(sp.toString());
        fn(next);
        useNavigate()( "?" + next.toString());
      }];
    },
    useRouter: () => ({ push: (url: string) => useNavigate()(url) }),
  };
});

function wrap(children: React.ReactNode, initialPath = "/tournaments/1") {
  return <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>;
}

describe("MatchListSection", () => {
  beforeEach(() => vi.unstubAllGlobals());

  test("AC-19: shows list initially, clicking 已结束 filters to finished only", async () => {
    const user = userEvent.setup();
    render(wrap(<MatchListSection tournamentId="1" />));
    await screen.findByText(/红狼 vs 蓝鹰/);
    await user.click(screen.getByRole("radio", { name: "已结束" }));
    await waitFor(() => {
      expect(screen.queryByText(/未开始/)).not.toBeInTheDocument();
    });
  });

  test("AC-20: 500 response shows role=alert + retry", async () => {
    const { server } = await import("@/test/server");
    const { http, HttpResponse } = await import("msw");
    server.use(http.get("*/api/matches*", () => HttpResponse.json({}, { status: 500 })));
    const user = userEvent.setup();
    render(wrap(<MatchListSection tournamentId="1" />));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/暂时无法/);
    server.resetHandlers();
    await user.click(screen.getByRole("button", { name: "重试" }));
    await screen.findByText(/红狼/);
  });

  test("AC-19: filter change syncs URL ?status=finished", async () => {
    const user = userEvent.setup();
    render(wrap(<MatchListSection tournamentId="1" />));
    await screen.findByText(/红狼/);
    await user.click(screen.getByRole("radio", { name: "已结束" }));
    await waitFor(() => {
      expect(window.location.search).toContain("status=finished");
    });
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL（`@/components/MatchListSection` 不存在）。

- [ ] **Step 3: 写 `frontend/src/components/MatchListSection.tsx`**

```tsx
"use client";

/**
 * 错误承接边界：
 * - 网络/non-2xx 响应 → 本组件 try/catch 捕获 → 渲染 <ErrorState> + role="alert" + 重试按钮（AC-20）
 * - 渲染期 throw → 冒泡至父级 app/error.tsx
 * - 404 实体不存在 → 不在本组件处理；由父 RSC 调 notFound()
 * - 空结果（200 data:[]）→ 渲染 <EmptyState>（AC-19 筛选无匹配）
 * - 重试按钮触发原请求重发（同 status/page 参数），不复位筛选状态
 * - AbortError 在 .catch 层显式判断 err.name === 'AbortError' 后 return，不派发 error 动作
 */

import { useEffect, useReducer } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { apiGet } from "@/lib/api.client";
import type { Match, MatchListResponse, MatchStatus, Team } from "@/lib/types";
import { MatchStatusFilter } from "./MatchStatusFilter";
import { MatchCard } from "./MatchCard";
import { Pagination } from "./Pagination";
import { ErrorState } from "./ErrorState";
import { EmptyState } from "./EmptyState";
import { Skeleton } from "./Skeleton";

type State =
  | { status: "loading" }
  | {
      status: "success";
      data: Match[];
      pagination: { page: number; pageSize: number; total: number };
      teams: Record<number, Team>;
    }
  | { status: "error"; message: string };

type Action =
  | { type: "load" }
  | {
      type: "success";
      data: Match[];
      pagination: { page: number; pageSize: number; total: number };
      teams: Record<number, Team>;
    }
  | { type: "error"; message: string };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "load":
      return { status: "loading" };
    case "success":
      return { status: "success", ...action };
    case "error":
      return { status: "error", message: action.message };
  }
}

export function MatchListSection({
  tournamentId,
  teamId,
}: {
  tournamentId?: string;
  teamId?: string;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const status =
    (searchParams.get("status") as MatchStatus | null) ?? undefined;
  const page = Number(searchParams.get("page") ?? "1");
  const [state, dispatch] = useReducer(reducer, { status: "loading" });

  const params = new URLSearchParams();
  if (tournamentId) params.set("tournamentId", tournamentId);
  if (teamId) params.set("teamId", teamId);
  if (status) params.set("status", status);
  params.set("page", String(page));
  const url = `/api/matches?${params.toString()}`;

  useEffect(() => {
    const controller = new AbortController();
    dispatch({ type: "load" });
    apiGet<MatchListResponse>(url)
      .then(async (res) => {
        const teamIds = new Set<number>();
        for (const m of res.data) {
          teamIds.add(m.homeTeamId);
          teamIds.add(m.awayTeamId);
        }
        const teams: Record<number, Team> = {};
        await Promise.all(
          [...teamIds].map(async (id) => {
            const t = await apiGet<{ data: Team }>(`/api/teams/${id}`);
            teams[id] = t.data;
          }),
        );
        dispatch({
          type: "success",
          data: res.data,
          pagination: res.pagination,
          teams,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        dispatch({ type: "error", message: "暂时无法加载比赛列表" });
      });
    return () => controller.abort();
  }, [url]);

  function onFilterChange(s: MatchStatus | undefined) {
    const next = new URLSearchParams(searchParams.toString());
    if (s) next.set("status", s);
    else next.delete("status");
    next.set("page", "1");
    router.push(`?${next.toString()}`);
  }

  function retry() {
    dispatch({ type: "load" });
    // 触发 useEffect 重新执行：useEffect 依赖 url，retry 不改 url 故需强制更新
    // 简化方案：把 retry 实现为 push 同一 URL（同参数重新触发 effect）
    router.push(`?${params.toString()}`);
  }

  if (state.status === "loading") {
    return (
      <div className="grid gap-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
    );
  }
  if (state.status === "error") {
    return <ErrorState message={state.message} onRetry={retry} />;
  }
  if (state.data.length === 0) {
    return <EmptyState message="无匹配比赛" />;
  }
  return (
    <div>
      <MatchStatusFilter current={status} onChange={onFilterChange} />
      <ul className="mt-4 grid gap-3">
        {state.data.map((m) => (
          <MatchCard
            key={m.id}
            match={m}
            homeTeam={state.teams[m.homeTeamId]}
            awayTeam={state.teams[m.awayTeamId]}
          />
        ))}
      </ul>
      <Pagination
        page={state.pagination.page}
        pageSize={state.pagination.pageSize}
        total={state.pagination.total}
      />
    </div>
  );
}
```

> 注：retry 实现通过 `router.push` 重新触发同 URL 的 effect，但 React 可能因 URL 字符串相同跳过更新。备选方案：用 `useReducer` 加 `retryCount` 触发 effect。如测试失败，调整为 `useEffect` 依赖数组加 `retryCount`，retry 时 `setRetryCount(c => c+1)`。

- [ ] **Step 4: 跑测试确认通过**

Run: `npm run test --workspace frontend`
Expected: PASS（若 retry 行为不符，按上注调整 effect 依赖）。

- [ ] **Step 5: lint + format + 提交**

```bash
npm run lint --workspace frontend
npm run format
git add frontend/src/components/MatchListSection.tsx frontend/test/match-list-section.test.tsx
git commit -m "feat(frontend): add MatchListSection with filter and retry"
```

---

### Task 20: tournaments/[id] 详情页 + not-found + 单元测试

**Files:**

- Create: `frontend/src/app/tournaments/[id]/page.tsx`
- Create: `frontend/src/app/tournaments/[id]/not-found.tsx`
- Create: `frontend/test/tournament-detail-page.test.tsx`

**Interfaces:**

- Consumes: `apiGet` from `@/lib/api.server`；`<MatchListSection>`；`notFound()` from `next/navigation`。
- Produces: RSC 详情页 SSR 渲染 name/year/country，赛程区 Suspense→MatchListSection（AC-18）；404 渲染"赛事不存在"（AC-23）。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/api.server", () => ({
  apiGet: vi.fn(),
}));
import { apiGet } from "@/lib/api.server";

describe("tournaments/[id] page", () => {
  test("AC-18: SSR renders name/year/country + match section", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({
      data: {
        id: 1,
        name: "示例超级杯",
        year: "2026",
        country: "CN",
        createdAt: "2026-07-01T00:00:00Z",
      },
    });
    const Page = (await import("@/app/tournaments/[id]/page")).default;
    const { container } = render(await Page({ params: { id: "1" } }));
    expect(container.textContent).toContain("示例超级杯");
    expect(container.textContent).toContain("2026");
    expect(container.textContent).toContain("CN");
  });

  test("AC-23: 404 response triggers notFound", async () => {
    const { ApiError } = await import("@/lib/api-error");
    vi.mocked(apiGet).mockRejectedValueOnce(
      new ApiError(404, "TOURNAMENT_NOT_FOUND", "赛事不存在"),
    );
    const Page = (await import("@/app/tournaments/[id]/page")).default;
    expect(() => render(await Page({ params: { id: "999" } }))).not.toThrow();
  });
});
```

> 注：`notFound()` 在测试环境会抛特殊错误被 Next.js 内部捕获，单元测试中验证不抛普通 Error 即可。RSC 的 not-found.tsx 文案在 E2E 验证。

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace frontend`
Expected: FAIL。

- [ ] **Step 3: 写 `frontend/src/app/tournaments/[id]/page.tsx`**

```tsx
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { apiGet } from "@/lib/api.server";
import { ApiError } from "@/lib/api-error";
import type { Tournament } from "@/lib/types";
import { MatchListSection } from "@/components/MatchListSection";
import { Skeleton } from "@/components/Skeleton";

export default async function TournamentDetailPage({
  params,
}: {
  params: { id: string };
}) {
  let tournament: Tournament;
  try {
    const res = await apiGet<{ data: Tournament }>(
      `/api/tournaments/${params.id}`,
      {
        revalidate: 30,
      },
    );
    tournament = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <header className="mb-10 border-b border-slate-200 pb-8">
        <h1 className="text-3xl font-bold text-slate-900">{tournament.name}</h1>
        <p className="mt-2 text-slate-600">
          赛季：{tournament.year}
          {tournament.country && ` · 主办国：${tournament.country}`}
        </p>
      </header>
      <section aria-labelledby="schedule-heading">
        <h2
          id="schedule-heading"
          className="mb-6 text-2xl font-bold text-slate-900"
        >
          赛程
        </h2>
        <Suspense
          fallback={
            <div className="grid gap-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          }
        >
          <MatchListSection tournamentId={params.id} />
        </Suspense>
      </section>
    </main>
  );
}
```

- [ ] **Step 4: 写 `frontend/src/app/tournaments/[id]/not-found.tsx`**

```tsx
import Link from "next/link";
import { focusRing } from "@/lib/focus-ring";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <h1 className="text-3xl font-bold text-slate-900">赛事不存在</h1>
      <p className="mt-2 text-slate-600">该赛事可能已下架或链接有误。</p>
      <Link
        href="/"
        className={`mt-6 inline-block rounded-full bg-blue-700 px-4 py-2 text-sm font-semibold text-white ${focusRing}`}
      >
        返回首页
      </Link>
    </main>
  );
}
```

- [ ] **Step 5: 跑测试确认通过 + lint + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/app/tournaments/ frontend/test/tournament-detail-page.test.tsx
git commit -m "feat(frontend): add tournament detail page with not-found"
```

---

### Task 21: teams/[id] 详情页 + not-found + 单元测试

**Files:**

- Create: `frontend/src/app/teams/[id]/page.tsx`
- Create: `frontend/src/app/teams/[id]/not-found.tsx`
- Create: `frontend/test/team-detail-page.test.tsx`

**Interfaces:**

- Consumes: `apiGet` from `@/lib/api.server`；`<MatchListSection>`。
- Produces: RSC 详情页 SSR 渲染 name/shortName/logoUrl，比赛区 Suspense→MatchListSection（AC-21）；404 渲染"球队不存在"（AC-23）。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/api.server", () => ({ apiGet: vi.fn() }));
import { apiGet } from "@/lib/api.server";

describe("teams/[id] page", () => {
  test("AC-21: SSR renders name/shortName/logoUrl + match section", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({
      data: {
        id: 1,
        name: "红狼",
        shortName: "RED",
        logoUrl: null,
        createdAt: "2026-07-01T00:00:00Z",
      },
    });
    const Page = (await import("@/app/teams/[id]/page")).default;
    const { container } = render(await Page({ params: { id: "1" } }));
    expect(container.textContent).toContain("红狼");
    expect(container.textContent).toContain("RED");
  });
});
```

- [ ] **Step 2: 跑测试确认失败 + 写 `frontend/src/app/teams/[id]/page.tsx`**

```tsx
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { apiGet } from "@/lib/api.server";
import { ApiError } from "@/lib/api-error";
import type { Team } from "@/lib/types";
import { MatchListSection } from "@/components/MatchListSection";
import { Skeleton } from "@/components/Skeleton";

export default async function TeamDetailPage({
  params,
}: {
  params: { id: string };
}) {
  let team: Team;
  try {
    const res = await apiGet<{ data: Team }>(`/api/teams/${params.id}`, {
      revalidate: 30,
    });
    team = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <header className="mb-10 border-b border-slate-200 pb-8">
        <h1 className="text-3xl font-bold text-slate-900">{team.name}</h1>
        <p className="mt-2 text-slate-600">
          简称：{team.shortName}
          {team.logoUrl && ` · 徽标：${team.logoUrl}`}
        </p>
      </header>
      <section aria-labelledby="matches-heading">
        <h2
          id="matches-heading"
          className="mb-6 text-2xl font-bold text-slate-900"
        >
          比赛
        </h2>
        <Suspense
          fallback={
            <div className="grid gap-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          }
        >
          <MatchListSection teamId={params.id} />
        </Suspense>
      </section>
    </main>
  );
}
```

- [ ] **Step 3: 写 `frontend/src/app/teams/[id]/not-found.tsx`**

```tsx
import Link from "next/link";
import { focusRing } from "@/lib/focus-ring";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <h1 className="text-3xl font-bold text-slate-900">球队不存在</h1>
      <p className="mt-2 text-slate-600">该球队可能已下架或链接有误。</p>
      <Link
        href="/"
        className={`mt-6 inline-block rounded-full bg-blue-700 px-4 py-2 text-sm font-semibold text-white ${focusRing}`}
      >
        返回首页
      </Link>
    </main>
  );
}
```

- [ ] **Step 4: 跑测试确认通过 + lint + format + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/app/teams/ frontend/test/team-detail-page.test.tsx
git commit -m "feat(frontend): add team detail page with not-found"
```

---

### Task 22: matches/[id] 详情页 + not-found + 单元测试

**Files:**

- Create: `frontend/src/app/matches/[id]/page.tsx`
- Create: `frontend/src/app/matches/[id]/not-found.tsx`
- Create: `frontend/test/match-detail-page.test.tsx`

**Interfaces:**

- Consumes: `apiGet` from `@/lib/api.server`；`<StatusBadge>`、`<ScoreBoard>`、`formatKickoffAt`。
- Produces: RSC 详情页并行 fetch match + 两 teams，SSR 渲染双方队名/开球时间/状态徽标/比分（AC-22）；404 渲染"比赛不存在"（AC-23）。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/api.server", () => ({ apiGet: vi.fn() }));
import { apiGet } from "@/lib/api.server";

describe("matches/[id] page", () => {
  test("AC-22: finished match shows both teams, time, badge, score", async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce({
        data: {
          id: 1,
          tournamentId: 1,
          homeTeamId: 1,
          awayTeamId: 2,
          kickoffAt: "2026-08-01T10:00:00Z",
          status: "finished",
          homeScore: 2,
          awayScore: 1,
          stage: "Group A",
          round: "1",
          createdAt: "2026-07-01T00:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        data: {
          id: 1,
          name: "红狼",
          shortName: "RED",
          logoUrl: null,
          createdAt: "2026-07-01T00:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        data: {
          id: 2,
          name: "蓝鹰",
          shortName: "BLU",
          logoUrl: null,
          createdAt: "2026-07-01T00:00:00Z",
        },
      });
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: { id: "1" } }));
    expect(screen.getByText("红狼")).toBeInTheDocument();
    expect(screen.getByText("蓝鹰")).toBeInTheDocument();
    expect(screen.getByText("已结束")).toBeInTheDocument();
    expect(screen.getByLabelText("2 比 1")).toBeInTheDocument();
  });

  test("AC-22: scheduled match hides score", async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce({
        data: {
          id: 4,
          tournamentId: 1,
          homeTeamId: 2,
          awayTeamId: 4,
          kickoffAt: "2026-08-05T13:00:00Z",
          status: "scheduled",
          homeScore: null,
          awayScore: null,
          stage: "Group A",
          round: "2",
          createdAt: "2026-07-01T00:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        data: {
          id: 2,
          name: "蓝鹰",
          shortName: "BLU",
          logoUrl: null,
          createdAt: "2026-07-01T00:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        data: {
          id: 4,
          name: "金狮",
          shortName: "GLD",
          logoUrl: null,
          createdAt: "2026-07-01T00:00:00Z",
        },
      });
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: { id: "4" } }));
    expect(screen.getByText("未开始")).toBeInTheDocument();
    expect(screen.queryByLabelText(/比/)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 跑测试确认失败 + 写 `frontend/src/app/matches/[id]/page.tsx`**

```tsx
import { notFound } from "next/navigation";
import { apiGet } from "@/lib/api.server";
import { ApiError } from "@/lib/api-error";
import type { Match, Team } from "@/lib/types";
import { StatusBadge } from "@/components/StatusBadge";
import { ScoreBoard } from "@/components/ScoreBoard";
import { formatKickoffAt } from "@/lib/format";

export default async function MatchDetailPage({
  params,
}: {
  params: { id: string };
}) {
  let match: Match;
  try {
    const res = await apiGet<{ data: Match }>(`/api/matches/${params.id}`, {
      noStore: true,
    });
    match = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const [homeRes, awayRes] = await Promise.all([
    apiGet<{ data: Team }>(`/api/teams/${match.homeTeamId}`, {
      revalidate: 30,
    }),
    apiGet<{ data: Team }>(`/api/teams/${match.awayTeamId}`, {
      revalidate: 30,
    }),
  ]);
  const home = homeRes.data;
  const away = awayRes.data;
  const showScore =
    match.status === "finished" || match.status === "in_progress";
  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <header className="mb-8 flex items-center justify-between border-b border-slate-200 pb-8">
        <div className="flex items-center gap-4">
          <span className="text-2xl font-bold text-slate-900">{home.name}</span>
          {showScore && match.homeScore !== null && match.awayScore !== null ? (
            <ScoreBoard
              homeScore={match.homeScore}
              awayScore={match.awayScore}
            />
          ) : (
            <span className="text-slate-400">vs</span>
          )}
          <span className="text-2xl font-bold text-slate-900">{away.name}</span>
        </div>
        <StatusBadge status={match.status} />
      </header>
      <dl className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="text-slate-500">开球时间</dt>
          <dd>
            <time dateTime={match.kickoffAt}>
              {formatKickoffAt(match.kickoffAt)}
            </time>
          </dd>
        </div>
        {match.stage && (
          <div>
            <dt className="text-slate-500">阶段</dt>
            <dd>{match.stage}</dd>
          </div>
        )}
        {match.round && (
          <div>
            <dt className="text-slate-500">轮次</dt>
            <dd>{match.round}</dd>
          </div>
        )}
      </dl>
    </main>
  );
}
```

- [ ] **Step 3: 写 `frontend/src/app/matches/[id]/not-found.tsx`**

```tsx
import Link from "next/link";
import { focusRing } from "@/lib/focus-ring";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <h1 className="text-3xl font-bold text-slate-900">比赛不存在</h1>
      <p className="mt-2 text-slate-600">该比赛可能已下架或链接有误。</p>
      <Link
        href="/"
        className={`mt-6 inline-block rounded-full bg-blue-700 px-4 py-2 text-sm font-semibold text-white ${focusRing}`}
      >
        返回首页
      </Link>
    </main>
  );
}
```

- [ ] **Step 4: 写通用 `frontend/src/app/not-found.tsx`**

```tsx
import Link from "next/link";
import { focusRing } from "@/lib/focus-ring";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <h1 className="text-3xl font-bold text-slate-900">页面不存在</h1>
      <Link
        href="/"
        className={`mt-6 inline-block rounded-full bg-blue-700 px-4 py-2 text-sm font-semibold text-white ${focusRing}`}
      >
        返回首页
      </Link>
    </main>
  );
}
```

- [ ] **Step 5: 跑测试确认通过 + lint + format + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/src/app/matches/ frontend/src/app/not-found.tsx frontend/test/match-detail-page.test.tsx
git commit -m "feat(frontend): add match detail page with not-found"
```

---

### Task 23: not-found 单元测试 + 可访问性自动测试

**Files:**

- Create: `frontend/test/not-found.test.tsx`

**Interfaces:**

- Produces: 三段 `not-found.tsx` 文案断言 + 焦点环存在性。

- [ ] **Step 1: 写测试**

```ts
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";

describe("not-found pages", () => {
  test("AC-23: tournament not-found shows 赛事不存在", async () => {
    const { default: NF } = await import("@/app/tournaments/[id]/not-found");
    render(<NF />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("赛事不存在");
    expect(screen.getByRole("link", { name: "返回首页" })).toHaveAttribute("href", "/");
  });

  test("AC-23: team not-found shows 球队不存在", async () => {
    const { default: NF } = await import("@/app/teams/[id]/not-found");
    render(<NF />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("球队不存在");
  });

  test("AC-23: match not-found shows 比赛不存在", async () => {
    const { default: NF } = await import("@/app/matches/[id]/not-found");
    render(<NF />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("比赛不存在");
  });
});
```

- [ ] **Step 2: 跑测试确认通过 + lint + format + 提交**

```bash
npm run test --workspace frontend
npm run lint --workspace frontend
npm run format
git add frontend/test/not-found.test.tsx
git commit -m "test(frontend): cover not-found copy for each entity"
```

---

### Task 24: E2E — 首页骨架 + 错误重试

**Files:**

- Create: `frontend/e2e/home-skeleton.spec.ts`
- Create: `frontend/e2e/error-retry.spec.ts`
- Delete: `frontend/e2e/smoke.spec.ts`

**Interfaces:**

- Produces: AC-14 流式骨架验证；AC-17/AC-20 错误重试验证。

- [ ] **Step 1: 删除 smoke（已被各 spec 覆盖）**

```bash
Remove-Item -LiteralPath frontend/e2e/smoke.spec.ts
```

- [ ] **Step 2: 写 `frontend/e2e/home-skeleton.spec.ts`**

```ts
import { test, expect } from "@playwright/test";

test("AC-14: home shows skeleton before tournament cards", async ({ page }) => {
  await page.route("**/api/tournaments**", async (route) => {
    await new Promise((r) => setTimeout(r, 500));
    await route.continue();
  });
  await page.goto("/");
  await expect(page.getByLabel(/加载中|正在加载赛事/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /示例超级杯/ })).toBeVisible();
});
```

- [ ] **Step 3: 写 `frontend/e2e/error-retry.spec.ts`**

```ts
import { test, expect } from "@playwright/test";

test("AC-17: home error shows fixed message and retry", async ({ page }) => {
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

test("AC-20: match list error shows retry and reloads", async ({ page }) => {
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
```

- [ ] **Step 4: 跑 E2E**

Run: `npm run test:e2e --workspace frontend`
Expected: PASS（两条 E2E 通过；需后端在 :7001 + 前端在 :3000，webServer 自动启动）。

- [ ] **Step 5: lint + format + 提交**

```bash
npm run format
git add frontend/e2e/home-skeleton.spec.ts frontend/e2e/error-retry.spec.ts frontend/e2e/smoke.spec.ts
git commit -m "test(frontend): add home-skeleton and error-retry e2e"
```

---

### Task 25: E2E — 主路径浏览流程

**Files:**

- Create: `frontend/e2e/browse-flow.spec.ts`

**Interfaces:**

- Produces: AC-15/18/19/21/22/23/24 主路径验证。

- [ ] **Step 1: 写 `frontend/e2e/browse-flow.spec.ts`**

```ts
import { test, expect } from "@playwright/test";

test("AC-15: home shows tournament card link", async ({ page }) => {
  await page.goto("/");
  const link = page.getByRole("link", { name: /示例超级杯/ });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "/tournaments/1");
});

test("AC-18: tournament detail SSR shows name/year and schedule", async ({
  page,
}) => {
  await page.goto("/tournaments/1");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "示例超级杯",
  );
  await expect(page.getByText(/2026/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "赛程" })).toBeVisible();
});

test("AC-19: status filter syncs URL and refresh restores view", async ({
  page,
}) => {
  await page.goto("/tournaments/1");
  await page.getByRole("radio", { name: "已结束" }).click();
  await expect(page).toHaveURL(/status=finished/);
  await page.reload();
  await expect(page.getByRole("radio", { name: "已结束" })).toBeChecked();
});

test("AC-21: team detail shows matches with pagination", async ({ page }) => {
  await page.goto("/teams/1");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("红狼");
  await expect(page.getByRole("navigation", { name: "分页" })).toBeVisible();
});

test("AC-22: match detail shows teams, time, badge, score", async ({
  page,
}) => {
  await page.goto("/matches/1");
  await expect(page.getByText("红狼")).toBeVisible();
  await expect(page.getByText("蓝鹰")).toBeVisible();
  await expect(page.getByText("已结束")).toBeVisible();
  await expect(page.getByLabelText("2 比 1")).toBeVisible();
});

test("AC-22: scheduled match hides score", async ({ page }) => {
  await page.goto("/matches/4");
  await expect(page.getByText("未开始")).toBeVisible();
  await expect(page.locator('[aria-label$="比"]')).toHaveCount(0);
});

test("AC-23: non-existent tournament shows 404 copy", async ({ page }) => {
  await page.goto("/tournaments/999");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "赛事不存在",
  );
});

test("AC-23: non-existent team shows 404 copy", async ({ page }) => {
  await page.goto("/teams/999");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "球队不存在",
  );
});

test("AC-23: non-existent match shows 404 copy", async ({ page }) => {
  await page.goto("/matches/999");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "比赛不存在",
  );
});

test("AC-24: keyboard tab traverses home links with focus ring", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const focused = page.locator(":focus");
  await expect(focused).toHaveCSS("outline-color", "rgb(29, 78, 216)"); // blue-700
});
```

> 焦点环 CSS 值由 `focus-visible:outline-blue-700` 决定；若 Tailwind 编译后值不同，调整为实际 computed style。

- [ ] **Step 2: 跑 E2E**

Run: `npm run test:e2e --workspace frontend`
Expected: PASS（9 条主路径 E2E 全过）。

- [ ] **Step 3: lint + format + 提交**

```bash
npm run format
git add frontend/e2e/browse-flow.spec.ts
git commit -m "test(frontend): add main browse flow e2e covering AC-15/18/19/21/22/23/24"
```

---

### Task 26: 全量门禁 + spec 验证映射更新 + handoff

**Files:**

- Modify: `specs/002-match-browsing.md`

**Interfaces:**

- Produces: `npm run check` 全绿；spec 的 AC-14..24 验证映射"结果/证据"列填充。

- [ ] **Step 1: 跑全量门禁**

Run: `npm run check`
Expected: PASS（lint + test + build 串行通过；包含 frontend vitest 与 playwright）。

> 若根 `npm run check` 不含 `test:e2e`，单独跑 `npm run test:e2e --workspace frontend` 验证。

- [ ] **Step 2: 更新 `specs/002-match-browsing.md` 验证映射表**

把 AC-14..24 的"结果/证据"列从"待补充/待执行"更新为实际证据：

| AC    | 结果/证据                                                                       |
| ----- | ------------------------------------------------------------------------------- |
| AC-14 | `loading.test.tsx` 单元通过；`e2e/home-skeleton.spec.ts` E2E 通过               |
| AC-15 | `tournaments-section.test.tsx` + `e2e/browse-flow.spec.ts` 通过                 |
| AC-16 | `tournaments-section.test.tsx` 空数组断言通过                                   |
| AC-17 | `app-error.test.tsx` + `e2e/error-retry.spec.ts` 通过                           |
| AC-18 | `tournament-detail-page.test.tsx` + `e2e/browse-flow.spec.ts` 通过              |
| AC-19 | `match-list-section.test.tsx` + `e2e/browse-flow.spec.ts` 通过                  |
| AC-20 | `match-list-section.test.tsx` aria-live+重试 + `e2e/error-retry.spec.ts` 通过   |
| AC-21 | `team-detail-page.test.tsx` + `e2e/browse-flow.spec.ts` 通过                    |
| AC-22 | `match-detail-page.test.tsx` + `e2e/browse-flow.spec.ts` 通过                   |
| AC-23 | `not-found.test.tsx` 三段文案 + `e2e/browse-flow.spec.ts` 通过                  |
| AC-24 | 自动：vitest 焦点/role/键盘交互；人工：焦点环/读屏/Tab 顺序（人工待执行并记录） |

- [ ] **Step 3: 更新 spec 状态**

把 spec 顶部状态从"实现中（后端已完成；前端 AC-14..24 待实现）"改为"已验收（前后端 CI 全绿；AC-24 人工可访问性待执行记录）"。

- [ ] **Step 4: 跑 format:check + 提交**

```bash
npm run format
npm run format:check
git add specs/002-match-browsing.md
git commit -m "docs(specs): mark 002 frontend verified and fill AC-14..24 evidence"
```

- [ ] **Step 5: handoff**

更新 `AGENTS.md` 的"当前进度"节：002 前端完成，CI 绿，下一块 003 用户身份。

```bash
git add AGENTS.md
git commit -m "docs: update 002 frontend handoff state"
```

---

## 自审记录

- **Spec coverage**：AC-14..24 全覆盖（见 Task 26 验证映射表）。
- **Placeholder scan**：无 TBD/TODO/"实现 later"；所有步骤含具体代码或具体命令。
- **Type consistency**：`apiGet<T>` 签名在 Task 2 定义、Task 4/15/19/20/21/22 一致使用；`MatchListSection` props 在 Task 19 定义、Task 20/21 一致复用；`MatchStatus` 在 Task 3 定义、Task 9/13/14/19 一致使用；`focusRing` 在 Task 8 定义、Task 8/12/13/20/21/22/23 一致复用。
- **AC24 人工项**：spec 标注"焦点环/读屏/Tab 顺序"待执行并记录，自动化部分已覆盖。

## Execution Handoff

Plan saved to `docs/superpowers/plans/2026-07-18-002-frontend-implementation.md`. Two execution options:

**1. Subagent-Driven (recommended)** — 每个 task 派发独立 subagent，task 间两阶段 review，快速迭代。

**2. Inline Execution** — 在当前会话用 executing-plans 批量执行，checkpoint 处暂停 review。

Which approach?

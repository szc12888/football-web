# 002 赛事与球队浏览 — 前端设计

> 状态：草案
> 关联：`specs/002-match-browsing.md`（AC-14..AC-24，后端 AC-01..13 已完成）；`contracts/openapi.yaml`（5 个只读端点已稳定）；`docs/superpowers/plans/2026-07-14-002-match-browsing-backend.md`（后端实现，CI 绿）。

## 目标

学习者打开浏览器即可浏览赛事列表、进入赛事查看赛程与比分、进入球队或比赛查看详情。前端实现 `specs/002-match-browsing.md` 的 AC-14..AC-24，消费已稳定的后端契约。

## 用户故事

作为球迷，我希望在浏览器中浏览赛事、赛程、球队与比赛详情，看到加载、空结果、错误、成功四种状态，并能用键盘完成全部操作。

## 范围

- 实现四类浏览页面：首页赛事列表、赛事详情含赛程、球队详情含比赛区、比赛详情。
- 覆盖加载、空结果、错误、成功四态；筛选与分页变更同步到 URL 查询参数，刷新可恢复视图。
- 全键盘可访问，焦点环可见，状态徽标不依赖颜色单独传达语义。
- 引入 vitest + jsdom + Testing Library + msw 做组件测试；引入 Playwright 做 E2E 测试，覆盖至少一条真实前后端联调路径。
- 实现复用通用 UI 组件（卡片、骨架、空状态、错误状态、徽标、比分板、分页、筛选器）。

## 非目标

- 用户身份、登录、收藏、预测、评论（003..008）。
- 比赛结果录入、积分榜、对阵图（004..005）。
- Agent / MCP 接入（009）。
- 数据库 Migration 机制。
- 后端 002 任何改动（后端已稳定 CI 绿）。
- OpenAPI 契约修改（前端实现不改契约）。
- 现有 `CourseDashboard` 组件内部重构（仅改导入方式为 `next/dynamic`）。
- 跨平台启动脚本入库（保持本地适配 `dev.js` 不入库）。

## 渲染边界

| 路由                | 类型   | 数据来源                                            | 四态承接                                                                                                                                                           |
| ------------------- | ------ | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/`                 | RSC    | Server `apiGet('/api/tournaments')`                 | 加载→`app/loading.tsx` 骨架（AC-14）；空→RSC 内联 `<EmptyState>`（AC-16）；错误→`app/error.tsx`（Client）+ `reset()` 重试（AC-17）；成功→RSC 直接渲染卡片（AC-15） |
| `/tournaments/[id]` | RSC    | Server `apiGet('/api/tournaments/:id')`             | 404→`notFound()`→段级 `not-found.tsx`（AC-23）；500→`app/error.tsx`；赛程区由 `<MatchListSection tournamentId>` Client 承接（AC-18..20）                           |
| `/teams/[id]`       | RSC    | Server `apiGet('/api/teams/:id')`                   | 同上模式；比赛区由 `<MatchListSection teamId>` Client 承接（AC-21）                                                                                                |
| `/matches/[id]`     | RSC    | Server 并行 `apiGet('/api/matches/:id')` + 两 teams | 404→`not-found.tsx`；无交互区（AC-22）                                                                                                                             |
| `MatchListSection`  | Client | `apiGet('/api/matches?...')`                        | 内部四态机：loading/empty/success/error（AC-19/20）                                                                                                                |

### 关键决策

- 首页赛事区走 RSC + Suspense + `loading.tsx` + `error.tsx`，对齐 project_A "首屏 SSR" 规则。`CourseDashboard` 用 `next/dynamic({ ssr:false, loading })` 包裹，隔离 002 赛事卡片首屏 TTFB。
- 详情页 RSC 在 server 端 `apiGet`，404 调 `notFound()`，500 冒泡至 `app/error.tsx`。
- 交互区（筛选/重试/分页/URL 同步）独立为 Client Component，RSC 通过 props 注入 `tournamentId` 或 `teamId`。
- RSC 中 `fetch('/api/...')` 相对路径会因无基址抛 URL 解析错误。Next rewrites 只对浏览器请求生效，不影响 server-side fetch。故 `api.server.ts` 用绝对 URL。

## 数据流

### 首页 TournamentsSection（RSC）

```
TournamentsSection (RSC)
  apiGet('/api/tournaments', { revalidate: 60 })
  ├ 成功 data 非空 → <Card> 列表（含 /tournaments/{id} 链接）  AC-15
  ├ 成功 data:[]   → <EmptyState> "暂无赛事"                  AC-16
  ├ pending        → app/loading.tsx 骨架                     AC-14
  └ throw          → app/error.tsx + reset() 重试             AC-17
```

RSC 不持有状态机，四态分散到 Next.js 边界（`loading.tsx`/`error.tsx`）与组件内分支。`reset()` 触发 RSC 重新执行 `apiGet`；命中 `revalidate` 缓存则不触达后端。

### MatchListSection（Client）状态机

状态：`'loading' | 'success' | 'empty' | 'error'`

```
reducer:
  { type: 'load' }                 → loading
  { type: 'success', data, pagination }
                                    → success（data.length > 0）或 empty（data.length === 0）
  { type: 'error', err }           → error
```

URL 同步时序（AC-19/AC-21）：

```
用户切筛选 "已结束"
  → setSearchParams({ status: 'finished', page: '1' })
  → useEffect 侦测 searchParams 变化
  → AbortController.abort() 旧请求
  → apiGet(`/api/matches?tournamentId=..&status=finished&page=1`)
  → 成功更新状态 / 失败进 error 态（aria-live 通报）
```

刷新页面：URL `?status=finished` 在 SSR 阶段由父级 `<Suspense fallback={<Skeleton/>}>` 占位，hydration 后 `MatchListSection` 读取 `useSearchParams` 恢复视图。

### 竞态处理

- 每次新请求前 `AbortController.abort()`，避免旧响应覆盖新结果。
- `signal` 传入 `fetch`，被中断的请求抛 `AbortError`。
- `.catch` 中显式判断 `err.name === 'AbortError'` 后直接 return，不派发 error 动作。判断在 catch 层，不进 reducer。
- `useEffect` cleanup 调 `abort()`，组件卸载不残留请求。

### 重试语义（AC-20）

- 重试按钮调 `dispatch({ type: 'load' })` 并重发当前 URL（保留 `status`/`page` 不重置筛选状态）。
- 重试按钮被点击时短暂禁用防双击，是 UX 优化，不是可靠性依据。

### 分页（AC-21）

- `Pagination` Client 组件读 `useSearchParams().get('page')`，按钮点击调 `setSearchParams({ page: N })`。
- URL 同步保证可分享、可刷新。
- 越界 `page`（后端返回 `data:[]` + 真实 `total`）渲染 `<EmptyState>` + "回到第一页" CTA，CTA 调 `setSearchParams({ page: '1' })`。

### 缓存策略

| 端点                       | 缓存                       | 理由                                           |
| -------------------------- | -------------------------- | ---------------------------------------------- |
| `GET /api/tournaments`     | `next: { revalidate: 60 }` | 赛事极少变动，1 分钟内重试命中 Next 运行时缓存 |
| `GET /api/tournaments/:id` | `next: { revalidate: 30 }` | 单赛事详情，平衡新鲜度与成本                   |
| `GET /api/teams/:id`       | `next: { revalidate: 30 }` | 球队资料变动少                                 |
| `GET /api/matches/:id`     | `cache: 'no-store'`        | 比赛进行中比分实时变                           |
| `GET /api/matches`         | `cache: 'no-store'`        | 筛选/分页组合多                                |

## 文件结构

```
frontend/src/
  app/
    layout.tsx                        现有
    globals.css                       现有
    page.tsx                          改：RSC，渲染 TournamentsSection + CourseDashboard dynamic
    loading.tsx                       新：首页骨架（AC-14）
    error.tsx                         新：Client，错误 + reset() 重试（AC-17）
    not-found.tsx                     新：通用 404
    tournaments/[id]/
      page.tsx                        新：RSC，赛事信息 + 嵌 Suspense→MatchListSection
      not-found.tsx                   新："赛事不存在"（AC-23）
    teams/[id]/
      page.tsx                        新：RSC，球队信息 + 嵌 Suspense→MatchListSection
      not-found.tsx                   新："球队不存在"（AC-23）
    matches/[id]/
      page.tsx                        新：RSC，并行 fetch match + 两 teams
      not-found.tsx                   新："比赛不存在"（AC-23）
  components/
    Card.tsx                           通用卡片壳
    StatusBadge.tsx                    状态徽标（纯文本，无 role）
    ScoreBoard.tsx                     比分（aria-label 优化朗读）
    Skeleton.tsx                       骨架占位
    EmptyState.tsx                    空结果（role="status"）
    ErrorState.tsx                     错误 + 重试按钮（role="alert"，Client）
    Pagination.tsx                     分页 + URL 同步（Client）
    MatchStatusFilter.tsx              状态筛选 radio group（Client）
    MatchCard.tsx                      单场比赛行
    TournamentsSection.tsx              首页赛事区（RSC）
    MatchListSection.tsx              赛程区/比赛区（Client）
  lib/
    config.ts                          API_BASE 单一来源
    api-error.ts                       ApiError 类
    api.server.ts                      服务端 fetch，import 'server-only'
    api.client.ts                      客户端 fetch，import 'client-only'
    types.ts                           Tournament/Team/Match/MatchStatus/Pagination
    format.ts                          formatKickoffAt（Intl.DateTimeFormat 固定 Asia/Shanghai 时区，SSR 与 client 一致避免 hydration 不匹配）、formatStatus
  test/
    setup.ts                           vitest setup，环境变量前置
    server.ts                          msw setupServer
    handlers.ts                        msw handlers，复用 API_BASE
    *.test.tsx                         按 AC 编列组件测试
  e2e/
    home-skeleton.spec.ts              AC-14 流式骨架
    browse-flow.spec.ts                AC-15/18/19/21/22/23/24 主路径
    error-retry.spec.ts                AC-17/20 错误重试
  vitest.config.ts                     vitest 配置
  playwright.config.ts                 Playwright 配置
```

## 组件契约

### ErrorState（Client Component）

```tsx
"use client";
interface ErrorStateProps {
  message: string; // 固定用户文案，不含 code/requestId/stack
  onRetry?: () => void; // MatchListSection 注入内部 retry；app/error.tsx 注入 reset()
  children?: ReactNode; // 可选补充
}
// <div role="alert">，不再叠 aria-live（role=alert 隐式 assertive）
```

### EmptyState（RSC）

```tsx
// <p role="status">，隐式 polite aria-live，筛选后空结果触发通报
interface EmptyStateProps {
  message: string;
}
```

### StatusBadge（RSC）

```tsx
const STATUS_LABEL: Record<MatchStatus, string> = {
  scheduled: "未开始",
  in_progress: "进行中",
  finished: "已结束",
};
// <span className="badge">文本</span>，无 role，颜色仅作辅助辨识
```

### ScoreBoard（RSC）

```tsx
// <span aria-label={`${home} 比 ${away}`}>{home}<span aria-hidden="true">:</span>{away}</span>
// 读屏念"2 比 1"而非"2冒号1"
```

### MatchListSection（Client Component）

文件头注释必须声明错误承接边界：

```
"use client";
/**
 * 错误承接边界：
 * - 网络/non-2xx 响应 → 本组件 try/catch 捕获 → 渲染 <ErrorState> + role="alert" + 重试按钮（AC-20）
 * - 渲染期 throw（不应发生但兜底）→ 冒泡至父级 app/error.tsx
 * - 404 实体不存在 → 不在本组件处理；由父 RSC（/tournaments/[id]、/teams/[id]）调 notFound()
 * - 空结果（200 data:[]）→ 不视作错误，渲染 <EmptyState>（AC-19 筛选无匹配）
 * - 重试按钮触发原请求重发（同 status/page 参数），不复位筛选状态
 * - AbortError 在 .catch 层显式判断 err.name === 'AbortError' 后 return，不派发 error 动作
 */
```

## API 调用契约

### lib/config.ts

```ts
export const API_BASE =
  typeof window === "undefined"
    ? (process.env.BACKEND_INTERNAL_URL ?? "http://localhost:7001")
    : ""; // 客户端走相对路径，由 Next rewrites 代理
```

### lib/api-error.ts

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

### lib/api.server.ts

```ts
import "server-only";
import { API_BASE } from "./config";
import { ApiError } from "./api-error";

// 类型层强制互斥：noStore 与 revalidate 不能同时传，调用方误用编译即失败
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

调用方：

- `apiGet("/api/tournaments", { revalidate: 60 })` ✓
- `apiGet("/api/matches", { noStore: true })` ✓
- `apiGet("/api/matches", { noStore: true, revalidate: 60 })` ✗ 编译错误

### lib/api.client.ts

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

RSC 组件 `import { apiGet } from '@/lib/api.server'`；Client 组件 `import { apiGet } from '@/lib/api.client'`。`server-only`/`client-only` 是 Next.js 内置包，导入错位置编译即失败。

## 错误边界与 404

### 404 处理（AC-23）

RSC 详情页对 404 响应调 `notFound()`：

```tsx
// app/tournaments/[id]/page.tsx
import { notFound } from "next/navigation";
import { apiGet } from "@/lib/api.server";
import { ApiError } from "@/lib/api-error";

export default async function TournamentDetailPage({
  params,
}: {
  params: { id: string };
}) {
  let tournament;
  try {
    tournament = await apiGet(`/api/tournaments/${params.id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  // 渲染 ...
}
```

段级 `not-found.tsx` 文案：

| 段                                   | 文案         |
| ------------------------------------ | ------------ |
| `app/tournaments/[id]/not-found.tsx` | "赛事不存在" |
| `app/teams/[id]/not-found.tsx`       | "球队不存在" |
| `app/matches/[id]/not-found.tsx`     | "比赛不存在" |
| `app/not-found.tsx`                  | "页面不存在" |

### 500/网络错误（AC-17）

`app/error.tsx`（Client，Next.js 强制）：

```tsx
"use client";
import { ErrorState } from "@/components/ErrorState";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return <ErrorState message="暂时无法加载，请稍后重试" onRetry={reset} />;
}
```

不读 `error.message` / `error.stack`，不暴露内部信息。

## 可访问性（AC-24）

### 焦点环

Tailwind 全局 `focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700`（已有 `course-dashboard.tsx` 样板模式）。统一封装在 `lib/focus-ring.ts` 导出 `focusRing` 字符串常量复用。

### 语义元素

| 区域         | 元素/ARIA                                                         |
| ------------ | ----------------------------------------------------------------- |
| 赛事卡片列表 | `<ul>` + `<li>` + `<article>`                                     |
| 卡片链接     | `<a href>` + `aria-labelledby` 指向内部 `<h3 id>`                 |
| 状态徽标     | `<span>` + 文本，无 role                                          |
| 比分         | `<span aria-label="2 比 1">` + 内部冒号 `aria-hidden="true"`      |
| 筛选器       | `<fieldset><legend>比赛状态</legend>` + radio group               |
| 分页         | `<nav aria-label="分页">` + `<ul>` + 当前页 `aria-current="page"` |
| 错误区       | `<div role="alert">`（隐式 assertive）                            |
| 空结果       | `<p role="status">`（隐式 polite）                                |

### 键盘流程（人工验收）

1. 首页 → Tab 进入赛事卡片 → Enter 进入赛事详情
2. 详情页 → Tab 进入筛选器 → 方向键切换状态 → 列表更新
3. 列表 → Tab 进入分页 → Enter 翻页 → URL 更新
4. 任意页 → Shift+Tab 反向遍历 → 焦点环全程可见
5. 详情页 404 → Tab 进入"返回首页"链接 → Enter 回首页

### 自动 vs 人工分工

- 自动：焦点存在性、role/aria 正确性、键盘交互触发状态变化（vitest + user-event）
- 人工：视觉焦点环样式、读屏软件朗读流畅度、Tab 顺序合理性

## 测试策略

### 基建

**vitest.config.ts**：jsdom 环境，setup 文件 `test/setup.ts`，alias `@` → `src`，css 不处理。

**test/setup.ts**：在 import 前显式设 `process.env.BACKEND_INTERNAL_URL`，导入 jest-dom matchers，启动 msw server。`beforeAll` 监听 `onUnhandledRequest: 'error'`，`afterEach` reset handlers，`afterAll` close。

**test/server.ts + test/handlers.ts**：msw handlers 复用 `@/lib/config` 的 `API_BASE`，按 AC 场景编列（成功非空、空数组、404、400 INVALID_QUERY、500、网络错误、延迟）。

**frontend/package.json**：

```
"test": "vitest run",
"test:e2e": "playwright test"
```

`node --test` 退出 frontend 流程。现有 `smoke.test.mjs` 迁为 `smoke.test.ts` 并入 vitest。

### msw 限制

RSC 在 Node 服务端运行，msw（拦截 `globalThis.fetch`）在 vitest jsdom 环境可拦截 Client 组件的 fetch；RSC 组件测试用 `vi.mock('@/lib/api.server')` 注入 fake `apiGet`，不依赖 msw。

### AC 映射表

| AC    | 单元/组件测试                                                                      | E2E                                       |
| ----- | ---------------------------------------------------------------------------------- | ----------------------------------------- |
| AC-14 | `loading.test.tsx` 验证骨架组件存在与结构                                          | `home-skeleton.spec.ts` 流式骨架→内容切换 |
| AC-15 | `tournaments-section.test.tsx` 卡片 + 链接                                         | `browse-flow.spec.ts` 首页→点卡片→进详情  |
| AC-16 | `tournaments-section.test.tsx` 空数组 → "暂无赛事"                                 | `browse-flow.spec.ts` 清库场景            |
| AC-17 | `app-error.test.tsx` 500 + reset + 无 stack                                        | `error-retry.spec.ts` 后端 500            |
| AC-18 | `tournament-detail-page.test.tsx` mock apiGet SSR 渲染                             | `browse-flow.spec.ts` 真实 SSR            |
| AC-19 | `match-list-section.test.tsx` + `match-status-filter.test.tsx` URL 同步 + 刷新恢复 | `browse-flow.spec.ts` 切筛选 + 刷新       |
| AC-20 | `match-list-section.test.tsx` role=alert + 重试 + 重发同 URL                       | `error-retry.spec.ts` 赛程区 500          |
| AC-21 | `team-detail-page.test.tsx` + `pagination.test.tsx`                                | `browse-flow.spec.ts` 球队详情 + 翻页     |
| AC-22 | `match-detail-page.test.tsx` + `score-board.test.tsx`                              | `browse-flow.spec.ts` 比赛详情            |
| AC-23 | `not-found.test.tsx` 三段文案 + notFound() 触发                                    | `browse-flow.spec.ts` 访问不存在 id       |
| AC-24 | 自动：焦点/role/键盘交互；人工：焦点环/读屏/Tab 顺序                               | E2E 不验证 a11y                           |

### E2E 配置

`frontend/playwright.config.ts`：`baseURL` 取 `process.env.FRONTEND_URL ?? 'http://localhost:3000'`；`webServer.command = 'npm run dev'`，`reuseExistingServer: true`，60 秒超时。

E2E 前置：真实后端启动（`node backend/bootstrap.js` 或复用根 `npm run dev` 同时启动前后端）。E2E 不用 msw，由真实后端响应；模拟延迟用 `page.route()` 注入；模拟错误用后端 mock 路由或断开。

### 测试用例示例

```ts
// test/match-list-section.test.tsx
test("AC-19: 切换状态筛选同步 URL 且列表过滤", async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={["/tournaments/1?status="]}>
      <Routes>
        <Route path="/tournaments/:id" element={<MatchListSection tournamentId="1" />} />
      </Routes>
    </MemoryRouter>
  );
  await screen.findByText(/红狼/);  // 初始全部
  const finishedRadio = screen.getByRole("radio", { name: "已结束" });
  await user.click(finishedRadio);
  expect(finishedRadio).toBeChecked();
  expect(screen.queryByText(/scheduled 比赛名/)).not.toBeInTheDocument();
});

test("AC-20: 500 响应渲染 role=alert + 重试重发同 URL", async () => {
  server.use(
    http.get("*/api/matches*", () => HttpResponse.json({}, { status: 500 })),
  );
  const user = userEvent.setup();
  render(<MatchListSection tournamentId="1" />);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/暂时无法/);
  server.resetHandlers();
  await user.click(screen.getByRole("button", { name: "重试" }));
  await screen.findByText(/红狼/);
});
```

## 依赖新增

**`frontend/devDependencies`**：

```
vitest
@vitejs/plugin-react
jsdom
@testing-library/react
@testing-library/user-event
@testing-library/jest-dom
msw
@playwright/test
```

均为 devDependencies，不进生产 bundle。MSW 仅测试环境加载。Playwright 首次需 `npx playwright install --with-deps` 安装浏览器二进制，CI 加该步骤。

## 迁移路径

| 现状                                                 | 迁移                                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `frontend/src/app/page.tsx` 仅渲染 `CourseDashboard` | 改 RSC：`<TournamentsSection/>` + `dynamic(() => CourseDashboard, { ssr:false, loading })` |
| `frontend/test/smoke.test.mjs` 用 `node --test`      | 迁为 `smoke.test.ts`（vitest），删除 `.mjs`                                                |
| `frontend/package.json` 的 `dev` 脚本 `node dev.js`  | 不动（本地 Windows 适配，不入库）                                                          |
| `contracts/openapi.yaml` 已含 002 端点               | 不动                                                                                       |
| 根 `.env.example`（若有）                            | 补 `BACKEND_INTERNAL_URL` 与 `FRONTEND_URL` 说明                                           |

## 风险与缓解

| 风险                                                   | 缓解                                                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `server-only`/`client-only` 包未安装                   | Next.js 16 内置；首次构建若报错则 `npm i server-only client-only` 兜底                     |
| RSC 单元测试无法覆盖流式骨架                           | AC-14 由 E2E 真实浏览器验证，单元测试只验证 `loading.tsx` 组件结构                         |
| `useSearchParams` 触发 Suspense 边界需求               | 父级 RSC 显式 `<Suspense fallback={<MatchListSkeleton/>}>` 包裹 `MatchListSection`         |
| msw 与 Node undici fetch 兼容性                        | msw@2 支持 Node 18+；vitest jsdom 环境下 fetch 由 undici 提供，msw 拦截 `globalThis.fetch` |
| Playwright 首次安装浏览器二进制                        | CI 加 `npx playwright install --with-deps`；本地首次 `npm i` 后提示运行                    |
| 后端 spawn 在 E2E 期间端口冲突                         | E2E 复用根 `npm run dev` 同时启前后端，或单独 spawn 后端用随机端口                         |
| `CourseDashboard` 改 dynamic 后客户端 hydrate 时机变化 | `loading` 占位骨架避免空白；不修改 `CourseDashboard` 内部逻辑                              |
| 中文 URL 与英文枚举值                                  | 后端契约固定 `scheduled/in_progress/finished`，URL 用英文枚举，UI 显示中文标签             |

## 实施分块

供 writing-plans 拆任务的分块边界：

1. **基建块**：依赖安装 + vitest/playwright 配置 + msw server/handlers 骨架 + `lib/config.ts` + `lib/api-error.ts` + `lib/api.server.ts` + `lib/api.client.ts` + `lib/types.ts`。
2. **通用 UI 块**：Card/Skeleton/EmptyState/ErrorState/StatusBadge/ScoreBoard/Pagination/MatchStatusFilter + 单元测试。
3. **首页块**：TournamentsSection + `page.tsx` 改造 + `loading.tsx` + `error.tsx` + 单元测试。
4. **赛事详情块**：`tournaments/[id]/page.tsx` + `not-found.tsx` + MatchListSection + MatchCard + 单元测试。
5. **球队详情块**：`teams/[id]/page.tsx` + `not-found.tsx` + 复用 MatchListSection。
6. **比赛详情块**：`matches/[id]/page.tsx` + `not-found.tsx`。
7. **E2E 块**：playwright 配置 + 3 个 spec 文件。
8. **门禁与文档**：`npm run check` 全绿 + 更新 `specs/002-match-browsing.md` AC 验证映射表 + handoff 说明。

每块对应一个 subagent TDD 周期（test→coding→review）。

## 验证映射

| AC    | 验证方式    | 命令或步骤                                                                                                                | 结果/证据    |
| ----- | ----------- | ------------------------------------------------------------------------------------------------------------------------- | ------------ |
| AC-14 | 单元 + E2E  | `npm run test --workspace frontend`（loading.test.tsx）+ `npm run test:e2e --workspace frontend`（home-skeleton.spec.ts） | 待补充       |
| AC-15 | 单元 + E2E  | `tournaments-section.test.tsx` + `browse-flow.spec.ts`                                                                    | 待补充       |
| AC-16 | 单元 + E2E  | `tournaments-section.test.tsx` 空数组 + `browse-flow.spec.ts` 清库                                                        | 待补充       |
| AC-17 | 单元 + E2E  | `app-error.test.tsx` + `error-retry.spec.ts`                                                                              | 待补充       |
| AC-18 | 单元 + E2E  | `tournament-detail-page.test.tsx` + `browse-flow.spec.ts`                                                                 | 待补充       |
| AC-19 | 单元 + E2E  | `match-list-section.test.tsx` + `browse-flow.spec.ts`                                                                     | 待补充       |
| AC-20 | 单元 + E2E  | `match-list-section.test.tsx` + `error-retry.spec.ts`                                                                     | 待补充       |
| AC-21 | 单元 + E2E  | `team-detail-page.test.tsx` + `pagination.test.tsx` + `browse-flow.spec.ts`                                               | 待补充       |
| AC-22 | 单元 + E2E  | `match-detail-page.test.tsx` + `score-board.test.tsx` + `browse-flow.spec.ts`                                             | 待补充       |
| AC-23 | 单元 + E2E  | `not-found.test.tsx` + `browse-flow.spec.ts` 不存在 id                                                                    | 待补充       |
| AC-24 | 单元 + 人工 | 自动：`*.test.tsx` 焦点/role/键盘；人工：焦点环/读屏/Tab 顺序                                                             | 待执行并记录 |

## 验收记录

- `npm run check`：待执行（实现完成后补充）。
- 人工验收：AC-24 焦点环/读屏/Tab 顺序，待执行并记录。
- 已知限制：E2E 不验证 a11y（无读屏）；RSC 单元测试不覆盖流式骨架（由 E2E 验证）。

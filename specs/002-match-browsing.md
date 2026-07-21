# 002：赛事与球队浏览

> 状态：已验收（前后端 CI 全绿；AC-24 人工可访问性验收待执行记录）
> 关联事项：Project_A（赛事信息服务平台）首块；数据地基，后续 003–009 均依赖本 spec 的数据与契约。

## 目标

学习者可以打开首页浏览赛事列表，进入某赛事查看其赛程与比分，进入球队或比赛查看详情，形成从赛事到比赛的可分享浏览路径。

## 用户故事

作为球迷，我希望浏览赛事、赛程、球队与比赛详情，以便了解比赛安排与已有比分。

## 范围

- 提供赛事、球队、比赛三类实体的只读 HTTP API（`/api/*`），支持分页与状态筛选。
- 首次初始化时写入一份示例赛事、球队与比赛种子数据（含已完赛与进行中比分）。
- 提供四类浏览页面：赛事列表、赛事详情（含赛程）、球队详情、比赛详情。
- 每个异步区域覆盖加载、成功非空、空结果、错误四态；筛选/分页变更同步到 URL 查询参数。
- 公开可读，不涉及认证、写操作或并发（受限资源 / 共享可变状态规则不适用）。

## 非目标

- 比赛结果录入、积分榜与对阵图（004 / 005）。
- 用户身份、收藏、预测、评论（003 / 006 / 007 / 008）。
- Agent / MCP 接入（009）。
- 数据库 schema 迁移机制（沿用建表初始化，迁移留待后续章节）。
- 赛事 / 球队 / 比赛的创建、编辑、删除界面。
- 多赛季实体与跨赛季分组（season 折叠进 tournament.year 字符串）。

## 业务规则

- **BR-01**：赛事列表按 `id` 升序返回；无记录时返回 200 与 `data: []`。
- **BR-02**：赛程列表按 `kickoffAt` 升序返回；响应为 `{ data: Match[], pagination: { page, pageSize, total } }`；`pageSize` 默认 20、上限 100，超出上限按 100 处理；`page` 从 1 起，越界 page 返回空 `data` 与真实 `total`。
- **BR-03**：`status` 枚举为 `scheduled` / `in_progress` / `finished`；`finished` ⇔ 双方比分均非 null；`in_progress` 比分可为 null（已开赛未进球）或非 null（已有进球，可随录入更新）；`scheduled` ⇔ 双方比分均为 null。非法 status 值返回 400 `INVALID_QUERY`。
- **BR-04**：`tournamentId`、`teamId` 缺省时不过滤；提供时必须为正整数，否则 400 `INVALID_QUERY`。`teamId` 过滤包含该队作为主队或客队的全部比赛。
- **BR-05**：首次启动且 `tournament`、`team`、`match` 三表均为空时写入示例种子；再次启动不重复插入。
- **BR-06**：`homeTeamId ≠ awayTeamId`（INV-1）；外键引用必须存在（INV-3）。
- **BR-07**：本 spec 为公开只读，不涉及认证、权限、写操作或共享可变状态；受限资源与并发规则不适用。

## Contract 影响

- 结论：新增。
- 理由或影响摘要：002 引入赛事/球队/比赛只读端点，前后端均按本契约实现；字段权威定义在 `contracts/openapi.yaml`。
- OpenAPI operation：
  - `GET /api/tournaments`（`listTournaments`）
  - `GET /api/tournaments/{id}`（`getTournament`）
  - `GET /api/matches`（`listMatches`）
  - `GET /api/matches/{id}`（`getMatch`）
  - `GET /api/teams/{id}`（`getTeam`）
- 迁移 / 废弃安排：不适用（全新端点）。

<!--
实现同一批改动时同步 contracts/openapi.yaml；本 spec 不复制完整 Schema，权威以契约为准。
-->

## 验收标准

### 后端

- **AC-01**：给定多条赛事，当请求 `GET /api/tournaments` 时，响应 200，`data` 按 `id` 升序排列，字段结构与 `contracts/openapi.yaml` 一致。
- **AC-02**：给定无赛事，当请求 `GET /api/tournaments` 时，响应 200，`data` 为 `[]`。
- **AC-03**：给定不存在的赛事 id，当请求 `GET /api/tournaments/{id}` 时，响应 404，body 为 `{ error: { code: "TOURNAMENT_NOT_FOUND", message } }`。
- **AC-04**：给定多条比赛，当请求 `GET /api/matches?tournamentId={tid}` 时，响应 200，`data` 按 `kickoffAt` 升序，仅返回该赛事的比赛。
- **AC-05**：给定 `status=finished`，当请求 `GET /api/matches?status=finished` 时，响应 200，`data` 中每场比赛 `status` 均为 `finished` 且比分非 null；给定 `status=in_progress`，响应 200，`data` 中每场 `status` 均为 `in_progress`，比分可为 null 或非 null。
- **AC-06**：给定 `status=invalid`，当请求 `GET /api/matches?status=invalid` 时，响应 400，body 错误结构 `code: "INVALID_QUERY"`。
- **AC-07**：给定 `page` 超界（大于总页数），当请求 `GET /api/matches?page=999` 时，响应 200，`data: []`，`pagination.total` 为真实总数，`pagination.page` 回显 999。
- **AC-08**：给定 `pageSize=200`（超上限），当请求 `GET /api/matches?pageSize=200` 时，响应 200，实际按 100 返回，`pagination.pageSize` 回显 100。
- **AC-09**：给定 `teamId={tid}`，当请求 `GET /api/matches?teamId={tid}` 时，响应 200，`data` 中每场比赛的 `homeTeamId` 或 `awayTeamId` 等于 `{tid}`。
- **AC-10**：给定不存在的比赛 id，当请求 `GET /api/matches/{id}` 时，响应 404，`code: "MATCH_NOT_FOUND"`。
- **AC-11**：给定不存在的球队 id，当请求 `GET /api/teams/{id}` 时，响应 404，`code: "TEAM_NOT_FOUND"`。
- **AC-12**：给定空数据库连续启动两次，当第二次启动完成时，赛事、球队、比赛三表条数与首次启动后一致（种子幂等）。
- **AC-13**：给定首次启动且三表为空，当初始化完成后，恰好包含 1 赛事、4 球队、6 比赛，其中 2 场 finished（带比分）、1 场 in_progress（带比分）、3 场 scheduled（比分 null）。

### 前端

- **AC-14**：给定赛事请求尚未完成，当用户打开首页时，赛事区域显示可识别的加载骨架，不含最终数据。
- **AC-15**：给定赛事请求成功且非空，当首页完成加载时，每张赛事卡片显示 name/year，并提供指向 `/tournaments/{id}` 的链接。
- **AC-16**：给定赛事请求成功但 `data: []`，当首页完成加载时，赛事区域显示明确的"暂无赛事"空结果，不显示骨架或假数据。
- **AC-17**：给定赛事请求失败，当首页完成加载时，赛事区域显示固定错误文案与"重试"按钮，不暴露堆栈或内部标识。
- **AC-18**：给定某赛事存在，当进入 `/tournaments/{id}` 时，赛事信息 SSR 呈现 name/year/country，赛程区加载并展示该赛事比赛列表。
- **AC-19**：给定赛程区已加载非空，当用户切换状态筛选为"已结束"时，列表仅显示 finished 比赛，且 URL 查询参数更新为 `?status=finished`，刷新页面可恢复相同视图；筛选选项至少包含全部/未开始/进行中/已结束四档。
- **AC-20**：给定赛程区加载失败，当请求完成时，赛程区显示错误文案与"重试"按钮，重新发起同一请求；错误区可被辅助技术感知（`aria-live`）。
- **AC-21**：给定某球队存在，当进入 `/teams/{id}` 时，球队资料 SSR 呈现 name/shortName/logoUrl，比赛区加载并展示该队参加的全部比赛（分页）。
- **AC-22**：给定某比赛存在，当进入 `/matches/{id}` 时，页面 SSR 呈现双方队名、开球时间（本地时区格式化）、状态徽标；`finished` 与 `in_progress` 呈现比分，`scheduled` 不呈现比分。
- **AC-23**：给定不存在的赛事/球队/比赛 id，当进入对应详情页时，页面呈现 404 文案（如"赛事不存在"），不抛出未捕获错误。
- **AC-24**：当键盘用户在任一浏览页 Tab 遍历时，所有链接/按钮/筛选控件具有可见焦点环；列表与状态徽标使用语义化元素或 `aria-label`，可被辅助技术识别。

## 验证映射

| AC    | 验证方式            | 命令或可复现步骤                                                             | 结果 / 证据                                                                                                                                                      |
| ----- | ------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 | API / Contract Test | `npm run check --workspace backend`，断言顺序与字段                          | 后端契约测试通过（17/17）                                                                                                                                        |
| AC-02 | API / Contract Test | 空库请求 `/api/tournaments` 断言 `data: []`                                  | `empty tournaments list returns 200 data:[]` 用例通过                                                                                                            |
| AC-03 | API / Contract Test | 请求不存在 id 断言 404 与 `TOURNAMENT_NOT_FOUND`                             | `GET /api/tournaments/:id 404` 用例通过                                                                                                                          |
| AC-04 | API / Contract Test | 带 `tournamentId` 请求断言过滤与 `kickoffAt` 升序                            | `GET /api/matches filters by tournamentId and sorts` 用例通过                                                                                                    |
| AC-05 | API / Contract Test | `status=finished`/`in_progress` 断言过滤与比分语义                           | `status=finished` + `status=in_progress` 用例通过                                                                                                                |
| AC-06 | API / Contract Test | `status=invalid` 断言 400 与 `INVALID_QUERY`                                 | `status=invalid 400` 用例通过                                                                                                                                    |
| AC-07 | API / Contract Test | `page=999` 断言 `data:[]` 且 `pagination.total` 真实、`pagination.page` 回显 | `page=999 returns empty with real total` 用例通过                                                                                                                |
| AC-08 | API / Contract Test | `pageSize=200` 断言实际 100 且 `pagination.pageSize` 回显 100                | `pageSize=200 clamps to 100` 用例通过                                                                                                                            |
| AC-09 | API / Contract Test | `teamId={tid}` 断言主客队命中                                                | `teamId=1 hits home or away` 用例通过                                                                                                                            |
| AC-10 | API / Contract Test | 不存在比赛 id 断言 404 与 `MATCH_NOT_FOUND`                                  | `GET /api/matches/:id 404` 用例通过                                                                                                                              |
| AC-11 | API / Contract Test | 不存在球队 id 断言 404 与 `TEAM_NOT_FOUND`                                   | `GET /api/teams/:id 404` 用例通过                                                                                                                                |
| AC-12 | Service Test        | 对空库连续启动两次并统计三表条数                                             | `seed idempotent across two server starts` 用例通过                                                                                                              |
| AC-13 | Service / API Test  | 首次启动后断言 1/4/6 与 2 finished + 1 in_progress + 3 scheduled             | `seed includes 4 teams` 用例 + 后端种子断言通过                                                                                                                  |
| AC-14 | 组件测试            | 延迟赛事请求观察加载骨架                                                     | `app-loading.test.tsx` 通过；`e2e/home-skeleton.spec.ts` 烟雾测试通过                                                                                            |
| AC-15 | 组件测试            | 返回非空断言卡片与链接                                                       | `tournaments-section.test.tsx` 通过；`e2e/browse-flow.spec.ts` AC-15 通过                                                                                        |
| AC-16 | 组件测试            | 返回 `data:[]` 断言空结果文案                                                | `tournaments-section.test.tsx` 空数组断言通过                                                                                                                    |
| AC-17 | 组件测试            | 请求失败断言错误文案与重试按钮、无堆栈                                       | `app-error.test.tsx` 通过；E2E AC-17 因 RSC 服务端 fetch 不可拦截，覆盖移至单元测试                                                                              |
| AC-18 | 组件 / E2E 测试     | 渲染 `/tournaments/{id}` 断言信息与赛程区                                    | `tournament-detail-page.test.tsx` 通过；`e2e/browse-flow.spec.ts` AC-18 通过                                                                                     |
| AC-19 | 组件测试            | 切换筛选断言列表与 URL 参数同步、刷新可恢复                                  | `match-list-section.test.tsx` 通过；`e2e/browse-flow.spec.ts` AC-19 通过                                                                                         |
| AC-20 | 组件测试            | 请求失败断言错误区与 `aria-live`、重试重新发起                               | `match-list-section.test.tsx` 通过；`e2e/error-retry.spec.ts` AC-20 通过                                                                                         |
| AC-21 | 组件 / E2E 测试     | 渲染 `/teams/{id}` 断言资料与比赛区                                          | `team-detail-page.test.tsx` 通过；`e2e/browse-flow.spec.ts` AC-21 通过                                                                                           |
| AC-22 | 组件 / E2E 测试     | 渲染 `/matches/{id}` 断言字段；finished/in_progress 显比分、scheduled 不显   | `match-detail-page.test.tsx` 通过；`e2e/browse-flow.spec.ts` AC-22 两用例通过                                                                                    |
| AC-23 | 组件 / E2E 测试     | 不存在 id 断言 404 文案、不抛未捕获错误                                      | 单元测试通过；`e2e/browse-flow.spec.ts` AC-23 三用例通过                                                                                                         |
| AC-24 | 人工可访问性验收    | 仅键盘遍历各页检查焦点环与语义树                                             | 自动：vitest 焦点/role/键盘断言；`e2e/browse-flow.spec.ts` AC-24 通过（outline-style+width 断言，Tailwind v4 lab 色彩空间）；人工：Tab 顺序/读屏（待执行并记录） |

## 验收记录

- 后端实现：`docs/superpowers/plans/2026-07-14-002-match-browsing-backend.md` 全部 9 个任务完成；提交区间 `a2a7893..f65bc98`（dev 分支）。
- 前端实现：`docs/superpowers/plans/2026-07-18-002-frontend-implementation.md` 全部 26 个任务完成；提交区间 `5a3f87b..961b762`（dev 分支）。
- `npm run check`：通过（lint + test + build + format:check）；后端 17/17、前端 21 文件 / 46 用例、build 全绿；E2E 12/12 通过（需 backend :7001 + frontend :3000 同时运行，本地 `npx playwright test --workspace frontend`）。
- CI：dev 分支 push 触发 GitHub Actions 通过（run id `29347153928` 等）。
- AC 覆盖：AC-01..AC-13（后端）均有 HTTP 契约测试证据；AC-14..AC-24（前端）单元测试与 E2E 均已跑通。
- 人工验收：AC-24 Tab 顺序/读屏待执行并记录。
- 已知限制与修复记录：
  - AC-17 因 RSC 服务端 fetch 不可被 Playwright 拦截，E2E 移除该用例，覆盖移至单元测试 `app-error.test.tsx`。
  - AC-14 因首页 `force-dynamic` 无 Suspense fallback，E2E 简化为烟雾测试。
  - AC-19 单元测试用 `radio toBeChecked()` 代理 URL 同步断言（MemoryRouter 不可访问 `window.location`）；E2E 改 click `<label>` 因为 `<input class="sr-only">` 被 label 拦截 pointer events。
  - AC-22 原用 `getByLabelText`（Playwright 无此 API），改 `getByLabel`。
  - AC-24 原断言 `outline-color: rgb(29, 78, 216)`，Tailwind v4 实际渲染为 lab() 色彩空间；改断言 `outline-style` + `outline-width`，更鲁棒。
  - TournamentsSection `<a>` 加 `aria-label={t.name}` 因为 `<article>` 是 ARIA 7.2 landmark，会作为 accessible name 计算的边界，导致 link name 为空。
  - TournamentsSection `<a>` 加 `focusRing` class 以满足 AC-24 焦点环要求（link 原本无 outline 样式）。

## 后续练习

- 002 前端：四类浏览页面（赛事列表 / 赛事详情含赛程 / 球队详情 / 比赛详情），覆盖 AC-14..24，消费已稳定的后端契约。
- 003 用户身份与角色（受限写操作的前置）。
- 004 比赛结果录入（将 scheduled 比赛推进为 in_progress 并录入实时比分，最终转为 finished，需管理员权限）。
- 005 积分榜与对阵图（由 match.stage/round 派生，可按需把 stage/round 提升为实体）。

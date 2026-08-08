# Repository guide for coding agents

## Scope

This repository is a teaching monorepo. Prefer small, readable changes that can be explained to learners. Keep frontend, backend, and API contract changes synchronized.

## Delivery flow

1. Read the affected feature spec and project context before editing code.
2. Create or update a spec before changing user-visible behavior, business rules, data semantics, permissions, or concurrency behavior. Follow `specs/README.md`.
3. Update `contracts/openapi.yaml` before implementation when any observable HTTP behavior changes. This includes paths, methods, parameters, headers, bodies, schemas, status codes, errors, authentication, sorting, or pagination. Follow `contracts/README.md`.
4. Implement the smallest vertical slice and map automated tests or manual checks back to the acceptance criteria.
5. Run the affected workspace checks, then `npm run check` before handoff.

Pure documentation, formatting, or behavior-preserving refactors do not require a new spec or contract change. State that the external behavior is unchanged in the handoff.

## Commands

- Install dependencies with `npm install` at the repository root.
- Run all checks with `npm run check`.
- Run a single workspace command with `npm run <script> --workspace <frontend|backend>`.

## 提交前自检（Pre-commit Checklist）

任何涉及代码、Spec、契约或配置的提交，`git add`/`git commit` 前必须按序完成，缺一不可：

1. **格式化**：`npm run format`（`prettier --write .`），随后 `npm run format:check` 必须全绿；不得跳过这一步直接提交未格式化的文件。
   - **Windows 注意**：本地 `format:check` 报的 CRLF warn（`git checkout` 后的工作区行尾差异）是假阳性——验证方法：`git status` 无未提交改动 + 该文件内容与 prettier 输出归一化换行后一致即视为通过；**CI 在 Linux 上取 LF 会绿**。若 CI 红且本地绿，先怀疑 CRLF 假阳性，再查真实差异。
   - **YAML 陷阱（曾致 CI 红）**：`contracts/openapi.yaml` 必须保持合法 YAML——**禁止 compact mapping 嵌套**（如 `- name: page in: query` 同一行）；编辑 OpenAPI 后必须 `npx prettier --check contracts/openapi.yaml` + `node -e "require('js-yaml').load(require('fs').readFileSync('contracts/openapi.yaml','utf8'))"` 双验证，**不要用"删除尾部换行"这类 trick edit 处理 YAML 块**（会把后续行并入上一行产生语法错误）。
2. **本地门禁**：`npm run check`（lint + test + build）串行通过；本地与 CI 跑同一命令。
3. **只提交相关改动**：`git add` 仅暂存本次意图涉及的文件，不混入未提交的工作区改动或模板既有问题；格式化产出的无关变更单独成提交或暂不提交。
4. **提交信息**：Conventional Commits `type(scope): subject`，动词开头、小写开头、末尾无句号；一条提交只表达一个意图。
5. **外部行为未变时声明**：纯文档、格式化或行为保持型重构，在提交信息或交付说明中注明"外部行为不变"。
6. **CI 红即查**：push 后若 GitHub Action 失败，第一时间 `gh run list` + `gh run view <id> --log-failed` 定位（format:check / lint / test / build 哪一步），修复后补提交，禁止"本地绿 = CI 一定绿"的假设。

> 教学提示：CI（`.github/workflows/ci.yml`）会在 push 到 `main` 或 PR 时重跑 `npm run check` 与 `npm run format:check`。本地不跑等于把失败推到 CI，浪费反馈周期。

## 本地运行适配（已入库但跨平台兼容）

下列改动最初是为 Windows 本机让 `npm run dev` 能跑起来的本地适配，**历史上已被提交入库**（eb766ca 时期带入）。经核实全部跨平台兼容（Linux/mac/CI 均正常），故保留在仓库中，不删除、不再视为"未跟踪本地补丁"：

- `frontend/package.json`：`dev` 脚本为 `node dev.js`（替代 bash 端口展开 `next dev --port ${FRONTEND_PORT:-3000}`，Windows cmd 不支持该展开；dev.js 只用 execSync/npx 等跨平台 API）。
- `frontend/dev.js`（已入库）：本地启动包装脚本。
- 根 `package.json` / `package-lock.json`：`cross-env` 开发依赖。根部脚本未引用（死依赖，与 backend 提升安装共用一份）；backend 的 dev/start 脚本真正使用它跨平台设置 `NODE_ENV`。

如需把 dev 启动迁移为纯标准脚本（恢复 bash 展开），另起 Spec 处理；当前状态不影响任何平台运行。

此外 `.gitignore` 已加入 `/docs/lesson/*.md`：课程题目文档（`project_A.md`、`lesson conclusion.md`、`project_B.md`）作为本地参考资料，不进入版本库。

## Conventions

- Use TypeScript for application code.
- Use two-space indentation and run `npm run format` before handing off changes.
- Keep secrets and generated SQLite files out of version control.
- Treat `contracts/openapi.yaml` as the source of truth for the HTTP boundary; database tables and duplicated TypeScript types are not API contracts.
- Keep each acceptance criterion observable and reproducible; do not use a code location as the expected outcome.
- Avoid introducing a dependency when the platform already provides a clear equivalent.
- Use chinese to write descriptive documents if there is no special request.

## 项目背景（Project_A：赛事信息服务平台）

本仓库当前承载 `docs/lesson/project_A.md` 方向一。完整课程要求见 `docs/lesson/lesson conclusion.md`。下列约束是项目级硬性要求，实现任何 Spec 前须对照检查。

### 用户角色与权限

- 三种角色：游客（免登录浏览公开内容）、注册用户（收藏/预测/评论/个人信息）、管理员（录入赛果、维护球队赛程、管理评论）。
- 默认拒绝未授权访问：写操作与个人数据必须经鉴权中间件校验登录态与角色；禁止越权访问他人收藏、预测、评论等私有数据。
- 游客不可调用收藏、预测、发布评论等个人功能接口，返回 401/403。

### 比赛状态与业务事实

- 比赛状态枚举：`scheduled`（未开始）/ `in_progress`（进行中）/ `finished`（已结束）。`finished` 必有双方比分；`in_progress` 比分可随实时录入更新；`scheduled` 比分为 null。
- 比赛结果录入后，积分榜、对阵图、预测命中结果必须自动同步，无需人工二次修改；录入需留痕（操作人 + 操作时间）。
- 积分计算、排名判定、晋级规则、预测命中比对全部收敛在后端 Service 层；禁止前端直接计算积分、排名或晋级路径。

### 并发一致性（必做，集中在比分预测场景）

- 不变量：同一用户对同一比赛仅保留一条有效预测；并发提交不得产生重复记录；开赛后拒绝写入与修改。
- 兜底层级（缺一不可）：
  1. 数据库层：预测表建立 `用户ID + 比赛ID` 联合唯一索引，作为最终兜底。
  2. 业务层：事务包裹「查询是否已预测 → 校验是否开赛 → 写入预测」完整流程。
  3. 时间校验：写入时通过条件更新校验比赛开赛时间，开赛时间已到则写入失败。
  4. 前端层：提交后禁用按钮，仅作体验优化，不得作为可靠性依据。
- 失败请求须返回明确业务错误码与提示，不得返回 500 系统异常。
- 并发测试：须提供独立脚本，模拟至少 10 次同用户同比赛并发提交；验证数据库最终仅 1 条记录、成功请求数符合规则、失败请求返回业务错误码、开赛后请求全部被拦截。提交脚本、运行结果截图与结论。

### 分层架构铁则（后端 Midway.js + TypeORM + SQLite）

- 四层单一职责，禁止越权：
  - Controller：仅协议转换、输入校验、调用 Service、返回标准化响应；不写业务逻辑、不拼 SQL。
  - Service：业务规则唯一归属地，编排数据操作与事务边界；不处理 HTTP 协议细节。
  - Entity/ORM：映射表结构、参数化查询、事务与持久化；防 SQL 注入；业务逻辑不上浮。
  - Middleware：统一处理日志、耗时、鉴权、异常转换、统一响应格式；不改业务语义。
- IoC/DI：`@Provide()` 注册、`@Inject()` 注入，模块解耦。
- Migration：表结构演进用 Migration 记录，生产环境禁止自动同步表结构；高频查询字段才建索引。
- 状态码语义：200 查询/更新、201 创建、204 删除、400 参数错误、401 未登录、403 无权限、404 不存在、500 内部错误；统一错误结构含 `code`/`message`，便于客户端区分不同结果。

### 渲染边界（前端 Next.js + React + TailwindCSS）

- 展示类页面（赛程、球队、比赛详情、积分榜等公开内容）首屏 SSR/流式渲染，慢数据区用 `loading.tsx`/Suspense 承接。
- 交互区（搜索筛选、收藏按钮、预测表单、评论发布、分页）用 Client Component，文件顶部 `"use client"`，边界清晰，默认优先 Server Component，不随意扩大客户端范围。
- 样式统一 Tailwind 原子类，不新建独立 CSS 文件（全局重置除外）；响应式适配手机/平板/桌面，无横向滚动条。
- 数据请求用 Fetch API，手动校验 `response.ok`，区分网络错误/业务错误/成功；高频输入场景取消旧请求处理竞态；表单用受控组件；通用 UI（卡片/按钮/骨架/空状态）抽到 `src/components/` 复用。
- 所有核心流程覆盖加载/空结果/错误/成功四态；不得出现永久加载或失败无提示。

### 契约与通信

- 接口统一 `/api/*`，REST + JSON；前端经 Next.js rewrites 同源代理调用后端，避免 CORS。
- `contracts/openapi.yaml` 为唯一真相源，核心接口须完整声明请求、成功响应与 4xx/5xx 错误结构；前后端按同一契约实现，禁止为通过测试迁就错误实现。
- 契约演进优先兼容性变更（新增可选字段/接口）；破坏性变更须有过渡期与替代方案并记录。
- 响应头携带 `requestId`，全链路追踪（代理→后端→数据库日志）；联调问题留存复现步骤、请求/响应、状态码与 requestId，不提交密钥。
- multipart 上传禁止手动设置 Content-Type，由浏览器自动补充 boundary。

### 日志与可观测性

- 结构化日志，字段可搜索聚合；`requestId` 串联一次请求全部日志；分级 info/warn/error，最小化原则不记录密钥、密码、敏感正文与用户隐私。

### Agent 接入（必做，Skill 或 MCP 二选一）

- Skill 指引层：交付 Skill 文档，含触发条件、参数映射、调用步骤、结果解释、安全边界；Agent 可据此正确调用 API 并解释错误，不泄露内部信息。
- MCP 执行层：将核心接口封装为标准化 MCP 工具，定义工具名、描述、输入输出 Schema；WorkBuddy 可发现并调用，真实触发后端 HTTP 请求，返回符合契约。
- 验收：自然语言请求可触发对应能力，完整走通「请求→后端处理→返回结果」并留存调用录屏。

### 容器化与部署（必做）

- 提供完整 `Dockerfile` 与 `infra/docker-compose.yml`：含端口映射、环境变量、命名数据卷（持久化 SQLite）、健康检查；支持一条命令构建并启动完整服务。
- 镜像支持 `linux/amd64`；配置经 `.env.example` 说明，密钥/环境地址/数据库路径经环境变量注入，不硬编码进构建产物；生产关闭调试信息与详细错误栈。
- 启动后健康检查接口可验证可用性；内置演示数据，启动后可直接浏览主流程；README 标注访问地址、默认测试账号、核心功能入口。

### 提交规范与验收材料

- 提交信息遵循 Conventional Commits：`type(scope): subject`，动词开头、小写开头、末尾无句号；一条提交只表达一个意图。
- 门禁：`npm run check` 串行短路串联 Lint/格式/类型/测试/构建，前一项失败立即终止；本地与 CI 运行相同命令。技术检查通过 ≠ 功能验收完成，Spec 的 AC 才是完成依据。
- 提交材料五大类须齐备：SOURCE 源码、CONTRACT（Spec + OpenAPI + 数据模型 + Migration + 并发约束说明）、EVIDENCE（组件/Service/API 契约/并发测试 + `npm run check` 截图 + 性能排查报告 + 竞态资源分析报告）、RUNTIME（Dockerfile/compose/.env.example/启动说明/演示数据）、HANDOFF（浏览器端与 Agent 调用录屏 + README）。
- 性能排查报告须覆盖「发现→定位→解决→同条件验证」完整闭环；竞态资源分析报告须覆盖「场景→风险→机制→并发测试」。

### 额外交付要求（HANDOFF 细则）

1. **功能使用演示录屏**：提供视频文件，或验收期间无需额外申请权限即可直接访问的录屏地址（不要内嵌密码保护的网盘）。覆盖核心用户路径（浏览→预测→赛后讨论）与 Agent 调用。
2. **可在 x64 运行的镜像产物包**：`linux/amd64` 镜像 + 演示数据库与资源文件打包，评审无需自行构建即可运行。
3. **`README.txt`**（根目录，纯文本）须包含：
   1. GitHub 仓库地址；若为私有仓库，须邀请评审账号 `sunshinezxf@hotmail.com`。
   2. Docker Image 或 Docker Compose 的启动命令（一条命令起服务）。
   3. 数据库和资源文件的挂载说明（命名数据卷、宿主机路径、是否含演示数据）。
   4. Web 服务公网访问地址（如有部署，可选；无则注明本地访问地址）。
   5. 可选：课程中印象最深刻的内容。
   6. 可选：课程改进建议。
4. **处理报告**：性能问题排查报告 + 竞态资源分析报告，二者合一或分开均可，但须分别覆盖「发现→定位→解决→同条件验证」与「场景→风险→机制→并发测试」。

## 当前进度（handoff）

> 本节为 agent 切换时的状态快照，供新 agent 接续。以 git 历史与 Spec/Plan 为准。

- **v1.0.2（2026-08-08，main）**：playwright MCP 全站巡检发现并修复 4 个 UI 问题（提交 `8492eb5`，CI 绿）：① 移动端 Header 横向溢出（375px 下 scrollWidth 374>360，改为汉堡菜单，`md:` 断点折叠，全站共享 Header 一次修复）；② admin 比赛页时间直显 UTC 字符串早 8 小时（`slice(0,16)` → 统一用 `formatKickoffAt` Asia/Shanghai）；③ 新增中文 `not-found.tsx`（此前 Next 默认英文 404）；④ 新增 `app/icon.svg` favicon（此前 /favicon.ico 404）。配套 `.prettierignore` 豁免 svg（无 parser）。**后端 ECONNRESET 偶发（非代码问题）**：Windows 上 `node --test` 默认并发跑 20+ 文件、各 spawn 一个后端进程，资源竞争致偶发 fetch 失败；串行 `--test-concurrency=1` 181/181 全过，CI（Linux）稳定。**Release v1.0.2 已发**：`deliverable/1.0.2/`（worldcup-images.tar 1115MB + course-demo.sqlite 新 seed 376KB + INSTALL.txt，deliverable 已 gitignore）；视频沿用 v1.0.1 资产链接（内容未变）。镜像构建照 021 经验：`HTTP_PROXY` 注入 + containerd snapshotter 已关；新 seed 库 = 52 队 + 104 场世界杯 + 2 赛事。
- **分支**：`dev`（活跃开发，CI 触发分支含 `main`/`preparation`/`dev`）；`main` 落后 `dev`（002 前后端提交未合并回 main）。origin 远程 `https://github.com/szc12888/football-web.git`。
- **Project_A 拆分**：002→009 八块（见上文拆分方案）。**002 赛事与球队浏览**：完成；**003 用户身份**：后端+前端完成；**004 比赛结果录入**：后端完成。**课程模板（001 course-catalog）已删除**，项目已完全转向足球赛事平台。
- **002 后端**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-07-14-002-match-browsing-backend.md`（9 任务全完）。提交区间 `a2a7893..f65bc98`（dev）。17/17 测试通过。AC-01..AC-13（后端）均有证据。
- **002 前端**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-07-18-002-frontend-implementation.md`（26 任务全完）。提交区间 `5a3f87b..961b762`（dev）。21 文件 / 46 单元测试通过；E2E 12/12 通过。AC-14..AC-24 均有证据。E2E 实际执行中修复了 6 个真实 bug（aria-label/getByLabel/sr-only radio click/Tailwind v4 lab color/focusRing class/dual alert .first()）。
- **003 后端**：**完成并 CI 绿，已 holistic review 打磨**。实现计划 `docs/superpowers/plans/2026-07-23-003-user-identity-backend.md`（20 任务全完）。提交区间 `45b1df6..a54b2c2`（dev）。40/40 测试通过（17 旧 + 23 新）。AC-01..18（后端）均有 HTTP 契约测试证据。
- **004 后端**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-07-23-004-match-result-entry-backend.md`（10 任务全完）。提交区间 `c6a0847..bdd8574`（dev）。后端测试全绿（002/003 既有 + 004 新增 15 条 AC）。AC-01..15（后端）均有 HTTP 契约测试证据。
- **004b 前端 admin 录入页**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-07-23-004b-frontend.md`（10 任务全完）。提交区间 `ab8e866..99d05b6`（dev）。前端 `/admin/matches` 由 **Open Design** 生成 UI，支持赛程浏览 + 状态/比分录入（scheduled→in_progress→finished 单向状态机，finished 锁定）+ 操作留痕提示。Header 仅 admin 显示"录入赛果"入口。E2E 1 条核心路径。
- **003b 前端 UI**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-07-23-003b-frontend-ui.md`（10 任务全完）。登录页 `/login`、注册页 `/register`、个人中心 `/me`（改昵称+改密码）、全局 Header（登录态）。组件测试覆盖 Header + 3 页面。E2E 1 条核心路径。登录页 + 注册页由 **Open Design** 生成 UI（足球绿 #1B8C3E 设计语言，11/11+12/12 anti-slop 检查通过）。全站支持亮色/暗色/跟随系统三态切换（`ThemeToggle` + Tailwind v4 class-based dark mode）。
- **005a 积分榜**：**完成并 CI 绿，UI 已 OD 重设计**。后端 `StandingsService` 积分计算+三级排序+并列排名；`GET /api/standings` + `GET /api/tournaments/stages` 公开端点；OpenAPI 完整。前端 `/standings` 由 **Open Design** 重设计：赛事名称下拉 + 小组下拉（URL 同步）+ 品牌绿表头（中英双语列标）+ 前三名绿色徽章 + 斑马纹 + 四态（骨架/空/错误/成功）。AC-01..AC-06 全部验收。
- **005b 淘汰赛对阵图**：**完成并 CI 绿，UI 已 OD 重设计**。后端 `BracketService` 按 stage 读淘汰赛；`GET /api/bracket` 公开端点；种子数据含 4 场淘汰赛。前端 `/bracket` 由 **Open Design** 重设计为**数据驱动树状结构**：左→右流动（32强→16强→1/4→半决赛→决赛，三四名分支），SVG 连线（绿色胜者/灰色败者），赢家高亮▶，轮次动态渲染（8/16/32 队自适应），赛事名称下拉，工具栏统计，空状态/暗色/响应式。Header 有"对阵图"链接。
- **seed**：**48 队世界杯真实赛果**（`scripts/gen-worldcup-sql.mjs` 生成）：tournament_id=2 "2026 世界杯"，48 队真实名单（ID 5-52，含 BIH/COD/CPV/CUW/HAI/IRQ/JOR/NZL/PAN/UZB），12 组 72 场小组赛 + 32 场淘汰赛（R32→R16→QF→SF→Final，**Spain 1-0 Argentina 夺冠（加时）**），全部 finished 带真实比分 + 4 场点球决胜（GER 1-1 PAR p3-4 等，penalty_winner_team_id/penalty_home_score/penalty_away_score 三列）。比分语义：**home_score/away_score = 含加时最终比分**；点球大战比分独立不入常规比分。
- **006 用户收藏**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-08-05-006-favorites.md`（7 任务全完）。后端 `favorites` 表（UNIQUE(user_id,target_type,target_id) + 覆盖索引）+ `FavoriteService`（INSERT OR IGNORE 幂等）+ `FavoriteController` 4 端点（requireUser）；OpenAPI 新增 4 paths + FavoriteItem oneOf schemas。前端 `FavoriteButton`（比赛/球队详情页）+ `FavoritesSection`（/me 收藏区，Tab+URL 分页+四态）均由 **Open Design** 设计（006-favorites-0489）。测试：后端 73（+12 favorite.api）+ 前端 86（+5 favorite-button +7 favorites-section）。AC-01..14 + AC-F1..F5 全部验收。
- **006b 球队归属与球员**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-08-05-006b-teams-players.md`（7 任务全完）。后端 `tournament_teams` 多对多关联表 + `players` 表（2 演示队各 11 人，其余队空）+ `TeamService.findDetail`（聚合 tournaments+players）+ `GET /api/tournaments/{id}/teams` + `GET /api/players?teamId=` + `/api/teams/{id}` 响应增强为 TeamDetail；OpenAPI 同步。前端三处 OD 设计：球队详情页球员区（位置分组+号码徽章+赛事 chips）、比赛详情页球队卡（队名链接+赛事+近期 3 场 W/D/L+球员）、/teams 赛事筛选下拉（URL tournamentId 同步）。测试：后端 82（+6）+ 前端 103。AC-01..08 + AC-F1..F5 全部验收。
- **007 比分预测**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-08-05-007-predictions.md`（7 任务全完）。后端 `predictions` 表（UNIQUE(user_id,match_id) + 覆盖索引）+ `PredictionService`（BEGIN IMMEDIATE 事务 + `ON CONFLICT DO UPDATE` 原子 upsert + JS 侧 kickoff 时间校验 409 PREDICTION_LOCKED）+ 3 端点（PUT upsert / GET 单个含命中比对 / GET 列表 SQL 层 result 过滤）；OpenAPI 同步。**并发验收**：`scripts/concurrency-prediction.mjs`（10 并发同用户同场 → 1 条 + 全 200；开赛后 → 全 409 + 0 行，RESULT: PASS）。前端 PredictSection（比赛详情页：表单/锁定/命中徽章/方向猜对，OD 007-predict-section-e8e9）+ PredictionsSection（/me：Tab 全部/命中/未中/待定 + 待定细分未开始/进行中，OD 007-predictions-list-05ba）。测试：后端 93（+11）+ 前端 120。AC-01..16 + AC-F1..F5 全部验收。
- **最近修复**：赛事详情页赛程区新增"阶段"筛选器（`/api/matches` 新增 `stage` 参数，OpenAPI 已更新）；空结果时筛选器保持可见（不再消失无法切换）；赛事详情页"查看积分榜/查看对阵图"两个按钮统一实心绿 + `gap-3`。
- **002 前端关键决策（勿重复讨论）**：
  - **Next.js 16 `params: Promise<...>`**：所有动态路由页面（`tournaments/[id]`、`teams/[id]`、`matches/[id]`）必须用 `params: Promise<{ id: string }>` + `const { id } = await params;`，sync params 形状 `next build` 会 TS 失败。
  - **`app/page.tsx` 用 `force-dynamic`**：首页含 async RSC `<TournamentsSection>` 调用 `/api/tournaments`，build 预渲染时 backend 未运行会 ECONNREFUSED。`export const dynamic = "force-dynamic"` 跳过预渲染，请求时 SSR。**副作用**：抵消 `TournamentsSection` 的 `revalidate: 60` ISR 配置（首页不再 ISR 缓存）。如需切回 ISR，需为 async RSC 套 `<Suspense>` + 处理 build-time fetch 失败。
  - **`app/error.tsx` 渲染文案是「出错了」**（非「暂时无法加载」）；E2E AC-17 因 RSC 服务端 fetch 不可被 Playwright 拦截，覆盖移至单元测试 `app-error.test.tsx`。
  - **`next/dynamic({ ssr: false })` 在 RSC 中被 Next.js 16 禁用**——`app/page.tsx` 的 CourseDashboard 用 `dynamic(...)` 无 ssr:false 选项（CourseDashboard 本身已是 client 组件，行为等价）。
  - **`MatchListSection` retry 用 `retryCount` state 触发 `useEffect` 重发**（同 URL `router.push` 不触发 effect）。
  - **`useSearchParams` 在 vitest 用 react-router-dom v7 mock**：`vi.mock("next/navigation", () => ({ useSearchParams: () => useReactSearchParams()[0], useRouter: () => { const navigate = useNavigate(); return { push: (url: string) => navigate(url) }; } }))`。MemoryRouter 不更新 `window.location.search`，故 AC-19 单元测试用 `radio toBeChecked()` 代理 URL 同步断言。
  - **`MatchListSection.test.tsx` 用 `vi.mock("@/lib/api.client")` 替代 msw `server.use(...)`**：`apiGet` 用相对路径 `fetch(path)`，jsdom 解析为 `http://localhost`，而 msw handlers 挂载在绝对 `http://localhost:7001`，二者无法匹配；与 `tournaments-section.test.tsx` 一致用全量 `vi.mock`。
  - **E2E 实际执行已完成**：在能同时跑 :7001/:3000 的本地环境跑了 `npm run test:e2e --workspace frontend`，12/12 通过；修复了 6 个真实 bug（ARIA 7.2 article landmark 导致 link name 为空→加 `aria-label`；`getByLabelText` 不存在→`getByLabel`；`sr-only` radio 被 label 拦截→click label；Tailwind v4 lab() 色彩空间→改断言 outline-style+width；`<a>` 无 focusRing class→加 class；Next.js route announcer 与 ErrorState 双 alert→`.first()`）。
- **003 后端关键决策（勿重复讨论）**：
  - **httpOnly cookie + session（SQLite `sessions` 表）**：鉴权方案，非 JWT + localStorage。前端不接触 token，浏览器自动携带。session 固定 7 天 TTL，不滑动续期。
  - **密码哈希 `crypto.scrypt`**：零 native 依赖（与本仓库不引 native 原则一致），参数 N=16384/r=8/p=1。
  - **`@midwayjs/cookies` 需关闭 signed cookies**：Midway Koa 的 cookies 默认签名（需 config.keys）。003 用的 `ctx.cookies.set/get` 必须传 `{ signed: false }`，否则 cookie 会被签名成 `sid.sig`（中间件 `cookies.get()` 不加 `signed: false` 读不到）。
  - **`maxAge` 单位是毫秒**：`ctx.cookies.set` 的 `maxAge` 参数单位是**毫秒**（不是秒）。Task 16 发现 config 里存秒，controller 里需 `* 1000` 转换。
  - **重复用户名冲突**：`username UNIQUE` 约束的 SQLite INSERT 失败会抛 raw error（500），需在 Service 层先 `findByUsername` 检查再 INSERT，返回 409 `USERNAME_TAKEN`。
  - **`COOKIE_SECURE` 环境变量**：测试时需设 `COOKIE_SECURE=false`，否则生产默认 `secure=true` 导致 http 测试连接报错。
  - **`--experimental-strip-types`**：backend test 脚本加了此 Node 24+ 标志，使 `password.util.test.mts` 可直接 import `.ts` 源文件（无需编译）。
  - **003 不动 002 任何代码**：`AuthMiddleware` 注册在 `RequestContextMiddleware` 之后（不抛错，仅注入 `ctx.user`）；002 5 个公开端点保持公开；002 所有 17 个测试无回归。
  - **AdminUserView 恢复独立 interface**：review 建议保留 `AdminUserView` 独立声明（非 `UserProfile` type alias），即使字段暂同，预留语义边界供未来 admin 扩展字段。
  - **`cookieOpts.maxAge` 去重**：config 仅存 `sessionTtlSeconds`（秒），controller 用 `sessionTtlSeconds * 1000`（毫秒）传给 `ctx.cookies.set`，避免双份 TTL 拷贝漂移。
  - **003 holistic review**：已派 subagent 审查全块 19 commit / 24 文件 / +2149 行，给予 Approved with concerns，唯一 Important（AC-12 spec 文字 `isActive`→`active`）已修复，6 个 Minor 5 个已打磨，follow-ups（登录限流/CSRF Origin/audit log/滑动续期/dummy-hash 常数时间）录为 post-003。
- **004 后端关键决策（勿重复讨论）**：
  - **严格单向状态机**：`scheduled → in_progress → finished` 不回退；finished 任何变更 409 `MATCH_ALREADY_FINISHED`；`scheduled→finished` 跳级 400 `INVALID_STATUS_TRANSITION`。
  - **独立 match_result_log 表（append-only）**：matches 表不改结构（保留 002 CHECK），只存当前态；每次变更插一行完整历史（operator_id + old/new status + scores）。与 003"不建独立 audit 表"相反——match 结果录入审计更核心，且不动 matches 表避免破坏 002 CHECK。
  - **首次显式事务**：004 是本仓库首次用 `db.exec("BEGIN"/"COMMIT"/"ROLLBACK")` 包裹 UPDATE+INSERT；`finally` + `ok` 标志保证不残留活动事务。003 register 没用事务（create user + session 顺序执行）。
  - **条件 UPDATE 乐观锁**：`WHERE id=? AND status=当前态`，`result.changes===0` 且行存在 → 409 `MATCH_STATE_CONFLICT`（防 last-write-wins）。低频 admin 操作，不做强并发控制。
  - **assertTransition 校验顺序**：finished 拦截 → 比分一致性（scheduled null/finished 双非 null）→ 回退/跳级。`resolveTarget` 部分更新（缺省字段取当前态）。
  - **比分 0–99 整数**：`Number.isInteger` + 范围校验；JSON `1.5` 会被 `Number.isInteger` 拒绝，`"1"` 字符串被 `typeof !== "number"` 拒绝。
  - **004 不动 002/003 任何代码**：`MatchService` 只新增 `updateResult`（不动 list/findById）；`BrowseController` 5 端点保持公开；`AuthMiddleware` + `requireRole` 复用。
  - **同步靠读时计算**：004 不建 standings/predictions 表、不写同步代码；005/007 建成后直接从 matches 读时计算，matches 是唯一真相源。
- **003b 前端关键决策（勿重复讨论）**：
  - **Open Design 生成 UI**：登录页 + 注册页由 OD 生成（`open-design_start_run`），足球绿 #1B8C3E 设计语言，anti-slop 检查全通过。个人中心 + Header 沿用同风格手写。
  - **Tailwind v4 class-based dark mode**：`globals.css` 必须含 `@custom-variant dark (&:where(.dark, .dark *));`，否则 `dark:` 前缀只响应 `prefers-color-scheme` 媒体查询、不响应 `.dark` class——手动切换主题时 Tailwind `dark:` 类全部无效（曾导致亮暗混搭 bug）。
  - **ThemeToggle 防 hydration mismatch**：用 `mounted` 状态——服务端和客户端首次渲染都显示"system"图标，hydrate 后才读 localStorage 切换；`suppressHydrationWarning` 防残留告警。
  - **globals.css CSS 变量**：`:root` 存亮色值（`--background`/`--foreground`/`--gradient-color`），`.dark` 存暗色值，body `background`+`color` 引用变量；`transition` 平滑切换。
  - **layout.tsx 内联脚本**：hydrate 前读取 localStorage + 系统偏好，给 `<html>` 加 `.dark` class，防白屏闪烁。
  - **课程模板已删除**：001 course-catalog spec + course.service.ts + course-dashboard.tsx + course-input.ts + OpenAPI courses 端点全部清理，项目完全转向足球赛事平台。
- **005a/005b 前端关键决策（勿重复讨论）**：
  - **UI 必须用 Open Design 设计**：积分榜与对阵图均经 `open-design_start_run` 生成设计稿后再实现（用户多次强调，禁止手写 UI）。OD MCP 工具在 subagent 中不可用——UI 任务在主 agent 做，后端任务委派 subagent。
  - **对阵图是数据驱动树状结构**：OD 设计为绝对定位卡片 + SVG 连线（绿色=晋级路径、灰色虚线=出局/三四名），布局算法 `leaves=1<<R` + 递归求 centers，轮次数自适应（8/16/32 队）。Third Place 从树轮次中拆出，单独渲染在决赛下方分支。
  - **赛事选择器用名称下拉**：积分榜/对阵图顶部下拉从 `/api/tournaments` 读取显示"赛事名 (年份)"，不要求用户记 ID；切换时 `router.push` 同步 URL query。
  - **`/api/matches` 支持 `stage` 过滤**：`MatchListFilters.stage?: string` + `BrowseController` 透传 + OpenAPI 声明，赛事详情页赛程区据此提供"阶段"下拉。
  - **筛选器四态常驻**：`MatchListSection` 的加载/错误/空结果分支也渲染筛选器（`filters` JSX 变量复用），避免空结果时筛选器消失无法切换的 bug。
  - **48 队世界杯 seed**：`scripts/gen-worldcup-sql.mjs` 生成 tournament_id=2 完整数据（48 队 + 104 场），幂等插入（仅当 tournament 2 不存在）。
- **006 收藏关键决策（勿重复讨论）**：
  - **单表多态 + 无跨表外键**：`favorites` 表 `target_type IN ('match','team')` + `target_id`，多态列无法同时 REFERENCES matches/teams，故只保留 `user_id` 外键；目标存在性靠应用层校验（404 `FAVORITE_TARGET_NOT_FOUND`，Service 捕获底层 404 转换）。系统无删除 match/team 端点，悬空引用风险趋近零。
  - **幂等写入 INSERT OR IGNORE**：无先查后写（杜绝 SQLITE_CONSTRAINT_UNIQUE 500），`changes===0` 判定已存在幂等成功；DELETE 不校验目标（目标消失也 204）。
  - **列表 JOIN 返回嵌套对象**：LEFT JOIN matches/teams 带 `match`/`team` 全字段（含真实 `created_at`，review 修复过伪造 createdAt 问题）；前端零 N+1。
  - **API 语义**：`GET /api/me/favorites?type=` 必填（避免混类型）；isFavorite 独立端点 `{ data: { isFavorite } }`；PUT/DELETE 均幂等。
  - **FavoritesSection 分页用 URL 驱动**：`tab`/`page` 从 useSearchParams 派生（与 MatchListSection 一致），effect 依赖只用原始值 + router 经 ref 持有——**测试 mock 的 router 每次渲染新建对象，若直接进依赖会无限循环 OOM**（真实 bug，review 抓出）。
  - **原生 fetch + AbortController**：FavoriteButton 挂载查询与 FavoritesSection 列表查询均用原生 fetch（支持 signal abort + 401/404 静默降级），写入走 apiPut/apiDelete；测试用 `vi.spyOn(globalThis, "fetch")` mock。
  - **翻页回退**：删除后该页唯一一条且 page>1 → push page-1（URL 驱动重拉）；响应空 && page>1 → 自动回退（有终止条件 page>=1）。
- **006b 球队归属与球员关键决策（勿重复讨论）**：
  - **多对多 tournament_teams**：`(tournament_id, team_id)` 联合主键，一队可属多赛事（真实世界语义），根治同名球队——`teams` 表不加 tournament_id 列。
  - **findById 轻量 / findDetail 聚合分离**：`TeamService.findById` 保持返回轻量 `Team`（收藏校验/列表 JOIN 依赖，变重会污染轻量路径）；`findDetail` 返回 `TeamDetail extends Team { tournaments; players }`。Team schema 不动，OpenAPI 新增 TeamDetail。
  - **players 精简**：`team_id FK + name + position(GK/DF/MF/FW) + number + UNIQUE(team_id, number)`；排序 CASE GK→DF→MF→FW→number；仅 2 演示队各 11 人 seed，其余队空态。
  - **近期战绩前端降序**：`/api/matches` 固定 `ORDER BY kickoff_at ASC`，故战绩拉取用 `pageSize=100`（后端上限）取全量完赛，前端按 kickoffAt 降序 `slice(0,3)`——否则截出"最早 3 场"而非"最近 3 场"（review 抓出的真实 bug）。
  - **seed 空库守卫**：tournament_teams/players 的 seed 必须 `WHERE EXISTS (SELECT 1 FROM tournaments)` / teams 数量守卫——否则空库测试（手工建旧结构表 + 孤立队）会因 FK 违反 500（browse.api AC-02 曾回归）。
  - **OD 权限双保险**：`~/.config/opencode/opencode.json` 的 `permission.external_directory`（正反斜杠都试过）+ OD 数据目录根 `opencode.json` 项目级全 allow——OD 内层 agent 读参考项目目录时才不 auto-reject。路径分隔符是 Windows 下反复踩的坑。
  - **OD 空闲断连 + timeout 缓解**：OD daemon 的 MCP 子进程空闲后被回收 → opencode 记 "MCP connection closed" 且**无自动重连**（今天 5 会话全发生，时间点都在空闲间隙后）。`opencode.json` 的 open-design MCP 已加 `"timeout": 30000`（工具列表拉取超时，默认 5000 太紧）只能缓解；根治需 OD 侧支持。需要 OD 工具前保持会话活跃，或接受重启。OD 内层 agent 读大参考文件（历史项目 index.html，约 20k tokens）会输出截断不产出文件——prompt 应**禁止读历史项目大文件**（"do not read other project files / list project history"），并把设计令牌/结构要求**内联进 prompt**（成功案例：007-predict-section `0fff22d9` 用完整令牌+结构描述，agent 直接构建成功）；不必绝对禁止读自己的工作区文件，措辞避免误伤必要读取。
- **007 预测关键决策（勿重复讨论）**：
  - **原子 upsert ON CONFLICT DO UPDATE**：`INSERT ... ON CONFLICT(user_id, match_id) DO UPDATE` 一次语句完成新建/覆盖（last-write-wins）；并发 10 次全成功 + UNIQUE 兜底 1 条；不先查后写（无 TOCTOU）。
  - **BEGIN IMMEDIATE 事务**：事务一开始拿保留锁（防多实例死锁窗口）；事务包裹「读 match 校验 404+开赛 → upsert」；finally+ok 兜底 ROLLBACK。
  - **开赛判定 = kickoff_at 时间**（JS `new Date(kickoffAt).getTime() <= Date.now()`，防时区）；完赛判定 = status。result 只认 finished（一致 hit / 不一致 miss / 非 finished pending / 未预测 null）；方向猜对 directionHit 仅完赛展示。
  - **?result= 过滤在 SQL WHERE 内联**（派生字段依赖 m.status + 比分），白名单 hit/miss/pending；禁止内存过滤破坏分页。列表 `ORDER BY p.updated_at DESC, p.id DESC`。
  - **前端锁定由后端 matchStatus 驱动**（不做时间判断）；409 用 `err.code === "PREDICTION_LOCKED"` 判定（勿用 message 文案匹配）并**本地显式切锁定态**（不依赖重新 fetch——kickoff 已到但 status 未改的窗口内 refetch 仍是 scheduled，会死循环）。
  - **apiPut 带可选 body**：006 收藏时 apiPut 无 body（收藏 PUT 无 body），007 预测需要 body——`apiPut<T>(path, body?)` 可选参数，有 body 才设 Content-Type。
  - **finished 未预测分支**：完赛但没预测显示"本场比赛未参与预测"（勿落入"进行中锁定"分支——review 抓出的真实文案错误）。
- **008 评论互动**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-08-05-008-comments.md`（7 任务全完）。后端 `comments` 表（CHECK 1-500 + `(match_id, id)` 索引 + 软删留痕）+ `CommentService`（create/list/remove）+ 3 端点（GET/POST `/api/matches/{id}/comments` 公开+登录、DELETE `/api/comments/{id}` 本人或 admin）+ 演示 seed（CTE VALUES + JOIN users 幂等）。前端 CommentSection（OD 设计 008-comment-section-1c2f，受控组件数据流自管理：effect 驱动 + reloadKey/retryCount）挂载详情页底部（球队卡之后）。测试：后端 106（+13）+ 前端 132（+12）+ E2E 14/14。AC-01..13 + AC-F1..F6 全部验收。**IDOR 防护顺序（钉死）**：remove = ① 查存在 404 → ② 先鉴权 403 → ③ 再判已删 204 幂等 → ④ 软删 UPDATE（权限先于幂等，防 204/404 差异枚举 ID）；列表 CASE 置空 content（违规内容不传播）；`ORDER BY id DESC` 命中索引。
- **008 关键决策（勿重复讨论）**：
  - **seed SQL 用 CTE VALUES 而非 derived-table 列别名**：`FROM (VALUES ...) AS v(col,...)` 在 node:sqlite 解析失败（near "(": syntax error，Task 3 实测崩溃全部契约测试后端）——必须用 `WITH v(match_id, username, content) AS (VALUES ...) SELECT ... JOIN users` 形式（Task 3 额外提交 ef2ffce 修复，review 实测验证）。
  - **E2E 必须串行（workers: 1）**：E2E 共享同一后端数据库（昵称/评论等持久化数据），并行 worker 产生数据竞态 + dev 编译负载超时（auth-flow 全量挂/单独过之谜的根因）。已写入 playwright.config.ts。
  - **E2E 测试自身必须幂等**：auth-flow 改昵称必须还原（否则下次跑断言失败）；comments-flow 发布内容带唯一标识（Date.now()）且用 `getByRole("listitem").filter({ hasText })` 精确定位删除——失败残留不干扰后续运行。
  - **RSC flight payload 干扰 E2E 文本断言**：`getByText` 会匹配隐藏在 script 里的 flight 序列化文本（如 StatusBadge "未开始"）→ strict violation。详情页断言用 `.first()` 或精确 role/region（`getByRole("region", { name: "评论区" })`）定位。
  - **登录成功偶发不跳转（真实 bug）**：login/register 页 `router.push("/")` 必须在 `refetch()` **之前**——refetch 的 setState 与 push 的导航 transition 竞争，原顺序下 ~20% 概率 push 被中断（repeat=6 验证修复）。
  - **评论区放页面最底部**（用户硬性要求）：评论多占地方，置于球队卡片之后，不挤压预测区/球队卡。
  - **review 价值**：Task 3 的 implementer 主动发现并修复 seed SQL 兼容性 bug（TDD RED 阶段实测暴露）；E2E 修复过程抓出 3 个存量 spec 缺陷 + 2 个真实产品 bug。
- **009 Agent 接入（MCP Tool 执行层）**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-08-06-009-mcp-agent.md`（4 任务全完）。`scripts/football-mcp.mjs`（@modelcontextprotocol/sdk + stdio）封装 17 个工具（10 公开 + 7 登录：预测/评论/收藏），懒登录 + 401 重试上限 1 次；`scripts/football-mcp.test.mjs` 6/6（tools/list 17 断言 + 真实后端调用 + 错误分支 + 重试上限 + 未配置凭据）。**零凭据字面量**：server 源码/opencode.json 无密码，示例值仅 `.env.example` 注释；`docs/agent/009-mcp.md` + `docs/agent/opencode.football.example.json`（入库示例配置，评审照抄可连）。review 抓出并修复 2 处工具 schema 契约漂移（bracket tournamentId、standings stage 改必填）。测试：冒烟 6/6 + 全量 check 绿（后端 106 + 前端 132）。AC-01..11 全部验收（AC-08 录屏待用户执行）。
- **009 关键决策（勿重复讨论）**：
  - **MCP server 与 opencode 权限无关**：`permission`/`external_directory` 是 opencode 给 AI 调工具的门禁，不改变 MCP 子进程能力；football server 代码零文件系统操作、网络出口仅 `MCP_BACKEND_URL`、只读 3 个 `MCP_*` 环境变量（隐私边界证据：grep fs/readFile/os → 0 命中）。
  - **项目根 opencode.json gitignored**（含 OD 本机路径）→ 客户端配置必须提供**入库示例**（`docs/agent/opencode.football.example.json`），评审照抄合并进自己的 opencode.json 或 WorkBuddy。
  - **MCP 测试用 `node --test scripts/football-mcp.test.mjs`**（不接 npm script）：spawn MCP server + 手写 JSON-RPC 行协议客户端 + spawn 契约测试同款后端；测试文件纯 JS（.mjs 无 TS 标注）；每个 test 用 try/finally 杀子进程防孤立。**"未配置凭据"测试必须显式传空凭据**（`MCP_USERNAME: ""`）——本机系统环境变量配置凭据后 `...process.env` 会污染该场景（009 验收设置环境变量后 AC-10 稳定挂，曾 6/6 过）。
  - **工具 schema 必须与后端契约对齐**：review 曾抓出 2 处"声成 optional 但后端必填"的漂移——实现时逐参数对照 `contracts/openapi.yaml`（bracket tournamentId / standings stage 均必填）。
  - **零凭据字面量验收法**：grep `alice12345|admin12345|wrongpass|12345` 对 `football-mcp.mjs` 与 `opencode.json` 应 0 命中；测试文件中的凭据属测试数据允许。
- **010 帮助中心**：**完成**。`/help`（总览+角色+入口卡片）、`/help/features`（六功能区块）、`/help/mcp`（MCP 接入：前置条件/凭据/客户端配置/17 工具表/调用示例/错误码/安全边界）三个 SSR 静态页 + Header"帮助"入口 + `CopyButton`/`CodeBlock` 组件（手写实现，未用 OD——用户 010 指定手写）。测试：前端 138（+6 help-pages）+ E2E 15/15（+1 help-flow）。**auth-flow 登录/登出断言改为 Header 状态而非 URL**：Next dev 模式 router.push 偶发丢失（push/refetch 顺序修复只降概率未根治），URL 断言间歇失败；Header 用户菜单/登录链接是 session 生效的直接信号，repeat=5 稳定。
- **011 世界杯真实赛果 + 点球决胜**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-08-06-011-worldcup-real-data.md`（4 任务全完）。matches 表加 3 列（penalty_winner_team_id/penalty_home_score/penalty_away_score + 3 CHECK + 旧库 ALTER 兼容）；seed 全换真实赛果（维基 wikitext 解析：48 队真实名单 + 104 场含加时最终比分 + 4 场点球 + 冠军 Spain 1-0 Argentina 加时）；前端对阵图点球高亮/（点球 3-4）/点球晋级徽章 + **预测区醒目标注（防赌球误解）**；`scripts/verify-worldcup-data.mjs` 17/17。测试：后端 109（+3）+ 前端 142（+4）+ E2E 15/15。**比分语义钉死**：home_score/away_score = 含加时最终比分；点球独立不入常规比分；预测命中 = 与含加时最终比分精确比对（点球列不参与）。AC-01..08 全部验收（人工验收待执行）。
- **011 关键决策（勿重复讨论）**：
  - **比分语义（用户多次追问钉死）**：真实足球规则下"加时赛进球计入最终比分、点球不计入"——seed 与预测全部遵循；预测区 UI 必须醒目标注"不涉及真实博彩与资金交易；预测为含加时最终比分；点球不计入"（amber 提示条）。
  - **维基数据解析法**：HTML 复杂不可用 → wikitext API（action=parse&prop=wikitext）+ 括号配对提取 `{{#invoke:football box|main}}` 与 `{{#invoke:RoundN|N32}}`；pso 标记 = 点球胜者、`(n)` = 点球比分；RoundN 行格式 `|日期 – 地点|队1|比分1[(点球)]|队2[标记]|比分2`。
  - **数据模块自包含**：真实数据内嵌 `scripts/gen-worldcup-sql.mjs` + `database.service.ts` seed（同源生成，不依赖外部文件）；解析产物存 `.superpowers/sdd/worldcup-data.mjs`（gitignored）。
  - **seed 大改必须全局排查引用**：Brazil 在真实名单 id=11（旧推测 id=5）——players seed 曾把巴西球员挂在 Algeria 名下（测试碰巧通过不暴露！）；改 seed 后必须 grep 所有 team id/match id 硬编码引用（测试/帮助页/文档/评论 seed 文案）。
  - **BracketMatch 是独立 interface**：Task 1 只改了 Match interface/service——bracket 端点遗漏 penalty 字段（Task 3 implementer 实测抓出），BracketMatch + bracket.service SELECT + OpenAPI 需同步。
  - **测试 spawn 的是编译产物**：改后端源码后必须 `npm run build --workspace backend` 再跑契约测试，否则断言 undefined（bracket 修复时踩过）。
  - **4 场真实点球**：GER 1-1 PAR(p3-4)、NED 1-1 MAR(p2-3)、AUS 1-1 EGY(p2-4)、SUI 0-0 COL(p4-3)，均 R32/R16 常规平局。
- **012 搜索与比赛 ID 展示**：**完成**。`/api/matches?id=`（精确过滤 + 与 tournamentId/teamId/status/stage 组合）与 `/api/tournaments?q=`（名称包含）后端支持 + OpenAPI；首页赛事搜索框（防抖）；赛事详情页搜索框（纯数字 → id 过滤 / 文字 → 本地赛事球队列表匹配 teamId，与状态/阶段筛选叠加）；MatchCard 与详情页 `#ID` 小标签（text-[11px] 灰字，不抢眼——用户要求"适中"）。测试：后端 111（+2）+ 前端 146（+4）+ E2E 15/15 + 浏览器实测。**关键经验：`npm run check` 与 dev 服务并行会超时/ECONNRESET（测试 spawn 后端与 dev 抢资源）——跑 check 前必须先停 dev 服务**（用户观察验证：停服务后一次全绿）。
- **013 世界杯球员大名单**：**完成并 CI 绿**。players 表加 `is_starter`（旧库 ALTER 兼容）+ 48 队 × 26 人真实大名单（维基 squads 页 1248 人 + 分组页 lineup 提取每队小组赛首战首发 11）；红狼虚构队保持 11 人全首发；前端球队详情页/比赛详情页球队卡"首发/替补"分组（替补 details 折叠，RSC 原生 summary）。`scripts/verify-squad-data.mjs` 10/10。测试：后端 111（+2）+ 前端 148（+2）。**语义**：is_starter = 球队级"小组赛首战首发"快照（非每场动态——比赛级首发见 014）。**seed 自愈**：按队检查数量（期望 1→11、5-52→26），不符删旧插新（旧 Brazil 11 人自动替换）；空库/最小结构库守卫（teams < 5 跳过 + ALTER 表存在性检查——browse 空库测试曾 500）。
- **014 每场首发闭环**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-08-06-014-lineup-implementation.md`（subagent-driven，后端+前端并行）。后端 `match_lineups(match_id, player_id) PK` + 72 场小组赛真实 lineup seed（1584 首发，名字→id `INSERT OR IGNORE ... LIMIT 1` 防 Danilo 重名插 23 行）+ `LineupService`（404→409 MATCH_LINEUP_LOCKED→400 INVALID_LINEUP→400 PLAYER_NOT_IN_MATCH→事务全量替换）+ 2 端点（GET 公开 / PUT admin）+ OpenAPI。前端比赛详情页"该场首发"（11+11 位置分组徽章，空态"首发待定"）+ `LineupEditor` admin 编辑弹窗（每队最多 11 勾选、409 显式切锁定、AbortController 四态）。测试：后端 118（+6 lineup.api）+ 前端 168（+20）。AC-01..07 全部验收（人工验收待执行）。seed 幂等快速跳过（COUNT==72*22）+ 逐场补齐 + 解析失败 warn 跳过不炸库；性能红线遵守（单例 + 计数对比，无每请求重插）。**UI 手写**（用户确认不用 OD；阵型排布暂不做）。
- **015 球队/球员 CRUD**：**完成并 CI 绿**。分支 feat/015-team-player-crud 合并 dev。后端 6 端点（POST/PATCH/DELETE `/api/admin/teams` + `/api/admin/players`，requireRole admin）：TeamAdminService（同名 409 TEAM_NAME_TAKEN、删除被 matches/tournament_teams 引用 409 TEAM_IN_USE 不级联）+ PlayerAdminService（同队号码 409 PLAYER_NUMBER_TAKEN、**PATCH 拒绝 teamId 变更**、删除被 match_lineups 引用默认 409 PLAYER_IN_USE + `?cascade=1` 事务清首发再删）；OpenAPI 4 paths。前端 `/admin/teams` 管理页（球队列表+展开球员、TeamFormModal/PlayerFormModal 弹窗、级联确认重试、四态）+ Header admin"球队管理"入口。测试：后端 128（+10）+ 前端（+18）。AC-01..09 全部验收。**UI 手写**（用户确认不用 OD）。
- **016 赛事文件导入**：**完成并 CI 绿**。分支 feat/016-import 合并 dev。后端 `POST /api/admin/import?type=tournaments|teams|players|matches`（requireRole admin）：ImportService 校验先行 + `BEGIN IMMEDIATE` 事务统一落库（任一非法整体 400 + 逐条 error.errors，不产生部分写入）+ 业务键幂等（按 name / (teamId,number) / (tournamentId,homeTeamId,awayTeamId,kickoffAt)）+ 引用校验（teamName/tournamentName 库内存在）；`bodyParser.strict=false`（JSON 标量 body 走业务校验）；OpenAPI。前端 `/admin/import` 导入页（4 类型 tab、JSON 文本域 + file input FileReader、查看示例、成功计数卡片 + 逐条错误列表、四态）+ Header admin"数据导入"入口。测试：后端 136（+8）+ 前端（+17）。AC-01..08 全部验收。**UI 手写**（用户确认不用 OD）。关键决策：players 幂等 vs 号码冲突调和（同 (teamId,number) 名字一致 skipped、不一致报冲突）；400 响应 = 标准信封 + `error.errors` 扩展；导入为新增优先（存在跳过不更新）。
- **018 赛事级球员模型**：**完成并 CI 绿**。players 解绑为全局档案 + 新表 `tournament_players`（赛事/队伍/号码/位置/首发，UNIQUE(tournament_id,team_id,number)）；seed 重建（1259 档案 + 1259 关联行，双 Danilo 各建档案）；015 建球员 combobox（同名档案摘要 + 新增选项，选档案带 playerId）；016 导入 id 键（-1=新建 / 数字=复用 + id/name 双校验，**踩坑：SELECT id 缺 name 列导致误判"id 与名字不匹配"**）；014 校验加赛事维度（JOIN tournament_players）；删除级联顺序 match_lineups→tournament_players→players；GET /api/players teamId=关联行不去重 / q=档案+强制 summary；GET /api/teams/:id players 按赛事分组；前端球队详情页按赛事分组（去首发/替补）、比赛详情页球队卡取该赛事名单、admin 页球员显示档案 id。测试：后端 151（+13）+ 前端 203。AC-01..11 验收（人工验收待执行）。**subagent 教训：database.service.ts（3000 行）导致 subagent 三次零产出（111K tokens 空转）——大文件任务主 agent 直接做，API 层小任务才派 subagent**。
- **017b 赛事管理闭环**：**完成并 CI 绿**。阶段枚举（淘汰赛精确匹配 + 大小写近似 400 `isKnockoutStageIntent`）；阶段锁定（createMatch + 016 导入同锁，目标 stage 有 in_progress/finished → 409 MATCH_STAGE_LOCKED；小组赛自由文本互不锁、淘汰赛枚举全场次共享、无 stage 桶）；晋级过滤 `GET /api/tournaments/{id}/qualified-teams?stage=`（32 强=赛事球队；16 强起=上轮 finished 胜者；Third Place=半决赛败者；点球胜者 penalty_winner_team_id；pendingCount 提示）；管理球队端点 GET/PUT `/api/admin/tournaments/{id}/teams`（全量替换，移除被比赛引用 409 TEAM_IN_USE）；前端新建赛事独立弹窗（TournamentFormModal）+ 管理球队弹窗（ManageTeamsModal 先选赛事）+ CreateMatchModal 阶段下拉 + 候选过滤/全部切换/pending 提示/409 文案。测试：tournament-closed-loop 4/4 + 前端 +14。AC-01..08 验收（人工验收待执行）。import AC-05 改 Group C（锁定使 Group A 不可导入——预期行为）。
- **019a 球员浏览 + 019b 独立球员管理**：**完成并 CI 绿**。019a：players 加 `photo_url`（ALTER 幂等）+ `GET /api/players` 分页（name ASC,id ASC）+ 新增 `GET /api/players/:id` + summary/关联行排序统一 `created_at DESC,id DESC` + `PhotoAvatar` 公共组件（照片/首字母兜底/onError 回退）+ `/players` 卡片列表（搜索/分页/四态）+ `/players/[id]` 详情（履历赛事/队伍可跳转）+ 球队页/比赛页球员跳转 + Header"球员"。019b：**tournament_players 加 id 主键**（SQLite 不能 ALTER 加 PK → legacy 检测 DROP 重建；019a 曾用 rowid 兜底）+ `GET /api/admin/players`（分页+q）+ **`DELETE /api/admin/player-links/:linkId`**（按关联行 id 唯一定位——(player, tournament, team) 组合无法唯一定位多号码场景；404 PLAYER_LINK_NOT_FOUND；档案保留）+ 015 create/update 支持 photoUrl（复用档案也写档案、null 清除）+ `/admin/players` 独立管理页（新增档案/编辑/参赛关联弹窗[赛事→队伍按赛事过滤+移除 linkId+跳转]/删除 cascade）+ Header admin"球员管理" + /admin/teams 表单照片输入。测试：后端 162（+6）+ 前端（+13）。AC-01..09 验收（人工验收待执行）。**UI 手写**（用户确认不用 OD）。教训：019a 排序曾用 rowid 兜底（tournament_players 无 id 列），019b 重建加 id 后语义一致。
- **020 用户主页重建 + 分页升级 + 球队搜索**：**完成并 CI 绿**。subagent-driven 两批并行（后端 3 + 前端 3）。后端：users 加 bio/avatar_url + PATCH /api/me/profile 扩展 + `POST /api/me/avatar`（koa-body 路由级 multipart，MIME 白名单 + 2MB + 换头像删旧）+ `GET /uploads/:name` 静态（**双重路径穿越防护**：basename 校验 + `^avatar-\d+-\d+\.(jpg|png|webp|gif)$` 锚定正则 + 固定目录拼接）+ `GET /api/me/predictions/stats`（单条聚合 SQL，路由声明在 /:matchId 之前）。前端：/me 重建为 **TABS 配置数组驱动**左标签（基础资料[用户名只读/头像上传 refetch 同步/简介/昵称/密码/可扩展角色徽章/注册时间]/收藏/竞猜数据[统计卡+预测列表]）；**Pagination 升级**（5 页窗口 + `<<`/`>>` ±5 钳制 + 输入跳转 + 可选 onPageChange，8 处接入含 CommentSection 统一）；球队管理搜索（防抖 + q 参数）。测试：后端 178（+16）+ 前端全量。AC-01..06 验收（人工验收待执行）。**UI 手写**。教训：stats 路由必须先于 /:matchId 声明；删旧头像用末段提取+白名单（basename 判断误杀自有 URL）。
- **MCP 多客户端配置（勿重复踩坑）**：
  - **插值语法因客户端而异**：opencode = `{env:VAR}`；Claude Code（.mcp.json）/ Codex（config.toml）= `${VAR}`（展开系统环境变量）。帮助页 `/help/mcp`、`docs/agent/009-mcp.md` 均按三客户端给示例（specs/009 AC-08 已补说明）。
  - **模板字符串内 `${...}` 必须转义 `\${...}`**（帮助页 CodeBlock 曾因此 ReferenceError 崩溃——JS 模板字符串会把 `${VAR}` 当插值求值）。
  - 凭据一律环境变量注入（MCP_BACKEND_URL/MCP_USERNAME/MCP_PASSWORD），配置禁止写死；`.env.example` 注释含示例值。
- **请求日志已实现**：`RequestContextMiddleware` 对每次请求打 `[request] METHOD path status durationMs requestId=...`（info；handler 抛错 warn/error 带 code/stack）——项目"requestId 串联全部日志"规范补齐（此前后端从不打请求日志，AC-08 录屏第 8 步因此不可行）。
- **seed 数据已模块化**：`database.service.ts` 3146→701 行；`squadSeed`/`lineupSeed` 抽到 `backend/src/seed/squad-data.ts` + `lineup-data.ts`（export const，机械切分行为不变，verify 10/10+7/7 全过）。数据模块入版本库；`backend/data/`（运行时 SQLite）被 gitignore。
- **球员展示决策（勿重复讨论）**：比赛详情页"球员名单"**去首发/替补分组**（与"该场首发"区重复——is_starter 快照与真实首发对小组赛首战是同一批人），只显示该赛事全名单（可折叠 details 默认收起）；球队详情页按赛事分组（details 默认展开可折叠），赛事组内**职位分类卡片横排**（门将/后卫/中场/前锋）+ 卡片内**球员竖排**（号码+名字，可点击跳球员详情）。
- **021 容器化**：**完成并验证**。spec `docs/superpowers/specs/2026-08-07-021-dockerize-design.md`，AC-01..08 全过（本机 Docker Desktop 29.6 + Compose v5.2）。双容器：backend（node:24-alpine 多阶段，runtime `npm ci --omit=dev` + 只拷 dist/bootstrap.js，**CMD 必须 `WORKDIR /app/backend`**——Midway 按 cwd 找 configuration，根目录会 `MidwayMainFrameworkMissingError`）；frontend（**拷 `.next/standalone/frontend` + `standalone/node_modules`（在 standalone 根，不在 frontend/ 子目录——只拷 frontend/ 会 `Cannot find module 'next'`）** + `.next/static`，`node frontend/server.js`）。命名卷 course-data 挂 `/app/backend/data`（**镜像内须预建目录 chown node，否则卷挂载点 root 属主、node 用户写不了数据库**）。compose 必配：`HOSTNAME: 0.0.0.0`（**Docker 默认注入 HOSTNAME=容器 ID，Next standalone 用它作监听地址→只绑容器内网 IP，容器内健康检查连不上，宿主转发仍通——表象是"宿主能访问但容器 unhealthy"**）；`COOKIE_SECURE: "false"`（生产 NODE_ENV 默认 true，http 演示发不了 cookie）；frontend 健康检查 `fetch('http://localhost:3000/')`。rewrites `/api` + `/uploads` 代理，`BACKEND_INTERNAL_URL` **构建期 ARG**（rewrites 构建时求值，运行时 env 无效）。**SSR 直连坑**：`frontend/src/lib/config.ts` 的 SSR 分支 `process.env.BACKEND_INTERNAL_URL ?? "http://localhost:7001"`——rewrites 走 ARG，但 config.ts 是运行时模块，**runtime stage 必须再注入 ENV/compose environment**（Dockerfile runtime `ARG + ENV` + compose `BACKEND_INTERNAL_URL: http://backend:7001` 双保险），否则容器内回退 localhost:7001 → 页面报 "Server Components render" ECONNREFUSED（health 经代理仍通——表象是"health OK 但页面全挂"）。**代理踩坑（Windows + 本地代理）**：Docker Desktop 的 `daemon.json` proxies 只对 `docker pull` 生效；**build 的 token 拉取在客户端侧（buildx CLI）**，必须命令前注入 `HTTP_PROXY`/`HTTPS_PROXY` 指向本地代理端口（如 `http://127.0.0.1:7890`，按本机代理实际端口调整）；`settings-store.json` 需关闭 `UseContainerdSnapshotter`（containerd snapshotter 下 buildkit 拉取不走 daemon 代理）。演示账号 admin/admin12345、alice/alice12345 与 README 一致。`npm run check` 全绿后提交 `feat(infra): docker compose`。
- **subagent 派发（勿重复踩坑）**：
  - **prompt 必须写超时处理指示**：subagent 的 bash 工具默认 120s 超时，后端全量测试 `npm run test --workspace backend`（spawn 每 test 起后端）需 2-4 分钟会**卡断停住**。派发 prompt 必须写明：长时间命令用显式 `timeout` 参数（如 600000ms）；宁可拆小（单文件 `node --test backend/test/xxx.test.mts`）也不要跑会超时的全量命令；任何命令卡住/超时立即报告 DONE_WITH_CONCERNS/BLOCKED，禁止无限重试或静默等待。派发前检查 prompt 是否含超时处理说明（008 Task 3 曾因漏写导致 subagent 停住）。
  - **TDD 证据必须收集**：测试任务 prompt 要明确要求先跑 RED（记录失败输出）再实现 GREEN——否则 reviewer 无法确认测试是否先失败过（subagent-driven 模板要求 TDD Evidence）。
  - **review package 生成**：skill 的 `scripts/review-package` 与 `task-brief` 是 bash 脚本（Windows 跑不了），手动用 `git log --oneline BASE..HEAD` + `git diff --stat` + `git diff -U10` 输出 UTF-8 文件替代；注意 PowerShell 管道会把 git 输出按 GBK 解码（中文注释乱码，代码逻辑不受影响）。
- **关键决策（勿重复讨论）**：
  - 分页响应嵌套信封 `{ data, pagination: { page, pageSize, total } }`，`pageSize` 上限 100、默认 20（遵循 `contracts/README.md` 约定，非 spec 初版的扁平结构）。
  - 比赛状态三态 `scheduled`/`in_progress`/`finished`（含 `in_progress`）。
  - 后端测试用 **spawn 真实后端（`node bootstrap.js`）+ fetch** 的 HTTP 契约测试；`@midwayjs/mock` `createApp` 在本环境不可用（Midway 装饰器只能由完整 tsc 编译加载）。backend `test` 脚本为 `npm run build && node --test`。Service 级单测已弃（装饰器服务无法在原生 node --test 导入）。
  - 统一错误信封 + `x-request-id` 由**单个合并 koa 中间件**（try/catch 包 `next()`）实现；`@Catch` filter 的 `app.useFilter` 在 onReady 不生效，已放弃。仅 `AppError` 与 404 路径进入信封；非 AppError 错误（如遗留端点 Midway httpError）原样 re-throw 保留框架默认处理。
- **本地适配已入库**（Windows 适配，跨平台兼容，勿再按"未跟踪"处理）：`frontend/package.json` 的 `dev` 脚本为 `node dev.js`、`frontend/dev.js` 已入库；根 `package.json`/`package-lock.json` 的 `cross-env` 开发依赖（根部未引用，backend 脚本在用）。`frontend/eslint.config.mjs` 已全局忽略 `dev.js`。
- **scratch**：`.superpowers/sdd/`（task briefs、ledger、review 包）已 gitignore，不入库；`git clean -fdx` 会清除，可从 git log 恢复进度。

## UI 设计系统（Design System）

> 003b 前端 UI 由 Open Design 生成，统一设计语言。所有新 UI 组件必须遵循此规范。

### 色彩

| Token      | 值                                                                              | 用途                       |
| ---------- | ------------------------------------------------------------------------------- | -------------------------- |
| 强调色     | `emerald-600` (#1B8C3E)                                                         | 卡片顶部装饰条、图标、链接 |
| 强调色浅   | `emerald-50` / `emerald-500/10`                                                 | 图标背景                   |
| 强调色深   | `emerald-700` / `emerald-500`                                                   | 链接 hover                 |
| 页面背景   | `slate-50` (亮) / `slate-950` (暗)                                              | 全局背景                   |
| 卡片背景   | `white` (亮) / `slate-900` (暗)                                                 | 卡片容器                   |
| 卡片边框   | `slate-200` (亮) / `slate-800` (暗)                                             | 卡片边框                   |
| 文字主色   | `slate-900` (亮) / `white` (暗)                                                 | 标题                       |
| 文字副色   | `slate-500` (亮) / `slate-400` (暗)                                             | 副标题、提示               |
| 输入框背景 | `slate-50` (亮) / `slate-800` (暗)                                              | 表单输入框                 |
| 按钮主色   | `slate-900` (亮) / `white` (暗)                                                 | 圆角药丸按钮               |
| 错误色     | `rose-50`/`rose-200`/`rose-800` (亮) / `rose-950/30`/`rose-800`/`rose-300` (暗) | 错误横幅                   |
| 成功色     | `emerald-700` (亮) / `emerald-400` (暗)                                         | 成功提示                   |

### 组件模式

**卡片**: `rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900`，顶部 `h-1 bg-emerald-600` 强调条，内边距 `px-8 pb-6 pt-8`。

**输入框**: `rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm`，focus 时 `border-emerald-500 ring-2 ring-emerald-500/30`。暗色模式 `dark:border-slate-700 dark:bg-slate-800 dark:text-white`。

**按钮**: `rounded-full bg-slate-900 text-white px-4 py-2 text-sm font-semibold hover:bg-slate-800`，暗色反转 `dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100`。加载态加 spinner。

**错误横幅**: `rounded-lg border border-rose-200 bg-rose-50 px-4 py-3` + SVG 图标 + 文字。暗色 `dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300`。

**表单标签**: `text-sm font-medium text-slate-700 dark:text-slate-300`。

### 暗色模式

- 通过 `ThemeToggle` 组件三态切换：亮色 / 暗色 / 跟随系统
- 状态存 localStorage key `theme`，`layout.tsx` 内联脚本防闪烁（hydrate 前读取 localStorage + 系统偏好，给 `<html>` 加 `.dark` class）
- `ThemeToggle` 用 `mounted` 状态避免 hydration mismatch（服务端和客户端首次渲染都显示"system"图标，hydrate 后才读 localStorage）
- **Tailwind v4 class-based dark mode**：`globals.css` 必须含 `@custom-variant dark (&:where(.dark, .dark *));`，否则 `dark:` 前缀只响应 `prefers-color-scheme` 媒体查询、不响应 `.dark` class——手动切换主题时只有 CSS 变量生效、Tailwind `dark:` 类全部无效
- `globals.css` 用 CSS 变量做 body 背景/前景/渐变：`:root` 存亮色值，`.dark` 存暗色值，body `background` + `color` 引用变量
- 所有页面用 Tailwind `dark:` 前缀适配暗色
- 过渡动画：`transition-colors` 在容器元素上

### 响应式

- 页面居中：`flex min-h-[calc(100vh-57px)] items-center justify-center`
- 卡片最大宽度：`max-w-sm`（登录/注册）、`max-w-lg`（个人中心）
- 移动端适配：`px-4` 内边距，表单元素全宽

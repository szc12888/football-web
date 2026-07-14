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
2. **本地门禁**：`npm run check`（lint + test + build）串行通过；本地与 CI 跑同一命令。
3. **只提交相关改动**：`git add` 仅暂存本次意图涉及的文件，不混入未提交的工作区改动或模板既有问题；格式化产出的无关变更单独成提交或暂不提交。
4. **提交信息**：Conventional Commits `type(scope): subject`，动词开头、小写开头、末尾无句号；一条提交只表达一个意图。
5. **外部行为未变时声明**：纯文档、格式化或行为保持型重构，在提交信息或交付说明中注明"外部行为不变"。

> 教学提示：CI（`.github/workflows/ci.yml`）会在 push 到 `main` 或 PR 时重跑 `npm run check` 与 `npm run format:check`。本地不跑等于把失败推到 CI，浪费反馈周期。

## 本地运行适配（不入版本库）

下列改动仅用于在 Windows 本机让 `npm run dev` 能跑起来，是**本地适配补丁，不进入任何提交、不推送**：

- `frontend/package.json`：把 `dev` 脚本从 `next dev --port ${FRONTEND_PORT:-3000}` 改为 `node dev.js`（Windows 不支持该端口展开语法）。
- `frontend/dev.js`（未跟踪）：本地启动包装脚本。
- `package.json` / `package-lock.json`：新增 `cross-env` 开发依赖以支撑跨平台环境变量。

这些文件保持未提交状态；若误被暂存，用 `git restore --staged <file>` 取消暂存后再提交。课程作业的真实启动方式以仓库内置脚本为准；如需迁移到跨平台启动，另起 Spec 处理，不要把这些本地补丁提交。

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

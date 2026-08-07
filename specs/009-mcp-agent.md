# 009：Agent 接入（MCP Tool 执行层）

> 状态：设计已批准，待实现
> 关联事项：Project_A 必做项（方案 B：MCP Tool 执行层）；前置 002-008 全部完成 + `contracts/openapi.yaml` 完整。

## 目标

将后端核心接口封装为标准化 MCP 工具（17 个），MCP 客户端（opencode / WorkBuddy）可发现并调用，真实触发后端 HTTP 请求；自然语言请求走通「请求→后端处理→返回结果」全链路，错误场景不泄露内部信息。

## 用户故事

作为 AI 客户端用户，我希望通过自然语言查询赛事/球队/积分榜/预测等数据，以便无需打开网页即可获取平台信息并执行个人操作（预测/评论/收藏）。

## 范围

- `scripts/football-mcp.mjs`：MCP server（@modelcontextprotocol/sdk，stdio 传输）
- 17 个工具（10 公开 + 7 登录），工具名/描述/输入 Schema 与 `contracts/openapi.yaml` 语义一致
- 登录态管理：懒登录 + 401 重试（上限 1 次）+ 重登前清 cookie
- 错误转换：后端错误信封 → 中文可读信息（含错误码 + requestId，缺失用 "unknown"），不泄露堆栈
- 冒烟测试 `scripts/football-mcp.test.mjs`：17 工具齐全 + 每工具真实调用 + 错误分支 + 重试上限
- `docs/agent/009-mcp.md`：工具清单/参数映射/调用步骤/结果解释/安全边界
- `opencode.json`：`mcp.football` 配置（local + node 启动）

## 非目标

- 不做 admin 专属工具（录入赛果/用户管理）
- 不改动后端任何代码；`contracts/openapi.yaml` 无变更（MCP 复用现有 HTTP 契约）
- 不做 Skill 文档为主体的方案 A（009-mcp.md 兼含文档指引，双保险但不作为主交付）
- 不做 MCP 传输层之外的认证（测试账号演示）

## 业务规则

- BR-01：工具数量**恰好 17 个**，名称集合精确匹配设计清单（1-10 公开 + 11-17 登录）。
- BR-02：工具参数全部在 inputSchema 声明 required/type/description/enum/example；缺必填参数 → 工具层拒绝（isError），不发请求。
- BR-03：公开类工具不要求登录；登录类工具懒登录（首次调用自动登录，cookie 内存单值）。
- BR-04：**401 重试上限**——调用收到 401 → 清 cookie → 重登 → 重试原请求**至多 1 次**；仍失败 → `MCP_AUTH_FAILED`（提示检查 MCP_USERNAME/MCP_PASSWORD 配置）。禁止无限重试。
- BR-05：错误转换——后端 `{ error: { code, message, requestId } }` → `isError: true` + `调用失败：{message}（错误码 {code}，requestId {requestId ?? "unknown"}）`；网络错误 → `MCP_BACKEND_UNREACHABLE`（"后端服务不可达，请确认服务已启动"）；禁止透出堆栈。
- BR-06：MCP server 通信走 stdio（JSON-RPC），日志走 stderr，禁止 console.log 污染协议流。
- BR-07：**零凭据字面量**——凭据仅经环境变量注入（`MCP_USERNAME`/`MCP_PASSWORD`，无代码默认值）；未配置时公开类工具照常可用、登录类工具返回 `MCP_CREDENTIALS_NOT_CONFIGURED`（提示参照 .env.example 配置）；`opencode.json` 用 `${VAR}` 引用系统环境变量；示例值仅出现在 `.env.example`（注释说明）。
- BR-08：MCP 仅复用现有 HTTP 契约，不新增/修改任何后端端点。

## Contract 影响

- 结论：无（HTTP 契约不变）。
- 理由：MCP server 是现有 `/api/*` 的转发层，工具 Schema 从 `contracts/openapi.yaml` 语义映射；openapi.yaml 无需变更。
- OpenAPI operation：无。
- 迁移 / 废弃安排：不适用。

## 验收标准

- **AC-01**：启动 MCP server 后，`tools/list` 返回**恰好 17 个工具**，名称集合精确匹配设计清单（football_list_tournaments … football_get_me）。
- **AC-02**：公开类工具（如 football_list_tournaments、football_get_match、football_get_standings）调用返回 200 数据；不存在的 id（如 matchId=999）→ isError + 错误码透传（MATCH_NOT_FOUND）。
- **AC-03**：登录类工具（football_submit_prediction、football_post_comment、football_add_favorite、football_get_me）在无预置 session 下调用成功（懒登录自动生效）。
- **AC-04**：登录类工具 401 路径——server 以错误密码启动时调用登录类工具 → `MCP_AUTH_FAILED` 且**至多重试 1 次**（不无限循环，进程不卡死）。
- **AC-05**：缺必填参数（如 football_get_match 无 id）→ 工具层拒绝（isError），不发出 HTTP 请求。
- **AC-06**：后端返回的错误信封含 requestId 时，错误文本包含 requestId；无 requestId 时用 "unknown" 占位，文本结构完整。
- **AC-07**：后端未启动时调用任何工具 → `MCP_BACKEND_UNREACHABLE`（中文提示），不抛堆栈。
- **AC-08**：`opencode.json` 配置 `mcp.football` 后，opencode 工具列表可见 football_* 工具，自然语言请求（如"查 2026 世界杯积分榜"）可触发真实后端调用并返回结果（录屏存证）。**多客户端配置（补充）**：凭据一律经环境变量注入（MCP_BACKEND_URL/MCP_USERNAME/MCP_PASSWORD，配置禁止写死）；**插值语法因客户端而异**——opencode 用 `{env:VAR}`、Claude Code 与 Codex 用 `${VAR}`（展开系统环境变量）；`docs/agent/009-mcp.md` 与帮助页 `/help/mcp` 按客户端分别给出示例。
- **AC-09**：`docs/agent/009-mcp.md` 含完整 17 工具清单、参数映射表、调用步骤、结果解释规则、安全边界说明。
- **AC-10（零凭据字面量）**：server 未配置 MCP_USERNAME/MCP_PASSWORD 启动时，公开类工具调用正常；登录类工具调用 → `MCP_CREDENTIALS_NOT_CONFIGURED`（明确中文提示）；`football-mcp.mjs` 源码与 `opencode.json` 中搜索不到任何密码字面量（演示账号值仅存在于 `.env.example` 注释）。
- **AC-11**：`.env.example` 含 MCP 配置项说明（MCP_BACKEND_URL/MCP_USERNAME/MCP_PASSWORD + 示例值与注释）。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                                                                               | 结果 / 证据 |
| --------- | ------------------- | ---------------------------------------------------------------------------------------------- | ----------- |
| AC-01..07 | 冒烟测试            | `node --test scripts/football-mcp.test.mjs`（spawn server + JSON-RPC，spawn 契约测试同款后端） | 通过        |
| AC-08     | 人工验收 + 录屏     | opencode 对话自然语言调用 → 工具列表可见 → 走通全链路                                          | 待录屏      |
| AC-09     | 文档审查            | 阅读 docs/agent/009-mcp.md 对照清单                                                            | 通过        |
| AC-10/11  | 静态检查 + 冒烟测试 | 源码/配置 grep 密码字面量（无命中）+ 未配置凭据场景测试 + .env.example 审查                    | 通过        |
| 全量      | npm run check       | lint + format + test + build                                                                   | 待执行      |

## 验收记录

- 实现计划：`docs/superpowers/plans/2026-08-06-009-mcp-agent.md`（4 任务全部完成）。提交区间（dev 分支）：Task 1-3 `be28e70..99e36f9`（SDK 依赖 + server 骨架 + 公开 10 工具 + 登录 7 工具 + 契约漂移修复），Task 4 `cfcd239..85b9d68`（客户端示例配置 + 使用文档）。
- 冒烟测试：`node --test scripts/football-mcp.test.mjs` → 6/6 通过（AC-01 tools/list 17 工具；AC-02 公开类真实后端 + 404/缺参数；AC-03 登录类懒登录全链路；AC-04 错误密码有上限；AC-07 后端不可达；AC-10 未配置凭据分支）。
- 零凭据字面量：`scripts/football-mcp.mjs` 与 `opencode.json` grep `alice12345|admin12345|wrongpass|12345` 无命中；示例值仅存 `.env.example` 注释与测试文件（测试数据）。
- 契约一致性：MCP 工具 schema 与后端 OpenAPI 对齐（review 抓出并修复 2 处漂移：bracket tournamentId、standings stage 改必填）。
- `npm run check`：待执行。
- 人工验收：待执行（opencode/WorkBuddy 自然语言调用录屏 + 错误场景录屏）。
- 已知限制：MCP session 为进程内存态（重启后懒登录重建）；登录类工具使用配置账号（环境变量注入）；不做 admin 专属工具。

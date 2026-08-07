# 009 Agent 接入（MCP Tool 执行层）（设计稿）

> 日期：2026-08-06　项目：Project_A 足球赛事平台
> 状态：已确认　前置：002-008 全部完成（后端 :7001 完整可用）、contracts/openapi.yaml 为唯一真相源

## 1. 目标

将后端核心接口封装为标准化 MCP 工具（方案 B），任何 MCP 客户端（opencode / WorkBuddy）可发现并调用，真实触发后端 HTTP 请求；自然语言请求可完整走通「请求→后端处理→返回结果」链路，错误场景不泄露内部信息。

## 2. 需求澄清（已与用户确认）

1. 工具范围：**公开浏览类 + 登录类**（MCP server 内自动用测试账号登录维护 session）
2. 实现方式：**@modelcontextprotocol/sdk**（根 devDependencies，stdio 传输）
3. 登录账号：环境变量注入（`MCP_USERNAME`/`MCP_PASSWORD`），默认演示账号 alice/alice12345，不硬编码
4. 安全红线：登录重试有上限、错误信息不泄露堆栈、requestId 空值占位

## 3. MCP Server（scripts/football-mcp.mjs，独立进程）

- stdio 传输（`StdioServerTransport`）；**禁止 console.log 污染协议**（日志走 stderr）
- 配置（环境变量注入，**代码/配置文件零凭据字面量**）：
  - `MCP_BACKEND_URL`：后端地址（默认 `http://127.0.0.1:7001`，非敏感可设默认）
  - `MCP_USERNAME` / `MCP_PASSWORD`：**无默认值**；未配置时公开类工具照常可用，登录类工具返回明确错误 `MCP_CREDENTIALS_NOT_CONFIGURED`（"未配置 MCP_USERNAME/MCP_PASSWORD，无法执行登录操作，请参照 .env.example 配置"）
  - 示例值仅出现在 `.env.example`（注释说明），不进入代码
- 登录态管理（会话生命周期）：
  - 懒登录：首次调用登录类工具时自动登录，cookie 存内存单值（`this.cookie`）
  - **401 重试（有上限）**：调用收到 401 → **显式清除旧 cookie** → 重新登录 → 重试原请求一次；仍失败（或登录本身失败）→ 抛 `MCP_AUTH_FAILED`（中文提示"登录失败，请检查 MCP_USERNAME/MCP_PASSWORD 配置"），**最多重试 1 次，禁止无限循环**
  - 进程重启 cookie 丢失 → 懒登录自动重建（可接受；凭据已配置则无需人工介入）
- 错误转换（安全边界）：
  - 后端错误信封 `{ error: { code, message, requestId } }` → MCP 返回 `isError: true` + 文本 `调用失败：{message}（错误码 {code}，requestId {requestId ?? "unknown"}）`
  - requestId 缺失时用 `"unknown"` 占位，信息始终完整
  - **不泄露堆栈/内部细节**；网络错误（后端未启动）→ `MCP_BACKEND_UNREACHABLE`（"后端服务不可达，请确认服务已启动"）

## 4. 工具清单（17 个，完整清单）

### 公开浏览类（10 个，免登录）

| #   | 工具名                    | 接口                           | 关键参数                                                                                                                                 |
| --- | ------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | football_list_tournaments | GET /api/tournaments           | 无                                                                                                                                       |
| 2   | football_get_tournament   | GET /api/tournaments/{id}      | id: int required                                                                                                                         |
| 3   | football_list_teams       | GET /api/teams                 | page/pageSize optional                                                                                                                   |
| 4   | football_get_team         | GET /api/teams/{id}            | id: int required                                                                                                                         |
| 5   | football_list_matches     | GET /api/matches               | tournamentId/teamId: int optional; status: enum[scheduled/in_progress/finished] optional; stage: string optional; page/pageSize optional |
| 6   | football_get_match        | GET /api/matches/{id}          | id: int required                                                                                                                         |
| 7   | football_get_standings    | GET /api/standings             | tournamentId: int required; stage: string optional                                                                                       |
| 8   | football_get_bracket      | GET /api/bracket               | tournamentId: int optional                                                                                                               |
| 9   | football_list_players     | GET /api/players               | teamId: int required                                                                                                                     |
| 10  | football_list_comments    | GET /api/matches/{id}/comments | id: int required; page/pageSize optional                                                                                                 |

### 登录类（7 个，需 session）

| #   | 工具名                       | 接口                                 | 关键参数                                                      |
| --- | ---------------------------- | ------------------------------------ | ------------------------------------------------------------- |
| 11  | football_submit_prediction   | PUT /api/me/predictions/{matchId}    | matchId: int required; homeScore/awayScore: int 0-99 required |
| 12  | football_get_prediction      | GET /api/me/predictions/{matchId}    | matchId: int required                                         |
| 13  | football_list_my_predictions | GET /api/me/predictions              | page/pageSize optional                                        |
| 14  | football_post_comment        | POST /api/matches/{id}/comments      | id: int required; content: string 1-500 required              |
| 15  | football_add_favorite        | PUT /api/me/favorites/{type}/{id}    | type: enum[match/team] required; id: int required             |
| 16  | football_remove_favorite     | DELETE /api/me/favorites/{type}/{id} | type: enum[match/team] required; id: int required             |
| 17  | football_get_me              | GET /api/auth/me                     | 无                                                            |

每个工具：中文描述（含参数语义与示例）+ inputSchema（type/required/description/enum/example 完整声明）。

## 5. 客户端接入

- `opencode.json`：`mcp.football = { type: "local", command: ["node", "scripts/football-mcp.mjs"], environment: { MCP_BACKEND_URL: "http://127.0.0.1:7001", MCP_USERNAME: "{env:MCP_USERNAME}", MCP_PASSWORD: "{env:MCP_PASSWORD}" }, enabled: true }`——用户名/密码经 `{env:VAR}`（opencode） 从系统环境变量展开，**配置文件不含凭据字面量**；未设置时登录类工具报 `MCP_CREDENTIALS_NOT_CONFIGURED`
- `.env.example`：新增 MCP 配置项说明（MCP_BACKEND_URL/MCP_USERNAME/MCP_PASSWORD + 示例值与注释），真实凭据由部署者自行设置
- WorkBuddy：按课程验收文档连接同一 server（stdio），工具列表可见

## 6. 测试与验收

### 冒烟测试 `scripts/football-mcp.test.mjs`（node:test）

- spawn MCP server（env 指向测试后端：契约测试同款临时 DB + 随机端口）
- JSON-RPC 握手：initialize → tools/list（**断言恰好 17 个工具且名称集合精确匹配**）
- 每个工具真实调用一次：
  - 公开类：直接调用断言成功（200 + 数据）
  - 登录类：懒登录自动生效（无需手动登录），断言成功
  - 错误分支：不存在 id → 错误码透传（如 MATCH_NOT_FOUND 404）；401 重试路径（用错误密码启动 server → 断言 MCP_AUTH_FAILED 且**不无限重试**）
  - 参数校验：缺必填参数 → 工具层拒绝（isError）

### 验收（录屏）

- opencode 内自然语言调用（"查一下 2026 世界杯积分榜" → 工具调用 → 结果）
- WorkBuddy 工具列表可见 + 自然语言调用走通全链路
- 错误场景：不泄露内部信息（录屏含一次故意错误输入）

## 7. 文档

- `docs/agent/009-mcp.md`：工具清单（17 个）、参数映射表、调用步骤、结果解释规则、安全边界（登录重试上限、requestId 占位、错误码语义）——兼满足方案 A 的文档精神（双保险）

## 8. 边界（明确不做）

- 不做 admin 专属工具（录入赛果/用户管理——写权限仅 admin，超出演示范围）
- 不改动后端任何代码（MCP 纯转发，复用现有 HTTP 契约；`contracts/openapi.yaml` 无变更）
- 不做凭据持久化/加密存储（凭据仅环境变量注入 + 进程内存 cookie；不落盘故无加密存储场景；`.env.example` 仅示例值）

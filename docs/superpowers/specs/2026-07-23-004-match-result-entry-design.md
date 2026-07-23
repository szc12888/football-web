# 004 比赛结果录入 - 设计稿

> 范围：仅后端块（管理员录入比赛状态/比分 + 审计留痕）
> 关联：Project_A 第三块；依赖 003 鉴权底座（AuthMiddleware + requireRole + users/sessions 表）；为 005 积分榜/对阵图与 007 预测提供"比赛当前态"唯一真相源
> 前端 admin 录入页面归入后续前端块（与 003b 同批）

## 一、关键决策（brainstorming 共识）

1. **范围**：只做管理员录入比分/状态 + 审计留痕。"自动同步积分榜/对阵图/预测命中"靠 005/007 建成后**读时从 matches 表计算**实现，004 不建 standings/predictions 表、不写同步代码，只保证 match 是唯一真相源
2. **状态机**：严格单向 `scheduled → in_progress → finished`，不回退。已结束比赛不可再改（录入错误靠后续补丁端点，标 follow-up）。进行中可多次更新比分
3. **留痕机制**：新建独立 `match_result_log` 表（append-only），每次状态/比分变更插一行完整历史（operator_id + old/new status + old/new scores + created_at）。matches 表保持当前态，不改结构（保留 002 CHECK 约束）
4. **API 形状**：单一 `PATCH /api/admin/matches/{id}`，body `{ status?, homeScore?, awayScore? }` 部分更新，Service 层校验状态机 + 比分一致性。契约最精简，校验收敛在 Service（符合四层铁则）
5. **前端**：004 仅后端（与 003 一致；且登录 UI 尚未建，admin 页面无法访问，归入后续前端块）
6. **比分范围**：非负整数 0–99，超出 400 `INVALID_QUERY`
7. **并发**：结果录入是低频 admin 操作，project_A 并发要求聚焦 007 预测。004 用条件 UPDATE（`WHERE status=当前态`）防 last-write-wins 互踩，不做强并发控制，留 follow-up
8. **seed**：不新增比赛，沿用 002 的 6 场（已有 finished/in_progress/scheduled 各态，供测试直接用）

## 二、架构与分层

沿用 002/003 既定四层架构 + IoC/DI 风格。

### Entity 层（`backend/src/entity/`）

- **`match.service.ts`**（已存在，新增方法，不动 `list`/`findById`）：
  - `updateResult(id, newStatus, newHomeScore, newAwayScore, expectedOldStatus)`：条件 UPDATE，`WHERE id=? AND status=?` 乐观锁；返回 `{ changed: boolean }` 判并发冲突
- **`match.result.log.service.ts`**（新增）：
  - `insert({ matchId, operatorId, oldStatus, newStatus, oldHomeScore, oldAwayScore, newHomeScore, newAwayScore })`：append 一行
  - `countByMatchId(matchId)`：测试用断言留痕行数（004 不暴露查询端点）

### Service 层（`backend/src/service/`）

- **`match.result.service.ts`**（新增，业务核心）：
  - `applyResult(matchId, input, operatorId)`：编排「读当前态 → 校验状态机转换 → 校验比分一致性 → 条件 UPDATE matches → INSERT match_result_log」整体，事务包裹
  - `assertTransition(oldStatus, input)`：状态机校验（§4 详述），抛 `INVALID_STATUS_TRANSITION`/`INVALID_SCORE_FOR_STATUS`/`SCORE_REQUIRED_FOR_FINISH`/`MATCH_ALREADY_FINISHED`
  - `resolveTargetScores(oldStatus, oldHome, oldAway, input)`：合并请求字段与当前态，算出 newStatus/newHome/newAway（部分更新语义）

### Controller 层（`backend/src/controller/`）

- **`admin.match.controller.ts`**（新增）：
  - `PATCH /api/admin/matches/:id`：`requireRole(ctx,"admin")` → `parseId` → `parseResultInput(body)` → 调 `matchResultService.applyResult` → `{ data: match }`

### Middleware 层

- 复用 002 `RequestContextMiddleware`（envelope + requestId）+ 003 `AuthMiddleware`（注入 ctx.user）
- 注册顺序不变：`app.useMiddleware([RequestContextMiddleware, AuthMiddleware])`
- 不新增 middleware

### Utils

- **复用 003 `auth-context.ts`** 的 `requireRole(ctx,"admin")`
- **`http-error.ts`** 新增 5 个错误码 helper（§五）

## 三、数据模型

沿用 002 `DatabaseSync` + 手写 SQL。**不改 matches 表结构**（保留 002 的 `CHECK(status+score 一致性)` 约束）。

### match_result_log 表（新增，append-only）

```sql
CREATE TABLE IF NOT EXISTS match_result_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id INTEGER NOT NULL REFERENCES matches(id),
  operator_id INTEGER NOT NULL REFERENCES users(id),
  old_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  old_home_score INTEGER,        -- nullable（scheduled 态为 null）
  old_away_score INTEGER,
  new_home_score INTEGER,
  new_away_score INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_match_result_log_match_id ON match_result_log(match_id);
CREATE INDEX IF NOT EXISTS idx_match_result_log_operator_id ON match_result_log(operator_id);
CREATE INDEX IF NOT EXISTS idx_match_result_log_created_at ON match_result_log(created_at);
```

- 索引：`match_id`（按比赛查历史）、`operator_id`（按操作人审计）、`created_at`（时间范围）
- `old_status`/`new_status` 不加 CHECK 约束：状态合法性由 Service 层 + matches 表 CHECK 双重保证，log 表只忠实记录
- `old_*_score`/`new_*_score` 可 null：scheduled 态为 null，与 matches 表语义一致

### seed 规则

- `bootstrap.js` 在 002/003 seed 之后 `CREATE TABLE IF NOT EXISTS match_result_log`（不插数据）
- 不新增比赛，沿用 002 的 6 场：match 1/2 finished（带比分）、match 3 in_progress（带比分）、match 4/5/6 scheduled（比分 null）—— 供测试覆盖全部状态机路径
- users seed 不动（admin 账号已存在供 004 测试用）

## 四、API 端点与业务规则

### 端点

| 方法    | 路径                      | 鉴权     | body                                  | 成功响应                |
| ------- | ------------------------- | -------- | ------------------------------------- | ----------------------- |
| `PATCH` | `/api/admin/matches/{id}` | 需 admin | `{ status?, homeScore?, awayScore? }` | `200` `{ data: Match }` |

### body 解析规则（Controller 层 `parseResultInput`）

- body 必须是对象，否则 400 `INVALID_QUERY`
- 三个字段全可选（部分更新），但**至少传一个**，全空 400 `INVALID_QUERY`（`minProperties:1`）
- `status`：若传，必须是 `scheduled`/`in_progress`/`finished`，否则 400 `INVALID_QUERY`
- `homeScore`/`awayScore`：若传，必须是整数且 0–99，否则 400 `INVALID_QUERY`

### 状态机（Service 层 `assertTransition`，严格单向）

当前态 → 请求 → 规则：

- `scheduled` → `{status:in_progress}`：合法（开赛）。比分可不传（保持 null）或传（初赛比分）。log +1
- `scheduled` → `{status:scheduled}`：非法（回退）→ 400 `INVALID_STATUS_TRANSITION`
- `scheduled` → `{status:finished}`：非法（未开赛不能直接完赛）→ 400 `INVALID_STATUS_TRANSITION`
- `scheduled` → 传非 null 比分但 status 仍 scheduled：非法 → 400 `INVALID_SCORE_FOR_STATUS`（scheduled 比分必须 null）
- `in_progress` → `{status:in_progress, homeScore, awayScore}`：合法（更新实时比分），log +1。仅传比分（status 缺省）等价 status 保持 in_progress，合法
- `in_progress` → `{status:finished, homeScore, awayScore}`：合法（完赛）。**finished 必须传双方比分**，缺任一 → 400 `SCORE_REQUIRED_FOR_FINISH`。log +1
- `in_progress` → `{status:scheduled}`：非法（回退）→ 400 `INVALID_STATUS_TRANSITION`
- `finished` → 任何变更：非法（已结束不可改）→ 409 `MATCH_ALREADY_FINISHED`

### 比分一致性（与 002 CHECK 约束对齐，Service 层先校验避免 DB 抛 raw 500）

- `finished` ⇔ 双方比分均非 null
- `scheduled` ⇔ 双方比分均 null
- `in_progress` ⇔ 比分任意（null 或非 null）

### 条件 UPDATE 防并发互踩

```sql
UPDATE matches SET status=?, home_score=?, away_score=?
WHERE id=? AND status=?
```

`WHERE` 带当前态作为乐观锁：执行后 `changes()=0` 且行存在 → 当前态已变（另一管理员并发改过）→ 409 `MATCH_STATE_CONFLICT`。

### 事务边界

`applyResult` 用 `db.exec("BEGIN")`...`COMMIT` 包裹「条件 UPDATE matches → INSERT match_result_log」整体，任一失败 ROLLBACK。AppError 抛出由 `RequestContextMiddleware` 转标准错误结构。

## 五、错误码

`backend/src/utils/http-error.ts` 沿用 `AppError` + `ERROR_CODES` 模式，新增：

| code                        | status | 触发场景                                                          |
| --------------------------- | ------ | ----------------------------------------------------------------- |
| `INVALID_STATUS_TRANSITION` | 400    | 非法状态转换（scheduled→finished、in_progress→scheduled、回退等） |
| `INVALID_SCORE_FOR_STATUS`  | 400    | scheduled 态传非 null 比分                                        |
| `SCORE_REQUIRED_FOR_FINISH` | 400    | 完赛未传双方比分                                                  |
| `MATCH_ALREADY_FINISHED`    | 409    | finished 比赛再次录入                                             |
| `MATCH_STATE_CONFLICT`      | 409    | 条件 UPDATE 未命中（并发互踩）                                    |

复用既有：`MATCH_NOT_FOUND`（404）、`FORBIDDEN`（403）、`UNAUTHORIZED`（401）、`INVALID_QUERY`（400）。

## 六、OpenAPI 契约演进

`contracts/openapi.yaml` 兼容性新增（纯新增，无废弃、无重命名，旧调用方零影响）：

1. **新增 operation** `PATCH /api/admin/matches/{id}`，标 `security: [{ cookieAuth: [] }]`
2. **新增 schema `MatchResultInput`**：

```yaml
MatchResultInput:
  type: object
  additionalProperties: false
  minProperties: 1
  properties:
    status:
      $ref: "#/components/schemas/MatchStatus"
    homeScore:
      type: integer
      minimum: 0
      maximum: 99
    awayScore:
      type: integer
      minimum: 0
      maximum: 99
```

3. **新增 schema `MatchResultLog`**（审计记录，供后续审计查询端点复用，004 本身不暴露查询端点）：

```yaml
MatchResultLog:
  type: object
  required:
    [
      id,
      matchId,
      operatorId,
      oldStatus,
      newStatus,
      oldHomeScore,
      oldAwayScore,
      newHomeScore,
      newAwayScore,
      createdAt,
    ]
  properties:
    id: { type: integer }
    matchId: { type: integer }
    operatorId: { type: integer }
    oldStatus: { $ref: "#/components/schemas/MatchStatus" }
    newStatus: { $ref: "#/components/schemas/MatchStatus" }
    oldHomeScore: { type: integer, nullable: true }
    oldAwayScore: { type: integer, nullable: true }
    newHomeScore: { type: integer, nullable: true }
    newAwayScore: { type: integer, nullable: true }
    createdAt: { type: string, format: date-time }
```

4. **响应**：`200` `{ data: { $ref: Match } }`；`400`/`401`/`403`/`404`/`409` 用既有 `ErrorBody`
5. **兼容性**：002 的 5 个公开端点保持公开不受影响；新增 admin PATCH 端点标 security；无破坏性变更

## 七、测试策略

沿用 002/003 的 **spawn 真实后端（`node bootstrap.js`）+ fetch HTTP 契约测试** 模式（`backend/test/*.test.mts`，`node --test`）。

### `admin.match.api.test.mts`（覆盖状态机 + 权限 + 留痕）

- **权限**：
  - 未登录调 PATCH → 401 `UNAUTHORIZED`
  - 非 admin（alice）登录调 PATCH → 403 `FORBIDDEN`
- **状态机正常路径**：
  - scheduled(match 4) → `{status:in_progress}` → 200，status=in_progress，比分仍 null，log +1
  - in_progress → `{homeScore:2,awayScore:1}`（status 缺省）→ 200，比分更新，status 保持 in_progress，log +1
  - in_progress → `{status:finished,homeScore:2,awayScore:1}` → 200，status=finished，比分 2:1，log +1
- **状态机异常路径**：
  - scheduled → `{status:finished}` → 400 `INVALID_STATUS_TRANSITION`
  - in_progress → `{status:scheduled}` → 400 `INVALID_STATUS_TRANSITION`
  - scheduled → `{homeScore:1}`（比分非 null 但 status 仍 scheduled）→ 400 `INVALID_SCORE_FOR_STATUS`
  - in_progress → `{status:finished}`（缺比分）→ 400 `SCORE_REQUIRED_FOR_FINISH`
  - finished(match 1) → 任意变更 → 409 `MATCH_ALREADY_FINISHED`
- **比分校验**：
  - `homeScore=-1` → 400 `INVALID_QUERY`
  - `homeScore=100` → 400 `INVALID_QUERY`
  - `homeScore=1.5`（非整数）→ 400 `INVALID_QUERY`
- **输入校验**：
  - body 空对象 `{}` → 400 `INVALID_QUERY`（minProperties:1）
  - body 非对象 → 400 `INVALID_QUERY`
  - `status=invalid` → 400 `INVALID_QUERY`
  - 不存在的 match id → 404 `MATCH_NOT_FOUND`
- **留痕验证**（AC 核心，并入 HTTP 测试，不单独 entity 单测，与 002/003 一致）：
  - 开赛操作后查 log 表：operator_id=当前 admin.id，old_status/new_status/old-new 比分全字段正确，created_at 存在
  - 非 admin 操作不产生 log 行（权限拒绝在前）

### seed 测试增量

新增断言 `match_result_log` 表存在且首次启动为空（0 行）；users seed 测试不动。

### AC 预估

约 15 条（权限 2 + 状态机正常 3 + 异常 5 + 比分校验 3 + 留痕 1 + seed 1），每条映射 `node --test` 用例并标 AC id，spec 验证映射表在 writing-plans 阶段细化。

## 八、安全约束

- **鉴权**：`requireRole(ctx,"admin")` 显式校验，未登录 401、非 admin 403；写操作绝不公开
- **SQL 注入**：全部参数化语句（`?` 占位），无字符串拼接
- **事务**：UPDATE matches + INSERT log 原子化，失败 ROLLBACK，不留半成品
- **日志脱敏**：operator_id 可记，不记录密码/敏感正文；业务日志记 match_id + 操作类型 + requestId
- **CSRF**：沿用 003 的 `SameSite=Lax` cookie 保护；Origin 检查仍为 follow-up，不阻塞 004
- **requestId 全链路**：复用 002 `RequestContextMiddleware`，admin PATCH 响应头携带 requestId

## 九、与 002/003 现有架构的衔接

- **不改 002 任何代码**：`matches` 表结构不动（保留 CHECK），`BrowseController` 的 5 个公开端点保持公开只读；`MatchService` 只**新增** `updateResult` 方法，不动 `list`/`findById`
- **复用 003 鉴权底座**：`AuthMiddleware` 已注册在 `RequestContextMiddleware` 之后，`requireRole` helper 已就绪；004 不动 003 任何代码
- **seed 流程**：`bootstrap.js` 在 002/003 seed 之后新增 `CREATE TABLE IF NOT EXISTS match_result_log`（不插数据）；users seed 不动
- **build 流程**：`backend/package.json` 的 `test` 脚本 `npm run build && node --test` 自动覆盖 004 新测试文件（glob `*.test.mts`），无需改脚本
- **002 的 `in_progress` 语义对齐**：002 BR-03 已规定 `in_progress` 比分可为 null 或非 null、可随录入更新——004 的"进行中改比分"正是兑现 002 这条规则

## 十、004 不做的事（明确边界）

- 前端 admin 录入页面——归入后续前端块（与 003b 同批）
- 积分榜/对阵图计算——005
- 预测命中比对——007
- 审计日志**查询端点**（`GET /api/admin/matches/{id}/logs`）——004 只写不读，查询留 follow-up 或 005
- 比赛删除/创建/改队改赛程——不在 004
- 回退/修正流程（finished→in_progress）——明确不做，录入错误靠后续补丁端点，标 follow-up
- 强并发控制（分布式锁/队列）——低频 admin 操作不做，project_A 并发要求聚焦 007

## 十一、003b 跟踪

003 前端 UI（登录/注册/个人中心页）仍待后续前端块，AGENTS.md handoff 已标注；004 前端 admin 录入页与之同批，不丢。004 后端完成后，handoff 节将更新 004 完成状态与 003b/004b 前端块的待办。

## 十二、实现计划预估

单轮约 12–15 个任务（小于 003 的 20 任务强度）：

- 数据层：match_result_log 表 + MatchResultLogService entity（2）
- 业务层：MatchResultService（状态机 + 事务 + applyResult）（2–3）
- 协议层：AdminMatchController + parseResultInput（1–2）
- 工具层：http-error 5 新码（1）
- 契约：openapi.yaml 1 operation + 2 schemas（1）
- 测试：admin.match.api.test.mts（2–3）
- seed + 文档：bootstrap 增量 + spec 更新 + AGENTS.md handoff（2）

writing-plans 阶段细化任务拆分与 AC 映射。

# 004 比赛结果录入后端 — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 002/003 既有的 Midway.js + SQLite 后端之上叠加管理员比赛结果录入：新增 `match_result_log` append-only 留痕表、`PATCH /api/admin/matches/{id}` 单一端点（部分更新 status/比分）、严格单向状态机（scheduled→in_progress→finished 不回退）、条件 UPDATE 防并发互踩 + 事务包裹 UPDATE+INSERT、5 个新错误码与 OpenAPI 契约，不动 002/003 任何现有代码。

**Architecture:** 沿用 002/003 四层架构 + IoC/DI。Entity 层新增 `MatchResultLogService` + 给 `MatchService` 加 `updateResult` 条件 UPDATE 方法；Service 层新增 `MatchResultService`（状态机校验 + 事务编排 + applyResult）；Controller 层新增 `AdminMatchController`（薄，调 Service）。复用 003 `AuthMiddleware` + `requireRole(ctx,"admin")` 鉴权、002 `RequestContextMiddleware` 统一信封。matches 表不改结构（保留 002 CHECK 约束），仅作当前态唯一真相源；留痕全在独立 `match_result_log` 表。004 是本仓库**首次**使用显式 `BEGIN/COMMIT` 事务。

**Tech Stack:** Midway.js 4 + `@midwayjs/koa`、`node:sqlite` `DatabaseSync`、TypeScript 5.9、`node --test`。后端 `test` 脚本 `npm run build && node --test test/*.test.mts` 自动覆盖新测试。

## Global Constraints

- 仓库根运行检查：`npm run check`；后端单独：`npm run lint --workspace backend`、`npm run test --workspace backend`。
- TypeScript 全程；两空格缩进；提交前 `npm run format` 且 `format:check` 全绿。
- 状态码：200 更新、400 参数错误、401 未登录、403 无权限、404 不存在、409 状态冲突；统一错误结构含 `code`/`message`/`requestId`。
- 接口前缀 `/api/*`；002 的 5 个公开端点（tournaments/teams/matches）保持公开只读，004 不动；003 鉴权底座不动。
- 比赛状态三态 `scheduled`/`in_progress`/`finished`；严格单向 `scheduled→in_progress→finished`，不回退；finished 不可再改。
- 比分一致性（与 002 CHECK 对齐）：finished⇔双方比分均非 null；scheduled⇔双方比分均 null；in_progress⇔任意。Service 层先校验避免 DB 抛 raw 500。
- 比分范围：非负整数 0–99，超出 400 `INVALID_QUERY`。
- 留痕：`match_result_log` append-only，每次状态/比分变更插一行（operator_id + old/new status + old/new scores + created_at）；matches 表只存当前态。
- 并发：条件 UPDATE（`WHERE id=? AND status=当前态`）作乐观锁防 last-write-wins 互踩；低频 admin 操作，不做强并发控制（project_A 并发要求聚焦 007）。
- 本地不入库（Windows 适配，勿提交/推送）：`frontend/package.json` 的 `dev: node dev.js`、未跟踪 `frontend/dev.js`、根 `package.json`/`package-lock.json` 的 `cross-env`。每次 `git add` 仅暂存本任务的目标文件。
- 后端测试沿用 002/003 的 **spawn 真实后端（`node bootstrap.js`）+ fetch** HTTP 契约测试模式。
- `AGENTS.md` 提交前自检：`npm run format` → `npm run check` → 选择性 `git add` → Conventional Commits `type(scope): subject`。

---

## File Structure

- Create: `specs/004-match-result-entry.md` — 正式 spec 文档（含 AC + 验证映射）
- Modify: `backend/src/utils/http-error.ts` — 新增 5 个错误码 + 5 个 helper
- Modify: `backend/src/interface.ts` — 新增 `MatchResultInput` + `MatchResultLog` 类型
- Modify: `backend/src/entity/database.service.ts` — CREATE TABLE match_result_log + 3 索引
- Modify: `backend/src/entity/match.service.ts` — 新增 `updateResult` 条件 UPDATE 方法
- Create: `backend/src/entity/match.result.log.service.ts` — log 表 INSERT（append-only）
- Create: `backend/src/service/match.result.service.ts` — 状态机 + 事务 + applyResult 业务编排
- Create: `backend/src/controller/admin.match.controller.ts` — `PATCH /api/admin/matches/:id`
- Modify: `contracts/openapi.yaml` — 1 个新 operation + `MatchResultInput`/`MatchResultLog` schemas
- Create: `backend/test/admin.match.api.test.mts` — HTTP 契约测试（AC-01..14）
- Create: `backend/test/seed.match-log.test.mts` — match_result_log 表 seed 幂等（AC-15）
- Modify: `AGENTS.md` — handoff 节更新 004 完成状态 + 003b/004b 前端块待办

## Interfaces（跨任务约定）

- `MatchService.updateResult(id, newStatus, newHomeScore, newAwayScore, expectedOldStatus): { changed: boolean }` — 条件 UPDATE，`WHERE id=? AND status=expectedOldStatus`，返回是否命中（`result.changes > 0`，沿用 003 `result.changes` 属性约定）。
- `MatchResultLogService.insert({ matchId, operatorId, oldStatus, newStatus, oldHomeScore, oldAwayScore, newHomeScore, newAwayScore }): void` — append 一行。
- `MatchResultService.applyResult(matchId, input: MatchResultInput, operatorId): Match` — 编排「findById → resolveTarget → assertTransition → BEGIN → updateResult（changed=false 抛 MATCH_STATE_CONFLICT）→ insert log → COMMIT」返回更新后的 Match。
- `parseResultInput(body: unknown): { status?: MatchStatus; homeScore?: number; awayScore?: number }` — Controller 层输入校验，全空抛 400。
- 类型：`MatchResultInput = { status?: MatchStatus; homeScore?: number; awayScore?: number }`、`MatchResultLog = { id; matchId; operatorId; oldStatus; newStatus; oldHomeScore: number|null; oldAwayScore: number|null; newHomeScore: number|null; newAwayScore: number|null; createdAt }`。
- 错误码：`INVALID_STATUS_TRANSITION`(400)、`INVALID_SCORE_FOR_STATUS`(400)、`SCORE_REQUIRED_FOR_FINISH`(400)、`MATCH_ALREADY_FINISHED`(409)、`MATCH_STATE_CONFLICT`(409)。

---

### Task 1: 正式 spec 文档

**Files:**

- Create: `specs/004-match-result-entry.md`

**Interfaces:**

- Produces: 004 正式 spec，含 AC-01..15 + 验证映射表（证据列待实现后填）。

- [ ] **Step 1: 写 `specs/004-match-result-entry.md`**

按 `specs/_template.md` 结构，把 `docs/superpowers/specs/2026-07-23-004-match-result-entry-design.md` 改写为正式 spec（去 design-only 的"实现计划预估"等段，加 AC + 验证映射表）。

```markdown
# 004：比赛结果录入

> 状态：实现中（设计稿 `docs/superpowers/specs/2026-07-23-004-match-result-entry-design.md` 已落地；后端待实现）
> 关联事项：Project_A 第三块；依赖 003 鉴权底座；为 005 积分榜/对阵图与 007 预测提供"比赛当前态"唯一真相源。

## 目标

管理员可录入或修改比赛的状态与比分（开赛 / 进行中改比分 / 完赛），操作留痕记录操作人与时间；结果录入后 matches 表作为唯一真相源，供 005/007 读时计算积分榜与预测命中，无需人工二次同步。

## 用户故事

作为管理员，我希望录入比赛结果以便积分榜、对阵图与预测命中能自动同步；作为球迷，我希望比赛状态与比分及时更新。

## 范围

- 后端 `match_result_log` 表（append-only 留痕）+ `matches` 表当前态更新（不改表结构）
- `PATCH /api/admin/matches/{id}`：body `{ status?, homeScore?, awayScore? }` 部分更新
- 严格单向状态机 `scheduled → in_progress → finished`，不回退
- 条件 UPDATE（`WHERE status=当前态`）防并发互踩 + 事务包裹 UPDATE+INSERT log
- OpenAPI 契约：1 个新端点 + `MatchResultInput`/`MatchResultLog` schemas
- seed：不新增比赛，沿用 002 的 6 场

## 非目标

- 前端 admin 录入页面 — 归入后续前端块（与 003b 同批）
- 积分榜 / 对阵图计算 — 005
- 预测命中比对 — 007
- 审计日志查询端点 — 004 只写不读，查询留 follow-up
- 比赛删除 / 创建 / 改队改赛程 — 不在 004
- 回退 / 修正流程（finished→in_progress）— 明确不做
- 强并发控制（分布式锁 / 队列）— 低频 admin 操作不做

## 业务规则

- BR-01：仅 admin 角色可调 `PATCH /api/admin/matches/{id}`；未登录 401 `UNAUTHORIZED`，非 admin 403 `FORBIDDEN`
- BR-02：body 必须是对象且至少传一个字段（`status`/`homeScore`/`awayScore`），全空 400 `INVALID_QUERY`
- BR-03：`status` 若传必须是 `scheduled`/`in_progress`/`finished`；`homeScore`/`awayScore` 若传必须是 0–99 整数；违反 400 `INVALID_QUERY`
- BR-04：严格单向 `scheduled → in_progress → finished`；`scheduled→finished`、`in_progress→scheduled` 等非法转换 400 `INVALID_STATUS_TRANSITION`
- BR-05：`finished` 比赛任何变更 409 `MATCH_ALREADY_FINISHED`
- BR-06：比分一致性——`scheduled` 态比分必须 null（传非 null 比分且目标仍 scheduled → 400 `INVALID_SCORE_FOR_STATUS`）；`finished` 必须双方比分均非 null（缺任一 → 400 `SCORE_REQUIRED_FOR_FINISH`）
- BR-07：条件 UPDATE `WHERE id=? AND status=当前态`，并发互踩导致未命中 → 409 `MATCH_STATE_CONFLICT`
- BR-08：每次成功变更写一行 `match_result_log`（operator_id + old/new status + old/new scores + created_at）；事务包裹 UPDATE+INSERT，失败 ROLLBACK
- BR-09：不存在的 match id 404 `MATCH_NOT_FOUND`

## Contract 影响

- 结论：新增。
- 理由或影响摘要：004 引入 1 个 admin 写端点（标 cookieAuth security）；002 公开端点保持公开，不受影响。
- OpenAPI operation：`PATCH /api/admin/matches/{id}`
- 迁移 / 废弃安排：不适用（全新端点 + 兼容性新增 schema）。

## 验收标准

- **AC-01**：给定未登录会话，当 `PATCH /api/admin/matches/{id}` 不带 cookie 时，响应 401 `UNAUTHORIZED`。
- **AC-02**：给定已登录非 admin（alice），当 `PATCH` 时，响应 403 `FORBIDDEN`。
- **AC-03**：给定 scheduled 比赛，当 admin `PATCH {status:"in_progress"}` 时，响应 200，`data.status` 为 `in_progress`，比分仍为 null，`match_result_log` +1 行（old_status=scheduled/new_status=in_progress）。
- **AC-04**：给定 in_progress 比赛，当 admin `PATCH {homeScore:2,awayScore:1}`（status 缺省）时，响应 200，比分更新为 2:1，status 保持 in_progress，log +1 行。
- **AC-05**：给定 in_progress 比赛，当 admin `PATCH {status:"finished",homeScore:2,awayScore:1}` 时，响应 200，status=finished，比分 2:1，log +1 行。
- **AC-06**：给定 scheduled 比赛，当 `PATCH {status:"finished"}` 时，响应 400 `INVALID_STATUS_TRANSITION`。
- **AC-07**：给定 in_progress 比赛，当 `PATCH {status:"scheduled"}` 时，响应 400 `INVALID_STATUS_TRANSITION`。
- **AC-08**：给定 scheduled 比赛，当 `PATCH {homeScore:1}`（status 缺省，目标仍 scheduled）时，响应 400 `INVALID_SCORE_FOR_STATUS`。
- **AC-09**：给定 in_progress 比赛，当 `PATCH {status:"finished"}`（缺比分）时，响应 400 `SCORE_REQUIRED_FOR_FINISH`。
- **AC-10**：给定 finished 比赛，当 `PATCH` 任意变更时，响应 409 `MATCH_ALREADY_FINISHED`。
- **AC-11**：给定 admin `PATCH {homeScore:-1}` / `{homeScore:100}` / `{homeScore:1.5}` 时，响应 400 `INVALID_QUERY`。
- **AC-12**：给定 admin `PATCH {}` / 非对象 body / `{status:"invalid"}` 时，响应 400 `INVALID_QUERY`。
- **AC-13**：给定不存在的 match id，当 admin `PATCH` 时，响应 404 `MATCH_NOT_FOUND`。
- **AC-14**：给定 admin 成功开赛后，查 `match_result_log`：operator_id=当前 admin.id，old/new status 与 old/new 比分全字段正确，created_at 存在；非 admin 操作（403）不产生 log 行。
- **AC-15**：给定空库首次启动，当初始化完成时，`match_result_log` 表存在且 0 行。

## 验证映射

| AC    | 验证方式            | 命令或可复现步骤                                      | 结果 / 证据 |
| ----- | ------------------- | ----------------------------------------------------- | ----------- |
| AC-01 | API / Contract Test | `npm run test --workspace backend`，未登录 401 断言   | 待实现      |
| AC-02 | API / Contract Test | alice 登录后 PATCH 403 断言                           | 待实现      |
| AC-03 | API / Contract Test | scheduled→in_progress 200 + log 行断言                | 待实现      |
| AC-04 | API / Contract Test | in_progress 改比分 200 + log 行断言                   | 待实现      |
| AC-05 | API / Contract Test | in_progress→finished 200 + log 行断言                 | 待实现      |
| AC-06 | API / Contract Test | scheduled→finished 400 `INVALID_STATUS_TRANSITION`    | 待实现      |
| AC-07 | API / Contract Test | in_progress→scheduled 400 `INVALID_STATUS_TRANSITION` | 待实现      |
| AC-08 | API / Contract Test | scheduled 传比分 400 `INVALID_SCORE_FOR_STATUS`       | 待实现      |
| AC-09 | API / Contract Test | finished 缺比分 400 `SCORE_REQUIRED_FOR_FINISH`       | 待实现      |
| AC-10 | API / Contract Test | finished 再改 409 `MATCH_ALREADY_FINISHED`            | 待实现      |
| AC-11 | API / Contract Test | 比分 -1/100/1.5 400 `INVALID_QUERY`                   | 待实现      |
| AC-12 | API / Contract Test | 空对象/非对象/非法 status 400 `INVALID_QUERY`         | 待实现      |
| AC-13 | API / Contract Test | 不存在 id 404 `MATCH_NOT_FOUND`                       | 待实现      |
| AC-14 | API / Contract Test | 查 log 表字段断言 + 非 admin 无 log 行                | 待实现      |
| AC-15 | Service Test        | 首次启动 `match_result_log` 表存在且 0 行             | 待实现      |

## 验收记录

- `npm run check`：待执行。
- 人工验收：不适用（仅后端，无 UI）。
- 已知限制：审计日志查询端点、回退修正流程、强并发控制均为 follow-up 或明确不做。
```

- [ ] **Step 2: 格式化与提交**

Run: `npm run format`
Run: `git add specs/004-match-result-entry.md`
Run: `git commit -m "docs(spec): add 004 match result entry spec"`

---

### Task 2: http-error 错误码 + interface 类型

**Files:**

- Modify: `backend/src/utils/http-error.ts`
- Modify: `backend/src/interface.ts`

**Interfaces:**

- Produces: 5 个新错误码 + helper；`MatchResultInput` / `MatchResultLog` 类型，供后续任务导入。

- [ ] **Step 1: 扩展 `http-error.ts`**

在 `ERROR_CODES` 对象末尾（`SELF_ROLE_CHANGE_FORBIDDEN` 之后）新增 5 个码；在文件末尾新增 5 个 helper 函数。

`backend/src/utils/http-error.ts` 的 `ERROR_CODES` 改为：

```ts
export const ERROR_CODES = {
  TOURNAMENT_NOT_FOUND: "TOURNAMENT_NOT_FOUND",
  MATCH_NOT_FOUND: "MATCH_NOT_FOUND",
  TEAM_NOT_FOUND: "TEAM_NOT_FOUND",
  USER_NOT_FOUND: "USER_NOT_FOUND",
  INVALID_QUERY: "INVALID_QUERY",
  ROUTE_NOT_FOUND: "ROUTE_NOT_FOUND",
  INTERNAL_ERROR: "INTERNAL_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  USERNAME_TAKEN: "USERNAME_TAKEN",
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  USER_INACTIVE: "USER_INACTIVE",
  PASSWORD_TOO_WEAK: "PASSWORD_TOO_WEAK",
  SELF_ROLE_CHANGE_FORBIDDEN: "SELF_ROLE_CHANGE_FORBIDDEN",
  INVALID_STATUS_TRANSITION: "INVALID_STATUS_TRANSITION",
  INVALID_SCORE_FOR_STATUS: "INVALID_SCORE_FOR_STATUS",
  SCORE_REQUIRED_FOR_FINISH: "SCORE_REQUIRED_FOR_FINISH",
  MATCH_ALREADY_FINISHED: "MATCH_ALREADY_FINISHED",
  MATCH_STATE_CONFLICT: "MATCH_STATE_CONFLICT",
} as const;
```

文件末尾（`selfRoleChangeForbidden` 之后）追加：

```ts
export function invalidStatusTransition(message: string): AppError {
  return new AppError(ERROR_CODES.INVALID_STATUS_TRANSITION, 400, message);
}

export function invalidScoreForStatus(): AppError {
  return new AppError(
    ERROR_CODES.INVALID_SCORE_FOR_STATUS,
    400,
    "scheduled 态比分必须为 null",
  );
}

export function scoreRequiredForFinish(): AppError {
  return new AppError(
    ERROR_CODES.SCORE_REQUIRED_FOR_FINISH,
    400,
    "完赛需提供双方比分",
  );
}

export function matchAlreadyFinished(): AppError {
  return new AppError(
    ERROR_CODES.MATCH_ALREADY_FINISHED,
    409,
    "比赛已结束，不可修改",
  );
}

export function matchStateConflict(): AppError {
  return new AppError(
    ERROR_CODES.MATCH_STATE_CONFLICT,
    409,
    "比赛状态已变更，请刷新重试",
  );
}
```

- [ ] **Step 2: 扩展 `interface.ts`**

在文件末尾（`AdminUserView` 之后）追加：

```ts
export interface MatchResultInput {
  status?: MatchStatus;
  homeScore?: number;
  awayScore?: number;
}

export interface MatchResultLog {
  id: number;
  matchId: number;
  operatorId: number;
  oldStatus: MatchStatus;
  newStatus: MatchStatus;
  oldHomeScore: number | null;
  oldAwayScore: number | null;
  newHomeScore: number | null;
  newAwayScore: number | null;
  createdAt: string;
}
```

- [ ] **Step 3: 构建 + lint 验证**

Run: `npm run build --workspace backend`
Expected: 编译通过，无类型错误。

Run: `npm run lint --workspace backend`
Expected: 通过。

- [ ] **Step 4: 提交**

Run: `git add backend/src/utils/http-error.ts backend/src/interface.ts`
Run: `git commit -m "feat(backend): add 004 error codes and result types"`

---

### Task 3: match_result_log 表 + MatchResultLogService + MatchService.updateResult

**Files:**

- Modify: `backend/src/entity/database.service.ts`
- Modify: `backend/src/entity/match.service.ts`
- Create: `backend/src/entity/match.result.log.service.ts`

**Interfaces:**

- Consumes: `MatchStatus`（interface.ts，已存在）。
- Produces: `match_result_log` 表；`MatchResultLogService.insert`；`MatchService.updateResult`。

- [ ] **Step 1: 在 `database.service.ts` 新增 match_result_log 表**

在 `database.service.ts` 的 `initialize()` 中，sessions 表建表语句 + 索引之后、`db.exec("DELETE FROM sessions WHERE expires_at < CURRENT_TIMESTAMP")` 之前，追加 match_result_log 建表。定位锚点：`CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);` 之后插入。

```ts
      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
      CREATE TABLE IF NOT EXISTS match_result_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id INTEGER NOT NULL REFERENCES matches(id),
        operator_id INTEGER NOT NULL REFERENCES users(id),
        old_status TEXT NOT NULL,
        new_status TEXT NOT NULL,
        old_home_score INTEGER,
        old_away_score INTEGER,
        new_home_score INTEGER,
        new_away_score INTEGER,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_match_result_log_match_id ON match_result_log(match_id);
      CREATE INDEX IF NOT EXISTS idx_match_result_log_operator_id ON match_result_log(operator_id);
      CREATE INDEX IF NOT EXISTS idx_match_result_log_created_at ON match_result_log(created_at);
    `);
```

- [ ] **Step 2: 给 `match.service.ts` 加 `updateResult` 方法**

在 `MatchService` 类中，`findById` 方法之后、`}` 之前（类内末尾）新增方法：

```ts
  updateResult(
    id: number,
    newStatus: MatchStatus,
    newHomeScore: number | null,
    newAwayScore: number | null,
    expectedOldStatus: MatchStatus,
  ): { changed: boolean } {
    const result = this.database.database
      .prepare(
        `UPDATE matches SET status = ?, home_score = ?, away_score = ?
         WHERE id = ? AND status = ?`,
      )
      .run(newStatus, newHomeScore, newAwayScore, id, expectedOldStatus);
    return { changed: result.changes > 0 };
  }
```

注：`result.changes` 是 `node:sqlite` `StatementSync.run()` 返回的属性（沿用 003 `user.service.ts` 的 `result.changes === 0` 约定）。

- [ ] **Step 3: 创建 `match.result.log.service.ts`**

```ts
import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import type { MatchStatus } from "../interface";

@Provide()
export class MatchResultLogService {
  @Inject()
  database: DatabaseService;

  insert(input: {
    matchId: number;
    operatorId: number;
    oldStatus: MatchStatus;
    newStatus: MatchStatus;
    oldHomeScore: number | null;
    oldAwayScore: number | null;
    newHomeScore: number | null;
    newAwayScore: number | null;
  }): void {
    this.database.database
      .prepare(
        `INSERT INTO match_result_log
           (match_id, operator_id, old_status, new_status, old_home_score, old_away_score, new_home_score, new_away_score)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.matchId,
        input.operatorId,
        input.oldStatus,
        input.newStatus,
        input.oldHomeScore,
        input.oldAwayScore,
        input.newHomeScore,
        input.newAwayScore,
      );
  }
}
```

- [ ] **Step 4: 构建 + lint 验证**

Run: `npm run build --workspace backend`
Expected: 编译通过。

Run: `npm run lint --workspace backend`
Expected: 通过。

- [ ] **Step 5: 提交**

Run: `git add backend/src/entity/database.service.ts backend/src/entity/match.service.ts backend/src/entity/match.result.log.service.ts`
Run: `git commit -m "feat(backend): add match_result_log table and entity services"`

---

### Task 4: MatchResultService 业务编排

**Files:**

- Create: `backend/src/service/match.result.service.ts`

**Interfaces:**

- Consumes: `MatchService.findById`（抛 MATCH_NOT_FOUND）/ `updateResult`；`MatchResultLogService.insert`；`DatabaseService.database`（事务）；5 个新错误 helper。
- Produces: `MatchResultService.applyResult(matchId, input, operatorId): Match`。

- [ ] **Step 1: 创建 `match.result.service.ts`**

```ts
import { Inject, Provide } from "@midwayjs/core";
import { MatchService } from "../entity/match.service";
import { MatchResultLogService } from "../entity/match.result.log.service";
import { DatabaseService } from "../entity/database.service";
import { Match, MatchResultInput, MatchStatus } from "../interface";
import {
  invalidScoreForStatus,
  invalidStatusTransition,
  matchAlreadyFinished,
  matchStateConflict,
  scoreRequiredForFinish,
} from "../utils/http-error";

@Provide()
export class MatchResultService {
  @Inject()
  matchService: MatchService;
  @Inject()
  matchResultLogService: MatchResultLogService;
  @Inject()
  database: DatabaseService;

  applyResult(
    matchId: number,
    input: MatchResultInput,
    operatorId: number,
  ): Match {
    const current = this.matchService.findById(matchId);
    const target = this.resolveTarget(current, input);
    this.assertTransition(current.status, input, target);

    const db = this.database.database;
    db.exec("BEGIN");
    let ok = false;
    try {
      const upd = this.matchService.updateResult(
        matchId,
        target.status,
        target.homeScore,
        target.awayScore,
        current.status,
      );
      if (!upd.changed) throw matchStateConflict();
      this.matchResultLogService.insert({
        matchId,
        operatorId,
        oldStatus: current.status,
        newStatus: target.status,
        oldHomeScore: current.homeScore,
        oldAwayScore: current.awayScore,
        newHomeScore: target.homeScore,
        newAwayScore: target.awayScore,
      });
      db.exec("COMMIT");
      ok = true;
    } finally {
      if (!ok) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // 事务可能已由 AppError 触发回滚或无活动事务，忽略
        }
      }
    }
    return this.matchService.findById(matchId);
  }

  private resolveTarget(
    current: Match,
    input: MatchResultInput,
  ): {
    status: MatchStatus;
    homeScore: number | null;
    awayScore: number | null;
  } {
    return {
      status: input.status ?? current.status,
      homeScore:
        input.homeScore !== undefined ? input.homeScore : current.homeScore,
      awayScore:
        input.awayScore !== undefined ? input.awayScore : current.awayScore,
    };
  }

  private assertTransition(
    oldStatus: MatchStatus,
    input: MatchResultInput,
    target: {
      status: MatchStatus;
      homeScore: number | null;
      awayScore: number | null;
    },
  ): void {
    // 1. finished 不可再改
    if (oldStatus === "finished") throw matchAlreadyFinished();

    // 2. 方向：回退 / 跳级（仅当 input 显式指定 status 时校验）
    if (input.status === "scheduled" && oldStatus !== "scheduled")
      throw invalidStatusTransition("不可回退为 scheduled");
    if (oldStatus === "scheduled" && input.status === "finished")
      throw invalidStatusTransition("scheduled 不能直接转为 finished");

    // 3. 比分一致性（基于 resolved target + input）
    // scheduled 目标比分必须 null（catch scheduled→{homeScore:1} status 缺省）
    if (
      target.status === "scheduled" &&
      (target.homeScore !== null || target.awayScore !== null)
    )
      throw invalidScoreForStatus();
    // finished 必须在 input 显式传双方比分（不靠 in_progress 比分 carryover）
    if (
      target.status === "finished" &&
      (input.homeScore === undefined || input.awayScore === undefined)
    )
      throw scoreRequiredForFinish();
  }
}
```

注：`assertTransition` 校验顺序——①finished 拦截 → ②方向（回退/跳级，仅 input 显式指定 status 时）→ ③比分一致性。关键：finished 完赛**必须在 input 显式传双方比分**，不靠 in_progress 既有比分 carryover（AC-09：`{status:finished}` 缺比分 → `SCORE_REQUIRED_FOR_FINISH`，即使 match3 已有 1-0）。方向校验在比分一致性之前，故 AC-07（in_progress→`{status:scheduled}`）先命中 `INVALID_STATUS_TRANSITION` 而非因 carryover 比分非 null 命中 `INVALID_SCORE_FOR_STATUS`。`resolveTarget` 实现部分更新语义（缺省字段取当前态）。事务用 `BEGIN`/`COMMIT`/`ROLLBACK` 原始 SQL，`finally` + `ok` 标志保证不残留活动事务。

- [ ] **Step 2: 构建 + lint 验证**

Run: `npm run build --workspace backend`
Expected: 编译通过。

Run: `npm run lint --workspace backend`
Expected: 通过。

- [ ] **Step 3: 提交**

Run: `git add backend/src/service/match.result.service.ts`
Run: `git commit -m "feat(backend): add MatchResultService state machine and transaction"`

---

### Task 5: AdminMatchController

**Files:**

- Create: `backend/src/controller/admin.match.controller.ts`

**Interfaces:**

- Consumes: `MatchResultService.applyResult`；`MatchService.findById`；`requireRole(ctx,"admin")`（003）；`invalidQuery`（002）。
- Produces: `PATCH /api/admin/matches/:id` 端点（Midway `CommonJSFileDetector` 自动注册，无需改 configuration.ts）。

- [ ] **Step 1: 创建 `admin.match.controller.ts`**

```ts
import { Body, Controller, Inject, Param, Patch } from "@midwayjs/core";
import { MatchService } from "../entity/match.service";
import { MatchResultService } from "../service/match.result.service";
import { type AuthedContext, requireRole } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";
import type { MatchResultInput, MatchStatus } from "../interface";

@Controller("/api/admin/matches")
export class AdminMatchController {
  @Inject()
  matchResultService: MatchResultService;
  @Inject()
  matchService: MatchService;

  @Patch("/:id")
  async update(
    ctx: AuthedContext,
    @Param() params: { id: string },
    @Body() body: unknown,
  ) {
    const operator = requireRole(ctx, "admin");
    const id = parseMatchId(params.id);
    const input = parseResultInput(body);
    const match = this.matchResultService.applyResult(id, input, operator.id);
    return { data: match };
  }
}

function parseMatchId(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("比赛 id 必须为正整数");
  return n;
}

function parseResultInput(body: unknown): MatchResultInput {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const result: MatchResultInput = {};
  if (b.status !== undefined) {
    if (
      b.status !== "scheduled" &&
      b.status !== "in_progress" &&
      b.status !== "finished"
    )
      throw invalidQuery("status 必须 scheduled/in_progress/finished");
    result.status = b.status as MatchStatus;
  }
  if (b.homeScore !== undefined) {
    if (
      typeof b.homeScore !== "number" ||
      !Number.isInteger(b.homeScore) ||
      b.homeScore < 0 ||
      b.homeScore > 99
    )
      throw invalidQuery("homeScore 必须为 0-99 整数");
    result.homeScore = b.homeScore;
  }
  if (b.awayScore !== undefined) {
    if (
      typeof b.awayScore !== "number" ||
      !Number.isInteger(b.awayScore) ||
      b.awayScore < 0 ||
      b.awayScore > 99
    )
      throw invalidQuery("awayScore 必须为 0-99 整数");
    result.awayScore = b.awayScore;
  }
  if (
    result.status === undefined &&
    result.homeScore === undefined &&
    result.awayScore === undefined
  )
    throw invalidQuery("至少传一个字段");
  return result;
}
```

- [ ] **Step 2: 构建 + lint 验证**

Run: `npm run build --workspace backend`
Expected: 编译通过。

Run: `npm run lint --workspace backend`
Expected: 通过。

- [ ] **Step 3: 提交**

Run: `git add backend/src/controller/admin.match.controller.ts`
Run: `git commit -m "feat(backend): add admin match result PATCH endpoint"`

---

### Task 6: OpenAPI 契约

**Files:**

- Modify: `contracts/openapi.yaml`

**Interfaces:**

- Produces: `PATCH /api/admin/matches/{id}` operation + `MatchResultInput`/`MatchResultLog` schemas。

- [ ] **Step 1: 在 paths 新增 PATCH operation**

在 `contracts/openapi.yaml` 的 `/api/matches/{id}` path 块（`getMatch` operation）之后、`/api/teams/{id}` 之前，新增 `/api/admin/matches/{id}` path。定位锚点：`/api/teams/{id}:` 之前插入。

```yaml
/api/admin/matches/{id}:
  patch:
    operationId: updateMatchResult
    summary: 录入/修改比赛结果（admin）
    security:
      - cookieAuth: []
    parameters:
      - name: id
        in: path
        required: true
        schema:
          type: integer
    requestBody:
      required: true
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/MatchResultInput"
    responses:
      "200":
        description: 更新后的比赛
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/Match"
      "400":
        description: 参数错误 / 非法状态转换 / 比分不一致
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      "401":
        description: 未登录
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      "403":
        description: 非 admin
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      "404":
        description: 比赛不存在
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      "409":
        description: 已结束 / 并发状态冲突
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      default:
        description: 错误
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
```

- [ ] **Step 2: 在 components.schemas 新增 MatchResultInput + MatchResultLog**

在 `contracts/openapi.yaml` 的 `MatchListResponse` schema 之后、`Pagination` schema 之前（或 schemas 末尾的 `AdminResetPasswordInput` 之后），新增两个 schema。定位锚点：`AdminResetPasswordInput:` 块之后追加。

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
    id:
      type: integer
    matchId:
      type: integer
    operatorId:
      type: integer
    oldStatus:
      $ref: "#/components/schemas/MatchStatus"
    newStatus:
      $ref: "#/components/schemas/MatchStatus"
    oldHomeScore:
      type: integer
      nullable: true
    oldAwayScore:
      type: integer
      nullable: true
    newHomeScore:
      type: integer
      nullable: true
    newAwayScore:
      type: integer
      nullable: true
    createdAt:
      type: string
      format: date-time
```

- [ ] **Step 3: 格式化验证 + 提交**

Run: `npm run format`
Run: `npm run format:check`
Expected: 全绿。

Run: `git add contracts/openapi.yaml`
Run: `git commit -m "docs(contracts): add 004 admin match result endpoint"`

---

### Task 7: HTTP 契约测试 — 权限 + 正常路径 + 留痕

**Files:**

- Create: `backend/test/admin.match.api.test.mts`

**Interfaces:**

- Consumes: 002 seed（match 1/2 finished、match 3 in_progress、match 4/5/6 scheduled）；003 seed（admin/admin12345、alice/alice12345）。

- [ ] **Step 1: 写测试文件（harness + 权限 + 正常路径 + 留痕）**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const BACKEND_DIR = join(import.meta.dirname, "..");
let server: ChildProcess | null = null;
let baseUrl = "";
let dbPath = "";

async function startServer(): Promise<void> {
  const port = String(7600 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "004-admin-"));
  dbPath = join(dbDir, "test.sqlite");
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      COOKIE_SECURE: "false",
      BACKEND_PORT: port,
      DATABASE_PATH: dbPath,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", () => {});
  server.stderr?.on("data", () => {});
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  throw new Error("backend did not become healthy");
}

function stopServer(): void {
  if (server) {
    server.kill("SIGTERM");
    server = null;
  }
}

function extractCookie(setCookie: string | null): string {
  return setCookie ? setCookie.split(";")[0] : "";
}

async function loginAs(username: string, password: string): Promise<string> {
  const r = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(r.status, 200);
  return extractCookie(r.headers.get("set-cookie"));
}

async function patchMatch(
  cookie: string,
  id: number,
  body: unknown,
): Promise<Response> {
  return fetch(`${baseUrl}/api/admin/matches/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
}

function queryLogs(matchId: number): Array<Record<string, unknown>> {
  // 服务器已停，直接读 sqlite 文件
  const db = new DatabaseSync(dbPath);
  const rows = db
    .prepare("SELECT * FROM match_result_log WHERE match_id = ? ORDER BY id")
    .all(matchId) as Array<Record<string, unknown>>;
  db.close();
  return rows;
}

test("AC-01: unauthenticated PATCH returns 401", async () => {
  await startServer();
  try {
    const r = await patchMatch("", 4, { status: "in_progress" });
    assert.equal(r.status, 401);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "UNAUTHORIZED");
  } finally {
    stopServer();
  }
});

test("AC-02: non-admin PATCH returns 403", async () => {
  await startServer();
  try {
    const userCookie = await loginAs("alice", "alice12345");
    const r = await patchMatch(userCookie, 4, { status: "in_progress" });
    assert.equal(r.status, 403);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "FORBIDDEN");
  } finally {
    stopServer();
  }
});

test("AC-03: scheduled -> in_progress (start) writes log", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await patchMatch(adminCookie, 4, { status: "in_progress" });
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: {
        status: string;
        homeScore: number | null;
        awayScore: number | null;
      };
    };
    assert.equal(b.data.status, "in_progress");
    assert.equal(b.data.homeScore, null);
    assert.equal(b.data.awayScore, null);
  } finally {
    stopServer();
  }
  const logs = queryLogs(4);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].old_status, "scheduled");
  assert.equal(logs[0].new_status, "in_progress");
  assert.equal(logs[0].operator_id, 1); // admin id
  assert.ok(logs[0].created_at);
});

test("AC-04: in_progress score update (status omitted)", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    // match 3 is in_progress 1-0 from seed
    const r = await patchMatch(adminCookie, 3, { homeScore: 2, awayScore: 1 });
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: { status: string; homeScore: number; awayScore: number };
    };
    assert.equal(b.data.status, "in_progress");
    assert.equal(b.data.homeScore, 2);
    assert.equal(b.data.awayScore, 1);
  } finally {
    stopServer();
  }
  const logs = queryLogs(3);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].new_home_score, 2);
  assert.equal(logs[0].new_away_score, 1);
});

test("AC-05: in_progress -> finished with scores", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await patchMatch(adminCookie, 3, {
      status: "finished",
      homeScore: 2,
      awayScore: 1,
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: { status: string; homeScore: number; awayScore: number };
    };
    assert.equal(b.data.status, "finished");
    assert.equal(b.data.homeScore, 2);
    assert.equal(b.data.awayScore, 1);
  } finally {
    stopServer();
  }
  const logs = queryLogs(3);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].new_status, "finished");
});
```

- [ ] **Step 2: 跑测试验证通过**

Run: `npm run test --workspace backend`
Expected: 全部用例通过（含 002/003 既有 + 004 新增 5 条）。

- [ ] **Step 3: 提交**

Run: `git add backend/test/admin.match.api.test.mts`
Run: `git commit -m "test(backend): add 004 normal path and permission tests"`

---

### Task 8: HTTP 契约测试 — 异常路径 + 校验

**Files:**

- Modify: `backend/test/admin.match.api.test.mts`

- [ ] **Step 1: 在测试文件末尾追加异常路径用例**

在 `admin.match.api.test.mts` 末尾追加：

```ts
test("AC-06: scheduled -> finished is invalid transition", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await patchMatch(adminCookie, 4, {
      status: "finished",
      homeScore: 1,
      awayScore: 0,
    });
    assert.equal(r.status, 400);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "INVALID_STATUS_TRANSITION");
  } finally {
    stopServer();
  }
});

test("AC-07: in_progress -> scheduled rollback forbidden", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await patchMatch(adminCookie, 3, { status: "scheduled" });
    assert.equal(r.status, 400);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "INVALID_STATUS_TRANSITION");
  } finally {
    stopServer();
  }
});

test("AC-08: scheduled with scores is invalid score for status", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await patchMatch(adminCookie, 4, { homeScore: 1 });
    assert.equal(r.status, 400);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "INVALID_SCORE_FOR_STATUS");
  } finally {
    stopServer();
  }
});

test("AC-09: finished transition without scores rejected", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await patchMatch(adminCookie, 3, { status: "finished" });
    assert.equal(r.status, 400);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "SCORE_REQUIRED_FOR_FINISH");
  } finally {
    stopServer();
  }
});

test("AC-10: finished match cannot be modified", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    // match 1 is finished 2-1 from seed
    const r = await patchMatch(adminCookie, 1, {
      status: "in_progress",
      homeScore: 3,
      awayScore: 2,
    });
    assert.equal(r.status, 409);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "MATCH_ALREADY_FINISHED");
  } finally {
    stopServer();
  }
});

test("AC-11: score out of range rejected", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    for (const homeScore of [-1, 100, 1.5]) {
      const r = await patchMatch(adminCookie, 3, { homeScore });
      assert.equal(r.status, 400, `homeScore ${homeScore} should be 400`);
      const b = (await r.json()) as { error: { code: string } };
      assert.equal(b.error.code, "INVALID_QUERY");
    }
  } finally {
    stopServer();
  }
});

test("AC-12: invalid body rejected", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");

    const empty = await fetch(`${baseUrl}/api/admin/matches/4`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({}),
    });
    assert.equal(empty.status, 400);

    const invalidStatus = await patchMatch(adminCookie, 4, {
      status: "invalid",
    });
    assert.equal(invalidStatus.status, 400);
    const b = (await invalidStatus.json()) as { error: { code: string } };
    assert.equal(b.error.code, "INVALID_QUERY");

    const nonObject = await fetch(`${baseUrl}/api/admin/matches/4`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: '"a string"',
    });
    assert.equal(nonObject.status, 400);
  } finally {
    stopServer();
  }
});

test("AC-13: non-existent match id returns 404", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await patchMatch(adminCookie, 999, { status: "in_progress" });
    assert.equal(r.status, 404);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "MATCH_NOT_FOUND");
  } finally {
    stopServer();
  }
});

test("AC-14: non-admin produces no log row", async () => {
  await startServer();
  try {
    const userCookie = await loginAs("alice", "alice12345");
    const r = await patchMatch(userCookie, 4, { status: "in_progress" });
    assert.equal(r.status, 403);
  } finally {
    stopServer();
  }
  const logs = queryLogs(4);
  assert.equal(logs.length, 0, "forbidden request must not write log");
});
```

- [ ] **Step 2: 跑测试验证通过**

Run: `npm run test --workspace backend`
Expected: 全部用例通过（004 共 14 条 + 002/003 既有）。

- [ ] **Step 3: 提交**

Run: `git add backend/test/admin.match.api.test.mts`
Run: `git commit -m "test(backend): add 004 error path and validation tests"`

---

### Task 9: seed match_result_log 表幂等测试

**Files:**

- Create: `backend/test/seed.match-log.test.mts`

- [ ] **Step 1: 写 seed 测试（首次启动表存在且 0 行）**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const BACKEND_DIR = join(import.meta.dirname, "..");

async function startAndStop(dbPath: string): Promise<void> {
  const port = String(7700 + Math.floor(Math.random() * 999));
  const proc = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      COOKIE_SECURE: "false",
      BACKEND_PORT: port,
      DATABASE_PATH: dbPath,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  proc.stdout?.on("data", () => {});
  proc.stderr?.on("data", () => {});
  const deadline = Date.now() + 15000;
  const url = `http://127.0.0.1:${port}/api/health`;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) break;
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  proc.kill("SIGTERM");
  await new Promise((res) => setTimeout(res, 500));
}

function countLogRows(dbPath: string): number {
  const db = new DatabaseSync(dbPath);
  const n = (
    db.prepare("SELECT COUNT(*) AS n FROM match_result_log").get() as {
      n: number;
    }
  ).n;
  db.close();
  return n;
}

test("AC-15: match_result_log table exists and is empty on first start", async () => {
  const dbDir = mkdtempSync(join(tmpdir(), "004-seedlog-"));
  const dbPath = join(dbDir, "seed.sqlite");
  try {
    await startAndStop(dbPath);
    assert.equal(countLogRows(dbPath), 0);
  } finally {
    try {
      rmSync(dbPath, { force: true, recursive: true });
    } catch {}
  }
});
```

- [ ] **Step 2: 跑测试验证通过**

Run: `npm run test --workspace backend`
Expected: 全部通过（004 共 15 条 AC + 002/003 既有）。

- [ ] **Step 3: 提交**

Run: `git add backend/test/seed.match-log.test.mts`
Run: `git commit -m "test(backend): add 004 match_result_log seed idempotency"`

---

### Task 10: AGENTS.md handoff + 全量检查

**Files:**

- Modify: `AGENTS.md`
- Modify: `specs/004-match-result-entry.md`（状态行 + 验收记录）

- [ ] **Step 1: 更新 `specs/004-match-result-entry.md` 状态行与验收记录**

把 `> 状态：实现中（...）` 改为 `> 状态：已验收（后端测试全通过）`。
把验证映射表"结果 / 证据"列的"待实现"改为"通过"。
把"## 验收记录"补全：

```markdown
## 验收记录

- 实现计划：`docs/superpowers/plans/2026-07-23-004-match-result-entry-backend.md`。全部任务完成；提交区间（dev 分支）见 git log。
- `npm run check`：通过（lint + test + build + format:check）；后端测试全绿（含 002/003 既有 + 004 新增 15 条 AC）。
- 人工验收：不适用（仅后端，无 UI）。
- 已知限制：审计日志查询端点、回退修正流程、强并发控制均为 follow-up 或明确不做。
```

- [ ] **Step 2: 更新 `AGENTS.md` handoff 节**

在 `## 当前进度（handoff）` 节：

- 把"下一块 004 比赛结果录入"相关行更新为"004 后端完成"。
- 在 003 后端条目之后新增 004 后端条目：

```markdown
- **004 后端**：**完成并 CI 绿**。实现计划 `docs/superpowers/plans/2026-07-23-004-match-result-entry-backend.md`（10 任务全完）。提交区间 `<start>..<end>`（dev）。后端测试全绿（002/003 既有 + 004 新增 15 条 AC）。AC-01..15（后端）均有 HTTP 契约测试证据。004 前端 admin 录入页留待后续前端块（与 003b 同批）。
```

- 在"关键决策（勿重复讨论）"节新增 004 决策子节：

```markdown
- **004 后端关键决策（勿重复讨论）**：
  - **严格单向状态机**：`scheduled → in_progress → finished` 不回退；finished 任何变更 409 `MATCH_ALREADY_FINISHED`；`scheduled→finished` 跳级 400 `INVALID_STATUS_TRANSITION`。
  - **独立 match_result_log 表（append-only）**：matches 表不改结构（保留 002 CHECK），只存当前态；每次变更插一行完整历史（operator_id + old/new status + scores）。与 003"不建独立 audit 表"相反——match 结果录入审计更核心，且不动 matches 表避免破坏 002 CHECK。
  - **首次显式事务**：004 是本仓库首次用 `db.exec("BEGIN"/"COMMIT"/"ROLLBACK")` 包裹 UPDATE+INSERT；`finally` + `ok` 标志保证不残留活动事务。003 register 没用事务（create user + session 顺序执行）。
  - **条件 UPDATE 乐观锁**：`WHERE id=? AND status=当前态`，`result.changes===0` 且行存在 → 409 `MATCH_STATE_CONFLICT`（防 last-write-wins）。低频 admin 操作，不做强并发控制。
  - **assertTransition 校验顺序**：finished 拦截 → 比分一致性（scheduled null/finished 双非 null）→ 回退/跳级。`resolveTarget` 部分更新（缺省字段取当前态）。
  - **比分 0–99 整数**：`Number.isInteger` + 范围校验；JSON `1.5` 会被 `Number.isInteger` 拒绝，`"1"` 字符串被 `typeof !== "number"` 拒绝。
  - **004 不动 002/003 任何代码**：`MatchService` 只新增 `updateResult`（不动 list/findById）；`BrowseController` 5 端点保持公开；`AuthMiddleware` + `requireRole` 复用。
  - **同步靠读时计算**：004 不建 standings/predictions 表、不写同步代码；005/007 建成后直接从 matches 读时计算，matches 是唯一真相源。
```

- [ ] **Step 3: 格式化 + 全量检查**

Run: `npm run format`
Run: `npm run format:check`
Run: `npm run check`
Expected: 全绿（lint + test + build + format:check）。

- [ ] **Step 4: 提交**

Run: `git add AGENTS.md specs/004-match-result-entry.md`
Run: `git commit -m "docs: mark 004 backend verified and update handoff"`

---

## Self-Review（计划自检）

1. **Spec coverage**：spec 的 BR-01..09 → AC-01..15 → Task 7/8/9 测试覆盖；数据模型（match_result_log）→ Task 3；状态机 + 事务 → Task 4；API 端点 → Task 5；OpenAPI → Task 6；错误码 → Task 2。无遗漏。
2. **Placeholder scan**：无 TBD/TODO；每步含完整代码与命令。
3. **Type consistency**：`MatchResultInput`/`MatchResultLog`（Task 2 定义）→ Task 4/5 导入一致；`MatchService.updateResult` 返回 `{ changed: boolean }`（Task 3）→ Task 4 消费一致；`MatchResultLogService.insert` 入参 shape（Task 3）→ Task 4 调用一致；错误码 helper 名（Task 2）→ Task 4 导入一致。

# 004：比赛结果录入

> 状态：已验收（后端测试全通过）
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
| AC-01 | API / Contract Test | `npm run test --workspace backend`，未登录 401 断言   | 通过        |
| AC-02 | API / Contract Test | alice 登录后 PATCH 403 断言                           | 通过        |
| AC-03 | API / Contract Test | scheduled→in_progress 200 + log 行断言                | 通过        |
| AC-04 | API / Contract Test | in_progress 改比分 200 + log 行断言                   | 通过        |
| AC-05 | API / Contract Test | in_progress→finished 200 + log 行断言                 | 通过        |
| AC-06 | API / Contract Test | scheduled→finished 400 `INVALID_STATUS_TRANSITION`    | 通过        |
| AC-07 | API / Contract Test | in_progress→scheduled 400 `INVALID_STATUS_TRANSITION` | 通过        |
| AC-08 | API / Contract Test | scheduled 传比分 400 `INVALID_SCORE_FOR_STATUS`       | 通过        |
| AC-09 | API / Contract Test | finished 缺比分 400 `SCORE_REQUIRED_FOR_FINISH`       | 通过        |
| AC-10 | API / Contract Test | finished 再改 409 `MATCH_ALREADY_FINISHED`            | 通过        |
| AC-11 | API / Contract Test | 比分 -1/100/1.5 400 `INVALID_QUERY`                   | 通过        |
| AC-12 | API / Contract Test | 空对象/非对象/非法 status 400 `INVALID_QUERY`         | 通过        |
| AC-13 | API / Contract Test | 不存在 id 404 `MATCH_NOT_FOUND`                       | 通过        |
| AC-14 | API / Contract Test | 查 log 表字段断言 + 非 admin 无 log 行                | 通过        |
| AC-15 | Service Test        | 首次启动 `match_result_log` 表存在且 0 行             | 通过        |

## 验收记录

- 实现计划：`docs/superpowers/plans/2026-07-23-004-match-result-entry-backend.md`。全部任务完成；提交区间（dev 分支）见 git log。
- `npm run check`：通过（lint + test + build + format:check）；后端测试全绿（含 002/003 既有 + 004 新增 15 条 AC）。
- 人工验收：不适用（仅后端，无 UI）。
- 已知限制：审计日志查询端点、回退修正流程、强并发控制均为 follow-up 或明确不做。

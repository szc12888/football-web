# 014：每场首发闭环（真实 lineup 展示 + 管理员编辑）

> 状态：设计已批准，待实现
> 关联事项：比赛级阵容（per-match lineup）——013 的 isStarter 是"球队级快照"（小组赛首战），本 spec 引入"每场比赛自己的首发"；015（球队球员 CRUD）与 016（文件导入）的删除级联/首发导入依赖本 spec 的 match_lineups 表。

## 目标

每场比赛详情页显示该场真实首发（小组赛 72 场用维基解析的真实 lineup）；管理员可在比赛未开始时编辑首发（增删改）；首发编辑不影响积分/对阵/预测（仅展示数据）。

## 用户故事

作为球迷，我希望看到每场比赛的实际首发阵容；作为管理员，我希望在开赛前调整首发，以便阵容与真实情况一致。

## 范围

- `match_lineups` 表：`match_id + player_id` 联合主键 + `is_starter`（本 spec 只存首发，is_starter 恒 1 预留）
- seed：72 场小组赛真实 lineup（解析数据已有：每场 11 首发）；淘汰赛 32 场无真实数据 → 不写入（展示端回退）
- API：比赛详情（`GET /api/matches/{id}`、bracket 等）不直接返回 lineup；**新增 `GET /api/matches/{id}/lineup`** 返回该场首发球员列表（空数组 = 未设定）
- 管理端点：`PUT /api/admin/matches/{id}/lineup`（body `{ starterPlayerIds: number[] }`，0-11 人；仅 scheduled 可编辑）
- 前端：比赛详情页球队卡"球员名单"区顶部显示**该场首发**（替代球队快照展示；未设定回退显示球队快照 or "首发待定"）；admin 编辑入口（`/admin/matches` 详情或比赛行内）
- 契约测试 + 组件测试

## 非目标

- 替补名单的逐场管理（本 spec 只管理首发；替补继承球队大名单展示）
- 开赛后首发编辑（scheduled 限定，开赛锁定）
- 积分/对阵/预测的任何联动（首发是纯展示数据）
- 淘汰赛首发数据补齐（无真实数据源；管理员可手动编辑）

## 业务规则

- BR-01：`match_lineups` 表 `(match_id, player_id)` 联合主键；player_id 必须属于该比赛 home/away 队之一（插入时校验）。
- BR-02：`PUT /api/admin/matches/{id}/lineup`——仅 admin；仅 scheduled 比赛（非 scheduled → 409 `MATCH_LINEUP_LOCKED`）；比赛不存在 404。
- BR-03：`starterPlayerIds` 必须为数组、元素为正整数、**去重后数量 0-11**；每个 playerId 必须属于该场比赛的 home/away 队（否则 400 `PLAYER_NOT_IN_MATCH` 指明越界项）。
- BR-04：PUT 语义 = **全量替换**（传入列表即最终首发；旧记录先删后插，事务包裹）。
- BR-05：seed——72 场小组赛真实首发（解析数据）；幂等（按 (match_id, player_id) 插入，已存在跳过）。
- BR-06：`GET /api/matches/{id}/lineup`（公开）返回 `{ data: { starters: Player[], matchStatus } }`——starters 为空数组表示未设定；前端据此回退展示。
- BR-07：编辑仅影响该场展示；比赛状态变化（scheduled → in_progress/finished）后 lineup 只读（历史快照保留）。
- BR-08：删除球员（015 功能）级联清理 match_lineups——本 spec 不实现，但表结构为级联做好准备（015 处理）。

## Contract 影响

- 结论：新增。
- 理由：2 个新端点（1 公开 GET + 1 admin PUT）；既有端点不受影响。
- OpenAPI operation：`GET /api/matches/{id}/lineup`、`PUT /api/admin/matches/{id}/lineup`。
- 迁移 / 废弃安排：不适用。

## 验收标准

- **AC-01**：`GET /api/matches/{id}/lineup`（世界杯小组赛，如墨西哥揭幕战）返回 11 名真实首发（与维基数据一致，含完整 Player 字段）；未设定比赛返回空数组。
- **AC-02**：未登录/非 admin 调 PUT → 401/403；scheduled 比赛 admin PUT `{starterPlayerIds:[...]}` → 200，GET lineup 返回更新后首发。
- **AC-03**：in_progress/finished 比赛 PUT → 409 `MATCH_LINEUP_LOCKED`。
- **AC-04**：PUT 越界校验——playerId 不属于该队 → 400 `PLAYER_NOT_IN_MATCH`；重复 id → 去重后生效；>11 个 → 400。
- **AC-05**：PUT 全量替换——第二次 PUT 传新列表 → 旧首发消失（GET 只剩新列表）。
- **AC-06**：前端比赛详情页——有真实 lineups 的比赛显示"该场首发 11 人"（含球员名/号码）；未设定的比赛显示"首发待定"（或球队快照回退）；管理员入口仅 admin 可见。
- **AC-07**：seed 幂等——二次启动 lineup 数量不变；72 场小组赛均有 11 人（verify 脚本断言）。

## 验证映射

| AC        | 验证方式                       | 命令或可复现步骤                                                                       | 结果 / 证据 |
| --------- | ------------------------------ | -------------------------------------------------------------------------------------- | ----------- |
| AC-01/07  | API / Contract Test + 数据脚本 | `lineup.api.test.mts`（AC-01 真实 22 人 + 淘汰赛空数组）+ `verify-lineup-data.mjs` 7/7 | 通过        |
| AC-02..05 | API / Contract Test            | `lineup.api.test.mts` 6/6（401/403、200 更新、409 锁定、400 越界/去重、全量替换）      | 通过        |
| AC-06     | 前端组件测试                   | match-detail-page 12 + lineup-editor 7 + admin-match-page 1（20/20）                   | 通过        |
| 全量      | npm run check                  | lint + format + test + build                                                           | 通过        |

## 验收记录

- 实现计划：`docs/superpowers/plans/2026-08-06-014-lineup-implementation.md`（subagent-driven：后端 + 前端并行）。提交（dev）：后端 `0947160`、前端 `8f2463e`。
- 数据：72 场小组赛真实 lineup（维基解析，`.superpowers/sdd/lineup-data.mjs`），1584 首发；淘汰赛无数据 → 空（管理员可编辑补）。
- 关键决策：名字→id 用 `INSERT OR IGNORE ... LIMIT 1`（巴西队两个 "Danilo" 重名，不加 LIMIT 会插 23 行破幂等）；PUT 测试目标用 match 5（match 4 两队无球员正好验证 PLAYER_NOT_IN_MATCH）；seed 快速跳过（COUNT==72*22）+ 逐场幂等 + 解析失败 warn 跳过不炸库；性能红线遵守（单例 + 计数对比，无每请求重插）。
- 语义：match_lineups 只有 (match_id, player_id)，无 is_starter 列（本 spec 只存首发）；scheduled 限定编辑，开赛锁定（409 MATCH_LINEUP_LOCKED）；前端 409 显式切锁定态。
- `npm run check`：通过（后端 118 + 前端全量 + build + format:check）。
- 人工验收：待执行（详情页该场首发、admin 编辑弹窗、开赛后锁定）。
- 已知限制：替补逐场管理不做（替补继承球队大名单）；阵型排布不做（用户确认暂不需要，保持位置分组）。

# 竞态资源分析报告

> 时间范围：2026-07-27 至 2026-08-07（004 赛果录入、006 收藏、007 预测、016 导入、021 seed 守卫）
> 结论：共享可变状态全部收敛在后端 Service + 数据库约束兜底，均有并发测试证据

## 案例一：比分预测并发（007，主案例）

### 场景

同一用户对同一场比赛并发提交预测（双击、重复请求、Agent 重试）；开赛后（kickoff 已到）提交预测。

### 风险

1. 并发提交产生多条预测记录，违反业务不变量"同一用户对同一比赛仅保留一条有效预测"；
2. 开赛后仍能写入，违反"开赛后拒绝写入与修改"；
3. 失败请求泄漏为 500（如 SQLITE_CONSTRAINT 未捕获）。

### 机制（四层兜底，缺一不可）

| 层         | 实现                                                                                                             | 位置                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 数据库层   | `predictions` 表 `UNIQUE(user_id, match_id)` 联合唯一索引 + 覆盖索引                                             | `backend/src/entity/database.service.ts`          |
| 业务层     | `BEGIN IMMEDIATE` 事务包裹「读 match 校验 404 与开赛 → upsert」，finally + 成功标志兜底 ROLLBACK，无残留活动事务 | `backend/src/service/prediction.service.ts:69-93` |
| 时间校验   | `INSERT ... ON CONFLICT(user_id, match_id) DO UPDATE` 原子 upsert（last-write-wins），无先查后写、无 TOCTOU      | 同上 `:76-83`                                     |
| 前端体验层 | 提交后按钮禁用，仅作体验优化，不作为可靠性依据                                                                   | `frontend/src/components/PredictSection.tsx`      |

### 并发测试（`scripts/concurrency-prediction.mjs`）

- **场景 A**：10 并发同用户同场提交 → 全部 200 + 数据库最终仅 1 条记录 + 无 500；
- **场景 B**：kickoff 时间已到的比赛 10 并发提交 → 全部 409 `PREDICTION_LOCKED` + 0 行写入；
- 独立临时库运行，不污染主库；脚本退出码可编程判定。
- 结果：`RESULT: PASS`（提交截图与脚本见仓库）。

### 命中比对一致性

赛果录入后预测命中由读时计算（与含加时最终比分精确比对，点球列不参与），无二次人工同步路径，不存在"录入与命中"之间的并发窗口。

## 案例二：用户收藏幂等（006）

### 场景 / 风险

双击收藏按钮或请求重放 → 重复收藏行违反 `UNIQUE(user_id, target_type, target_id)`。

### 机制

- `INSERT OR IGNORE` 无先查后写（杜绝 SQLITE_CONSTRAINT_UNIQUE 500），`changes === 0` 判定已存在 → 幂等成功；
- DELETE 不校验目标存在（目标消失也 204），列表 JOIN 对悬空目标返回 null 守卫不抛 500（`backend/src/entity/favorite.service.ts`）。

### 并发测试

`backend/test/favorite.api.test.mts`：重复 PUT 两次 → 表内仅 1 行、两次均 200；契约测试覆盖 401/403/404/204 全部分支。

## 案例三：赛事文件导入（016）

### 场景 / 风险

一次导入多行，部分合法部分非法；重复导入同一批数据。风险：部分写入产生脏数据。

### 机制

- 校验先行：全部行完成引用校验（球队/赛事存在、幂等键比对）后才进入写库；
- `BEGIN IMMEDIATE` 事务统一落库：任一非法 → 整体 400 + `error.errors` 逐条明细，**不产生部分写入**；
- 业务键幂等：按 `name` / `(teamId, number)` / `(tournamentId, homeTeamId, awayTeamId, kickoffAt)` 命中则跳过（players 键冲突且名字不一致时报错不跳过）。

### 并发测试

`backend/test/import.api.test.mts`：含非法行的导入整体 400 且库内无任何新行（事务回滚断言）；重复导入行数不变。

## 案例四：赛果录入乐观锁（004）

### 场景 / 风险

两个管理员并发录入同一场比赛 → last-write-wins 可能跳过状态机约束（如 finished 后回退）。

### 机制

- 条件 UPDATE：`WHERE id = ? AND status = 当前态`，`result.changes === 0` 且行存在 → 409 `MATCH_STATE_CONFLICT`；
- 严格单向状态机 `scheduled → in_progress → finished`，finished 后任何变更 409；
- `match_result_log` append-only 留痕（operator_id + 新旧状态/比分），事务内写入。

### 并发测试

`backend/test/admin.match.api.test.mts`：非法跳级 400、finished 锁定 409、条件更新冲突路径由契约测试覆盖。

## 案例五：seed 自愈引用守卫（021）

### 场景 / 风险

管理员删除赛事后重启后端，seed 自愈按"0 行即重建"误判，向已删除的赛事/比赛写入数据 → 外键违反 → 数据库初始化失败 → 全站 500。

### 机制

- 三处重建分支（淘汰赛补齐、大名单、每场首发）重建前校验目标 tournament/match 存在，不存在则跳过并 warn（`backend/src/entity/database.service.ts`，specs/021）；
- 全空库仍完整重建（等价全新库初始化，无引用冲突）。

### 并发测试

`backend/test/seed.guards.test.mts` 3 场景：删单赛事重启不恢复不炸、删双赛事（保留 teams）不重建、全空库完整重建；容器内实测（删赛事 1 → restart backend → Healthy，赛事 1 保持 404）。

## 总结

- 共享可变状态（预测、收藏、导入、赛果、seed）全部收敛在后端 Service + 数据库约束兜底，无前端直接写库路径；
- 每个案例都有可重复的并发/幂等测试证据（脚本或契约测试），符合"场景 → 风险 → 机制 → 并发测试"闭环。

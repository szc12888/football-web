# 007：比分预测

> 状态：设计已批准，待实现
> 关联事项：Project_A 核心块（并发一致性必做）；依赖 003 鉴权 + 004 状态机（matches 唯一真相源）+ 006 收藏（模式参考）。

## 目标

用户开赛前预测比赛双方比分；开赛时间到锁定（不可提交/修改）；完赛后自动比对命中（比分为主 + 方向提示）。并发一致性四层兜底 + 独立并发测试脚本。

## 用户故事

作为球迷，我希望在比赛开赛前预测比分，开赛后看到锁定，完赛后知道是否命中，以便和朋友比拼预测能力。

## 范围

- `predictions` 表（UNIQUE(user_id, match_id) 兜底 + 覆盖索引）
- `PUT /api/me/predictions/{matchId}`（原子 upsert：事务 + BEGIN IMMEDIATE + ON CONFLICT DO UPDATE）
- `GET /api/me/predictions/{matchId}`（我的预测 + 命中结果 + directionHit）
- `GET /api/me/predictions?page=&pageSize=&result=`（列表分页 + SQL 层 result 过滤）
- 开赛判定 = kickoff_at 时间（JS 比较）；完赛判定 = status
- 前端：比赛详情页 PredictSection + /me PredictionsSection（均 OD 设计）
- 独立并发测试脚本（10 并发同用户同场）
- OpenAPI：3 paths + Prediction 系 schemas + PREDICTION_LOCKED

## 非目标

- 预测统计/排行、预测参与人数
- 比赛取消/推迟状态（MatchStatus 仅三值）
- 预测积分/奖励系统

## 业务规则

- BR-01：全部端点需登录；未登录 401 UNAUTHORIZED；只操作 ctx.user.id 数据（无越权面）。
- BR-02：`homeScore`/`awayScore` 必须 0-99 整数；否则 400 INVALID_QUERY。
- BR-03：PUT/GET 单个的 matchId 不存在 → 404 MATCH_NOT_FOUND。
- BR-04：开赛判定 = `new Date(kickoffAt).getTime() <= Date.now()`；开赛后 PUT → 409 PREDICTION_LOCKED（不得写入）。
- BR-05：upsert 原子性——`INSERT ... ON CONFLICT(user_id, match_id) DO UPDATE`，事务（BEGIN IMMEDIATE）包裹「读 match 校验 → 写入」，finally+ok 兜底 ROLLBACK。
- BR-06：并发兜底四层：DB UNIQUE 索引 / 事务 / 时间校验 / 前端禁用（前端仅体验）。
- BR-07：result 判定只认 finished——完赛比对比分（一致 hit / 不一致 miss）；非 finished 一律 pending；未预测 null。
- BR-08：directionHit 仅完赛且已预测时有效——按预测 vs 实际的胜平负方向比较。
- BR-09：列表 `ORDER BY p.updated_at DESC, p.id DESC`（双键决胜）。
- BR-10：`?result=` 过滤在 SQL WHERE 内联计算（派生字段），白名单 hit/miss/pending，非法 400；禁止应用层内存过滤。
- BR-11：列表元素 `PredictionItem` 含嵌套 match/homeTeam/awayTeam（JOIN，零 N+1）。
- BR-12：UI 全部经 Open Design 设计；锁定/可预测由后端 matchStatus 驱动（前端不做时间判断）。

## Contract 影响

- 结论：新增（兼容性）。
- 理由：3 个新需登录端点（cookieAuth）；公开端点不受影响。
- OpenAPI operation：`PUT/GET /api/me/predictions/{matchId}`、`GET /api/me/predictions`。
- 迁移 / 废弃安排：不适用。

## 验收标准

- **AC-01**：给定未登录会话，当调任意预测端点时，响应 401 UNAUTHORIZED。
- **AC-02**：给定已登录用户 `PUT /api/me/predictions/5` body `{homeScore:-1}` / `{homeScore:100}` / `{homeScore:1.5}` / `{awayScore:"abc"}` 时，响应 400 INVALID_QUERY。
- **AC-03**：给定已登录用户 `PUT /api/me/predictions/999` 时，响应 404 MATCH_NOT_FOUND。
- **AC-04**：给定 scheduled 比赛（kickoff 在未来），当 `PUT` 提交 `{homeScore:2,awayScore:1}` 时，响应 200 + `{ data: Prediction }`（homeScore=2/awayScore=1）。
- **AC-05**：给定 AC-04 同场再 `PUT {homeScore:3,awayScore:0}` 时，响应 200，predictions 表仅 1 行，homeScore 变 3（upsert 覆盖）。
- **AC-06**：给定 in_progress 比赛或 kickoff_at 已到的 scheduled 比赛，当 `PUT` 时，响应 409 PREDICTION_LOCKED。
- **AC-07**：给定完赛比赛预测正确（2:1 实际 2:1），当 `GET /api/me/predictions/{id}` 时，`result` 为 "hit"，`directionHit` 为 true。
- **AC-08**：给定完赛比赛预测错误（2:1 实际 1:2），`result` 为 "miss"；预测方向与实际一致（如预测 2:1 实际 3:1）时 `directionHit` 为 true，不一致 false。
- **AC-09**：给定未结束比赛（scheduled 或 in_progress），`GET` 单个 `result` 为 "pending"。
- **AC-10**：给定未预测的比赛，`GET` 单个返回 `prediction: null, result: null`。
- **AC-11**：给定 3 场预测（时间先后），当 `GET /api/me/predictions` 时，`data` 按 updated_at 降序（最新在前），分页信封正确。
- **AC-12**：给定 `GET /api/me/predictions?result=hit` 时，仅返回命中项（SQL 层过滤）；`result=abc` 400。
- **AC-13**：alice/bob 各自预测，列表互不可见（越权隔离）。
- **AC-14**：`predictions` 表首次启动存在 0 行；二次启动幂等。
- **AC-15（并发）**：独立脚本 10 次并发 PUT 同用户同场（scheduled）→ 数据库最终仅 1 条预测记录；10 个请求全部 200；无 500。
- **AC-16（并发）**：开赛后（in_progress）10 次并发 PUT → 全部 409 PREDICTION_LOCKED；无新增预测记录。

## 前端验收

- **AC-F1**：比赛详情页预测区——未登录显示"登录后参与比分预测"点击跳 /login。
- **AC-F2**：scheduled 比赛显示预测表单（两比分输入 0-99 受控 + 提交）；已有预测预填 + "修改预测"；提交成功按钮变"已预测"禁用。
- **AC-F3**：409 响应后切换到锁定展示（表单消失 + "比赛已开始，预测已锁定"）；in_progress 同样锁定展示。
- **AC-F4**：finished 显示我的预测 vs 实际比分 + 命中徽章（命中 emerald / 未中 rose）+ directionHit（miss 时"方向猜对"提示）。
- **AC-F5**：/me 预测列表 Tab（全部/命中/未中/待定，result URL 参数），待定内细分"未开始/进行中"徽章；分页四态暗色；标题注"按预测时间排序"。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                                                            | 结果 / 证据 |
| --------- | ------------------- | --------------------------------------------------------------------------- | ----------- |
| AC-01..14 | API / Contract Test | `npm run test --workspace backend`（predictions.api.test.mts）              | 通过        |
| AC-15/16  | 并发脚本            | `node scripts/concurrency-prediction.mjs`（10 并发 × 2 场景，输出断言结果） | 通过        |
| AC-F1..F5 | 前端组件测试        | `npm run test --workspace frontend`                                         | 通过        |
| 全量      | npm run check       | lint + format + test + build                                                | 通过        |

## 验收记录

- 实现计划：`docs/superpowers/plans/2026-08-05-007-predictions.md`（7 任务全部完成）。提交区间（dev 分支）：Task 1-4 `033276c..3f1c454`（数据模型 + 端点 + OpenAPI + 并发脚本），Task 5-6 `46fb938..c94acec`（PredictSection + PredictionsSection，OD 设计），修复 `c2860f2`（COUNT JOIN）、`eaf3c21`（比分严格 typeof）、`b28bf21`（PUT body + 409 用错误码 + finished 未预测分支）。
- `npm run check`：通过（lint + test + build + format:check）。后端 93 契约测试（+11 predictions）+ 前端 120（predict-section 8 + predictions-section 5 覆盖 AC-F1..F5）。
- 并发验收：`node scripts/concurrency-prediction.mjs` → RESULT: PASS（场景1 10×200 + 1 行；场景2 10×409 PREDICTION_LOCKED + 0 行），运行结果存 `.superpowers/sdd/concurrency-result.md`。
- 人工验收：`/matches/4`（scheduled）用 alice 提交预测 → 改预测 → `/matches/3`（in_progress）验证锁定 → admin 把比赛推 finished → 查看命中结果；`/me` 我的预测列表 Tab 过滤。
- 已知限制：前端锁定由后端 matchStatus 驱动，409 时本地显式切锁定（不依赖重新 fetch）；"进行中"细分按 match.status 判定（kickoff 已到但 status 未改的窗口内标"未开始"）。

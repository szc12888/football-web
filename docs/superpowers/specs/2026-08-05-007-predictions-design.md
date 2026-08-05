# 007 比分预测 - 设计稿

> 日期：2026-08-05
> 关联：Project_A 核心块（并发一致性必做）；依赖 003 鉴权（requireUser）+ 004 状态机（matches 唯一真相源）+ 006 收藏（客户端组件/列表模式参考）。

## 1. 范围

用户开赛前预测比赛双方比分（两个数字），开赛时间到锁定，完赛后自动比对命中（比分为主 + 方向提示）。含必做并发一致性（数据库 UNIQUE + 事务 + 时间校验 + 前端禁用）与独立并发测试脚本。

不做：预测统计/排行、预测参与人数展示、比赛取消/推迟状态（当前 MatchStatus 仅三值）。

## 2. 关键决策

1. **预测双方比分**：`home_score`/`away_score` 两个数字（0-99 整数），完赛后与 matches 实际比分完全一致 = hit；方向（胜平负）为次要提示 directionHit。
2. **开赛判定 = kickoff_at 时间**（课程明确要求）：`new Date(kickoffAt).getTime() <= Date.now()` 即锁定。JS 侧比较防时区（不依赖 SQLite datetime 行为）；与 status 无关（status 只管完赛判定）。
3. **result 判定只认 finished**：`m.status === "finished"` 时比对比分 → hit/miss；否则一律 pending（scheduled/in_progress 都 pending）。天然免疫未来加 cancelled/postponed 误判（非 finished 永不 miss）。
4. **原子 upsert（ON CONFLICT DO UPDATE）**：`INSERT ... ON CONFLICT(user_id, match_id) DO UPDATE` 一次语句完成新建/覆盖，last-write-wins；并发 10 次全成功、UNIQUE 兜底 1 条、无 TOCTOU。
5. **BEGIN IMMEDIATE 事务**：事务一开始拿保留锁（杜绝多实例死锁窗口）；事务包裹「读 match 校验 404+开赛 → upsert」完整流程；finally+ok 兜底 ROLLBACK。
6. **列表强制排序**：`ORDER BY p.updated_at DESC, p.id DESC`（双键决胜防同秒翻页重复/遗漏），前端标题注明"按预测时间排序"。
7. **?result= 过滤在 SQL 层**：派生字段（依赖 m.status 和比分）直接在 WHERE 内联计算再分页，禁止内存过滤破坏分页正确性；白名单 hit/miss/pending 校验。
8. **列表返回嵌套对象**：`PredictionItem extends Prediction { match: Match; homeTeam: Team; awayTeam: Team; result }`（与 FavoriteItem 模式一致，前端零 N+1）。
9. **前端锁定完全由后端驱动**：PredictSection 不做时间判断，挂载响应的 `matchStatus` 决定锁定/可预测；测试 mock 该字段即确定性覆盖"开赛临界"。
10. **按钮禁用区分结果**：提交成功 → "已预测"禁用；409 PREDICTION_LOCKED → 切换到锁定展示（表单消失）；网络错误 → 恢复可用 + 可重试。
11. **pending 前端细分**：过滤参数仍用 `pending` 单值（SQL 合并 `m.status != 'finished'`），前端按 matchStatus 细分展示徽章"未开始"（scheduled）/ "进行中"（in_progress）。
12. **directionHit 只在完赛显示**：hit 时比分中则方向必中不额外提示；miss 时显示"方向猜对"（emerald 描边次要徽章）。
13. **UI 全部走 Open Design**（预测表单区 + 个人中心预测列表）。

## 3. 数据模型

```sql
CREATE TABLE IF NOT EXISTS predictions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  match_id INTEGER NOT NULL REFERENCES matches(id),
  home_score INTEGER NOT NULL CHECK(home_score BETWEEN 0 AND 99),
  away_score INTEGER NOT NULL CHECK(away_score BETWEEN 0 AND 99),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, match_id)
);
CREATE INDEX IF NOT EXISTS idx_predictions_user_updated
  ON predictions(user_id, updated_at DESC, id DESC);
```

- 联合唯一索引 = 并发兜底层级 1
- 覆盖索引服务列表排序 + 分页

类型（interface.ts + types.ts 镜像）：

```ts
interface Prediction {
  id: number;
  userId: number;
  matchId: number;
  homeScore: number;
  awayScore: number;
  createdAt: string;
  updatedAt: string;
}
type PredictionResultValue = "hit" | "miss" | "pending";
interface PredictionResult {
  prediction: Prediction | null;
  matchStatus: MatchStatus;
  result: PredictionResultValue | null; // null = 未预测
  directionHit: boolean | null;
}
interface PredictionItem extends Prediction {
  match: Match;
  homeTeam: Team;
  awayTeam: Team;
  result: PredictionResultValue;
}
```

## 4. API 契约

全部需登录（requireUser，未登录 401 UNAUTHORIZED）；只操作 ctx.user.id 数据（无越权面）。

| 方法 | 路径                                          | 说明                      | 成功                                         | 错误                                                  |
| ---- | --------------------------------------------- | ------------------------- | -------------------------------------------- | ----------------------------------------------------- |
| PUT  | `/api/me/predictions/{matchId}`               | upsert 预测               | 200 `{ data: Prediction }`                   | 400 比分非法 / 404 比赛不存在 / 409 PREDICTION_LOCKED |
| GET  | `/api/me/predictions/{matchId}`               | 我的预测 + 命中结果       | 200 `{ data: PredictionResult }`             | 404 比赛不存在                                        |
| GET  | `/api/me/predictions?page=&pageSize=&result=` | 我的预测列表（分页+过滤） | 200 `{ data: PredictionItem[]; pagination }` | 400 分页/result 非法                                  |

细节：

- PUT：homeScore/awayScore 0-99 整数（400 INVALID_QUERY）；matchId 404 MATCH_NOT_FOUND；开赛 409 PREDICTION_LOCKED（message "比赛已开始，预测已锁定"）
- 事务：BEGIN IMMEDIATE → 读 match（404/开赛校验）→ ON CONFLICT upsert → COMMIT
- GET 单个：result 判定见决策 3；directionHit = 完赛时 主队进球>客队=胜/相等=平/少=负 与预测方向比较
- 列表：ORDER BY p.updated_at DESC, p.id DESC；result 过滤 SQL 内联（决策 7）；分页信封复用
- OpenAPI：3 paths + Prediction/PredictionResult/PredictionItem/PredictionResultValue schemas + PREDICTION_LOCKED 错误码

## 5. 前端

### 比赛详情页 PredictSection（client，插在比分 header 与 TeamCard 之间）

- 挂载 `GET /api/me/predictions/{matchId}`（AbortController）
- 未登录：提示"登录后参与比分预测"→ 跳 /login
- matchStatus 驱动（决策 9）：
  - scheduled：两个数字输入（0-99 受控）+ 提交按钮；已有预测预填 + "修改预测"
  - in_progress：显示"比赛进行中，预测已锁定" + 我的预测值（如有）
  - finished：我的预测 vs 实际比分 + 命中徽章 + directionHit（决策 12）
- 提交：apiPut；成功 → "已预测"禁用；409 → 锁定展示；网络错误 → 恢复 + 提示（决策 10）
- pending 锁 + AbortController（防双击/卸载竞态）

### /me 个人中心 PredictionsSection（与 FavoritesSection 并列）

- Tab：全部 / 命中 / 未中 / 待定（`?result=` URL 参数，SQL 过滤）
- 待定 Tab 内按 matchStatus 细分徽章"未开始"/"进行中"（决策 11）
- 列表行：对阵（队名链接）+ 我的预测 vs 实际比分 + 结果徽章 + 点击跳比赛详情
- 分页复用 Pagination；标题注"按预测时间排序"（决策 6）；四态齐全；暗色

## 6. 测试

### 后端（HTTP 契约 + 独立并发脚本）

- 401：未登录调 3 端点
- 400：比分 -1/100/1.5/"abc"；result 非法值；分页参数
- 404：比赛不存在（PUT/GET 单个）
- 409：开赛（in_progress 或 kickoff_at 已到）提交/修改
- upsert：同场 PUT 两次 200 + 表 1 行 + updated_at 变化；改比分生效
- 命中：finished 一致 hit / 不一致 miss / 未结束 pending / 未预测 null
- directionHit：比分 miss 但方向对 true、方向错 false
- 列表：排序（最近在前）、分页、result 过滤（hit/miss/pending 各验）、越权隔离
- **并发脚本**（独立 `scripts/concurrency-prediction.mjs`）：10 并发 PUT 同用户同场 → 断言 DB 仅 1 条 + 全部 200 + 无 500；开赛后并发 → 全 409 无新增。输出运行结果（可截图）

### 前端

- PredictSection：未登录跳转 / 可预测表单提交成功禁用 / 409 切锁定 / in_progress 锁定展示 / finished 命中徽章 + directionHit / 网络错误恢复
- PredictionsSection：Tab 过滤（result URL 参数）、分页、四态、"未开始/进行中"细分徽章

## 7. 提交序列

1. 数据模型 + PredictionService（upsert 事务 + 命中比对 + 列表 SQL 过滤）
2. 后端 Controller + HTTP 契约测试
3. OpenAPI 契约
4. 独立并发测试脚本（含运行验证）
5. 前端 PredictSection（OD）
6. 前端 PredictionsSection（OD）
7. 全量验证 + 收尾

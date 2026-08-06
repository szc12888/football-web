# 014：每场首发闭环——实现计划

> Spec：`specs/014-lineup.md`（已批准）。数据：`.superpowers/sdd/lineup-data.mjs`（72 场小组赛真实首发，按球员名引用）+ `.superpowers/sdd/lineup-seed-block.txt`（已生成的内嵌 TS 数组代码，33KB）。
> 执行方式：subagent-driven。UI 手写（用户确认，不用 OD；复用 013 位置分组风格）。

## 关键上下文（勿偏离）

- `match_lineups(match_id, player_id)` 联合主键，`PRIMARY KEY (match_id, player_id)`，无额外列（is_starter 预留不做）。
- seed 语义：**INSERT OR IGNORE** 幂等；按名字匹配 `players.name` 解析 player_id（名字已与 013 squad seed 同源归一化，直接等值匹配即可）；只 seed 72 场小组赛（match_id 11..82），淘汰赛（83..114）不写。
- seed 位置：`DatabaseService.initialize` 内 squad seed 之后、`this.database = db` 之前；须在 `ALTER` 块之后（改库文件时注意保持既有顺序约定：ALTER 在最前）。
- 首发的球员必须都属于该场 home/away 队（seed 数据已保证，但 INSERT 前用名字→(team_id 匹配) 校验）。
- **性能红线（刚修的坑）**：seed 检查必须幂等且便宜——按 `(match_id, player_id)` 行数对比，不满足才重插；绝不允许"每启动全量重插"。沿用 squad seed 的"数量对比"模式但修正计数方式（用 `COUNT(*)` 与 `homeStarters.length + awayStarters.length` 比较，不要 split 字符串）。

## Task 1：后端数据层（seed + DDL）

1. `backend/src/entity/database.service.ts`：
   - 新增 `CREATE TABLE IF NOT EXISTS match_lineups (match_id INTEGER NOT NULL REFERENCES matches(id), player_id INTEGER NOT NULL REFERENCES players(id), PRIMARY KEY (match_id, player_id));` + 索引 `CREATE INDEX IF NOT EXISTS idx_match_lineups_player ON match_lineups(player_id);`
   - 嵌入 `lineupSeed`（从 `.superpowers/sdd/lineup-seed-block.txt` 复制，去掉文件头注释行）
   - seed 逻辑（squad seed 之后）：先 `SELECT COUNT(*) FROM match_lineups`；若 `=== 72*22` 且该场数量匹配则跳过；否则事务（BEGIN/COMMIT/ROLLBACK + ok 标志）内逐场：DELETE 该场旧行 → 按名解析 player_id（INNER JOIN players p ON p.name = ? AND p.team_id IN (homeId, awayId)）→ INSERT OR IGNORE 22 行。解析失败（名字找不到）时**记日志并跳过该场**（不能炸库）。
2. `scripts/verify-lineup-data.mjs`（参照 `scripts/verify-squad-data.mjs` 风格）：断言 72 场全部有 22 行、每场 11 主 11 客、player 都属于对应队、无重复。输出 PASS/FAIL 计数。
3. 验证：`npm run build --workspace backend` 后跑 `node --test backend/test/teams-players.api.test.mts`（确认既有 seed 幂等测试不回归——AC-07 的 created_at 快照断言会抓出重插），再手工 `node -e` 打开 dev 库确认 match_lineups 有 1584 行。

## Task 2：后端 API（Service + Controller + 契约测试 + OpenAPI）

1. `backend/src/service/lineup.service.ts`（仿 007 prediction.service 风格，`@Provide`）：
   - `getLineup(matchId): Promise<{ starters: Player[]; matchStatus: string }>`——match 不存在 404 `MATCH_NOT_FOUND`（复用 ERROR_CODES，如无则加）；JOIN players 按 position 顺序返回（`CASE position WHEN 'GK' THEN 0 ... END, number`）。
   - `updateLineup(matchId, starterPlayerIds)`——校验顺序（对照 008 的 IDOR 顺序原则）：
     ① match 存在 404；② status !== scheduled → 409 `MATCH_LINEUP_LOCKED`；③ 数组校验（Array.isArray、正整数、去重后 0-11 否则 400 `INVALID_LINEUP`）；④ 每个 playerId 属于该场 home/away 队（LEFT JOIN players + team_id IN (home,away)）否则 400 `PLAYER_NOT_IN_MATCH`；⑤ 事务：DELETE 该场 → INSERT（带 ok 标志 ROLLBACK）。
2. `backend/src/controller/lineup.controller.ts`：
   - `GET /api/matches/:id/lineup`（公开，无中间件）→ `{ data: { starters, matchStatus } }`
   - `PUT /api/admin/matches/:id/lineup`（requireRole("admin")）→ 201 `{ data: { starters } }`（或 200，按 004 admin 风格）
   - 注册路由（`src/config/config.default.ts` 或 framework 自动扫描——按 002 惯例，controller 目录自动扫描则无需改）。
3. `contracts/openapi.yaml`：新增 2 个 paths（MatchLineup GET 响应含 `Player[]` + matchStatus；PUT 请求 `{ starterPlayerIds: number[] }`、错误 400/401/403/404/409 结构）；确认 Player schema 已存在（013 已有）。
4. `backend/test/lineup.api.test.mts`（仿 predictions.api.test.mts 的 spawn 模式）：AC-01..AC-05 全覆盖（含 401/403、409、400、全量替换、幂等 seed 计数）。

## Task 3：前端（详情页展示 + admin 编辑）

1. **比赛详情页**（`frontend/src/app/matches/[id]/page.tsx`）：球队卡下方（或区域内）新增"该场首发"区：
   - 数据：RSC 服务端 fetch `GET /api/matches/{id}/lineup`（与既有详情页 fetch 合并 Promise.all）。
   - 渲染：有 starters 时显示主队 11 人 + 客队 11 人（复用 013 位置分组/号码徽章风格，球队卡内的紧凑布局）；无 starters 时显示"首发待定"占位（弱化样式）。
   - 不挤占预测区/评论区位置（放在球队卡区域内部）。
2. **admin 编辑**（`frontend/src/app/admin/matches/page.tsx` 或新增行内入口）：管理员在赛事详情页或 admin 比赛列表看到"编辑首发"按钮（仅 admin 可见——用 Header 登录态/`/api/auth/me` 角色判断），点击进入编辑表单：从该场两队球员中勾选 11 人（复选列表，按队分组），提交 `PUT`。错误处理：409 显示"比赛已开赛，首发已锁定"；400 显示校验错误。scheduled 之外禁用。
3. 组件测试：match-detail lineup 用例 + admin 编辑用例（mock fetch；覆盖有数据/空数据/409 分支）。

## Task 4：收尾（主 agent）

- 全量 `npm run check`（先停 dev）；verify-lineup-data.mjs 全过；spec 验收记录更新；提交信息 `feat(backend|frontend)(014): ...` 分块或合一。

## 派发说明

- Task 1+2 一个 subagent（后端，串行完成）；Task 3 一个 subagent（前端），与后端并行（前端 mock 数据不依赖后端实现）。
- 派发 prompt 必须包含：超时指示（长命令显式 timeout 参数，如 600000ms；单文件测试优先）；TDD 证据要求（先跑 RED 记录失败再 GREEN）；测试前 `npm run build --workspace backend`。

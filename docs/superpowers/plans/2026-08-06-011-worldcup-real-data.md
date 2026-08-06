# 011 世界杯真实赛果与点球决胜 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 2026 世界杯 seed 替换为真实赛果（48 队真实名单 + 104 场真实比分 + 冠军 Spain），matches 模型新增点球决胜三列，前端对阵图支持点球展示，预测区加醒目标注（防赌球误解）。

**Architecture:** 后端 matches 表加 `penalty_winner_team_id`/`penalty_home_score`/`penalty_away_score`（可空兼容）；`Match` interface/OpenAPI 同步；seed 数据从已解析的 `matches.json`（维基 wikitext 解析产物，48 队代码 + 104 场 + 4 点球）生成内嵌数据重写 `gen-worldcup-sql.mjs` + `database.service.ts`；前端对阵图高亮优先级 penalty winner > 比分，预测区加醒目提示。

**Tech Stack:** Midway.js + node:sqlite（后端）；Next.js 16 + React 19（前端）；node:test 契约测试；Node 脚本生成 SQL。

## Global Constraints

（来自 `specs/011-worldcup-real-data.md`，每任务隐含此节）

- **比分语义钉死**：`home_score/away_score` = 含加时最终比分（补时/加时进球计入）；点球大战进球不计入
- 点球三列同时 NULL 或同时非 NULL；有值时 `home_score = away_score`；`penalty_winner_team_id` 为 home/away 之一；点球比分 0-99
- 仅淘汰赛可有点球；预测命中 = 预测与含加时最终比分精确比对（点球列不参与）
- **预测区醒目标注**（防赌球误解）："本平台比分预测仅为娱乐互动玩法，不涉及任何真实博彩与资金交易；预测为含加时的最终比分，点球大战不计入比分"
- 真实数据一致性：48 队唯一、12 组各 6 场、淘汰赛 32 场（R32 16/R16 8/QF 4/SF 2/Final 1/Third Place 1）、点球胜者点球比分更高、冠军 Spain（Final 1-0 Argentina 含加时）
- 4 场点球：GER 1-1 PAR(p3-4)、NED 1-1 MAR(p2-3)、AUS 1-1 EGY(p2-4)、SUI 0-0 COL(p4-3)
- 提交：Conventional Commits；每任务后 `npm run format`

---

## 文件结构

- Modify: `backend/src/entity/database.service.ts` — matches 建表加 3 列 + seed 真实数据
- Modify: `backend/src/interface.ts` — Match 加 3 字段
- Modify: `backend/src/entity/match.service.ts` — 查询列加 3 字段 + mapMatch
- Modify: `contracts/openapi.yaml` — Match schema 加 3 字段
- Create: `backend/test/worldcup-real-data.api.test.mts` — 契约测试（AC-01/03/05/08）
- Modify: `scripts/gen-worldcup-sql.mjs` — 重写内嵌真实数据
- Create: `scripts/verify-worldcup-data.mjs` — 数据一致性断言（AC-02/07）
- Modify: `frontend/src/app/bracket/page.tsx` — 点球高亮 + 比分 + 徽章
- Modify: `frontend/src/components/PredictSection.tsx` — 醒目标注文案
- Create: `frontend/test/bracket-penalty.test.tsx` — 对阵图点球测试
- Modify: `frontend/test/predict-section.test.tsx` — 文案断言

执行分工：Task 1（后端模型）subagent；Task 2（seed 数据生成）主 agent Inline（解析数据上下文在会话内）；Task 3（前端）subagent；Task 4（收尾）主 agent。

---

### Task 1: 后端模型扩展（matches 3 列 + interface + service + OpenAPI + 契约测试）

**Files:**

- Modify: `backend/src/entity/database.service.ts`（matches 建表 DDL 加 3 列 + CHECK）
- Modify: `backend/src/interface.ts`（Match + 3 字段）
- Modify: `backend/src/entity/match.service.ts`（MatchRow + SELECT 列 + mapMatch）
- Modify: `contracts/openapi.yaml`（Match schema + 3 字段）
- Create: `backend/test/worldcup-real-data.api.test.mts`（AC-01/05/08）

**Interfaces:**

- Consumes: 无
- Produces: `Match` 含 `penaltyWinnerTeamId: number | null` / `penaltyHomeScore: number | null` / `penaltyAwayScore: number | null`；matches 表 3 新列（可空）

- [ ] **Step 1: 写失败测试（TDD RED）**

创建 `backend/test/worldcup-real-data.api.test.mts`（参照 `backend/test/predictions.api.test.mts` 骨架：spawn bootstrap.js + loginAs；测试内用 SQLite 直插点球比赛数据）：

```ts
// 骨架同 predictions.api.test.mts（startServer/stopServer/loginAs）
// 测试 1 (AC-01): 插入一场点球比赛（直接 UPDATE 现有 finished 比赛加 penalty 列），
//   GET /api/matches/{id} → penaltyWinnerTeamId/penaltyHomeScore/penaltyAwayScore 正确；
//   常规比赛 → 三字段 null
// 测试 2 (AC-05): 点球比赛（home=1 away=1）alice 预测 1-1 → result=hit（点球不参与）
// 测试 3 (AC-08): 新建临时旧结构库（无 penalty 列）→ 初始化后列存在（PRAGMA table_info）
```

> 注意：seed 尚未更新（Task 2），本任务用"现有 match + UPDATE 补 penalty 列"方式造点球数据（`UPDATE matches SET penalty_winner_team_id=?, penalty_home_score=?, penalty_away_score=? WHERE id=?`）——不依赖新 seed。

- [ ] **Step 2: 运行测试验证失败**

Run: `node --experimental-strip-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test backend/test/worldcup-real-data.api.test.mts`（backend cwd）
Expected: FAIL（penalty 列不存在 / 接口无字段）。

- [ ] **Step 3: 实现模型扩展**

`database.service.ts` matches 建表 DDL 追加（`CHECK(home_team_id <> away_team_id)` 之后）：

```sql
penalty_winner_team_id INTEGER NULL REFERENCES teams(id),
penalty_home_score INTEGER NULL,
penalty_away_score INTEGER NULL,
CHECK(
  (penalty_winner_team_id IS NULL AND penalty_home_score IS NULL AND penalty_away_score IS NULL)
  OR (penalty_winner_team_id IS NOT NULL AND penalty_home_score IS NOT NULL AND penalty_away_score IS NOT NULL)
),
CHECK(
  penalty_winner_team_id IS NULL
  OR penalty_home_score BETWEEN 0 AND 99
),
CHECK(
  penalty_winner_team_id IS NULL
  OR (penalty_home_score IS NOT NULL AND penalty_away_score IS NOT NULL
      AND penalty_winner_team_id IN (home_team_id, away_team_id))
)
```

`interface.ts` Match 追加：

```ts
penaltyWinnerTeamId: number | null;
penaltyHomeScore: number | null;
penaltyAwayScore: number | null;
```

`match.service.ts`：MatchRow 加 3 字段；两处 SELECT（list + findById）加列；mapMatch 映射。

`contracts/openapi.yaml` Match schema 加 3 字段（`type: [integer, "null"]` + description"点球大战胜者/点球比分，仅淘汰赛点球场次非 null"）。

> 注：旧库兼容——`CREATE TABLE IF NOT EXISTS` 不会给已存在的表加列。本仓库迁移策略：数据库初始化时检测列缺失则 ALTER（可放 database.service.ts 初始化尾部：`PRAGMA table_info(matches)` 检查 penalty_winner_team_id 不存在 → `ALTER TABLE matches ADD COLUMN ...` × 3）。这同时满足 AC-08（旧库升级幂等）。

- [ ] **Step 4: 运行测试验证通过**

Run: `node --experimental-strip-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test backend/test/worldcup-real-data.api.test.mts`（backend cwd）
Expected: PASS（AC-01/05/08）。

- [ ] **Step 5: 全量回归 + 提交**

Run: `npm run test --workspace backend`（带 timeout 600000；ECONNRESET 偶发重跑）
Expected: 全绿（原 106 + 新用例）。

```bash
git add backend/src/entity/database.service.ts backend/src/interface.ts backend/src/entity/match.service.ts contracts/openapi.yaml backend/test/worldcup-real-data.api.test.mts
git commit -m "feat(backend): add penalty shootout columns to match model"
```

---

### Task 2: seed 真实数据生成（gen-worldcup-sql.mjs 重写 + database.service.ts 更新 + 一致性验证）【主 agent】

**Files:**

- Create: `.superpowers/sdd/worldcup-data.mjs`（数据模块：48 队代码映射 + 104 场，从 `C:/Users/szc12/AppData/Local/Temp/opencode/wc/matches.json` 生成——主 agent 执行）
- Modify: `scripts/gen-worldcup-sql.mjs`（重写：import 数据模块 → 生成 teams/matches SQL）
- Modify: `backend/src/entity/database.service.ts`（seed 块：teams 5-52 真实名单 + matches 11-114 真实赛果 + penalty 列）
- Create: `scripts/verify-worldcup-data.mjs`（一致性断言：48 队/104 场/12×6/32 淘汰/4 点球/冠军 Spain）

**Interfaces:**

- Consumes: Task 1 的 matches 表新列
- Produces: 真实 seed 数据（AC-02/03/07）

- [ ] **Step 1: 生成数据模块**

主 agent 将 `matches.json`（104 场：stage/team1/team2/home/away/penHome/penAway/penWinner + 小组赛日期）转换为 `.superpowers/sdd/worldcup-data.mjs`：内嵌 `TEAM_CODES`（48 个，按代码排序映射到 teamId 5-52）、`GROUP_MATCHES`（72 场，按 Group A-L 顺序）、`KNOCKOUT_MATCHES`（32 场，R32→R16→QF→SF→Final→Third Place 顺序）、`DATES`（小组赛真实日期 + 淘汰赛月份日映射表）。

淘汰赛日期映射（从 RoundN 行提取的月份日）：`June 29`→`2026-06-29`、`July 19`→`2026-07-19` 等（主 agent 从 matches.json 与源 wikitext 核对后内嵌）。

- [ ] **Step 2: 重写 gen-worldcup-sql.mjs**

从数据模块生成 SQL：teams INSERT（id 5-52 真实名单）、matches INSERT（id 11-114，含 penalty 列，finished + 真实比分 + 真实日期 T12:00:00Z）。输出格式与现有脚本一致（stdout SQL 文本），保证 `node scripts/gen-worldcup-sql.mjs` 可运行。

- [ ] **Step 3: 更新 database.service.ts seed**

替换 tournament 2 的 teams（5-52）与 matches（11-114）INSERT 为真实数据（与 gen-worldcup-sql.mjs 同源——直接粘贴生成产物或从数据模块生成模板字符串）。**关键约束**：matches INSERT 必须含 penalty 三列（点球 4 场非 NULL）。

- [ ] **Step 4: 一致性验证脚本**

创建 `scripts/verify-worldcup-data.mjs`：spawn 后端（临时库）→ fetch `/api/matches?tournamentId=2&pageSize=100` → 断言：total=104；12 组各 6 场；淘汰赛 R32 16/R16 8/QF 4/SF 2/Final 1/Third Place 1；点球 4 场 penalty 字段正确（GER-PAR 3-4 winner=PAR）；冠军场 Final Spain 1-0 Argentina；`/api/standings` Group A 可渲染（积分与真实比分一致——抽查 Spain 小组）。

Run: `node scripts/verify-worldcup-data.mjs`
Expected: 全部断言 PASS。

- [ ] **Step 5: 全量回归 + 提交**

Run: `npm run test --workspace backend` + `npm run test --workspace frontend`（带 timeout；既有测试若依赖旧 seed 数据需适配——browse/match 测试用 match 1-6 示例杯不受影响；009 MCP 测试用 match 5 示例杯不受影响；008 评论 seed 用 match 1/2/11——**match 11 从"世界杯首战"变为真实世界杯首战（MEX 2-0 RSA），评论 seed 的 match_id=11 仍有效**）

```bash
git add scripts/gen-worldcup-sql.mjs scripts/verify-worldcup-data.mjs backend/src/entity/database.service.ts
git commit -m "feat(seed): use real 2026 world cup results with penalty data"
```

---

### Task 3: 前端对阵图点球展示 + 预测区醒目标注（subagent）

**Files:**

- Modify: `frontend/src/app/bracket/page.tsx`（点球高亮 + `（点球 3-4）` + 徽章）
- Modify: `frontend/src/components/PredictSection.tsx`（醒目标注）
- Create: `frontend/test/bracket-penalty.test.tsx`
- Modify: `frontend/test/predict-section.test.tsx`（文案断言）

**Interfaces:**

- Consumes: Task 1 的 Match 新字段（前端 types.ts 的 Match 需加 3 字段——`frontend/src/lib/types.ts` 同步）
- Produces: AC-04/AC-06

- [ ] **Step 1: types.ts 同步**

`frontend/src/lib/types.ts` Match 加：

```ts
penaltyWinnerTeamId: number | null;
penaltyHomeScore: number | null;
penaltyAwayScore: number | null;
```

- [ ] **Step 2: 对阵图点球逻辑（bracket/page.tsx）**

现有 `homeWon = hasScore && m.homeScore! > m.awayScore!` 改为：

```ts
const homeWon =
  hasScore &&
  (m.penaltyWinnerTeamId != null
    ? m.penaltyWinnerTeamId === m.homeTeamId
    : m.homeScore! > m.awayScore!);
const awayWon =
  hasScore &&
  (m.penaltyWinnerTeamId != null
    ? m.penaltyWinnerTeamId === m.awayTeamId
    : m.awayScore! > m.homeScore!);
```

比分展示（两处：卡片主比分 + 可能的小比分）追加点球：

```tsx
{
  m.penaltyHomeScore != null && m.penaltyAwayScore != null ? (
    <span className="text-[11px] text-slate-400">
      （点球 {m.penaltyHomeScore}-{m.penaltyAwayScore}）
    </span>
  ) : null;
}
```

点球胜者卡片加"点球晋级"徽章（emerald 风格小徽章，参照现有徽章样式）。

- [ ] **Step 3: 预测区醒目标注（PredictSection.tsx）**

表单上方（scheduled 分支表单区）加醒目提示条（rose 底或 amber 底，与普通说明文字区分）：

```tsx
<p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] font-medium leading-relaxed text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300">
  本平台比分预测仅为娱乐互动玩法，不涉及任何真实博彩与资金交易；预测为含加时的最终比分，点球大战不计入比分。
</p>
```

- [ ] **Step 4: 测试**

`frontend/test/bracket-penalty.test.tsx`：渲染对阵图数据（含 1 场点球 GER-PAR penalty 字段）→ 断言 PAR 高亮（胜者样式 class）、`（点球 3-4）` 文本、`点球晋级` 徽章；非点球场无徽章。
`frontend/test/predict-section.test.tsx`：scheduled 分支断言醒目标注文案可见（含"不涉及任何真实博彩与资金交易"）。

- [ ] **Step 5: 提交**

```bash
git add frontend/src/lib/types.ts frontend/src/app/bracket/page.tsx frontend/src/components/PredictSection.tsx frontend/test/bracket-penalty.test.tsx frontend/test/predict-section.test.tsx
git commit -m "feat(frontend): show penalty shootout in bracket and add betting disclaimer"
```

---

### Task 4: 全量验证 + 文档收尾（主 agent）

**Files:**

- Modify: `specs/011-worldcup-real-data.md`（验收记录）
- Modify: `AGENTS.md`（011 条目 + 关键决策）
- Modify: `.superpowers/sdd/progress.md`

- [ ] **Step 1: 全量门禁**

Run: `npm run format && npm run format:check` → 绿
Run: `npm run check`（前端 138 + 后端 106+ 新用例 + build；ECONNRESET 偶发重跑）
Run: `node scripts/verify-worldcup-data.mjs` → PASS（数据一致性证据）
Run: `npx playwright test`（E2E 15/15 回归；本地起前后端 dev）

- [ ] **Step 2: spec 验收记录 + AGENTS.md**

011 spec 填验收记录（提交区间、check 结果、verify 脚本输出、人工验收项）；AGENTS.md 加 011 条目 + 关键决策（比分语义=含加时最终比分、点球列 CHECK 约束、预测醒目标注、seed 真实数据来源）。

- [ ] **Step 3: 提交 + push**

```bash
git add specs/011-worldcup-real-data.md AGENTS.md
git commit -m "docs: mark 011 world cup real data verified and update handoff"
git push origin dev
```

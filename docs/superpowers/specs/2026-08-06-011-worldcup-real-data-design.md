# 011 世界杯真实赛果 + 点球决胜模型（设计稿）

> 日期：2026-08-06　项目：Project_A 足球赛事平台
> 状态：已确认　数据源：维基百科（2026 FIFA World Cup 已结束，代理抓取 wikitext 解析）

## 1. 目标

将 2026 世界杯 seed 数据（当前为随机推演）替换为**真实赛果**：真实 48 队名单与分组、104 场真实比分、真实冠军；并扩展数据模型支持**点球决胜**（常规平局时的晋级方与点球比分）。

## 2. 数据现状与差距

- 当前 seed：48 队（推测名单）+ 12 组 + 104 场随机比分推演（巴西 2-1 阿根廷夺冠）
- 真实数据：出线名单与推测**大不相同**（真实含 Bosnia/DR Congo/Cape Verde/Curacao/Haiti/Iraq/Jordan/New Zealand/Panama/Uzbekistan 等；无 Chile/Peru/Ukraine/Wales 等）；冠军 Spain 1-0 Argentina（加时）
- 真实 104 场：72 小组 + 32 淘汰（R32 16 / R16 8 / QF 4 / SF 2 / Final 1 / Third Place 1）
- **4 场点球决胜**（常规平局）：GER 1-1 PAR（p3-4）、NED 1-1 MAR（p2-3）、AUS 1-1 EGY（p2-4）、SUI 0-0 COL（p4-3）

## 3. 点球决胜数据模型（用户确认：晋级方 + 点球比分）

### matches 表新增 3 列（Migration）

```sql
ALTER TABLE matches ADD COLUMN penalty_winner_team_id INTEGER NULL REFERENCES teams(id);
ALTER TABLE matches ADD COLUMN penalty_home_score INTEGER NULL;
ALTER TABLE matches ADD COLUMN penalty_away_score INTEGER NULL;
CHECK: 三列同时 NULL 或同时非 NULL；有值时 home_score = away_score（点球只发生在常规平局）
```

- 语义：`penalty_winner_team_id` = 点球晋级方（home/away 之一）；`penalty_home/away_score` = 点球比分
- 仅淘汰赛 finished 场次可非 NULL；小组赛恒 NULL

### API 契约

- `Match` interface + OpenAPI `Match` schema 新增：`penaltyWinnerTeamId: number | null`、`penaltyHomeScore: number | null`、`penaltyAwayScore: number | null`
- 所有返回 Match 的端点自动携带（browse/standings 不受影响；bracket 前端用）

### 前端对阵图（/bracket）

- 高亮逻辑：`penaltyWinnerTeamId` 存在时高亮该队（替代 `homeScore > awayScore` 判定）
- 比分展示：常规比分 + 点球比分，如 `1-1（点球 3-4）`
- 点球胜者卡片加"点球晋级"徽章

### 预测命中

- 点球场预测比对仍按**常规比分**（predictions 逻辑不变；预测 1-1 对 GER-PAR 即命中）

## 4. 数据生成

- `scripts/gen-worldcup-sql.mjs` 重写：内嵌解析出的真实数据（48 队 + 104 场 + 4 点球），输出 SQL
- `backend/src/entity/database.service.ts` seed：球队 id 5-52 全换真实名单；matches id 11-114 全换真实赛果 + 点球列
- 解析产物（`matches.json`）作为生成依据，脚本内联数据（可读性优先，不依赖外部文件）
- 日期：小组赛真实日期（2026-06-11 ~ 06-24）；淘汰赛用真实月份日（如 July 19 → 2026-07-19），统一 T12:00:00Z 时隙

## 5. 测试

- 后端契约测试：bracket/match 响应含 penalty 字段（点球场返回正确 winner/比分）；平局无点球列 null
- 前端组件测试：对阵图点球高亮 + "（点球 3-4）"文案 + 点球晋级徽章
- 一致性验证：48 队唯一、104 场无重复、12 组各 6 场、点球胜者点球比分更高、积分榜/对阵图可渲染

## 6. 边界（不做）

- 不展示点球进球明细/红黄牌等（仅比分 + 晋级方）
- 不改预测命中逻辑（常规比分比对）
- 不动示例杯（tournament 1）数据

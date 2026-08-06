# 018：赛事级球员模型（players 解绑 + tournament_players）

> 状态：设计已批准，待实现
> 关联事项：015/016 让球队/比赛可动态管理后，球员仍是"球队级共享名单"——同一支球队在不同赛事的大名单不同（世界杯巴西 26 人 vs 美洲杯巴西 23 人），共享名单无法表达。本 spec 将球员改造为**全局档案 + 赛事级参赛关联**，与球队模型（teams + tournament_teams）对称。
> 上游依赖：无（015/016/014 在本 spec 内联动改造）。

## 目标

球员一人一条全局档案；参赛关系（在哪个赛事、哪个队、号码、位置、首发标记）独立存关联表。跨赛事复用档案、跨赛事跨队伍参赛都能表达；球队详情页按赛事分组展示名单。

## 用户故事

作为管理员，我希望"2025 世界杯"的巴西和"2026 世界杯"的巴西拥有各自独立的 26 人名单（互不干扰），同时梅西在多个赛事出现时能共享同一档案。

## 范围

- 数据模型：`players` 解绑（仅 id/name 档案）+ 新表 `tournament_players`
- seed 迁移：世界杯 1248 人 → 档案 + 关联行（tournament_id=2）；红狼 11 人 → 关联行（tournament_id=1）；014 lineup seed 名字解析加赛事过滤
- 015 球员 CRUD 改造：建球员 = 档案 combobox 选择（复用/新增）；编辑 = 关联行属性；删除级联不变
- 016 players 导入：加 `id` 键（-1=新建档案 / 数字=复用档案 + id/name 双校验）
- 014 lineup 校验：首发球员须属于该场比赛的 (赛事, 队伍)
- 浏览端：`GET /api/players` 加 q 搜索（带参赛摘要）与 tournamentId 过滤；`GET /api/teams/:id` 球员按赛事分组
- 前端：球队详情页按赛事分组（去首发/替补分类）；比赛详情页球队卡取该赛事名单；admin 球队管理页显示球员 id + 建球员 combobox
- OpenAPI + 全部相关测试更新

## 非目标

- 球员详情页/出场记录（019 单独 spec）
- 全局球员浏览页（019 单独 spec）
- 旧库数据迁移（用户确认：直接重建新库格式，无历史手动数据）
- 比赛级首发模型（014 match_lineups 不变）

## 数据模型

```
players（全局档案）
  id INTEGER PK AUTOINCREMENT
  name TEXT NOT NULL              -- 允许重名（id 是身份）
  created_at

tournament_players（参赛关联，核心新表）
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id)
  team_id INTEGER NOT NULL REFERENCES teams(id)
  player_id INTEGER NOT NULL REFERENCES players(id)
  number INTEGER NOT NULL         -- 赛事级号码
  position TEXT NOT NULL CHECK(position IN ('GK','DF','MF','FW'))
  is_starter INTEGER NOT NULL DEFAULT 0   -- 赛事级首发标记（原 013 快照语义）
  created_at
  UNIQUE(tournament_id, team_id, number)
  -- 注意：同一档案可在多赛事多队伍出现（UNIQUE 不含 player_id）
```

`players` 表删除 team_id/number/position/is_starter 列（新库直接按新结构建；旧库按用户确认直接重建，不写迁移）。

## 业务规则

- BR-01：**档案复用规则（表单）**——015 建球员表单输入名字后，combobox 列出全局同名档案（摘要 = 该档案所有参赛记录的 赛事/队伍/号码/位置，数据源 `GET /api/players?q=` 的 summary，**摘要强制完整携带**见 BR-07）+"新增球员（创建新档案）"选项；选已有档案 → 只建关联行；选新增 → 建档案 + 关联行。**系统不做自动判定，由管理员选择**。
- BR-02：**档案复用规则（导入）**——players 导入条目带 `id` 键：`-1` = 新建档案（即使已有同名也新建）；具体数字 = 复用该档案，校验 ①id 存在（否则该条 error"档案不存在"）②name 与档案名一致（否则该条 error"id 与名字不匹配"）；校验失败整体 400 不落库（对齐 016 BR-07）。
- BR-03：**幂等**——(tournament_id, team_id, number) 已存在 → skipped（无论 id 是 -1 还是数字）；幂等键优先于 id 语义。
- BR-04：**015 创建/编辑**——createPlayer 必带 tournamentId + teamId；号码冲突按 (tournament, team, number)；PATCH 拒绝 tournamentId/teamId 变更（同 015 现有规则）；改名直接改档案名，允许重名、不查重、不合并。
- BR-05：**删除**——删除档案：若存在关联行 → 409 `PLAYER_IN_USE`（提示级联）；`?cascade=1` 事务内删除顺序（不可逆，仅管理员可执行）：
  1. `match_lineups`（该球员在所有比赛中的首发记录）
  2. `tournament_players`（所有赛事关联行）
  3. `players`（档案）
     015 删除 API 文档（OpenAPI description + admin 前端确认文案）须醒目警告："`?cascade=1` 会清除该球员全部历史首发记录，不可恢复"。删除关联行（从某赛事名单移除）= PATCH 不提供（用 015 删除球员整档；或提供"移除参赛"？——**本 spec 不做单条关联行移除**，见非目标）。
- BR-06：**014 lineup 校验**——updateLineup 校验每个 playerId：存在 tournament_players 行 (match.tournament_id, match.home_team_id, player_id) 或 (match.tournament_id, match.away_team_id, player_id)，否则 400 `PLAYER_NOT_IN_MATCH`。
- BR-07：**浏览端**——
  - `GET /api/players` 语义（明确约定）：
    - **teamId 单独传** → 返回 `tournament_players` **关联行列表（不去重）**，每个条目含 `tournamentId`（含赛事名）——同一档案在多个赛事的关联行各占一条，前端可直接按赛事分组渲染，无需二次请求；
    - **tournamentId + teamId 同传** → 仅返回该赛事该队伍的关联行（0-26 行）；
    - **q** → 按名字模糊搜**全局档案**，返回每个档案的**完整参赛摘要** `summary: [{ tournamentId, tournamentName, teamId, teamName, number, position, isStarter }]`——**摘要始终强制携带**（即使 q 不传也返回 summary 数组），保证 combobox 选项始终有上下文（赛事名/队名/号码/位置），管理员不会盲目选择；
    - 与 `GET /api/teams/:id` 的按赛事分组结构保持一致，减少前后端认知负担。
  - `GET /api/teams/:id` 的 `players` 字段：改为按赛事分组 `[{ tournamentId, tournamentName, players: Player[] }]`（Player 带 number/position/isStarter，来自关联行）。
- BR-08：**seed**——世界杯 1248 人：players 档案（重名如巴西两个 Danilo 各建档案）+ tournament_players 关联（tournament_id=2, 各队, number/position/is_starter）；红狼 11 人挂 tournament_id=1；014 lineup seed 名字→player_id 解析加 `tournament_id=2` 过滤（防跨赛事误配）。
- BR-09：**数据自愈**——013 squad seed 自愈逻辑改为按 (tournament_id, team_id) 计数 tournament_players（期望值不变）；014 lineup 幂等逻辑不变（match_lineups 引用 player_id）。

## Contract 影响

- 结论：修改（players 相关 schema 重构 + 新表）+ 新增（q 搜索能力在既有端点）。
- OpenAPI：Player schema 调整（去 teamId?——Player 保留 teamId 语义改为"关联行队伍"？**Player schema 改为关联行视角**：id=player_id, name, teamId, number, position, isStarter + tournamentId）；TeamDetail.players 改为分组结构；GET /api/players 参数扩展。
- 迁移：无（新库直接重建，用户确认）。

## 验收标准

- **AC-01**：新库启动——players 档案 1248+11 条（含两个 Danilo 档案）、tournament_players 1259 行；014 lineup 1584 行正常解析。
- **AC-02**：`GET /api/teams/:id`（如巴西）返回按赛事分组的球员（世界杯组 26 人）；红狼返回示例赛事组 11 人。
- **AC-03**：015 建球员（选已有档案）→ 只新增关联行，档案数不变；选"新增"→ 档案 +1 且关联行 +1。
- **AC-04**：015 同 (tournament, team, number) 冲突 → 409 `PLAYER_NUMBER_TAKEN`。
- **AC-05**：016 players 导入 id=-1 → 新建档案（已有同名也新建）；id=具体数字且 name 匹配 → 复用档案仅加关联行；id 不存在 → 400 该条 error"档案不存在"；name 不匹配 → 400 该条 error"id 与名字不匹配"；整体不落库。
- **AC-06**：016 导入幂等——同 (tournament, team, number) 重复导入 skipped。
- **AC-07**：014 首发编辑——选中跨赛事引错的球员（不属于该场比赛赛事）→ 400 `PLAYER_NOT_IN_MATCH`。
- **AC-08**：015 删除被引用的档案 → 默认 409 `PLAYER_IN_USE`，`?cascade=1` → 204（关联行 + match_lineups + 档案全清）。
- **AC-09**：`GET /api/players?q=梅西` → 返回档案 + 参赛摘要（赛事/队伍/号码/位置）。
- **AC-10**：前端球队详情页——按赛事分组显示名单（组标题"赛事名 · N 人"），无首发/替补分组。
- **AC-11**：admin 球队管理页球员列表显示 id；建球员弹窗为 combobox（同名档案 + 摘要 + 新增选项）。

## 验证映射

| AC          | 验证方式                       | 命令或可复现步骤                                                                                     | 结果 |
| ----------- | ------------------------------ | ---------------------------------------------------------------------------------------------------- | ---- |
| AC-01/02/09 | API / Contract Test + 数据脚本 | teams-players 7/7 + verify-squad-data 10/10（档案 1259 + 关联行 1259 + 双 Danilo 档案 + q 搜索摘要） | 通过 |
| AC-03..08   | API / Contract Test            | team-player-crud 12/12、import 10/10、lineup 7/7（016 id 三态、014 跨赛事 400、级联顺序）            | 通过 |
| AC-10/11    | 前端组件测试                   | team-detail 10、admin-teams 14、match-detail 13、lineup-editor 7（46/46）                            | 通过 |
| 全量        | npm run check                  | lint + format + test + build                                                                         | 通过 |

## 验收记录

- 实现：dev 直做 + subagent。提交：后端 `dea94bf`、前端 `a58e5d5`。
- 数据层主 agent 完成（subagent 三次零产出后调整策略）：players 档案表 + tournament_players 关联表 + squad seed 重写（每元组建档案、自愈按 (tournament, team) 计数、旧档案按名字+未占用顺序复用）+ lineup 解析 JOIN 赛事过滤。
- 实际修复：016 导入 `profileByName` 缺 name 列导致"id 与名字不匹配"误判（SELECT id → SELECT id, name）。
- 关键决策落地：档案重名允许（两个 Danilo 各建档案）；015 建球员 combobox（同名档案摘要 + 新增选项）；016 导入 id 键（-1 新建 / 数字复用 + id/name 双校验）；删除级联顺序 match_lineups → tournament_players → players（?cascade=1）；GET /api/players teamId=关联行不去重 / q=档案+summary；GET /api/teams/:id players 按赛事分组；前端球队详情页按赛事分组（去首发/替补）。
- 存量修复：favorites/predictions 测试 mock 补 penalty 字段（011 遗留 tsc 错误）。
- `npm run check`：通过（后端 151 + 前端 203 + build + format:check）。
- 人工验收：待执行。
- 已知限制：同名档案跨赛事复用靠人判断（表单 combobox / 导入 id 显式）；不提供"单条关联行移除"（删除走 015 整档删除）。

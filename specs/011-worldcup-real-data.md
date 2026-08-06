# 011：世界杯真实赛果与点球决胜

> 状态：设计已批准，待实现
> 关联事项：seed 数据真实化（2026 世界杯已结束）+ 点球决胜数据模型扩展；数据源维基百科 wikitext 解析。

## 目标

2026 世界杯 seed 数据替换为真实赛果（48 队真实名单与分组、104 场真实比分、真实冠军 Spain），并扩展 matches 模型支持点球决胜（常规平局时的晋级方与点球比分），对阵图正确呈现。

## 用户故事

作为球迷用户，我希望平台展示真实的 2026 世界杯赛果（含点球决胜的完整信息），以便积分榜、对阵图与预测命中反映真实世界结果。

## 范围

- matches 表新增 3 列：`penalty_winner_team_id` / `penalty_home_score` / `penalty_away_score`（Migration + CHECK）
- `Match` interface + OpenAPI `Match` schema 新增 3 字段（所有返回 Match 的端点自动携带）
- 前端对阵图：点球高亮（按 penaltyWinnerTeamId）+ `（点球 3-4）` 比分展示 + "点球晋级"徽章
- **预测区醒目标注**（防赌球误解）：比分预测仅为娱乐互动、不涉及真实博彩与资金交易；预测为含加时的最终比分、点球大战不计入
- `scripts/gen-worldcup-sql.mjs` 重写（内嵌真实数据）+ `database.service.ts` seed 更新（球队 5-52、比赛 11-114）
- 契约测试 + 前端组件测试 + 数据一致性验证

## 非目标

- 点球进球明细、红黄牌等比赛详情
- 预测命中逻辑变更（代码不变：预测 == 含加时最终比分即命中；点球列不参与比对）
- 示例杯（tournament 1）数据变更

## 业务规则

- BR-01：点球列三值同时 NULL 或同时非 NULL；有值时 `home_score = away_score`（点球仅发生在含加时后的平局）。
- BR-02：`penalty_winner_team_id` 必须为 home_team_id 或 away_team_id 之一；点球比分 0-99 整数。
- BR-03：仅淘汰赛（stage 为 Round of 32 起）可有点球；小组赛恒 NULL。
- BR-04：前端对阵图高亮优先级：`penalty_winner_team_id` > 常规比分判定；点球场显示 `（点球 3-4）` 与"点球晋级"徽章。
- BR-05：**比分语义钉死**——`home_score/away_score` 为含加时赛的最终比分（补时与加时进球计入；点球大战进球不计入）；预测命中 = 预测与含加时最终比分精确比对（点球列不参与）。
- BR-06：**预测区醒目标注**——预测表单区域显示醒目提示文案："本平台比分预测仅为娱乐互动玩法，不涉及任何真实博彩与资金交易；预测为含加时的最终比分，点球大战不计入比分"。
- BR-07：真实数据一致性——48 队唯一、12 组各 6 场、淘汰赛 32 场轮次结构正确、点球胜者点球比分更高、冠军 Spain。

## Contract 影响

- 结论：变更（兼容性扩展）。
- 理由：`Match` schema 新增 3 个可选字段（null 默认），既有消费者不受影响；无路径/方法变更。
- OpenAPI operation：`Match` schema（被 GET /api/matches、/api/matches/{id}、/api/bracket、收藏/预测列表引用）。
- 迁移 / 废弃安排：新列可空，向后兼容。

## 验收标准

- **AC-01**：给定点球决胜比赛（GER 1-1 PAR 点球 3-4），当 `GET /api/matches/{id}` 或 `/api/bracket` 时，响应含 `penaltyWinnerTeamId: PAR 的 teamId`、`penaltyHomeScore: 3`、`penaltyAwayScore: 4`；常规比赛三字段为 null。
- **AC-02**：给定全部 seed 数据，`/api/matches?tournamentId=2` 共 104 场；12 组各 6 场；淘汰赛 R32 16 / R16 8 / QF 4 / SF 2 / Final 1 / Third Place 1。
- **AC-03**：积分榜按真实比分计算（Spain 小组赛积分正确）；对阵图冠军为 Spain（Final 1-0 Argentina 含加时）。
- **AC-04**：前端对阵图点球场（GER vs PAR）高亮 PAR + 显示 `1-1（点球 3-4）` + "点球晋级"徽章；非点球场无徽章。
- **AC-05**：预测命中按**含加时最终比分**——对 GER-PAR 预测 `{homeScore:1, awayScore:1}` 完赛后 result=hit（点球 3-4 不参与比对）；对决赛预测 0-0（实际含加时 1-0）result=miss。
- **AC-06**：预测区显示醒目提示文案（含"不涉及任何真实博彩与资金交易"与"含加时的最终比分"），样式醒目（与普通说明文字区分）。
- **AC-07**：`scripts/gen-worldcup-sql.mjs` 输出与 `database.service.ts` seed 一致（同一数据源）；空库启动后数据与 AC-02 一致。
- **AC-08**：Migration 幂等——旧库（已有 matches 数据）升级后点球列存在且既有数据不受影响。

## 验证映射

| AC          | 验证方式            | 命令或可复现步骤                                                                                   | 结果 / 证据 |
| ----------- | ------------------- | -------------------------------------------------------------------------------------------------- | ----------- |
| AC-01/03/05 | API / Contract Test | `npm run test --workspace backend`（worldcup-real-data.api.test.mts 3 用例，全量 109）             | 通过        |
| AC-02/07    | 数据一致性脚本      | `node scripts/verify-worldcup-data.mjs`（17/17 PASS：48 队/104 场/12×6/32 淘汰/4 点球/冠军 Spain） | 通过        |
| AC-04/06    | 前端组件测试        | `npm run test --workspace frontend`（bracket-penalty.test.tsx + predict-section 文案；全量 142）   | 通过        |
| AC-08       | Migration 幂等      | worldcup-real-data.api.test.mts AC-08 用例（旧结构库升级列存在）                                   | 通过        |
| 全量        | npm run check       | lint + format + test + build（一次全绿）+ E2E 15/15                                                | 通过        |

## 验收记录

- 实现计划：`docs/superpowers/plans/2026-08-06-011-worldcup-real-data.md`（4 任务完成）。提交区间（dev）：Task 1 `95e9bfe..4a7fffe`（penalty 三列 + Match/BracketMatch interface + OpenAPI + ALTER 兼容 + 3 契约测试），Task 2 `4a7fffe..aa29232`（真实 seed 48 队 + 104 场 + verify 脚本），Task 3+fix `aa29232..0cddc93`（前端对阵图点球 + 预测醒目标注 + BracketService 遗漏修复），seed 引用同步 `8e37b55`（Brazil 球员 team 5→11、帮助页/文档 teamId、评论文案、AGENTS.md）。
- 数据源：维基百科 wikitext（12 分组页 + knockout stage 页，代理抓取 + 括号配对解析）；104 场含加时最终比分 + 4 场点球（GER 1-1 PAR p3-4 / NED 1-1 MAR p2-3 / AUS 1-1 EGY p2-4 / SUI 0-0 COL p4-3）；冠军 Spain 1-0 Argentina（加时）。
- 数据一致性：`node scripts/verify-worldcup-data.mjs` → RESULT: 17 passed, 0 failed。
- `npm run check`：通过（前端 142 + 后端 109 + build + format:check）。E2E 15/15。
- 人工验收：待执行（/bracket 点球高亮与（点球 3-4）、/standings 真实积分、预测区醒目标注、比赛详情点球字段）。
- 已知限制：点球仅存比分与晋级方（无进球明细）；预测命中按含加时最终比分（点球不参与）；旧库 ALTER 不追加 CHECK 约束（应用层约定 + 新库 DDL 有 CHECK）；players 演示数据仅红狼与 Brazil（id 11）。

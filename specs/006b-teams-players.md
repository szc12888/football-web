# 006b：球队归属、球员与球队卡

> 状态：设计已批准，待实现
> 关联事项：Project_A 补充块；依赖 002 数据地基 + 006 收藏（Team 轻量语义）；为 007 预测提供球队维度数据。

## 目标

球队按赛事归属（多对多，根治同名球队无法区分）；新增球员数据并在球队详情页与比赛详情页展示；比赛详情页增加球队信息卡（含所属赛事与近期战绩）。

## 用户故事

作为球迷，我希望按赛事浏览球队、查看球队的球员名单，并在比赛详情页看到两队信息（所属赛事、近期战绩），以便快速了解对阵双方。

## 范围

- `tournament_teams` 多对多关联表（球队归属赛事）
- `players` 表（11 人 × 2 演示队 seed，其余队空）
- `GET /api/teams/{id}` 响应增强为 `TeamDetail`（含 tournaments + players）
- 新增 `GET /api/tournaments/{id}/teams`（赛事球队分页列表）、`GET /api/players?teamId=`（球队球员）
- 前端：球队详情页球员区 + 所属赛事、比赛详情页球队卡（赛事 + 近期 3 场战绩 + 球员名单）、`/teams` 列表页赛事筛选
- OpenAPI：TeamDetail/Player/PlayerPosition schemas + 2 新 paths + `/api/teams/{id}` 响应增强

## 非目标

- 球员详情页（无独立页）、球员统计（进球/出场）、转会/合同
- 球队简介长文、logo 上传
- 同名球队的"合并"管理（多对多已从标识层面解决，不做管理 UI）

## 业务规则

- BR-01：`tournament_teams` 联合主键 `(tournament_id, team_id)` 防重复关联；seed 幂等（INSERT OR IGNORE）。
- BR-02：`players.position` 枚举 `GK/DF/MF/FW`；`number` 队内唯一（UNIQUE(team_id, number)）；排序 `GK→DF→MF→FW` 再按 number。
- BR-03：`TeamService.findById` 保持返回轻量 `Team`（收藏校验/列表依赖）；`findDetail(id)` 返回 `TeamDetail`（含 tournaments + players）。轻量/聚合分离，不得让详情变重污染轻量路径。
- BR-04：`GET /api/teams/{id}` 响应 `{ data: TeamDetail }`；404 `TEAM_NOT_FOUND` 不变。
- BR-05：`GET /api/tournaments/{id}/teams` 分页信封 `{ data: Team[], pagination }`，数据来自 tournament_teams JOIN teams；400 非法 id、404 `TOURNAMENT_NOT_FOUND`。
- BR-06：`GET /api/players?teamId=` teamId 必填正整数；无分页全量 `{ data: Player[] }`；缺/非法 400；无球员队返回空数组（不 404）。
- BR-07：近期战绩不建端点，前端复用 `/api/matches?teamId=&status=finished&pageSize=3` 读时计算。
- BR-08：收藏内嵌 team、/teams 列表、MatchListSection 继续用轻量 `Team`（Team schema 不变）。
- BR-09：UI 全部经 Open Design 设计；沿用平台设计语言（emerald-600、卡片 accent 条、暗色、无 emoji）。

## Contract 影响

- 结论：兼容性增强 + 新增。
- 理由：`/api/teams/{id}` 响应从 Team 扩展为 TeamDetail（extends Team，全字段保留，响应变大非破坏）；2 个新公开只读端点；Team schema 不动。
- OpenAPI operation：`GET /api/tournaments/{id}/teams`、`GET /api/players`、`GET /api/teams/{id}`（响应增强）。
- 迁移 / 废弃安排：不适用。

## 验收标准

- **AC-01**：给定教学队 id=1，当 `GET /api/teams/1` 时，响应 `data` 含 Team 全部原字段 + `tournaments` 数组（含赛事 1）+ `players` 数组（11 人，按 GK/DF/MF/FW 排序）。
- **AC-02**：给定世界杯队 id=5，当 `GET /api/teams/5` 时，`tournaments` 含赛事 2；给定未 seed 球员的队 id=6，`players` 为空数组。
- **AC-03**：给定不存在 id，当 `GET /api/teams/999` 时，响应 404 `TEAM_NOT_FOUND`。
- **AC-04**：当 `GET /api/tournaments/1/teams` 时，响应 200 + 4 队分页信封；`GET /api/tournaments/2/teams?page=1&pageSize=12` 时 total=48。
- **AC-05**：当 `GET /api/tournaments/999/teams` 时，响应 404 `TOURNAMENT_NOT_FOUND`；`/api/tournaments/abc/teams` 400 `INVALID_QUERY`。
- **AC-06**：当 `GET /api/players?teamId=1` 时，响应 200 `{ data: Player[11] }` 按位置排序；`/api/players`（缺 teamId）与 `teamId=abc` 400 `INVALID_QUERY`。
- **AC-07**：给定二次启动，`tournament_teams` 与 `players` 行数不变（seed 幂等）。
- **AC-08**：既有测试全部通过（收藏/bracket/standings/list 对 Team 轻量语义无感知）。

## 前端验收

- **AC-F1**：球队详情页展示"球员名单"区（按位置分组 + 号码 + 姓名 + 位置徽章）；无球员队显示"暂无球员数据"。
- **AC-F2**：球队详情页展示"所属赛事"chips，点击跳转赛事页。
- **AC-F3**：比赛详情页展示两队信息卡（队名链接进球队页 + 简称 + 所属赛事 chips + 近期 3 场战绩 W/D/L 徽章 + 球员名单）。
- **AC-F4**：`/teams` 列表页赛事下拉筛选（URL tournamentId 同步），选择后调 `/api/tournaments/{id}/teams`；未选显示全部。
- **AC-F5**：三处 UI 均经 Open Design 设计，暗色模式适配，四态齐全。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                          | 结果 / 证据 |
| --------- | ------------------- | ----------------------------------------- | ----------- |
| AC-01/02  | API / Contract Test | GET /api/teams/1,5,6 断言 TeamDetail 字段 | 通过        |
| AC-03     | API / Contract Test | /api/teams/999 404                        | 通过        |
| AC-04     | API / Contract Test | tournament teams 分页 4 队 / 48 队        | 通过        |
| AC-05     | API / Contract Test | 404 + 400 校验                            | 通过        |
| AC-06     | API / Contract Test | players 排序 + 参数校验                   | 通过        |
| AC-07     | Service Test        | 二次启动幂等                              | 通过        |
| AC-08     | 全量回归            | npm run check                             | 通过        |
| AC-F1..F5 | 前端组件测试 + E2E  | vitest + Playwright                       | 通过        |

## 验收记录

- 实现计划：`docs/superpowers/plans/2026-08-05-006b-teams-players.md`（7 任务全部完成）。提交区间（dev 分支）：Task 1-3 `073a6b3..0ab25eb`（数据模型 + 端点 + OpenAPI），Task 4-6 `cad6c05..51218c2`（三处 OD UI），修复 `bc5b4c1`（AC-07 幂等测试）、`4606eb6`（近期战绩降序）、`a6943ff`（seed 空库守卫）。
- `npm run check`：通过（lint + test + build + format:check）。后端 82 契约测试（+6 teams-players）+ 前端 103（team-detail 4 + match-detail 7 + teams-page 9 覆盖 AC-F1..F5）。
- 人工验收：`/teams` 赛事筛选 → 球队详情页球员名单/赛事 chips → 比赛详情页球队卡（战绩/球员）→ 空球员队显示占位。
- 已知限制：球员仅 2 演示队各 11 人（其余队空）；"近期战绩"取该队全部完赛按 kickoffAt 降序前 3（pageSize=100 拉全量前端排序，无专用排序参数）。

# 017：新建赛事与比赛（表单化）

> 状态：设计已批准，待实现
> 关联事项：015 让球队可动态管理、016 支持批量导入比赛；本 spec 补上**表单化单条新建**——管理员创建新赛事（如"2025 世界杯"）并在其下用现有球队创建比赛。世界杯等既有赛事保持只读语义（不阻止写入，但推荐自建赛事）。

## 目标

管理员可在 admin 页面表单化创建新赛事和比赛（选现有球队配对），新建比赛立即出现在赛程列表、积分榜、预测区。

## 用户故事

作为管理员，我希望创建一个"2025 世界杯"赛事并添加比赛（红狼 vs 蓝鹰），以便承载自定义赛事数据，无需写 JSON 导入。

## 范围

- `POST /api/admin/tournaments`（admin）：创建赛事
- `POST /api/admin/matches`（admin）：创建比赛（scheduled 起步；自动关联赛事球队）
- 前端：admin 赛况管理页（/admin/matches）加"新建比赛"弹窗（内含赛事选择 + 快捷新建赛事）
- OpenAPI + 契约测试 + 组件测试

## 非目标

- 删除/编辑赛事（赛事改名/删除后续版本；016 导入已覆盖批量）
- 直接创建 finished/in_progress 比赛（比分录入走既有 004 流程；新建一律 scheduled）
- 创建时带比分/点球

## 业务规则

- BR-01：全部 admin 端点（未登录 401 / 非 admin 403）。
- BR-02：**新建赛事** `POST /api/admin/tournaments`——body `{ name(必填 1-100), year?(字符串), country?(字符串) }`；name 已存在 → 409 `TOURNAMENT_NAME_TAKEN`；返回 201 `{ data: Tournament }`。
- BR-03：**新建比赛** `POST /api/admin/matches`——body `{ tournamentId(必填且存在，否则 404 TOURNAMENT_NOT_FOUND), homeTeamId/awayTeamId(必填且存在，否则 404 TEAM_NOT_FOUND；两者相同 400 INVALID_MATCH), kickoffAt(必填合法 ISO 时间 400 INVALID_MATCH), stage?/round?(可选字符串) }`；status 固定 scheduled（body 传 status 且非 scheduled → 400 INVALID_MATCH）。
- BR-04：重复校验——同 (tournamentId, homeTeamId, awayTeamId, kickoffAt) 已存在 → 409 `MATCH_DUPLICATE`（与 016 导入幂等键一致）。
- BR-05：创建成功后自动 `INSERT OR IGNORE` 两队进 `tournament_teams`（积分榜读时计算依赖该表；已关联则跳过）。
- BR-06：新比赛立即生效——赛程列表（含赛事详情页）、积分榜（读时计算）、预测区（scheduled 可预测）可见。

## Contract 影响

- 结论：新增 2 个 admin 端点；公开端点不变。
- OpenAPI operation：POST /api/admin/tournaments、POST /api/admin/matches。
- 迁移 / 废弃安排：不适用。

## 验收标准

- **AC-01**：未登录/非 admin 调 2 端点 → 401/403。
- **AC-02**：admin 创建赛事 → 201，`GET /api/tournaments` 可见；重名创建 → 409 `TOURNAMENT_NAME_TAKEN`。
- **AC-03**：admin 创建比赛（tournamentId + 两队 + kickoffAt）→ 201 scheduled；`GET /api/matches?tournamentId=` 可见。
- **AC-04**：同 (tournamentId, homeTeamId, awayTeamId, kickoffAt) 重复创建 → 409 `MATCH_DUPLICATE`。
- **AC-05**：校验——主客同队 / kickoffAt 非法 / status 非 scheduled / tournamentId 或 teamId 不存在 → 400/404。
- **AC-06**：创建比赛后 `GET /api/tournaments/{id}/teams` 包含该两队（tournament_teams 自动关联）；`GET /api/standings?tournamentId=` 出现两队行（读时计算）。
- **AC-07**：前端——赛况管理页"新建比赛"弹窗：赛事下拉 + 快捷新建赛事（name/year/country）、主客队下拉（现有球队）、开赛时间、阶段/轮次；创建成功刷新列表；409 提示；表单校验（必填/主客不同）。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                                                          | 结果 / 证据 |
| --------- | ------------------- | ------------------------------------------------------------------------- | ----------- |
| AC-01..06 | API / Contract Test | `create-match.api.test.mts` 6/6（含 004 录入联动验证 standings 出现两队） | 通过        |
| AC-07     | 前端组件测试        | create-match-modal 10 + admin-match-page +2（12/12）                      | 通过        |
| 全量      | npm run check       | lint + format + test + build                                              | 通过        |

## 验收记录

- 实现：dev 直做（spec `1578281` → 后端 `918afde` → 前端 `ed1de1d`）。
- 关键决策：createMatch 用 `BEGIN IMMEDIATE` 事务（插 match + 两队 INSERT OR IGNORE tournament_teams 统一提交）；kickoffAt 校验统一在 service 层抛 `INVALID_MATCH`；AC-06 积分榜验证走"建 scheduled → 004 PATCH 完赛 → standings 出现两队"（顺带验证与 004 联动，未直建 finished）；前端主客同队校验用"下拉互斥过滤 + 提交按钮禁用兜底"。
- `npm run check`：通过（后端 142 + 前端全量 + build + format:check）。
- 人工验收：待执行（admin 新建赛事 → 新建比赛 → 赛程/积分榜/预测可见）。
- 已知限制：新建比赛不支持 finished/in_progress 直建（走 004 录入）；赛事删除/改名后续版本。

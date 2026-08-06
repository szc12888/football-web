# 015：球队与球员 CRUD

> 状态：设计已批准，待实现
> 关联事项：平台从 seed 死数据走向可动态管理——管理员可增改删球队/球员；与 016（文件导入）互补（CRUD 单条、导入批量）。删除球员需处理 014 match_lineups 引用。

## 目标

管理员可创建、修改、删除球队与球员；删除被引用的数据时给出明确错误并支持级联确认；浏览端（球队列表/详情/球员分组）自动反映变更。

## 用户故事

作为管理员，我希望手动新增一支球队和球员，修改队名/球员号码，删除不再需要的球员/球队，以便数据管理与真实情况一致。

## 范围

- 球队 CRUD（admin）：`POST /api/admin/teams`、`PATCH /api/admin/teams/:id`、`DELETE /api/admin/teams/:id`
- 球员 CRUD（admin）：`POST /api/admin/players`、`PATCH /api/admin/players/:id`、`DELETE /api/admin/players/:id`
- 删除引用校验：球队被 matches/tournament_teams 引用、球员被 match_lineups 引用 → 409 明确错误；球员级联（`?cascade=1` 清 match_lineups 再删）
- 浏览端零改动（公开端点自动反映）；admin 前端页面（球队/球员管理入口）
- OpenAPI + 契约测试

## 非目标

- 球队的赛事归属管理（tournament_teams 维护不在本 spec——由 016 导入/既有 seed 管理）
- 批量导入（016 单独 spec）
- 删除比赛/赛事（本 spec 不做）
- 球员换队（球员创建后 team_id 不可变更——删除重建；PATCH 不接受 teamId 变更）

## 业务规则

- BR-01：全部 admin 端点（未登录 401 / 非 admin 403）。
- BR-02：**创建球队** `POST /api/admin/teams`——body `{ name, shortName?, logoUrl? }`；`name` 必填 1-100 字符；同名 409 `TEAM_NAME_TAKEN`；返回 201 `{ data: Team }`。
- BR-03：**更新球队** `PATCH /api/admin/teams/:id`——404 `TEAM_NOT_FOUND`；可更新 name/shortName/logoUrl（部分更新）；改名撞名 409；返回 200 `{ data: Team }`。
- BR-04：**删除球队** `DELETE /api/admin/teams/:id`——404；被 matches（home/away）或 tournament_teams 引用 → 409 `TEAM_IN_USE`（不级联，无 cascade 选项）；成功 204。
- BR-05：**创建球员** `POST /api/admin/players`——body `{ teamId, name, position(GK/DF/MF/FW), number(1-99 整数), isStarter? }`；teamId 不存在 404 `TEAM_NOT_FOUND`；同队号码冲突 409 `PLAYER_NUMBER_TAKEN`；返回 201 `{ data: Player }`。
- BR-06：**更新球员** `PATCH /api/admin/players/:id`——404 `PLAYER_NOT_FOUND`；可更新 name/position/number/isStarter（部分更新；不接受 teamId）；号码冲突 409；返回 200 `{ data: Player }`。
- BR-07：**删除球员** `DELETE /api/admin/players/:id`——404；被 match_lineups 引用且未带 `?cascade=1` → 409 `PLAYER_IN_USE`（message 提示"该球员存在于首发名单，确认后级联清除"）；带 `?cascade=1` → 事务内清 match_lineups 引用 + 删球员，成功 204。
- BR-08：校验顺序（对照 008 IDOR 原则）：查存在 404 → 业务校验 409 → 执行。
- BR-09：浏览端公开端点（`GET /api/teams`、`GET /api/teams/:id`、`GET /api/players?teamId=`、详情页球员分组）自动反映 CRUD 变更，无需额外同步。

## Contract 影响

- 结论：新增 6 个 admin 端点（cookieAuth + admin 角色）；公开端点不变。
- OpenAPI operation：POST/PATCH/DELETE /api/admin/teams、POST/PATCH/DELETE /api/admin/players。
- 迁移 / 废弃安排：不适用。

## 验收标准

- **AC-01**：未登录/非 admin 调任意 CRUD 端点 → 401/403。
- **AC-02**：admin POST 创建球队 → 201，`GET /api/teams` 列表可见新队。
- **AC-03**：重复队名创建 → 409 `TEAM_NAME_TAKEN`；PATCH 改名撞名同样 409。
- **AC-04**：PATCH 更新球队（改 shortName）→ 200 且公开端点反映。
- **AC-05**：DELETE 未被引用的球队 → 204，列表消失；被 matches 引用的球队（如红狼）→ 409 `TEAM_IN_USE`。
- **AC-06**：POST 创建球员（挂已有队）→ 201，`GET /api/players?teamId=` 出现新球员；同队号码冲突 → 409 `PLAYER_NUMBER_TAKEN`。
- **AC-07**：PATCH 球员（改号码/位置）→ 200 反映；PATCH 换 teamId → 400 拒绝。
- **AC-08**：DELETE 未被引用球员 → 204；被 match_lineups 引用（如某场首发）→ 默认 409 `PLAYER_IN_USE`，带 `?cascade=1` → 204 且该场首发行同步清除（`GET /api/matches/{id}/lineup` 少一人）。
- **AC-09**：字段校验——name 空/超长、number 非整数/越界、position 非法 → 400。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                                                                         | 结果 / 证据 |
| --------- | ------------------- | ---------------------------------------------------------------------------------------- | ----------- |
| AC-01..09 | API / Contract Test | `team-player-crud.api.test.mts` 10/10（含级联 409→cascade 204、换 teamId 400、404 矩阵） | 通过        |
| 前端      | 组件测试            | admin-teams-page 11 + header +2（18/18）                                                 | 通过        |
| 全量      | npm run check       | lint + format + test + build                                                             | 通过        |

## 验收记录

- 分支 feat/015-team-player-crud（spec `e69e28b` → 后端 `df219de` → 前端 `100136d` → format `fd863d9`），已合并 dev。
- 关键决策：createTeam 未传 shortName 默认取 name（列 NOT NULL）；PATCH 空 body 400（对齐 minProperties 约定）；删除球员本地移除不 refetch（204 后本地即服务端状态）；管理页单页 pageSize=100。
- 语义：删除球员被 match_lineups 引用默认 409 `PLAYER_IN_USE` + 中文提示，`?cascade=1` 事务清首发再删；删除球队被 matches/tournament_teams 引用 409 `TEAM_IN_USE`（不级联）；球员不可换队（PATCH 拒绝 teamId 变更）。
- `npm run check`：通过（后端 128 + 前端全量 + build + format:check）。
- 人工验收：待执行（admin 建队/建球员、删除被引用球员的级联确认）。
- 已知限制：删除球队不级联；球员换队需删除重建。

# 016：赛事数据文件导入

> 状态：设计已批准，待实现
> 关联事项：平台从 seed 死数据走向可动态管理——管理员通过本地 JSON 文件批量导入赛事/球队/球员/比赛；与 015（球队球员 CRUD）互补（导入批量、CRUD 单条）。

## 目标

管理员通过上传本地 JSON 文件，按类型批量导入赛事、球队、球员、比赛数据；格式校验 + 引用校验 + 错误逐条报告，全部合法才落库（事务）；重复导入幂等。

## 用户故事

作为管理员，我希望把一份比赛数据文件导入系统，以便快速搭建/更新赛事数据，而无需逐条录入。

## 范围

- 4 个导入端点（type 参数区分）：`POST /api/admin/import?type=tournaments|teams|players|matches`
- 格式：JSON 数组（每类型一个顶层数组；players/matches 用名称引用 team/tournament）
- 校验：字段必填/类型/枚举；引用存在（队名/赛事名解析）；号码同队唯一；比分与状态一致性
- 事务落库：全部合法才写入；错误逐条报告（条目序号 + 字段 + 原因）
- 幂等：按业务键去重（已存在跳过）
- 前端：admin 导入页（粘贴 JSON 或选本地文件 + 校验结果展示）
- OpenAPI + 契约测试

## 非目标

- 外部实时 API 对接（用户已澄清：本地文件导入）
- 球队/球员单条 CRUD（015 单独 spec）
- 导入进度条/断点续传（文件小，同步处理）
- 删除类导入（导入只做新增/更新，删除走 015 CRUD）

## 业务规则

- BR-01：仅 admin 可调导入端点（未登录 401 / 非 admin 403）。
- BR-02：`type` 白名单 `tournaments|teams|players|matches`，非法 400 INVALID_QUERY；body 为 JSON 数组（顶层），非数组/空 400。
- BR-03：**tournaments 导入**——必填 `name`；可选 `year`/`country`；按 name 去重（已存在跳过）。
- BR-04：**teams 导入**——必填 `name`；可选 `shortName`/`logoUrl`；按 name 去重。
- BR-05：**players 导入**——必填 `teamName`（须存在于库，否则该条错误）+ `name` + `position`(GK/DF/MF/FW) + `number`(1-99 整数)；可选 `isStarter`(默认 false)；同队号码唯一（含库内既有球员，冲突该条错误）；按 (teamId, number) 去重。
- BR-06：**matches 导入**——必填 `tournamentName`（库内存在）+ `homeTeam`/`awayTeam`（库内存在且不同）+ `kickoffAt`（合法 ISO 时间）；可选 `stage`/`round`/`status`(默认 scheduled)/`homeScore`/`awayScore`/`penaltyWinnerTeam`/`penaltyHomeScore`/`penaltyAwayScore`；状态一致性（finished 必有双方比分；scheduled 比分必须空；点球列三值同时有/无且 winner 是 home/away 之一、常规平局）；按 (tournamentId, homeTeamId, awayTeamId, kickoffAt) 去重。
- BR-07：**事务**——每条记录独立校验；全部合法才统一落库（任一非法则整体 400 + 错误清单，不产生部分写入）。
- BR-08：响应 `{ imported: { tournaments: n, teams: n, players: n, matches: n }, skipped: n, errors: [{ index, field, message }] }`；成功 201。
- BR-09：导入数据立即生效（浏览/积分/对阵/详情可见）；不触发任何已有数据的重算（积分/对阵读时计算）。

## Contract 影响

- 结论：新增。
- 理由：4 个 admin 写端点（cookieAuth + admin 角色）；公开端点不受影响。
- OpenAPI operation：`POST /api/admin/import`（type 参数）。
- 迁移 / 废弃安排：不适用。

## 验收标准

- **AC-01**：未登录/非 admin 调导入端点 → 401/403。
- **AC-02**：`type=teams` 导入合法 JSON（2 队）→ 201，`imported.teams=2`；重复导入同文件 → `skipped=2`、库内仍 2 队（幂等）。
- **AC-03**：`type=players` 导入球员（teamName 关联已存在队）→ 201；teamName 不存在 → 400 + 该条错误（index + message），整体不落库。
- **AC-04**：`type=players` 同队号码冲突（与库内既有球员）→ 400 + 错误条。
- **AC-05**：`type=matches` 导入比赛（队/赛事存在）→ 201，比赛以 scheduled 出现，浏览列表可见；finished 带比分 → 积分/对阵生效（读时计算）。
- **AC-06**：`type=matches` 状态一致性违规（finished 无比分 / scheduled 带比分）→ 400 + 错误条。
- **AC-07**：`type=tournaments` 导入新赛事 → 201；前端首页/赛事列表可见。
- **AC-08**：body 非数组 / type 非法 → 400 INVALID_QUERY。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                                                                                               | 结果 / 证据 |
| --------- | ------------------- | -------------------------------------------------------------------------------------------------------------- | ----------- |
| AC-01..08 | API / Contract Test | `import.api.test.mts` 8/8（401/403、幂等 skipped、引用错误不落库、号码冲突、比赛状态一致性、非数组/非法 type） | 通过        |
| 前端      | 组件测试            | admin-import-page 8 + header +2（17/17）                                                                       | 通过        |
| 全量      | npm run check       | lint + format + test + build                                                                                   | 通过        |

## 验收记录

- 分支 feat/016-import（spec `e6a3c26` → 后端 `709a044` → 前端 `85ebdd4`），已合并 dev。
- 关键决策：校验先行 + `BEGIN IMMEDIATE` 事务统一落库（任一非法整体 400 不产生部分写入）；业务键幂等（tournaments/teams 按 name、players 按 (teamId,number)、matches 按 (tournamentId,homeTeamId,awayTeamId,kickoffAt)）；players 幂等 vs 号码冲突调和（同 (teamId,number) 名字一致 skipped、不一致报号码冲突）；`bodyParser.strict=false`（JSON 标量 body 走业务校验而非 HTML 400，auth 回归确认无影响）；400 响应 = 标准错误信封 + `error.errors` 扩展。
- 前端：4 类型 tab + JSON 文本域 + file input（FileReader，非 multipart）+ 查看示例 + 成功计数卡片 + 逐条错误列表；前端仅校验 JSON 语法与顶层数组，空数组/业务校验交后端。
- `npm run check`：通过（后端 136 + 前端全量 + build + format:check）。
- 人工验收：待执行（admin 导入页粘贴 JSON → 校验报告 → 数据生效）。
- 已知限制：导入为新增优先（存在跳过，不更新既有记录）；无外部 API 对接。

# 017 修正：赛事管理闭环（新建赛事独立化 + 阶段锁定 + 阶段下拉 + 晋级过滤 + 管理球队）

> 状态：设计已批准，待实现（在既有 017 基础上增量修正）
> 关联事项：017 已实现"新建赛事/新建比赛"后端；本 spec 修正前端入口、补阶段锁定与晋级过滤；依赖 018（赛事球队/名单模型）——018 完成后实施。
> 与 018 的关系：32 强候选 = 该赛事球队（tournament_teams，由"管理球队"入口维护）；16 强起的候选 = 上轮胜者（读 matches）。

## 目标

管理员完整运营一个自建赛事：新建赛事 → 管理赛事球队 → 建小组赛（阶段自由文本）→ 建淘汰赛（阶段枚举 + 候选过滤防选错队）→ 阶段开赛后锁定（防篡改赛程）；真实赛果（世界杯）天然写保护。

## 用户故事

作为管理员，我希望创建"2025 世界杯"：选 48 队进赛事，建小组赛和淘汰赛（建 16 强时下拉只剩 32 强胜者，不会选错队），小组赛一旦开踢就不能再加小组赛，但 8 强可以照常录入。

## 范围

- 新建赛事独立弹窗（前端；后端 `POST /api/admin/tournaments` 已实现）
- 阶段锁定：createMatch + 016 导入 matches 同锁（409 `MATCH_STAGE_LOCKED`）
- 阶段下拉化：新建比赛弹窗 stage 枚举（小组赛自由文本 / 32强 / 16强 / 8强 / 半决赛 / 决赛 / 三四名）
- 晋级过滤：新端点 `GET /api/tournaments/{id}/qualified-teams?stage=` + 前端主客队下拉过滤
- 赛事侧"管理球队"入口（勾选全局球队加入/移除赛事）
- **赛况管理二级界面**（017b 补充）：`/admin/matches` = 赛事列表（搜索 + 新建赛事 + 删除赛事 + 进入赛事）→ 点击进入 `/admin/matches/[id]` = 该赛事比赛管理（状态/阶段筛选 + 搜索 + 新建比赛 + 编辑首发 + 删除比赛 + 管理赛事球队）
- **删除比赛**（017b 补充）：`DELETE /api/admin/matches/:id`——事务清理该场全部依赖（首发/预测/评论/留痕/收藏），不影响球队/球员档案
- **删除赛事**（017b 补充）：`DELETE /api/admin/tournaments/:id`——事务清理该赛事全部比赛与关联行，**不影响球队/球员全局档案**
- OpenAPI + 契约测试 + 组件测试

## 非目标

- 赛程自动生成（出线规则因赛事而异，不做出线计算）
- 修改/删除已建比赛（004/015 之外的编辑能力）
- 小组赛出线计算（32 强候选 = 赛事球队，不做"前 N 名 + 第三名比较"）

## 业务规则

- BR-01：**阶段枚举**——新建比赛 stage 取值：小组赛（自由文本，长度 1-100）或淘汰赛枚举（`Round of 32`/`Round of 16`/`Quarterfinals`/`Semifinals`/`Final`/`Third Place`）。前端下拉预设；后端 createMatch 校验（非法 → 400 `INVALID_MATCH`）；016 导入 matches 的 stage 同样校验（淘汰赛枚举、小组赛自由文本）。
- BR-02：**阶段锁定**——createMatch 校验：目标 stage（字符串**精确相等**）存在 `status IN ('in_progress','finished')` 的比赛 → 409 `MATCH_STAGE_LOCKED`（message"该阶段比赛已开始，无法新增"）。**锁定语义**：小组赛自由文本（如"小组赛 A 组"与"小组赛 B 组"）是不同的字符串，**互不锁定**——A 组开赛不影响 B 组新建（符合不同小组独立进行的实际需求）；淘汰赛枚举（如 `Round of 16`）同一赛事下所有该轮比赛共享同一 stage 字符串，**任意一场开赛即锁定整个轮次**（一轮比赛同时段进行，语义正确）。stage 为 NULL/空串归"无阶段"桶，同规则。016 导入 matches 同锁（同校验，命中 → 该条 error + 整体 400 不落库）。
- BR-03：**晋级过滤端点**——`GET /api/tournaments/{id}/qualified-teams?stage=`（公开或 admin？——公开，浏览端复用无妨）：
  - 候选按 stage 轮次判定：`Round of 32` = 该赛事 tournament_teams 全部球队；`Round of 16` = `Round of 32` 已 finished 比赛胜者；`Quarterfinals` = `Round of 16` 胜者；`Semifinals` = `Quarterfinals` 胜者；`Final` = `Semifinals` 胜者；`Third Place` = `Semifinals` finished 比赛**败者**（两场半决赛的负方）。
  - 上一轮存在未 finished 比赛 → 响应带 `pendingCount`（未定球队数）与 `pendingMessage`（"还有 N 场上轮比赛未录比分，晋级球队未确定"）。
  - 胜者判定：finished 且 home_score > away_score → 主队胜；反之客队胜；**常规平局且有点球列 → penalty_winner_team_id 为胜者**（`penalty_winner_team_id` 列已存在——011 在 matches 表新增，Contract 中 Match schema 已声明，无需再加字段；前端/后端胜者判定均以此字段为准）；无点球平局（如小组赛）→ 不计入候选（淘汰赛不存在无点球平局，兜底不计）。
  - 返回 `{ data: { teams: Team[], pendingCount, pendingMessage } }`。
- BR-04：**前端过滤**——新建比赛弹窗主客队下拉：默认候选 = 端点返回的 teams；提供"全部赛事球队"切换。**交互细节**：
  - 候选 → 全部：下拉立即扩展，**无需重新请求**（前端缓存 tournament_teams 全量）；
  - 全部 → 候选：若 `pendingCount > 0` 应**重新请求**晋级端点（可能有新比赛完赛，候选集合更新）；
  - 从"全部"选中非候选球队：后端 createMatch **不校验**（只要球队在该赛事 tournament_teams 中即可），但前端加**弱提示**"该球队可能未晋级，请确认是否匹配实际对阵"（非阻塞）；
  - 有 pendingCount > 0 → 显示提示条；候选为空 → 空态提示（如"还没有可选的晋级球队"）。
- BR-05：**管理球队入口**——admin 端点：`GET /api/admin/tournaments/{id}/teams`（该赛事已选球队）+ `PUT /api/admin/tournaments/{id}/teams`（body `{ teamIds: number[] }` 全量替换 tournament_teams，校验 teamId 存在否则 404）。**级联风险**：全量替换时，**被移除的球队若已被该赛事下某场比赛引用**（matches.home_team_id 或 away_team_id）→ 409 `TEAM_IN_USE`，提示"该球队已被比赛引用，无法从赛事移除"（需先处理相关比赛）；前端"管理球队"弹窗保存前提示"移除球队将同时清空该球队在本赛事中的所有参赛记录"（知悉后果，非确认弹窗级别）。前端：赛事详情页（admin 可见）或赛况管理页"管理球队"弹窗：勾选全局球队（搜索 + 已选列表），保存全量替换。
- BR-06：**新建赛事独立化**——前端独立弹窗（赛事名/年份/国家，复用 CreateMatchModal 内快捷逻辑抽出）；创建成功出现在赛事列表与新建比赛弹窗的赛事下拉。

## Contract 影响

- 结论：新增（2 个 admin 端点 + 1 个公开候选端点）+ 修改（createMatch/import 的 stage 校验与 409）。
- OpenAPI：POST /api/admin/tournaments（已有）、POST /api/admin/matches（已有，加 MATCH_STAGE_LOCKED + stage 枚举约束）、GET/PUT /api/admin/tournaments/{id}/teams、GET /api/tournaments/{id}/qualified-teams。
- 迁移：无。

## 验收标准

- **AC-01**：未登录/非 admin 调管理球队端点 → 401/403；`PUT /api/admin/tournaments/{id}/teams` 全量替换 → 该赛事球队列表更新；teamId 不存在 404。
- **AC-02**：`GET /api/tournaments/{id}/qualified-teams?stage=Round of 32` 返回该赛事全部球队。
- **AC-03**：建 32 强比赛（含真实赛果点球：如 Germany vs Paraguay 点球 Paraguay 胜）→ 录比分后 `stage=Round of 16` 候选 = 32 强胜者（Paraguay 等）；上轮未录完 → pendingCount > 0。
- **AC-04**：`stage=Third Place` 候选 = 半决赛败者（两场半决赛负方），非胜者。
- **AC-05**：createMatch stage 非枚举（如"XX"）→ 400；小组赛自由文本（如"小组赛 A 组"）→ 201。
- **AC-06**：目标 stage 已有 in_progress/finished 比赛 → 新建该 stage 比赛 409 `MATCH_STAGE_LOCKED`；其他 stage 不受影响（201）。
- **AC-07**：016 导入 matches——stage 非法 → 该条 error 整体 400；目标 stage 已开赛 → 该条 error 整体 400。
- **AC-08**：前端——赛况管理页"新建赛事"独立入口 + 弹窗创建成功；新建比赛弹窗阶段下拉预设 + 主客队候选过滤 + "全部赛事球队"切换 + 候选不全提示 + 409 文案。
- **AC-09**（017b 补充）：`/admin/matches` 赛事列表——名称搜索过滤（`/api/tournaments?q=`）；行含"进入管理"（跳转 `/admin/matches/[id]`）与"删除赛事"（确认后 204）；未登录/非 admin 跳转。
- **AC-10**（017b 补充）：`/admin/matches/[id]` 该赛事比赛管理——按 `tournamentId` 过滤比赛；状态筛选（全部/scheduled/in_progress/finished）+ 阶段筛选（该赛事既有 stage 下拉）+ 搜索（数字=比赛 id / 文字=球队名，复用 012 语义）；新建比赛（自动带该赛事）/ 编辑首发 / 删除比赛；赛事名标题 + "管理赛事球队"入口。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                                                    | 结果 |
| --------- | ------------------- | ------------------------------------------------------------------- | ---- |
| AC-01..07 | API / Contract Test | tournament-closed-loop.api.test.mts 4/4 + create-match/import 回归  | 通过 |
| AC-08     | 前端组件测试        | create-match-modal 8 + tournament-manage-teams 6 + admin-match 回归 | 通过 |
| 全量      | npm run check       | lint + format + test + build                                        | 通过 |

## 验收记录

- 实现：dev 直做（后端 + 前端）。提交：后端 `3faea3a`、前端 `04da97f`。
- 关键决策落地：阶段枚举（淘汰赛精确匹配，大小写近似视为拼写错误 400——`isKnockoutStageIntent`）；阶段锁定（目标 stage 存在 in_progress/finished → 409 MATCH_STAGE_LOCKED，小组赛字符串精确互不锁、淘汰赛枚举全场次共享、无 stage 桶；016 导入同锁该条 error 整体 400）；晋级过滤端点（32 强=赛事球队；16 强起=上轮 finished 胜者；Third Place=半决赛败者；点球胜者判定 penalty_winner_team_id；pendingCount 提示）；管理球队全量替换（移除被比赛引用球队 → 409 TEAM_IN_USE 带提示）；前端阶段下拉 + 候选过滤 + 全部切换 + pending 提示 + 新建赛事独立弹窗（TournamentFormModal）+ 管理球队弹窗（ManageTeamsModal 支持先选赛事）。
- 测试适配：import AC-05 从 Group A 改 Group C（017b 锁定使 Group A 不可导入——预期行为变化）。
- `npm run check`：通过（后端 151 + 前端 203 + build + format:check）。
- 人工验收：待执行。
- 已知限制：小组赛出线不自动计算（32 强候选 = 赛事球队）；晋级过滤是辅助（允许手动选全部赛事球队）。
- 人工验收：待实现后执行。
- 已知限制：小组赛出线不自动计算（32 强候选 = 赛事球队）；晋级过滤是辅助（允许手动选全部赛事球队）。

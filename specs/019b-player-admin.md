# 019b：独立球员管理（admin 侧）——档案 CRUD + 参赛关联管理

> 状态：设计已批准，待实现
> 关联事项：018 解绑后球员为全局档案（弱连接球队/赛事），015 管理入口藏在球队页（按队展开），**档案无关联行时无处可编辑**。本 spec 提供独立 `/admin/players` 管理页：全局档案列表、新增/编辑档案（姓名/照片）、参赛关联管理（显示关联球队、新增/删除关联）、删除档案（级联）。
> 依赖：019a 的 `photo_url` 列与 `PhotoAvatar`（本 spec 复用）；015 的 create/update/remove 既有端点扩展 photoUrl。

## 目标

管理员在独立页面管理全部球员档案（含无参赛关联的档案）：搜索、新增、编辑姓名/照片、管理每个档案的参赛关联（赛事+队伍+号码+位置+首发）、级联删除。

## 用户故事

作为管理员，我希望在"球员管理"页搜索某位球员档案，编辑他的姓名与照片，为他在某赛事某队伍添加/移除参赛记录；即使他没有关联任何球队，也能找到并编辑。

## 范围

- **`tournament_players` 表加 `id INTEGER PRIMARY KEY AUTOINCREMENT`**（018 建表无独立主键；SQLite 不能 ALTER 加 PK → 扩展 018 的 legacy 重建检测：tournament_players 无 id 列 → DROP 重建；UNIQUE(tournament_id, team_id, number) 保留）
- `GET /api/admin/players`（admin，分页 + q 姓名搜索，返回档案 + summary + photoUrl）
- `DELETE /api/admin/player-links/:linkId`（admin）：按**关联行 id** 移除单条参赛关联，**档案保留**；404 `PLAYER_LINK_NOT_FOUND`——**不用 (player_id, tournament_id, team_id) 组合定位**（同一档案同赛事同队可有多条不同号码关联行，组合无法唯一定位）
- 015 扩展：createPlayer/updatePlayer 支持 `photoUrl`（可选，不校验格式）；返回 Player 带 photoUrl
- `/admin/players` 页（Header admin 菜单"球员管理"入口，与"球队管理"并列）：
  - 列表：搜索（防抖）+ 分页 + PhotoAvatar + 姓名 + 关联数（N 项参赛）+ 四态
  - 行操作：**新增档案**（独立按钮，表单：姓名/照片/可选首次关联）/ **编辑**（姓名/照片）/ **参赛关联**（弹窗）/ **删除**（确认 + cascade=1 说明）
  - 参赛关联弹窗：当前关联列表（linkId + 赛事·队伍 #号码 位置 首发徽章，赛事/队伍可跳转）+ 添加关联（赛事下拉 → **队伍下拉仅加载该赛事 tournament_teams**（复用 `GET /api/admin/tournaments/:id/teams`；无球队显示"该赛事暂无球队，请先管理赛事球队"）→ 号码/位置/首发 → createPlayer 带 playerId）+ 每行移除（确认 → DELETE player-links/:linkId）
- `/admin/teams` 球队页球员表单加"照片链接"输入（与独立页共用 015 端点）
- OpenAPI + 契约测试 + 组件测试

## 非目标

- 批量操作（多选删除/批量加关联）
- 照片上传（仅链接）
- 公开侧球员管理（019a 浏览只读）

## 业务规则

- BR-01：全部 admin（401/403）。
- BR-02：`GET /api/admin/players`——page/pageSize（上限 100/默认 20）+ q；响应 `{ data, pagination }`；每条含 id/name/photoUrl/summary（完整）。
- BR-03：**新增档案**——复用 015 createPlayer 的"不传 playerId"路径（建档案 + 可选首次关联）；已有同名允许（018 规则：表单 combobox 场景由人判断，管理页直接新建）。
- BR-04：**编辑**——复用 015 updatePlayer（name/photoUrl/number/position/isStarter；拒绝 tournamentId/teamId 变更）。
- BR-05：**移除关联**——`DELETE /api/admin/player-links/:linkId`：关联行不存在 404 `PLAYER_LINK_NOT_FOUND` → 删除关联行（match_lineups 引用**不**受影响——首发引用的是 player_id，与关联行独立；**移除后档案无关联行也保留**）；204。
- BR-06：**添加关联**——复用 015 createPlayer 带 playerId；号码冲突 409 `PLAYER_NUMBER_TAKEN`；**前端队伍下拉按所选赛事过滤**（仅该赛事 tournament_teams，防选入未参赛队伍；赛事无球队时提示先管理赛事球队）。
- BR-07：**删除档案**——复用 015 removePlayer（默认 409 `PLAYER_IN_USE`；`?cascade=1` 事务清 match_lineups + 关联行 + 档案）。
- BR-08：photoUrl 可选、不校验格式（契约同 019a BR-04：相对/绝对 URL 均可，仅存储不校验，无上传无 XSS 面）；渲染用 019a PhotoAvatar 兜底。
- BR-09：列表"关联数"仅显示数字（N 项参赛），**不做悬浮摘要**（详情在参赛关联弹窗内，YAGNI）。

## Contract 影响

- 结论：新增（GET /api/admin/players、DELETE links）+ 修改（015 Player schema 加 photoUrl）。
- OpenAPI：/api/admin/players（GET 分页）、/api/admin/players/{id}/links（DELETE，query tournamentId/teamId）、Player.photoUrl；错误码 PLAYER_LINK_NOT_FOUND。
- 迁移：无（photo_url 在 019a 已加列）。

## 验收标准

- **AC-01**：401/403；`GET /api/admin/players?q=&page=` → 分页 + summary + photoUrl。
- **AC-02**：新增档案（含照片链接）→ 201；列表可见；无关联也能搜到。
- **AC-03**：编辑姓名/照片 → 200 反映。
- **AC-04**：添加关联（带 playerId）→ 201；号码冲突 409。
- **AC-05**：移除关联（`DELETE /api/admin/player-links/:linkId`）→ 204；该档案无关联后仍可在列表搜到（档案保留）；不存在的关联 404 `PLAYER_LINK_NOT_FOUND`。
- **AC-06**：删除档案 → 默认 409，cascade=1 204（级联清首发+关联+档案）。
- **AC-07**：前端——/admin/players 列表（搜索/分页/四态）、新增/编辑表单（含照片链接）、参赛关联弹窗（添加/移除/跳转）、Header admin 菜单"球员管理"入口；/admin/teams 球员表单含照片输入。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                                                                            | 结果 |
| --------- | ------------------- | ------------------------------------------------------------------------------------------- | ---- |
| AC-01..06 | API / Contract Test | player-admin-019b.api.test.mts 6/6（分页+q+photoUrl+linkId 删除+404+档案保留+首发引用保留） | 通过 |
| AC-07     | 前端组件测试        | admin-players-page 13 + header +2 + admin-teams +1（40/40）                                 | 通过 |
| 全量      | npm run check       | lint + format + test + build                                                                | 通过 |

## 验收记录

- 实现：subagent-driven（前后端并行，TDD）。提交：数据层（tournament_players 加 id 主键）`2138d6b`、后端 `51b1e91`、前端 `39e1ca5`。
- 关键决策落地：`GET /api/admin/players`（分页+q+summary 按 tp.id DESC）；`DELETE /api/admin/player-links/:linkId`（按关联行 id 唯一定位，404 PLAYER_LINK_NOT_FOUND，档案保留，match_lineups 表数据不级联）；createPlayer 复用档案时 photoUrl 写入档案；photoUrl null 清除、空值不提交字段。
- `npm run check`：通过（后端 162 + 前端全量 + build + format:check）。
- 人工验收：待执行（独立管理页全流程：新增/编辑/关联管理/删除）。
- 已知限制：无批量操作；无照片上传；移除关联不级联首发（首发与关联行独立）。

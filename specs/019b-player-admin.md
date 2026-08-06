# 019b：独立球员管理（admin 侧）——档案 CRUD + 参赛关联管理

> 状态：设计已批准，待实现
> 关联事项：018 解绑后球员为全局档案（弱连接球队/赛事），015 管理入口藏在球队页（按队展开），**档案无关联行时无处可编辑**。本 spec 提供独立 `/admin/players` 管理页：全局档案列表、新增/编辑档案（姓名/照片）、参赛关联管理（显示关联球队、新增/删除关联）、删除档案（级联）。
> 依赖：019a 的 `photo_url` 列与 `PhotoAvatar`（本 spec 复用）；015 的 create/update/remove 既有端点扩展 photoUrl。

## 目标

管理员在独立页面管理全部球员档案（含无参赛关联的档案）：搜索、新增、编辑姓名/照片、管理每个档案的参赛关联（赛事+队伍+号码+位置+首发）、级联删除。

## 用户故事

作为管理员，我希望在"球员管理"页搜索某位球员档案，编辑他的姓名与照片，为他在某赛事某队伍添加/移除参赛记录；即使他没有关联任何球队，也能找到并编辑。

## 范围

- `GET /api/admin/players`（admin，分页 + q 姓名搜索，返回档案 + summary + photoUrl）
- `DELETE /api/admin/players/:id/links?tournamentId=&teamId=`（admin）：移除单条参赛关联，**档案保留**（020 起？——本 spec）；无该关联 404 `PLAYER_LINK_NOT_FOUND`
- 015 扩展：createPlayer/updatePlayer 支持 `photoUrl`（可选，不校验格式）；返回 Player 带 photoUrl
- `/admin/players` 页（Header admin 菜单"球员管理"入口，与"球队管理"并列）：
  - 列表：搜索（防抖）+ 分页 + PhotoAvatar + 姓名 + 关联数
  - 行操作：**新增档案**（独立按钮，表单：姓名/照片/可选首次关联）/ **编辑**（姓名/照片）/ **参赛关联**（弹窗）/ **删除**（确认 + cascade=1 说明）
  - 参赛关联弹窗：当前关联列表（赛事·队伍 #号码 位置 首发徽章，可跳转）+ 添加关联（赛事下拉 + 队伍下拉 + 号码/位置/首发 → createPlayer 带 playerId）+ 每行移除（确认 → DELETE links）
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
- BR-05：**移除关联**——`DELETE /api/admin/players/:id/links?tournamentId=&teamId=`：校验档案存在（404 `PLAYER_NOT_FOUND`）+ 关联行存在（404 `PLAYER_LINK_NOT_FOUND`）→ 删除关联行（match_lineups 引用**不**受影响——首发引用的是 player_id，与关联行无关；**若该档案在移除后无任何关联行，档案保留**）；204。
- BR-06：**添加关联**——复用 015 createPlayer 带 playerId；号码冲突 409 `PLAYER_NUMBER_TAKEN`。
- BR-07：**删除档案**——复用 015 removePlayer（默认 409 `PLAYER_IN_USE`；`?cascade=1` 事务清 match_lineups + 关联行 + 档案）。
- BR-08：photoUrl 可选、不校验格式；渲染用 019a PhotoAvatar 兜底。

## Contract 影响

- 结论：新增（GET /api/admin/players、DELETE links）+ 修改（015 Player schema 加 photoUrl）。
- OpenAPI：/api/admin/players（GET 分页）、/api/admin/players/{id}/links（DELETE，query tournamentId/teamId）、Player.photoUrl；错误码 PLAYER_LINK_NOT_FOUND。
- 迁移：无（photo_url 在 019a 已加列）。

## 验收标准

- **AC-01**：401/403；`GET /api/admin/players?q=&page=` → 分页 + summary + photoUrl。
- **AC-02**：新增档案（含照片链接）→ 201；列表可见；无关联也能搜到。
- **AC-03**：编辑姓名/照片 → 200 反映。
- **AC-04**：添加关联（带 playerId）→ 201；号码冲突 409。
- **AC-05**：移除关联 → 204；该档案无关联后仍可在列表搜到（档案保留）；不存在的关联 404 `PLAYER_LINK_NOT_FOUND`。
- **AC-06**：删除档案 → 默认 409，cascade=1 204（级联清首发+关联+档案）。
- **AC-07**：前端——/admin/players 列表（搜索/分页/四态）、新增/编辑表单（含照片链接）、参赛关联弹窗（添加/移除/跳转）、Header admin 菜单"球员管理"入口；/admin/teams 球员表单含照片输入。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                                                            | 结果   |
| --------- | ------------------- | --------------------------------------------------------------------------- | ------ |
| AC-01..06 | API / Contract Test | team-player-crud.api.test.mts 扩展（admin players 分页 + links + photoUrl） | 待实现 |
| AC-07     | 前端组件测试        | admin-players-page、PlayerFormModal（照片）、header                         | 待实现 |
| 全量      | npm run check       | lint + format + test + build                                                | 待实现 |

## 验收记录

- `npm run check`：待执行。
- 人工验收：待实现后执行（独立管理页全流程）。
- 已知限制：无批量操作；无照片上传；移除关联不级联首发（首发与关联行独立）。

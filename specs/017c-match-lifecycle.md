# 017c：比赛/赛事删除 + 首发编辑闭环 + 赛事信息维护（审核反馈补登）

> 状态：已实现（代码完成并测试），本 spec 为审核反馈功能的**补登记**——017b 定稿后用户审核提出的功能此前未入 spec，现统一补录（范围/BR/AC 按已实现行为描述）。

## 背景

017b 交付后审核反馈要求的新增功能（此前未入 spec）：

1. 比赛详情页给 admin 提供"编辑首发"入口（原入口只在 admin 比赛列表）
2. 首发编辑器内可直接"添加球员"（含按队搜索已有档案、选中自动填号码/位置、可改；或新建档案）
3. 首发编辑器内可直接"删除球员"（级联清理首发引用）
4. 比赛与赛事可删除（删除不影响球队/球员全局档案）
5. 赛事信息可修改（名称/年份/国家）

## 范围

- `GET /api/matches/{id}/lineup`、`PUT /api/admin/matches/{id}/lineup`（既有 014）不变；前端补充：
  - 比赛详情页（公开页）admin 可见"编辑首发"按钮（MatchAdminPanel）
  - LineupEditor（编辑首发弹窗）两队区增加"添加球员"与"删除球员"
- 后端：
  - `DELETE /api/admin/matches/:id`（删除比赛，事务清理全部依赖）
  - `DELETE /api/admin/tournaments/:id`（删除赛事，事务清理该赛事全部比赛与关联行）
  - `PATCH /api/admin/tournaments/:id`（部分更新赛事信息）
- 前端：
  - 赛事列表行"修改赛事信息"（白底绿字）/ "管理球队" / "删除"
  - 二级比赛管理页"管理赛事球队"（实心绿底白字）与比赛行"删除"
- OpenAPI + 契约测试 + 组件测试

## 非目标

- 批量删除（一次删多场/多赛事）
- 删除球队/球员档案（015 已有，删除赛事/比赛**不**级联删档案）

## 业务规则

- BR-01：**比赛详情页编辑首发**——仅 admin 可见按钮（useUser role 判断，游客/普通用户不渲染）；点击打开 LineupEditor，其余行为同 014。
- BR-02：**首发编辑器内添加球员**——每队区"添加球员"展开表单：姓名输入**按本队过滤搜索**（`GET /api/players?teamId={队}&q={名}`，返回该队关联行含赛事/号码/位置）；选中已有球员**自动填入号码与位置（可修改）**并提交 `playerId` 复用档案；底部"+ 新增球员（创建新档案）"（不传 playerId）；提交自动绑定该场比赛的 tournamentId + 该队；号码冲突 409 `PLAYER_NUMBER_TAKEN` 提示。
- BR-03：**首发编辑器内删除球员**——行内"删除"→ 二次确认（确认/取消）→ `DELETE /api/admin/players/:id?cascade=1`（事务清该球员全部比赛首发引用 + 关联行 + 档案）→ 从名单与已选状态移除；失败显示错误。
- BR-04：**删除比赛**——admin 204；事务清理顺序 match_lineups → predictions → comments → match_result_log → favorites(match) → matches；**不影响任何球队/球员档案**；404 `MATCH_NOT_FOUND`。
- BR-05：**删除赛事**——admin 204；事务清理该赛事全部比赛（含各自依赖）→ tournament_players → tournament_teams → tournaments；**不影响任何球队/球员全局档案**；404 `TOURNAMENT_NOT_FOUND`。
- BR-06：**修改赛事信息**——`PATCH /api/admin/tournaments/:id` 部分更新 name/year/country（至少一个字段，否则 400）；改名与其他赛事撞名 409 `TOURNAMENT_NAME_TAKEN`；404；前端编辑弹窗预填现值、提交 PATCH、成功刷新列表。

## Contract 影响

- 结论：新增（DELETE ×2 + PATCH ×1 端点）；既有端点不变。
- OpenAPI：`DELETE /api/admin/matches/{id}`、`DELETE /api/admin/tournaments/{id}`、`PATCH /api/admin/tournaments/{id}` + 401/403/404（+409 for PATCH）声明。

## 验收标准

- **AC-01**：比赛详情页（admin 登录）显示"编辑首发"，点击打开 LineupEditor；游客/普通用户不可见。
- **AC-02**：LineupEditor 添加球员——搜索仅返回本队球员（teamId+q）；选中自动填号码/位置且可修改；提交 body 含 playerId（复用）或新建档案；号码冲突 409 提示。
- **AC-03**：LineupEditor 删除球员——确认后 `DELETE ?cascade=1`，从名单移除且已选状态同步清除。
- **AC-04**：`DELETE /api/admin/matches/:id`——401/403/204/404；删除后该场首发/预测/评论/收藏全清；球队/球员不受影响。
- **AC-05**：`DELETE /api/admin/tournaments/:id`——401/403/204/404；该赛事全部比赛与关联行消失；球队/球员全局档案保留。
- **AC-06**：`PATCH /api/admin/tournaments/:id`——401/403/200/400（空 body）/404/409（撞名）；公开端点反映更新。
- **AC-07**：前端——赛事列表行含"修改赛事信息"（白底绿字）与"删除"；二级比赛管理页"管理赛事球队"实心绿底白字、比赛行"删除"。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                                                    | 结果 |
| --------- | ------------------- | ------------------------------------------------------------------- | ---- |
| AC-01..03 | 前端组件测试        | match-detail-page（入口）、lineup-editor（添加/删除/自动填）        | 通过 |
| AC-04..06 | API / Contract Test | tournament-closed-loop.api.test.mts（删除比赛/删除赛事/PATCH 赛事） | 通过 |
| AC-07     | 前端组件测试        | admin-tournaments-page、admin-match-page                            | 通过 |
| 全量      | npm run check       | lint + format + test + build                                        | 通过 |

## 验收记录

- 实现与测试均已完成并 push（功能先于本 spec 落地，本 spec 为补登记）。
- 相关提交：`8e6bbdc`（详情页入口 + LineupEditor 添加）、`cdef04a`（combobox 复用 + 删除级联）、`3fec5dc`（按队过滤 + 自动填）、`fc0ef32`（删除比赛/赛事）、`bcd4be5`（修改赛事信息 + 按钮样式）。
- 人工验收：待执行。
- 已知限制：删除不可恢复；删除比赛后该阶段可能解锁（管理员明确删除，属预期）；按钮样式为审核反馈（绿地白字/白底绿字）已按反馈落地。

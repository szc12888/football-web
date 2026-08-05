# 008：评论互动

> 状态：设计已批准，待实现
> 关联事项：Project_A 核心块；依赖 003 鉴权（requireUser/requireRole）+ 002 match 资源 + 006 收藏（分页/幂等模式参考）。

## 目标

每场比赛详情页提供独立评论区：登录用户可发布文字评论，游客可浏览公开评论，评论按发布时间倒序分页展示；用户可删除自己的评论，管理员可删除任意违规评论（软删除占位）。

## 用户故事

作为球迷，我希望在比赛详情页发表/浏览赛后讨论，违规内容由管理员清理，以便参与社群互动并维护讨论秩序。

## 范围

- `comments` 表（match_id/user_id 外键 + CHECK 长度 + `(match_id, id)` 索引）
- `GET /api/matches/{matchId}/comments`（公开，分页倒序，content 置空 CASE）
- `POST /api/matches/{matchId}/comments`（登录，1-500 字）
- `DELETE /api/comments/{commentId}`（本人或管理员，软删除留痕，IDOR 防护顺序）
- 前端比赛详情页 CommentSection（发布表单 + 列表 + 分页 + 软删占位，OD 设计）
- 演示评论 seed（alice/bob/carol，comments 空表时幂等插入）
- OpenAPI：3 paths + CommentItem/CommentInput + COMMENT_NOT_FOUND

## 非目标

- 评论编辑、评论点赞/回复/嵌套
- admin 评论管理页（删除入口在评论区，YAGNI）
- 评论发布时机限制（任意比赛状态可评论）
- 删除权限以外的管理员操作（不审计违规内容统计）

## 业务规则

- BR-01：GET 公开（游客可读）；POST/DELETE 需登录，未登录 401 UNAUTHORIZED。
- BR-02：`content` 去除首尾空格后必须 1-500 字；空内容 / 超长 / 非字符串 → 400 INVALID_QUERY。
- BR-03：GET/POST 的 matchId 不存在 → 404 MATCH_NOT_FOUND。
- BR-04：DELETE 权限——本人（comment.user_id === operator.id）或 admin 可删；非本人非 admin → 403 FORBIDDEN。
- BR-05：**DELETE 顺序（IDOR 防护，钉死）**：① 查存在（404 COMMENT_NOT_FOUND）→ ② 先鉴权（403）→ ③ 再判已删（204 幂等）→ ④ 软删 UPDATE。禁止先判幂等后鉴权（防 204/404 差异枚举评论 ID）。
- BR-06：软删除——is_deleted=1 + deleted_by（操作人）+ deleted_at；列表响应 content 置 null（违规内容不传播，原文仅存库审计）。
- BR-07：列表排序 `ORDER BY id DESC`（id 自增单调 = 发布时间倒序，命中 `(match_id, id)` 索引，零 filesort）；分页信封 page/pageSize/total，pageSize 上限 100 默认 20。
- BR-08：重复删除（本人/admin 对已删评论）幂等 204，不报错。
- BR-09：CommentItem 含嵌套 author（JOIN users 零 N+1）；列表 JOIN 用 CASE 置空 content，禁止 SELECT *。
- BR-10：UI 全部经 Open Design 设计；isDeleted 评论不渲染删除按钮；删除成功后 refetch 重拉当前页。

## Contract 影响

- 结论：新增（兼容性）。
- 理由：3 个新端点（1 公开 + 2 需登录 cookieAuth）；002 公开端点不受影响。
- OpenAPI operation：`GET /api/matches/{matchId}/comments`、`POST /api/matches/{matchId}/comments`、`DELETE /api/comments/{commentId}`。
- 迁移 / 废弃安排：不适用。

## 验收标准

- **AC-01**：给定任意 matchId，当游客 `GET /api/matches/{id}/comments` 时，响应 200 + `{ data: CommentItem[], pagination }`（公开可读）。
- **AC-02**：给定未登录会话，当 `POST /api/matches/{id}/comments` 或 `DELETE /api/comments/{id}` 时，响应 401 UNAUTHORIZED。
- **AC-03**：给定已登录用户 POST body `{content:""}` / `{content:"   "}` / `{content:"x".repeat(501)}` / `{content:123}` 时，响应 400 INVALID_QUERY。
- **AC-04**：给定已登录用户 POST `{content:"这场踢得漂亮"}`（match 存在）时，响应 201 + `{ data: CommentItem }`（含 author.nickname），列表倒序可见。
- **AC-05**：给定 3+ 条评论的 match，当 `GET ?page=1&pageSize=2` 时，pagination.total=3、pageSize=2、data 按 id 降序（最新在前）；`pageSize=999` 被钳制为 100。
- **AC-06**：给定不存在的 matchId，当 GET/POST 时，响应 404 MATCH_NOT_FOUND。
- **AC-07**：给定评论作者本人，当 `DELETE /api/comments/{id}` 时，响应 204；再 GET 列表该条 `isDeleted: true` + `content: null`（原文不返回）。
- **AC-08**：给定非作者非 admin 用户，当 DELETE 他人评论时，响应 403 FORBIDDEN。
- **AC-09**：给定 admin，当 DELETE 任意评论时，响应 204。
- **AC-10（IDOR 防护）**：给定非作者非 admin 用户对**已软删评论** DELETE 时，响应 403 FORBIDDEN（而非 204/404）；本人/admin 对已软删评论 DELETE 仍 204 幂等。
- **AC-11**：给定不存在的 commentId，当 DELETE 时，响应 404 COMMENT_NOT_FOUND。
- **AC-12**：给定软删评论（含内容），当 GET 列表时，`content` 为 null、`isDeleted` 为 true；库内原文与 deleted_by/deleted_at 留痕存在。
- **AC-13（隔离）**：alice 发的评论仅 alice 可删（bob 403）；评论列表对所有登录用户与游客一致（公开内容）。

## 前端验收

- **AC-F1**：比赛详情页评论区四态——加载骨架 / 空结果（"暂无评论，来抢沙发"）/ 错误重试（requestId 提示）/ 成功列表。
- **AC-F2**：未登录显示"登录后可评论"提示（点击跳 /login），不渲染发布表单。
- **AC-F3**：已登录显示发布表单（受控 textarea + 字数 0/500 + 提交按钮，提交中禁用防重复）；发布成功列表刷新出现新评论。
- **AC-F4**：删除按钮可见性——本人评论 / admin 视角显示"删除"；他人评论不显示；isDeleted 评论不显示删除按钮。
- **AC-F5**：删除成功该条变灰字"该评论已被删除"占位（不消失）；删除后当前页为空且 page>1 自动回退一页。
- **AC-F6**：分页控件可用，翻页加载正常；暗色模式与移动端无横向溢出。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                                                | 结果 / 证据 |
| --------- | ------------------- | --------------------------------------------------------------- | ----------- |
| AC-01..13 | API / Contract Test | `npm run test --workspace backend`（comments.api.test.mts）     | 待实现      |
| AC-F1..F6 | 前端组件测试        | `npm run test --workspace frontend`（comment-section.test.tsx） | 待实现      |
| 人工路径  | E2E / 人工验收      | 登录 alice 发布 → 列表出现 → 删除 → 占位；bob 删除他人 403      | 待实现      |
| 全量      | npm run check       | lint + format + test + build                                    | 待实现      |

## 验收记录

- `npm run check`：待执行。
- 人工验收：待实现后执行（登录/游客视角、删除权限、分页翻页、暗色适配）。
- 已知限制：无。

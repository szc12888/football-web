# 008：评论互动

> 状态：已验收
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
- 前端比赛详情页 CommentSection（发布表单 + 列表 + 分页 + 软删占位，OD 设计）；**位置约束（审核补充）**：评论区置于比赛详情页**最底部**（球队卡之后），不挤压预测区/球队卡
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
| AC-01..13 | API / Contract Test | `npm run test --workspace backend`（comments.api.test.mts）     | 通过        |
| AC-F1..F6 | 前端组件测试        | `npm run test --workspace frontend`（comment-section.test.tsx） | 通过        |
| 人工路径  | E2E / 人工验收      | 登录 alice 发布 → 列表出现 → 删除 → 占位；bob 删除他人 403      | 通过        |
| 全量      | npm run check       | lint + format + test + build                                    | 通过        |

## 验收记录

- 实现计划：`docs/superpowers/plans/2026-08-05-008-comments.md`（7 任务全部完成）。提交区间（dev 分支）：Task 1-4 `ba833cc..93cfaef`（表+seed → CommentService → 端点+契约测试 → OpenAPI），Task 5-6 `0ee88cc..531e94a`（types + OD CommentSection + 挂载 + 组件测试 + E2E 文件），Task 6 补充 `2b28f26..f8c48a4`（存量 E2E 修复 + 2 个真实 bug）。
- `npm run check`：通过（lint 0 errors + format:check 绿 + 前端 132 测试 [34 files] + 后端 106 测试 + build）。后端 ECONNRESET 为已知偶发（多文件并行 spawn 后端资源竞争，单独跑全过，重跑即绿）。
- E2E：`npx playwright test` 14/14 通过（含新 comments-flow + 存量 5 spec 修复：browse-flow `.first()` 定位适配页面演进、auth-flow 幂等还原昵称、comments-flow 唯一内容幂等、`workers: 1` 串行防共享数据库竞态）。
- 真实 bug 修复：① login/register 页 `router.push` 先于 `refetch`（原顺序下登录成功偶发不跳转，repeat=6 验证修复）；② 评论区移至球队卡片之后（用户要求的布局）。
- 人工验收：`/matches/11` 游客可见 seed 评论 + 登录引导；alice 登录发布 → 列表顶部出现 → 删除 → 灰字"该评论已被删除"；bob 对他人评论无删除按钮；admin 全可见；分页翻页正常；暗色模式正常。
- 已知限制：列表 total 含软删评论（占位仍计页）；评论时间显示相对时间（超 7 天转绝对日期）；`deleted_at` 存 ISO 格式（与 created_at 的 SQLite 格式不同，未暴露给前端）。

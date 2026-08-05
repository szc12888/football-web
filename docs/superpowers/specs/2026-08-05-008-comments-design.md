# 008 评论互动（设计稿）

> 日期：2026-08-05　项目：Project_A 足球赛事平台
> 状态：已确认　前置：003 鉴权（requireUser/requireRole）、002 match 资源

## 1. 目标

每场比赛详情页提供独立评论区：登录用户可发布文字评论，游客可浏览公开评论，评论按发布时间倒序分页展示；用户可删除自己的评论，管理员可删除任意违规评论（软删除占位）。

## 2. 需求澄清（已与用户确认）

1. 删除权限：**用户可删自己的 + 管理员可删任意**（本人 204；admin 204；非本人非 admin 403）
2. 内容校验：trim 后 **1-500 字**，空内容/超长/非字符串 → 400
3. 发布时机：**任意比赛状态可评论**（scheduled/in_progress/finished 均可）
4. 删除展示：**软删除占位**（"该评论已被删除"），原文保留库内作审计，列表响应 content 置 null
5. UI 由 Open Design 设计（用户硬性要求，禁止手写 UI）

## 3. 数据模型

Migration：`comments` 表

```sql
CREATE TABLE comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id   INTEGER NOT NULL REFERENCES matches(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  content    TEXT NOT NULL CHECK(length(trim(content)) BETWEEN 1 AND 500),
  is_deleted INTEGER NOT NULL DEFAULT 0,
  deleted_by INTEGER NULL,
  deleted_at TEXT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_comments_match_id ON comments(match_id, id);
```

- 排序语义：`ORDER BY id DESC` = 发布时间倒序（id 自增单调，created_at 永不更新与 id 严格同序，无需双字段排序；`(match_id, id)` 索引反向扫描零 filesort）
- `created_at` 应用层生成（ISO 8601），仅作展示；`deleted_by`/`deleted_at` 软删留痕（操作人 + 操作时间）

## 4. 后端 API

### 4.1 `GET /api/matches/{matchId}/comments?page=&pageSize=`（公开）

- matchId 正整数校验，match 不存在 → 404 `MATCH_NOT_FOUND`（复用现有）
- 信封 `{ data: CommentItem[], pagination: { page, pageSize, total } }`，pageSize 上限 100 默认 20（沿用现有约定）
- `CommentItem`：`{ id, matchId, content: string|null, isDeleted, createdAt, author: { id, nickname } }`
- 被删评论：`isDeleted: true` + `content: null`（违规内容不继续传播，原文仅存库内）

列表 SQL（内容置空用 CASE，禁止 SELECT *）：

```sql
SELECT c.id, c.match_id, c.created_at, c.is_deleted,
       CASE WHEN c.is_deleted = 1 THEN NULL ELSE c.content END AS content,
       u.id AS author_id, u.nickname AS author_nickname
FROM comments c
JOIN users u ON c.user_id = u.id
WHERE c.match_id = ?
ORDER BY c.id DESC
LIMIT ? OFFSET ?;
```

### 4.2 `POST /api/matches/{matchId}/comments`（登录）

- body `{ content: string }`；trim 后 1-500 字，否则 400 `INVALID_QUERY`
- match 不存在 → 404 `MATCH_NOT_FOUND`
- 成功 → 201 + `{ data: CommentItem }`

### 4.3 `DELETE /api/comments/{commentId}`（登录）—— IDOR 防护顺序钉死

`CommentService.remove(commentId, operator)` 必须按此顺序：

1. `SELECT id, user_id, is_deleted FROM comments WHERE id = ?`（只查三列，不拉 content）
2. 不存在 → 404 `COMMENT_NOT_FOUND`（新错误码）
3. **先鉴权**：`operator.id !== user_id && operator.role !== 'admin'` → 403 `FORBIDDEN`（对已删/未删评论响应一致，不泄露 ID 存在性，防 IDOR 枚举）
4. 权限通过后再判 `is_deleted` → 已删则静默返回（204 幂等）
5. `UPDATE comments SET is_deleted = 1, deleted_by = ?, deleted_at = ? WHERE id = ?` → 204

> 安全红线：权限校验必须先于幂等判断。若先判幂等，恶意用户可用 204/404 差异枚举评论 ID（信息泄露）。

## 5. 前端（CommentSection client 组件，比赛详情页挂载）

- `"use client"`；`useUser()` 判断登录态与角色
- 发布表单：受控 textarea + 字数提示（0/500）+ 提交按钮 loading 禁用；游客态渲染"登录后可评论"（链接 /login），不渲染表单
- 列表：昵称 + 时间 + 内容；`isDeleted` → 灰字"该评论已被删除"，**不渲染删除按钮**（请求无意义）
- 删除按钮可见性：`user.id === author.id || user.role === 'admin'`
- 删除成功 → `refetch()` 重拉当前页（依赖后端 content:null 渲染占位，不做本地 filter）；删除后当前页空且 page > 1 → 回退一页
- 分页：内部 useState（不污染详情页 URL），复用 `Pagination` 组件
- 四态：骨架 / 空态（"暂无评论，来抢沙发"）/ 错误重试（requestId）/ 成功
- 类型：`CommentItem` 加入 `frontend/src/lib/types.ts`
- UI 由 Open Design 生成（足球绿 #1B8C3E 设计语言，暗色适配，移动端无横向溢出）

## 6. 测试

### 后端契约测试 `comments.api.test.mts`（spawn 真实后端 + fetch，loginAs 复用）

- AC：游客 GET 200（公开可读）
- AC：游客 POST → 401
- AC：POST 空内容 / 501 字 / 非字符串 → 400 `INVALID_QUERY`
- AC：POST 成功 → 201，列表含昵称，倒序
- AC：分页 total 正确、pageSize 上限 100
- AC：match 不存在 GET/POST → 404
- AC：本人 DELETE → 204，列表 `isDeleted: true` + `content: null`
- AC：非本人非 admin DELETE → 403
- AC：admin DELETE 任意 → 204
- AC：**非作者非 admin 对已软删评论 DELETE → 403**（验证 IDOR 修复，不返回 204/404）
- AC：本人/admin 对已软删评论 DELETE → 204 幂等
- AC：不存在评论 DELETE → 404

### 前端组件测试 `comment-section.test.tsx`

- 四态（骨架/空/错误/成功）
- 游客态：无表单 + 登录提示
- 发布成功 → 列表刷新出现新评论
- 删除按钮可见性：自己 ✅ / admin ✅ / 他人 ❌ / isDeleted ❌
- 软删占位渲染（content null → 灰字）
- 分页交互 + 删除后回退

### E2E

- 1 条核心路径：登录 → 发布评论 → 列表出现 → 删除 → 占位显示

## 7. 契约（contracts/openapi.yaml）

- 新增 3 paths（GET/POST comments、DELETE comment）
- 新增 schemas：`CommentItem`、`CommentInput`、`CommentListResponse`
- 错误：`COMMENT_NOT_FOUND`（404）纳入错误码枚举；403 `FORBIDDEN` 复用

## 8. Seed（演示数据）

- 003 已 seed admin/alice/bob/carol（admin12345 / alice12345 / bob12345 / carol12345）
- `comments` 表空时幂等插入演示评论：为 match 1-3 各插 2-3 条（alice/bob/carol 发言），开箱可浏览
- 位置：数据库初始化 seed（与 003 用户 seed 同处），不新建独立脚本

## 9. 边界（明确不做）

- 不做评论编辑（用户已选不做）
- 不做 admin 评论管理页（删除入口在评论区即可，YAGNI）
- 不做评论点赞/回复/嵌套（课程无此要求）
- 不限制评论发布时机（任意状态可评）

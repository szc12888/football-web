# 020：用户主页重建 + 分页组件升级 + 球队管理搜索

> 状态：设计已批准，待实现
> 关联事项：`/me` 现有单页（昵称/密码修改 + 收藏区 + 预测区堆叠）；分页组件简陋（全部页码平铺）；球队管理无搜索。本 spec 重建用户主页为"左标签 + 右内容"布局、升级分页组件、补球队管理搜索。

## 目标

用户主页 `/me` 重构：左侧标签栏（基础资料/收藏/竞猜数据，可扩展），点击标签右侧内容区切换；统一分页组件（最多 5 页窗口 + 前后翻 5 页 + 输入页码跳转）；球队管理页支持搜索过滤。

## 用户故事

作为用户，我希望在个人中心通过左侧标签切换查看我的资料、收藏与竞猜数据，并看清自己的用户名（防遗忘无法登录）、上传头像、填写简介；翻页时页码不会平铺一长串。

## 范围

### A. 用户主页 `/me` 重建

- 布局：左侧窄栏垂直标签（移动端顶部横排）+ 右侧内容区；标签配置数组驱动（**新增标签 = 加一个配置项 + 一个内容组件**，无需改页面骨架）
- 标签一「基础资料」：
  - **用户名（只读展示）**——解决遗忘登录名问题
  - 头像：`PhotoAvatar` 复用；**可上传**（multipart → 后端存 `backend/data/uploads/avatar-{userId}-{ts}.{ext}` → 静态服务 `/uploads/*`）；默认 = 昵称首字符（PhotoAvatar 兜底）
  - 昵称（可改，现有）+ 简介（**新字段 bio**，可改，上限 200 字）
  - 密码（可改，现有）
  - 角色徽章（只读；**徽章渲染为可扩展数组**——预留后续"竞猜成就"徽章位）
  - 注册时间（只读）
- 标签二「我的收藏」：现有 FavoritesSection 迁入（Tab + URL 分页能力保留）
- 标签三「竞猜数据」：预测统计卡（总预测/命中/未中/待定）+ 现有 PredictionsSection 迁入
  - **统计卡数据来源**：新增后端 `GET /api/me/predictions/stats` → `{ data: { total, hit, miss, pending } }`（一次 SQL 分组计数，不依赖前端翻页数据计算）；预测列表沿用现有分页接口
- 后端：
  - `users` 表加 `bio TEXT`、`avatar_url TEXT`（ALTER 幂等）
  - `PATCH /api/me/profile` 支持 `bio`、`avatarUrl`（null 清除）
  - 新增 `POST /api/me/avatar`（multipart，字段 `file`）：大小 ≤ 2MB、MIME 白名单（image/jpeg/png/webp/gif）；成功 201 `{ data: { avatarUrl } }`；**换头像删除旧文件**
  - 静态文件服务：后端路由 `/uploads/*`（读 `backend/data/uploads/`，路径穿越防护——仅允许文件名白名单 `avatar-\d+-\d+\.(jpg|png|webp|gif)`）；前端 next.config rewrites `/uploads/:path*` → 后端
  - `GET /api/auth/me` 返回 bio/avatarUrl（UserProfile 扩展）

### B. 分页组件升级（全局统一）

- `Pagination` 组件升级：**最多显示 5 个页码**（当前页居中窗口）+ `<<`（向前 5 页）/`>>`（向后 5 页）+ **页码输入框 + "跳转"按钮**（输入页码回车或点击跳转）；边界处理（首页/末页禁用对应按钮）；URL `page` query 驱动保持
- 接入点盘点（全仓 grep 确认）：
  - **已用 Pagination 组件**（升级自动受益）：`FavoritesSection`（收藏）、`MatchListSection`（赛事详情页赛程）、`PredictionsSection`（预测列表）
  - **内联分页 → 统一接入**：`/teams`（球队页——**确认有分页**，内联实现，52 队 + 可增长需保留）、`/players`（球员页）、`/admin/players`（球员管理）、`/admin/matches/[id]`（赛程管理二级界面 = **某赛事下所有比赛列表**，分页逻辑与 MatchListSection 同源——统一复用 Pagination 组件即可）
  - **`CommentSection`（评论区）**：现有独立分页逻辑（getPageNumbers 窗口 + 上一页/下一页）——统一到 Pagination 组件（样式一致 + 输入跳转）
  - `/admin/teams`（球队管理）：**无分页**（pageSize=100 单页全量）——仅加搜索，不接入分页

### C. 球队管理搜索

- `/admin/teams` 页加搜索框（防抖 300ms，`GET /api/teams?q=` 已有能力，012）→ 列表按 q 过滤（分页保持）

## 非目标

- 竞猜成就徽章（仅留扩展接口）
- 头像裁剪/压缩（原图上传）
- 收藏/预测的交互改动（仅迁入新布局）

## 业务规则

- BR-01：`/me` 需登录（未登录跳转登录页）；布局为"左标签 + 右内容"，标签由 `TABS` 配置数组渲染（扩展点：加项即加标签）。
- BR-02：基础资料——用户名只读展示；昵称/简介可改（简介 1-200 字，空=清除）；密码流程不变；角色徽章只读（徽章列表可扩展）。
- BR-03：**头像上传**——`POST /api/me/avatar`（multipart `file`）：未登录 401；非图片 MIME 400；>2MB 400；保存后更新 users.avatar_url 并删除旧头像文件；返回 201 avatarUrl；仅本人可传（无越权面）。**前端状态同步**：上传成功后调用 `useUser().refetch()` 刷新全局用户上下文，头像立即全局一致（PhotoAvatar 依赖 user.avatarUrl）。
- BR-04：**静态服务**——`GET /uploads/:name`：**双重防护**——① `path.basename(name) !== name` 直接 404（拒绝任何含路径分隔符/目录穿越的输入，koa 路由参数单段兜底）；② 文件名全匹配白名单 `^avatar-\d+-\d+\.(jpg|png|webp|gif)$`（锚定首尾，拒绝 `avatar-1-2.jpg/../../x` 等截断绕过）；③ 拼接固定目录 `backend/data/uploads/` + basename（绝不拼接用户输入原始值）；文件不存在 404；成功 200 image/*。
- BR-05：分页组件——总页数 ≤5 全部显示；>5 显示当前页±2 窗口；`<<`/`>>` 步进 5 页（越界钳制到 1/total）；输入框校验 1-total 整数（非法忽略）；当前页 aria-current。
- BR-06：球队管理搜索——防抖 300ms；`q` 传给 `GET /api/teams?q=&page=&pageSize=`；无结果显示空态；搜索与分页共存（翻页保留 q）。

## Contract 影响

- 结论：新增（POST /api/me/avatar、GET /uploads/{name}、**GET /api/me/predictions/stats**）+ 修改（PATCH /api/me/profile 加 bio/avatarUrl、UserProfile 加 bio/avatarUrl）。
- OpenAPI：4 处更新；multipart 请求说明（**禁止手动设置 Content-Type，浏览器自动带 boundary**——对齐项目约束）。
- 迁移：users 表 ALTER ADD COLUMN bio/avatar_url（幂等）。

## 验收标准

- **AC-01**：`/me` 左标签布局——三个标签可切换，右侧内容区对应刷新；移动端标签横排；新增标签配置即生效（代码结构断言）。
- **AC-02**：基础资料——显示用户名（只读）+ 昵称（可改）+ 简介（可改，1-200）+ 密码（可改）+ 角色徽章 + 注册时间。
- **AC-03**：头像上传——multipart 上传 jpg/png → 201 + avatarUrl；`GET /uploads/{name}` 返回图片；非图片 400、>2MB 400；换头像旧文件删除。
- **AC-04**：PATCH profile 带 bio/avatarUrl → 200 反映；null 清除。
- **AC-05**：分页组件——>5 页时仅显示窗口页码 + `<<`/`>>`（±5 钳制）+ 输入框跳转；所有接入页面（teams/players/admin-teams/admin-players/admin-matches-[id]）统一渲染。
- **AC-06**：球队管理搜索——输入过滤（防抖 + q 参数）；与分页共存。

## 验证映射

| AC        | 验证方式                       | 命令或可复现步骤                                                                | 结果 |
| --------- | ------------------------------ | ------------------------------------------------------------------------------- | ---- |
| AC-01..04 | API / Contract Test + 组件测试 | me.api 9/9 + avatar.api 8/8 + me-page 15/15（bio/avatarUrl/上传/静态/标签切换） | 通过 |
| AC-05     | 组件测试                       | pagination.test + 9 接入文件 76/76（窗口/步进/输入跳转）                        | 通过 |
| AC-06     | 组件测试                       | admin-teams-page 19/19（搜索防抖/空态/与展开共存）                              | 通过 |
| 全量      | npm run check                  | lint + format + test + build                                                    | 通过 |

## 验收记录

- 实现：subagent-driven 两批并行（后端 3 + 前端 3），TDD。提交：后端 `61396bb`、前端 `132f8a9`。
- 数据层（主 agent）：users 加 bio/avatar_url（`d781dc7`）+ user 映射带出（`951f022`）；interface 预加 UserProfile.bio/avatarUrl + PredictionStats。
- 关键决策落地：头像上传 koa-body 路由级中间件（不污染全局 JSON 解析）+ MIME 白名单 + 2MB 上限 + 换头像删旧文件；静态服务双重防护（basename + 锚定正则 + 固定目录）；stats 单条聚合 SQL（COUNT(CASE)，无预测天然 0）；Pagination 组件加可选 onPageChange（state 驱动场景）；CommentSection 独立分页统一替换；/me 用 TABS 配置数组（加标签只改配置）；上传后 refetch() 同步全局头像。
- 实际修复：B1 补 user.service 写路径（bio/avatarUrl 持久化）；B2 删旧头像 basename 误判（末段提取 + 白名单）；B3 stats 路由声明在 /:matchId 之前（否则被参数路由吞）。
- `npm run check`：通过（后端 178 + 前端全量 + build + format:check）。
- 人工验收：待执行（上传头像、标签切换、翻页体验、球队搜索）。
- 已知限制：无头像裁剪；上传文件换头像即删（无兜底 GC）；竞猜成就徽章仅预留扩展位。

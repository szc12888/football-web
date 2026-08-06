# 019a：球员浏览（公开侧）——列表卡片 + 详情页 + 全链路跳转 + 照片基础

> 状态：设计已批准，待实现
> 关联事项：018 建立全局球员档案（players）+ 赛事级关联（tournament_players）后，公开侧缺球员检索入口。本 spec 提供 `/players` 列表与 `/players/[id]` 详情，打通 球队↔球员↔赛事 全链路跳转，并引入照片字段与公共头像组件（019b 管理侧复用）。
> 019b（独立球员管理）与 019a 共用 photo_url/PhotoAvatar 基础，另立 spec。

## 目标

游客与登录用户可浏览球员档案：按姓名搜索（卡片列表），点击进入详情页查看完整参赛履历；履历中的赛事/队伍可点击跳转；球队详情页与比赛详情页的球员可点击跳转到球员详情。

## 用户故事

作为球迷，我希望搜索"梅西"看到他的球员卡片，点进去查看他在 2026 世界杯（阿根廷 #10 前锋）、2025 美洲杯等赛事的履历，点击赛事/队伍继续浏览，并可从球队页/比赛页直接点球员名进入。

## 范围

- `players` 表加 `photo_url` 列（TEXT NULL；ALTER 幂等兼容旧库；新库 DDL 含）
- `Player` 类型加 `photoUrl`；公开响应携带（列表/详情/球队详情分组/比赛详情名单/该场首发）
- `GET /api/players` 加 `page/pageSize`（分页信封 `{ data, pagination }`；q 可选；summary 仍完整）
- 新增 `GET /api/players/:id`（公开）：`{ data: { id, name, photoUrl, summary: [...] } }`；404 `PLAYER_NOT_FOUND`
- 公共组件 `PhotoAvatar`（photoUrl 有值 → 圆形图片 `object-cover`；无 → 首字母渐变，与既有球队/比赛头像一致）
- `/players` 列表页：搜索框（防抖）+ 球员卡片（PhotoAvatar + 姓名 + 履历前 2 条 + "等 N 条"）+ 分页 + 四态
- `/players/[id]` 详情页：PhotoAvatar + 姓名 + 完整履历表（每行：赛事名链接 → `/tournaments/[id]`、队伍名链接 → `/teams/[id]`、#号码、位置、首发徽章）；无履历"暂无参赛记录"；404 → notFound()
- 跳转改造：球队详情页球员徽章 → `/players/[id]`；比赛详情页球队卡（该场首发 + 该赛事名单）球员 → `/players/[id]`
- Header 导航加"球员"入口（与 球队/积分榜/对阵图 并列）
- 组件测试 + 契约测试；OpenAPI

## 非目标

- 球员出场记录（比赛列表/首发统计——后续版本）
- 照片文件上传（仅存链接：本地相对路径或在线 URL）
- 独立球员管理（019b）
- 位置/球队/赛事筛选（仅姓名搜索）

## 业务规则

- BR-01：全部公开（无需登录）。
- BR-02：`GET /api/players` 分页——page/pageSize（上限 100、默认 20，对齐分页约定）；`q` 姓名模糊搜档案；响应 `{ data: PlayerSearchItem[], pagination }`，summary 强制完整（018 语义不变）。**排序（明确）**：列表按 `name ASC, id ASC`（字母稳定序）；**summary 内部按 `tournament_players.created_at DESC, id DESC`**（最近加入赛事在前）——列表与详情页履历排序一致，前端直接展示。**性能注明**：千级数据全表扫描可接受；`players.name` 暂不建索引（LIKE '%q%' 无法利用），未来量大再评估 FTS5。
- BR-03：`GET /api/players/:id`——档案不存在 404 `PLAYER_NOT_FOUND`；返回档案 + 完整履历（含 photoUrl，履历排序同 BR-02）。
- BR-04：photo_url——create/update 时**可选**（019b 管理侧接入输入）；**契约约定**：存 URL 字符串，**相对路径与绝对 URL 均可**（相对路径前端原样用于同源 img src，不做 BASE_URL 拼接）；不校验格式（坏图 `onError` 回退首字母）；仅存储不校验，**不做上传、无 XSS 面**（React img src 转义）。
- BR-05：跳转——球员履历条目含 tournamentId/teamId（018 summary 已有）；球队详情页分组数据含 playerId（018 已有）；比赛详情页该场首发与名单数据含 playerId（014/018 已有）——前端仅加链接，后端无需新字段。**依赖确认**：`/tournaments/[id]`（002）与 `/teams/[id]`（006b）公开详情页均已存在，跳转目标就绪。
- BR-06：Header 公开导航加"球员"（`/players`）；Header 为既有 flex 响应式布局，移动端自然换行/压缩，无需特殊处理。

## Contract 影响

- 结论：修改（GET /api/players 分页 + Player schema photoUrl）+ 新增（GET /api/players/:id）。
- OpenAPI：Player 加 photoUrl；GET /api/players 参数/响应更新；新增 /api/players/{id} path。
- 迁移：players 表 ALTER ADD COLUMN photo_url（幂等，对齐既有 ALTER 模式；legacy 重建检测不受影响——photo_url 是新列，旧库补列即可）。

## 验收标准

- **AC-01**：`GET /api/players?q=梅西&page=1&pageSize=20` → 分页信封 + 每档案 summary + photoUrl 字段；无 q 全量分页。
- **AC-02**：`GET /api/players/:id` → 档案 + 完整履历；不存在 404。
- **AC-03**：`/players` 游客可访问；卡片渲染 PhotoAvatar（无照片首字母）/姓名/履历摘要；搜索过滤；分页；空态。
- **AC-04**：`/players/[id]` 渲染完整履历；赛事/队伍链接正确（/tournaments/:id、/teams/:id）。
- **AC-05**：球队详情页球员徽章可点击 → /players/:id；比赛详情页该场首发与名单球员可点击 → /players/:id。
- **AC-06**：Header 导航含"球员"。

## 验证映射

| AC        | 验证方式            | 命令或可复现步骤                                                                         | 结果 |
| --------- | ------------------- | ---------------------------------------------------------------------------------------- | ---- |
| AC-01/02  | API / Contract Test | teams-players 9/9（分页信封、q 过滤、photoUrl、:id 200/404、summary 排序钉死）           | 通过 |
| AC-03..06 | 前端组件测试        | players-page 9 + player-detail 4 + team-detail +1 + match-detail +1 + header +1（48/48） | 通过 |
| 全量      | npm run check       | lint + format + test + build                                                             | 通过 |

## 验收记录

- 实现：subagent-driven（前后端并行，TDD）。提交：后端 `1779840`、前端 `268e9e6`。
- 数据层（主 agent）：players 加 photo_url 列（DDL + ALTER 幂等），`93ce586`。
- 实际发现：tournament_players 无独立 id 列，019a 排序 `id DESC` 用 SQLite `rowid` 实现（019b 将重建加 id 主键，顺序语义一致）；summary 与关联行排序统一 `created_at DESC, rowid DESC`。
- `npm run check`：通过（后端 156 + 前端全量 + build + format:check）。
- 人工验收：待执行（/players 搜索浏览、跳转闭环）。
- 已知限制：无出场记录；无照片上传；photoUrl 不校验格式（坏图回退首字母）。

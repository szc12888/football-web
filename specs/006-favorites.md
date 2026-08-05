# 006：用户收藏

> 状态：设计已批准，待实现
> 关联事项：Project_A 第五块；依赖 003 鉴权底座（requireUser + users 表）；目标对象为 002 的 matches/teams 数据。

## 目标

用户可收藏比赛与球队（幂等添加/取消），收藏入口在比赛详情页与球队详情页，收藏列表在个人中心 `/me`（比赛/球队 Tab 分页展示，带目标对象完整信息，零额外请求）。

## 用户故事

作为球迷，我希望收藏关注的比赛与球队，并在个人中心快速回看它们的最新状态，无需重新搜索。

## 范围

- 后端 `favorites` 表（user_id + target_type 多态 + target_id + 联合唯一索引兜底）
- 4 个端点：`PUT/DELETE/GET /api/me/favorites/{type}/{id}` + `GET /api/me/favorites?type=&page=&pageSize=`
- 幂等语义：PUT 重复收藏成功、DELETE 未收藏/目标不存在静默 204
- 列表 LEFT JOIN 返回嵌套 `match`/`team` 对象（discriminated union）
- 前端 `FavoriteButton` 组件（比赛/球队详情页复用）+ `/me` 收藏区（Tab + 分页 + 四态）
- API client 新增 `apiPut`/`apiDelete`（无 body）
- OpenAPI 契约：4 个新端点 + `FavoriteItem` schemas + `FAVORITE_TARGET_NOT_FOUND` 错误码
- 越权隔离：全部端点只操作 `ctx.user.id` 自己的数据

## 非目标

- 收藏赛事 — 仅比赛/球队两种对象
- 收藏夹自定义排序 / 批量管理 / 导出
- 目标对象删除端点（系统当前无删除 match/team 的 API；未来若有，迁移双列外键 + ON DELETE）
- 收藏通知 / 收藏状态推送（WebSocket 等）
- 预测（007）、评论（008）— 后续独立块

## 业务规则

- BR-01：全部端点需登录；未登录 401 `UNAUTHORIZED`。无 admin 端点，无角色分支。
- BR-02：`{type}` 白名单 `match`/`team`，其余 400 `INVALID_QUERY`。
- BR-03：`{id}` 必须是正整数；非数字 / <=0 400 `INVALID_QUERY`。
- BR-04：PUT/isFavorite 校验目标存在（查 matches/teams 表），不存在 404 `FAVORITE_TARGET_NOT_FOUND`；DELETE 不校验目标（幂等删除，目标消失也 204）。
- BR-05：PUT 幂等——重复收藏返回 200（`changes===0` 判定已存在，`INSERT OR IGNORE` 兜底，无 409）。
- BR-06：DELETE 幂等——未收藏返回 204（无 404）。
- BR-07：列表 `type` 必填；缺省 400 `INVALID_QUERY`。
- BR-08：列表分页复用 `{ page, pageSize, total }`，pageSize 上限 100 默认 20；按 `created_at DESC` 排序（覆盖索引 `(user_id, target_type, created_at DESC, target_id)`）。
- BR-09：列表元素带嵌套对象——`type=match` 返回 `FavoriteMatchItem`（含 `match` 全字段），`type=team` 返回 `FavoriteTeamItem`（含 `team` 全字段）；不混类型。
- BR-10：`GET /api/me/favorites/{type}/{id}` 返回 `{ data: { isFavorite: boolean } }`，不返回收藏记录。
- BR-11：越权隔离——列表/PUT/DELETE/isFavorite 一律以 `ctx.user.id` 为条件，无按他人 user_id 查询/写入路径。

## Contract 影响

- 结论：新增（兼容性）。
- 理由或影响摘要：006 引入 4 个需登录的个人端点（标 cookieAuth security），基于 002 的 matches/teams 数据 + 003 的鉴权底座；公开端点全部不受影响。
- OpenAPI operation：`GET /api/me/favorites`、`GET/PUT/DELETE /api/me/favorites/{type}/{id}`
- 迁移 / 废弃安排：不适用（全新端点 + 兼容性新增 schema）。

## 验收标准

- **AC-01**：给定未登录会话，当调任意收藏端点（PUT/DELETE/GET 列表/GET isFavorite）时，响应 401 `UNAUTHORIZED`。
- **AC-02**：给定已登录用户，当 `PUT /api/me/favorites/{type}/{id}` 的 type 为 `foo` 时，响应 400 `INVALID_QUERY`。
- **AC-03**：给定已登录用户，当 `PUT /api/me/favorites/match/99999`（不存在的比赛）时，响应 404 `FAVORITE_TARGET_NOT_FOUND`。
- **AC-04**：给定已登录用户，当 `PUT /api/me/favorites/match/{id}` 两次时，两次均 200，favorites 表仅 1 行。
- **AC-05**：给定已登录用户收藏后，当 `GET /api/me/favorites/match/{id}` 时，响应 200 `{ data: { isFavorite: true } }`；未收藏时 `isFavorite: false`。
- **AC-06**：给定已登录用户，当 `DELETE /api/me/favorites/match/{id}` 两次时，两次均 204，表无残留；未收藏直接 DELETE 也 204。
- **AC-07**：给定已登录用户收藏 3 场（比赛 A/B/C，时间顺序），当 `GET /api/me/favorites?type=match` 时，响应 200 + `data[0]` 为最新收藏 + 分页信封 `{ page, pageSize, total }`，total=3。
- **AC-08**：给定 AC-07 的列表响应，`data[0]` 是 `FavoriteMatchItem`（含 `match` 对象全字段：id/status/kickoffAt 等），非裸 FavoriteItem。
- **AC-09**：给定已登录用户收藏一场比赛 + 一支球队，当 `GET /api/me/favorites?type=team` 时，响应仅球队收藏（含 `team` 对象）；`type=match` 仅比赛收藏——互不混入。
- **AC-10**：给定已登录用户，当 `GET /api/me/favorites`（缺 type）时，响应 400 `INVALID_QUERY`。
- **AC-11**：给定已登录用户，当 `DELETE /api/me/favorites/foo/1`（非法 type）时，响应 400 `INVALID_QUERY`。
- **AC-12**：给定 alice 收藏比赛 A、bob 收藏比赛 B，当 alice `GET /api/me/favorites?type=match` 时，响应仅含 A；alice 的 PUT/DELETE 不影响 bob 的记录。
- **AC-13**：给定已登录用户取消收藏后，再 `GET /api/me/favorites?type=match` 时，total 减 1；取消后 `isFavorite` 为 false。
- **AC-14**：给定空库首次启动，当初始化完成时，`favorites` 表存在且 0 行；二次启动不报错（幂等建表）。

## 验证映射

| AC    | 验证方式            | 命令或可复现步骤                             | 结果 / 证据 |
| ----- | ------------------- | -------------------------------------------- | ----------- |
| AC-01 | API / Contract Test | 未登录调 4 端点 401 断言                     | 通过        |
| AC-02 | API / Contract Test | type=foo 400 `INVALID_QUERY` 断言            | 通过        |
| AC-03 | API / Contract Test | 不存在的目标 404 `FAVORITE_TARGET_NOT_FOUND` | 通过        |
| AC-04 | API / Contract Test | 同目标 PUT 两次，两次 200 + 表 1 行          | 通过        |
| AC-05 | API / Contract Test | 收藏/未收藏 isFavorite true/false 断言       | 通过        |
| AC-06 | API / Contract Test | DELETE 两次均 204 + 表无残留 + 未收藏 204    | 通过        |
| AC-07 | API / Contract Test | 3 场收藏列表 total=3 + 最新在前 + 分页信封   | 通过        |
| AC-08 | API / Contract Test | 列表元素含 match 嵌套对象断言                | 通过        |
| AC-09 | API / Contract Test | match/team 两类型互不混入断言                | 通过        |
| AC-10 | API / Contract Test | 缺 type 400 `INVALID_QUERY`                  | 通过        |
| AC-11 | API / Contract Test | DELETE 非法 type 400 `INVALID_QUERY`         | 通过        |
| AC-12 | API / Contract Test | alice/bob 收藏隔离断言（列表互不可见）       | 通过        |
| AC-13 | API / Contract Test | 取消后 total-1 + isFavorite false            | 通过        |
| AC-14 | Service Test        | 首次启动表存在 0 行 + 二次启动幂等           | 通过        |

## 前端验收（补充 UI 验收标准）

- **AC-F1**：比赛详情页与球队详情页渲染收藏按钮；未登录显示"收藏"，点击跳转 `/login`。
- **AC-F2**：已登录点击收藏 → 按钮变"已收藏"（实心），再次点击 → 取消收藏；网络失败回滚为原状态并提示错误。
- **AC-F3**：`/me` 页面收藏区提供"比赛/球队"Tab，切换重置到第 1 页并重新请求。
- **AC-F4**：收藏列表分页正确；第 2 页取消唯一一条后自动回退到第 1 页（不显示"第 2 页空状态"）。
- **AC-F5**：收藏区四态齐全（加载骨架 / 空"暂无收藏" / 错误重试 / 成功列表），暗色模式适配。

## 验收记录

- 实现计划：`docs/superpowers/plans/2026-08-05-006-favorites.md`（7 任务全部完成）。提交区间（dev 分支）：Task 1-4 `b419004..1e32f33`，Task 5-6 `4512ff7..da2f3a5`（含 C-1 修复）。
- `npm run check`：通过（lint + test + build + format:check）。后端 73 契约测试（favorite.api.test.mts 12 条覆盖 AC-01..14）+ 前端 86（favorite-button 5 + favorites-section 7 覆盖 AC-F1..F5）。
- 人工验收：`/login` 用 alice 登录 → 收藏比赛/球队 → `/me` 收藏区可见 → 取消收藏 → 空态。
- 已知限制：isFavorite 挂载查询用原生 fetch（401/404 静默降级）；DELETE 无 pending 态；pageSize 上限 100（后端静默 clamp）。

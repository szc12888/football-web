# 006 用户收藏 - 设计稿

> 日期：2026-08-05
> 关联：Project_A 第五块；依赖 003 鉴权底座（AuthMiddleware + requireUser + users 表）；目标对象为 002 的 matches/teams 数据；为 008 评论等个人功能提供"我的数据"列表模式参考。

## 1. 范围

用户可收藏**比赛**与**球队**（两对象），收藏入口在比赛详情页与球队详情页，收藏列表在个人中心 `/me`（比赛/球队 Tab 分页）。幂等添加/取消，不报重复/缺失错误。不做：收藏赛事、收藏夹排序自定义、收藏批量管理。

## 2. 关键决策

1. **单表多态**：`favorites` 一张表，`target_type IN ('match','team')` + `target_id`，一个 service/controller 覆盖两种对象。方案 B（双表）与方案 C（JSON 列）弃用——B 重复造轮子，C 违背联合唯一索引铁则且无法分页排序。
2. **幂等 PUT/DELETE**：PUT 重复收藏成功（不 409），DELETE 不存在目标/未收藏静默 204。前端 toggle 无错误分支。**非幂等 POST 方案弃用**（需要严格 409/404 分支，体验差且无意义）。
3. **不先查后写，索引兜底**：写入用 `INSERT OR IGNORE`（`changes===0` 判定已存在），不 SELECT 预判，杜绝 SQLITE_CONSTRAINT_UNIQUE 500 路径。唯一索引 `UNIQUE(user_id, target_type, target_id)` 是最终裁决。
4. **外键策略**：多态列 `target_id` 无法同时 REFERENCES matches/teams（单表多态固有代价），**不加跨表外键**；`user_id` 保留 `REFERENCES users(id)`（真实约束）。目标存在性靠应用层校验（404 `FAVORITE_TARGET_NOT_FOUND`）。系统当前无删除 match/team 端点，悬空引用风险趋近于零；未来若加删除端点，迁移到 match_id/team_id 双列方案并补 ON DELETE。
5. **列表 JOIN 返回嵌套对象**：列表/PUT 响应元素一律带 `match`/`team` 嵌套对象（discriminated union），前端零额外请求、无 N+1。不存在裸 FavoriteItem 出网。
6. **type 必填**：`GET /api/me/favorites` 不传 type 400 `INVALID_QUERY`——避免混类型返回歧义。
7. **DELETE 不校验目标存在**：取消收藏时目标可能已不存在（极端手工删库），静默 204；PUT/isFavorite 才校验目标（404）。
8. **前端翻页边界**：取消收藏后 refetch；响应空数组 && page>1 → 自动回退 page-1 重拉，直到非空或 page===1，避免"第 2 页显示空状态"割裂。
9. **AbortController 防竞态**：isFavorite 挂载查询 + PUT/DELETE 全部走 `signal`，effect cleanup 时 `ac.abort()`，消除卸载后 setState 警告与快速切换竞态。
10. **apiPut/apiDelete 无 body**：资源定位完全由 URL 决定，不设 body、不设 Content-Type。

## 3. 数据模型

```sql
CREATE TABLE IF NOT EXISTS favorites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  target_type TEXT NOT NULL CHECK(target_type IN ('match','team')),
  target_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, target_type, target_id)
);
CREATE INDEX IF NOT EXISTS idx_favorites_user_type_created
  ON favorites(user_id, target_type, created_at DESC, target_id);
```

- 覆盖索引：列表查询 `WHERE user_id=? AND target_type=? ORDER BY created_at DESC` 免回表
- `created_at` 沿用全库约定：TEXT + `CURRENT_TIMESTAMP`（UTC `YYYY-MM-DD HH:MM:SS`）
- 建表追加到 `database.service.ts` 幂等建表段（无 migration 目录，启动幂等）

类型（`backend/src/interface.ts` + 前端 `frontend/src/lib/types.ts` 镜像）：

```ts
type FavoriteTarget = "match" | "team";
type FavoriteItem =
  | {
      id: number;
      userId: number;
      targetType: "match";
      targetId: number;
      createdAt: string;
      match: Match;
    }
  | {
      id: number;
      userId: number;
      targetType: "team";
      targetId: number;
      createdAt: string;
      team: Team;
    };
type PagedFavorites = {
  data: FavoriteItem[];
  pagination: { page: number; pageSize: number; total: number };
};
type FavoriteStatus = { isFavorite: boolean };
```

## 4. API 契约

全部需登录（`requireUser`），未登录 401 `UNAUTHORIZED`；只操作自己的数据（无越权面）。

| 方法   | 路径                                                 | 说明           | 成功响应                                   | 错误                                            |
| ------ | ---------------------------------------------------- | -------------- | ------------------------------------------ | ----------------------------------------------- |
| PUT    | `/api/me/favorites/{type}/{id}`                      | 幂等添加收藏   | 200 `{ data: FavoriteItem }`               | 400 非法 type / 404 `FAVORITE_TARGET_NOT_FOUND` |
| DELETE | `/api/me/favorites/{type}/{id}`                      | 幂等取消收藏   | 204 无 body                                | 400 非法 type                                   |
| GET    | `/api/me/favorites?type=match\|team&page=&pageSize=` | 收藏列表分页   | 200 `{ data: FavoriteItem[]; pagination }` | 400 缺 type / 非法 type                         |
| GET    | `/api/me/favorites/{type}/{id}`                      | 查询是否已收藏 | 200 `{ data: { isFavorite: boolean } }`    | 400 非法 type / 404 目标不存在                  |

细节：

- type 白名单 `match`/`team`，其余 400 `INVALID_QUERY`
- 分页复用 `{ page, pageSize, total }`，pageSize 上限 100 默认 20（全库一致）
- 列表 `type=match` LEFT JOIN matches、`type=team` LEFT JOIN teams，元素带嵌套对象
- PUT 写入：`INSERT OR IGNORE` → `changes===0` 幂等成功 → 读回该行 + JOIN 对象返回；无事务（单条原子）
- DELETE 写入：`DELETE WHERE user_id=? AND target_type=? AND target_id=?`，`changes===0` 静默 204

## 5. 前端

### FavoriteButton（`src/components/FavoriteButton.tsx`，client）

- Props `{ type: "match" | "team"; targetId: number }`
- 挂载：`GET /api/me/favorites/{type}/{id}`；401 → 渲染"收藏"态（未登录）；404 → 视为未收藏（详情页能渲染说明目标存在）；其他错误 → 错误态可重试
- 点击：未登录 → `router.push("/login")`；已登录 → 乐观翻转 UI → PUT/DELETE → 失败回滚 + 错误提示；请求期间禁用
- 视觉：♡ 收藏 / ♥ 已收藏，emerald 强调色、圆角药丸、暗色适配，沿用设计系统
- 竞态：所有请求 `AbortController` + cleanup abort；函数式 setState

### /me 收藏区

- Tab "比赛 / 球队"切换，各自触发 `GET /api/me/favorites?type=&page=`，切换重置 page=1
- 比赛项：主队 vs 客队 + 比分 + 状态徽章 + kickoff；球队项：队名 + logo；点击跳详情页
- 取消收藏：成功 → refetch；响应空 && page>1 → page-1 回退重拉（循环至 page===1）
- 分页复用 `Pagination`；四态（骨架/空"暂无收藏"/错误重试/成功）；暗色适配

### API client

- 新增 `apiPut<T>(path)`、`apiDelete<T>(path)`（均无 body、无 Content-Type），与 apiGet/apiPost/apiPatch 同模式（相对路径 + `!res.ok` 抛 `ApiError`）
- `types.ts` 镜像 FavoriteTarget/FavoriteItem/PagedFavorites/FavoriteStatus

### 集成

- 比赛详情页 `app/matches/[id]/page.tsx`、球队详情页 `app/teams/[id]/page.tsx` 挂 `<FavoriteButton>`（Server Component 内嵌 client 子组件，边界清晰）

## 6. 测试

### 后端（HTTP 契约测试 `favorite.api.test.mts`）

- 401：未登录调全部 4 端点
- 400：非法 type（`foo`）调 PUT/DELETE/GET；列表缺 type
- 404：PUT/isFavorite 对不存在目标（match_id=99999 / team_id=99999）
- 幂等：同目标 PUT 两次 → 两次 200；favorites 表仅 1 行
- 删除幂等：DELETE 两次 → 204 + 204；表无残留
- 列表：type=match 带 match 嵌套对象（断言对阵字段）、分页信封、时间倒序
- isFavorite：已收藏 true / 未收藏 false
- 越权：alice 的收藏列表不带 bob 数据；bob 无法访问 alice 的收藏（无该端点，验证列表隔离）
- 取消后列表 total 递减

### 前端（vitest + RTL）

- FavoriteButton：未登录点击跳转 /login；登录乐观更新成功；失败回滚；401 渲染收藏态；404 视为未收藏
- /me 收藏区：四态；Tab 切换重置 page 并 refetch；取消收藏翻页回退（mock 空响应 + page=2 → 回退 page=1）
- apiPut/apiDelete：成功解析、`!res.ok` 抛 ApiError
- E2E：1 条核心路径（登录 → 收藏比赛 → /me 看到 → 取消）

## 7. OpenAPI 变更

- 新增 4 paths：`/api/me/favorites`（GET）、`/api/me/favorites/{type}/{id}`（GET/PUT/DELETE）
- 新增 schemas：`FavoriteMatchItem`/`FavoriteTeamItem`/`FavoriteItem`（oneOf）/`PagedFavorites`/`FavoriteStatus`/`FavoriteType`
- 均标 `security: [{ cookieAuth: [] }]`
- 错误码新增 `FAVORITE_TARGET_NOT_FOUND`（404）
- 兼容性：仅新增，无破坏性变更

## 8. 越权与安全

- 全部端点 `requireUser` + 只按 `ctx.user.id` 查询/写入，无按用户 ID 参数化的路径 → 越权面为零
- 参数化 SQL（node:sqlite prepared statements），type 白名单校验，targetId 数字校验
- 响应不带 passwordHash 等敏感字段（FavoriteItem 只含公开对象字段）

# 006b 球队归属、球员与球队卡 - 设计稿

> 日期：2026-08-05
> 关联：Project_A 补充块；依赖 002 数据地基（tournaments/teams/matches）+ 006 收藏（Team 轻量语义）；为 007 预测提供球队维度数据基础。

## 1. 范围

三项变更：

1. **球队按赛事归属**：多对多 `tournament_teams` 关联表，根治同名球队无法区分的问题；`/teams` 列表页加赛事筛选
2. **球员数据**：新增 `players` 表，球队详情页与比赛详情页球队卡展示球员名单（2 支演示队各 11 人，其余队空）
3. **比赛详情页球队卡**：两队信息卡（队名链接 + 简称 + 所属赛事 + 近期 3 场战绩 + 球员名单）

不做：球员详情页（无独立页）、球员统计（进球/出场）、转会/合同、球队简介长文。

## 2. 关键决策

1. **多对多关联表**：`tournament_teams(tournament_id, team_id)` 联合主键。一队可属多赛事（真实世界：巴西可参加世界杯 + 其他杯赛），根治"同名球队"——同一球队在不同赛事语境下由 (tournament_id, team_id) 唯一标识。方案对比：单外键 teams.tournament_id（限制一队一赛事，不真实）弃用。
2. **players 表独立**：`team_id FK + name + position(GK/DF/MF/FW) + number + UNIQUE(team_id, number)`。11 人 × 2 演示队 seed，其余队空（players 可空，前端空态兜底）。
3. **findById 轻量、findDetail 聚合分离**：`TeamService.findById` 保持返回轻量 `Team`（收藏校验/列表 JOIN 依赖它，不能变重）；新增 `findDetail(id)` 返回 `TeamDetail extends Team { tournaments: Tournament[]; players: Player[] }`。避免详情接口变重污染轻量路径（关键性能决策）。
4. **契约演进：Team schema 不动，新增 TeamDetail**：`/api/teams/{id}` 响应 schema 从 Team 改为 TeamDetail（响应变大，兼容增强）；收藏内嵌 team、/teams 列表、MatchListSection 继续用轻量 Team。纯增量无破坏。
5. **近期战绩不建新端点**：前端复用 `/api/matches?teamId=&status=finished&pageSize=3` 读时计算（matches 是唯一真相源，与 004 决策一致）。
6. **赛事球队列表新端点**：`GET /api/tournaments/{id}/teams`（分页，tournament_teams JOIN teams）——/teams 列表页赛事筛选的数据源。
7. **备用球员端点**：`GET /api/players?teamId=`（无分页全量）——前端两处展示可直接用 TeamDetail 内嵌，此端点留作 API 完整性备用。
8. **UI 全部走 Open Design**：球队详情页球员区、比赛详情页球队卡、/teams 列表赛事筛选器均 OD 设计（用户硬性要求）。
9. **seed 幂等**：tournament_teams 与 players 均 `INSERT OR IGNORE`；守卫沿用"仅当目标不存在时插入"模式。
10. **TeamDetail 不破坏既有测试**：轻量 Team 语义不变，收藏/bracket/standings/list 全部无感知；仅新增断言。

## 3. 数据模型

```sql
CREATE TABLE IF NOT EXISTS tournament_teams (
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id),
  team_id INTEGER NOT NULL REFERENCES teams(id),
  PRIMARY KEY (tournament_id, team_id)
);

CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER NOT NULL REFERENCES teams(id),
  name TEXT NOT NULL,
  position TEXT NOT NULL CHECK(position IN ('GK','DF','MF','FW')),
  number INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(team_id, number)
);
```

- 建表追加到 `database.service.ts` 幂等段
- seed：教学队 1-4 → 赛事 1；世界杯队 5-52 → 赛事 2（tournament_teams）；红狼（id=1）+ 巴西（id=5）各 11 人（players）

类型（`interface.ts` + 前端 `types.ts` 镜像）：

```ts
type PlayerPosition = "GK" | "DF" | "MF" | "FW";
interface Player {
  id: number;
  teamId: number;
  name: string;
  position: PlayerPosition;
  number: number;
  createdAt: string;
}
interface TeamDetail extends Team {
  tournaments: Tournament[];
  players: Player[];
}
```

球员排序：`ORDER BY CASE position WHEN 'GK' THEN 0 WHEN 'DF' THEN 1 WHEN 'MF' THEN 2 WHEN 'FW' THEN 3 END, number`

## 4. API 契约

| 方法 | 路径                          | 说明                                              | 变更 |
| ---- | ----------------------------- | ------------------------------------------------- | ---- |
| GET  | `/api/teams/{id}`             | 响应扩展为 TeamDetail（含 tournaments + players） | 增强 |
| GET  | `/api/tournaments/{id}/teams` | 赛事球队列表（分页，`?page=&pageSize=`）          | 新增 |
| GET  | `/api/players?teamId=`        | 球队球员（全量 `{ data: Player[] }`）             | 新增 |

细节：

- `/api/teams/{id}`：404 TEAM_NOT_FOUND 不变；TeamDetail extends Team（全字段保留 + tournaments/players）
- `/api/tournaments/{id}/teams`：分页信封 `{ data: Team[]; pagination }`，数据来自 tournament_teams JOIN teams ORDER BY team_id；400 非法 id、404 TOURNAMENT_NOT_FOUND
- `/api/players?teamId=`：teamId 必填正整数；无分页（11 人小表）；400 缺/非法 teamId；无球员队返回 `{ data: [] }`；不做 404（队不存在由调用方先拉 TeamDetail 得知，简单起见 players 端点只校验参数）
- OpenAPI：新增 TeamDetail/Player/PlayerPosition schemas + 2 paths；`/api/teams/{id}` 响应改 TeamDetail；均为公开只读

## 5. 前端

### 球队详情页 `/teams/[id]`（扩展）

- SSR 拉 `TeamDetail`（一次含球员+赛事）
- "球员名单"区：按位置分组（门将/后卫/中场/前锋），号码 + 姓名 + 位置徽章；空态"暂无球员数据"
- "所属赛事"区：赛事 chips 点击跳赛事页
- 保留：比赛列表（Suspense + MatchListSection）、收藏按钮

### 比赛详情页 `/matches/[id]` 球队卡

- header 下方两队信息卡并排
- 每卡：队名链接进球队页 + 简称 + 所属赛事 chips + 近期 3 场战绩（W/D/L 徽章，`/api/matches?teamId=&status=finished&pageSize=3`）+ 球员名单（11 人紧凑列表）
- 数据：SSR 两队 TeamDetail（Promise.all）+ 两队战绩（Promise.all）

### `/teams` 列表页赛事筛选

- 顶部"赛事"下拉（/api/tournaments），选择后调 `/api/tournaments/{id}/teams?page=`
- URL 参数 tournamentId 同步（与积分榜/对阵图一致）
- 未选 → 显示全部（现有行为）
- 卡片标所属赛事名

### 不变

- MatchCard/MatchListSection 继续轻量 Team（避免 N+1 加重）
- 收藏（FavoriteButton/FavoritesSection）无感知

## 6. 测试

### 后端（HTTP 契约）

- TeamDetail：`/api/teams/1` 含 tournaments（赛事 1）+ players（11 人）；`/api/teams/5` 含赛事 2 + players；`/api/teams/6`（未 seed 球员）players 空数组
- tournament_teams：`/api/tournaments/1/teams` 返回 4 队；`/api/tournaments/2/teams` 返回 48 队分页；404 赛事不存在；400 非法 id
- players：`/api/players?teamId=1` 11 人按 GK/DF/MF/FW 排序；缺 teamId 400；非法 400
- seed 幂等：二次启动 tournament_teams/players 不重复
- 兼容回归：全部既有测试通过

### 前端

- teams/[id]：球员区渲染 + 位置分组 + 空态；赛事 chips
- matches/[id]：球队卡（队名链接/赛事/战绩徽章/球员名单）
- /teams：赛事下拉筛选（URL 同步 + 端点切换）
- 既有测试更新：match-detail-page / team-detail-page / teams-page

### E2E

1 条核心路径：赛事列表 → 比赛详情 → 球队卡 → 进球队页 → 球员名单

## 7. OpenAPI 变更

- 新增 schemas：`PlayerPosition`、`Player`、`TeamDetail`（allOf: Team + tournaments/players）
- 新增 paths：`/api/tournaments/{id}/teams`、`/api/players`
- 修改：`/api/teams/{id}` 响应 schema Team → TeamDetail
- 兼容性：响应增强（非破坏），无既有消费方破坏

## 8. 提交序列

1. 数据模型（tournament_teams + players 表 + seed + 类型 + TeamService.findDetail）
2. 后端 Controller（/api/tournaments/{id}/teams + /api/players + /api/teams/{id} 增强）+ 测试
3. OpenAPI 契约
4. 前端球队详情页球员区（OD）
5. 前端比赛详情页球队卡（OD）
6. /teams 列表赛事筛选（OD）
7. 全量验证 + 收尾

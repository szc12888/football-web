# 005a 小组赛积分榜 — 设计稿

> 范围：后端计算 + 前端展示（005b 淘汰赛对阵图另起）
> 关联：004 后端已提供 match 数据源；积分计算收敛在后端 Service 层

## 一、关键决策

1. **拆分**：005 拆为 005a（积分榜）和 005b（对阵图），分别独立开发
2. **筛选**：按赛事 + 小组筛选（当前仅 1 赛事 1 小组，架构预留）
3. **并列排名**：积分→净胜球→进球 三级排序后若仍相同，并列（如 1, 1），下一名跳号（3），最后按 teamId 兜底保证稳定性
4. **统计范围**：仅 `status = 'finished'` 的比赛
5. **UI 实现**：Open Design 设计积分表 UI
6. **stage 语义**：matches 表的 `stage` 字段（如 `"Group A"`），API 直传。UI 筛选器"小组"选中后即为 stage 值。不做多小组总榜。
7. **SSR 参数**：URL query——`/standings?tournamentId=1&stage=Group+A`。SSR 读 `searchParams`，客户端筛选更新 URL。可分享链接。
8. **缓存**：4 队场景不加（YAGNI）。

## 二、架构

**后端**（四层）：

- Service 层：`StandingsService.calculate(tournamentId, stage)` —— 从 matches 读 finished 比赛 → 按 team 聚合 → 三级排序 → 返回 `StandingsRow[]`
- Controller 层：`GET /api/standings?tournamentId={id}&stage={stage}`，公开端点
- 不改 002/003/004 任何代码

**前端**：

- 页面：`/standings`（独立页，Header 可添加链接）
- 筛选器：赛事下拉 + 小组下拉（Client Component）
- 积分表：Server Component 首屏 SSR，客户端筛选触发重取
- 四态：加载骨架/空状态/错误/成功

## 三、数据模型

**后端 `StandingsRow`**：

```ts
{
  rank: number;
  teamId: number;
  teamName: string;
  teamShortName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
}
```

**API**：

| 端点                 | 鉴权 | 参数                    | 响应                       |
| -------------------- | ---- | ----------------------- | -------------------------- |
| `GET /api/standings` | 公开 | `tournamentId`, `stage` | `{ data: StandingsRow[] }` |

## 四、UI

**积分表页面** `/standings`：

- 标题 + 筛选栏（赛事/小组下拉）
- 表头：`# 球队 场 胜 平 负 进球 失球 ± 积分`，emerald-600 背景白字
- 行：排名 1/2/3 左侧 emerald 色条，交替行底色
- 四态 + 暗色模式 + 响应式

## 五、测试

- 后端 `standings.api.test.mts`：正确计算排名/积分/净胜球、并列排名（同分同净胜球同进球→并列且稳定）、无 finished 比赛返回 `[]`、缺 tournamentId 返回 400、不存在 tournament 返回 `[]`
- 前端组件测试：表格渲染、筛选功能、SSR searchParams 同步

## 六、005a 不做的事

- 淘汰赛对阵图（005b）
- 相互战绩 tiebreak
- 赛季/多赛事切换（当前仅 1 赛事）

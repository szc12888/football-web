# 005a 小组赛积分榜 — 设计稿

> 范围：后端计算 + 前端展示（005b 淘汰赛对阵图另起）
> 关联：004 后端已提供 match 数据源；积分计算收敛在后端 Service 层

## 一、关键决策

1. **拆分**：005 拆为 005a（积分榜）和 005b（对阵图），分别独立开发
2. **筛选**：按赛事 + 小组筛选（当前仅 1 赛事 1 小组，架构预留）
3. **排名**：三级排序——积分降序 → 净胜球降序 → 进球数降序。胜 3 分、平 1 分、负 0 分
4. **统计范围**：仅 `finished` 比赛
5. **UI 实现**：Open Design 设计积分表 UI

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

- 后端 `standings.api.test.mts`：正确计算、空结果、缺参数 400
- 前端组件测试：表格渲染、筛选功能

## 六、005a 不做的事

- 淘汰赛对阵图（005b）
- 相互战绩 tiebreak
- 赛季/多赛事切换（当前仅 1 赛事）

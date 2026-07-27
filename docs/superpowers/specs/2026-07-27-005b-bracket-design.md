# 005b 淘汰赛对阵图 — 设计稿

> 范围：后端对阵图计算 + 前端树形展示
> 关联：004 match 数据源；积分计算收敛后端 Service 层

## 一、关键决策

1. **数据来源**：种子数据新增 4 场淘汰赛（半决赛×2 + 决赛 + 三四名），存在 matches 表
2. **淘汰赛制**：4 队，半决赛→决赛+三四名。按小组排名对阵（1st vs 4th, 2nd vs 3rd）
3. **stage 标识**：`Semifinals`、`Final`、`Third Place`
4. **UI**：Open Design 设计树形对阵图

## 二、架构

**后端**：

- Service：`BracketService.build(tournamentId)` —— 从 matches 读淘汰赛 → 按 round 分组 → 返回 `BracketRound[]`
- Controller：`GET /api/bracket?tournamentId={id}`，公开
- seed：bootstrap.js 新增 4 场淘汰赛（按小组排名自动对阵）

**前端**：

- 页面：`/bracket`，树形对阵图（OD 设计）
- 左半决赛 → 右决赛，三四名并列
- 节点：队名 + 比分/VS + status 徽标

## 三、数据模型

```ts
BracketRound = { label: string; matches: BracketMatch[] }
BracketMatch = { id; homeTeamId; awayTeamId; homeScore; awayScore; status; homeTeamName; awayTeamName; nextMatchId? }
```

## 四、种子数据

bootstrap.js 在已有 seed 之后，检测淘汰赛为空时新增：

- match 7: 红狼 vs 金狮 (Semifinals, scheduled)
- match 8: 蓝鹰 vs 绿隼 (Semifinals, scheduled)
- match 9: TBD vs TBD (Final, scheduled)
- match 10: TBD vs TBD (Third Place, scheduled)

## 五、005b 不做的事

- 自动晋级计算（队伍晋级需 004 录入赛果后手动改 next 轮 match 的 homeTeamId/awayTeamId）
- 积分榜联动
- 多赛事对阵图切换

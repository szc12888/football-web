# 005b：淘汰赛对阵图

> 状态：已验收
> 关联事项：004 match 数据源；005a 积分榜（同系列独立）

## 目标

用户可以查看淘汰赛对阵图，了解半决赛、决赛与三四名决赛的对阵关系与晋级路径。

## 用户故事

作为球迷，我希望查看淘汰赛对阵图，以便了解各队晋级路径与对阵安排。

## 范围

- `GET /api/bracket?tournamentId={id}`（公开）
- 按 stage（Semifinals / Final / Third Place）分组返回淘汰赛对阵，组内按 round 与 kickoffAt 排序
- 种子数据提供 4 场淘汰赛（半决赛×2 + 决赛 + 三四名决赛）
- 前端 `/bracket` 页面：树形对阵图，SSR/客户端适配，四态（加载/成功/空/错误）+ 暗色模式
- Header 导航栏新增"对阵图"入口

## 非目标

- 自动晋级计算（队伍晋级后需通过 004 录入手动更新下一轮 homeTeamId/awayTeamId）
- 积分榜联动
- 多赛事对阵图切换
- 用户交互（预测、评论、收藏）

## 业务规则

- BR-01：仅返回 `stage IN ('Semifinals', 'Final', 'Third Place')` 的比赛
- BR-02：按 stage 分组返回，每组 label 为 stage 值；组内按 round 升序、kickoffAt 升序排列
- BR-03：缺 tournamentId → 400 `INVALID_QUERY`
- BR-04：指定 tournamentId 下无淘汰赛 → 200 `data: []`；不存在赛事 → 200 `data: []`
- BR-05：淘汰赛数据来自 matches 表，不建独立淘汰赛实体

## Contract 影响

- 结论：新增
- OpenAPI operation：`GET /api/bracket`

## 验收标准

- AC-01：给定含 4 场淘汰赛的赛事，返回 3 个 stage 分组（Semifinals 含 2 场、Final 含 1 场、Third Place 含 1 场），组内按 round 升序
- AC-02：给定无淘汰赛的赛事，返回 200 `data: []`
- AC-03：缺 tournamentId → 400 `INVALID_QUERY`
- AC-04：前端对阵图页面正确渲染树形结构（左半决赛 → 右决赛+三四名），含队名、比分/VS、状态徽标
- AC-05：前端覆盖加载骨架/成功/空结果/错误四态
- AC-06：暗色模式适配
- AC-07：Header 导航栏含"对阵图"链接并正确跳转

## 验证映射

| AC    | 验证方式            | 命令                                | 结果 / 证据         |
| ----- | ------------------- | ----------------------------------- | ------------------- |
| AC-01 | API / Contract Test | `npm run test --workspace backend`  | 4/4 通过            |
| AC-02 | API / Contract Test | 同上                                | 4/4 通过            |
| AC-03 | API / Contract Test | 同上                                | 4/4 通过            |
| AC-04 | 组件测试            | `npm run test --workspace frontend` | 6/6 通过            |
| AC-05 | 组件测试            | 同上                                | 6/6 通过            |
| AC-06 | 人工                | 暗色模式切换验证                    | 已通过              |
| AC-07 | 组件测试            | `npm run test --workspace frontend` | Header 渲染含对阵图 |

## 验收记录

- `npm run check`：通过

# 005a：小组赛积分榜

> 状态：已验收
> 关联事项：004 后端已提供 match 数据源

## 目标

用户可以查看小组赛积分榜，按积分/净胜球/进球数排名，了解各队出线形势。

## 用户故事

作为球迷，我希望查看积分榜，以便了解各组排名和出线形势。

## 范围

- `GET /api/standings?tournamentId={id}&stage={stage}`（公开）
- 积分计算（胜3平1负0），三级排序，并列排名（同分同GD同GF→并列，跳号）
- 前端 `/standings` 页面：筛选栏 + 积分表，SSR + 客户端筛选

## 非目标

- 淘汰赛对阵图（005b）
- 相互战绩 tiebreak
- 多赛事总榜

## 业务规则

- BR-01：仅 `status='finished'` 比赛参与统计
- BR-02：胜3分、平1分、负0分
- BR-03：排序——积分降序 → 净胜球降序 → 进球降序 → teamId 升序（稳定）
- BR-04：并列排名（如 1, 1，下一名 3），判断标准：积分+净胜球+进球三者完全相同
- BR-05：缺 tournamentId 或 stage → 400 INVALID_QUERY
- BR-06：无 finished 比赛 → 200 `data: []`

## Contract 影响

- 结论：新增
- OpenAPI operation：`GET /api/standings`

## 验收标准

- AC-01：给定 finished 比赛，计算积分/净胜球正确，按三级排序
- AC-02：两队同分同净胜球同进球 → rank 并列，下一名跳号
- AC-03：无 finished 比赛 → 200 `data: []`
- AC-04：缺 tournamentId → 400 `INVALID_QUERY`
- AC-05：前端积分表渲染正确（含筛选器），URL 同步
- AC-06：暗色模式适配

## 验证映射

| AC    | 验证方式            | 命令                                | 结果 / 证据 |
| ----- | ------------------- | ----------------------------------- | ----------- |
| AC-01 | API / Contract Test | `npm run test --workspace backend`  | 通过        |
| AC-02 | API / Contract Test | 同上                                | 通过        |
| AC-03 | API / Contract Test | 同上                                | 通过        |
| AC-04 | API / Contract Test | 同上                                | 通过        |
| AC-05 | 组件测试            | `npm run test --workspace frontend` | 通过        |
| AC-06 | 人工                | 暗色模式切换验证                    | 通过        |

## 验收记录

- `npm run check`：通过

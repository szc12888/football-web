# 013：世界杯球员大名单（26 人 + 首发/替补）

> 状态：设计已批准，待实现
> 关联事项：006b 球员功能的真实化——真实世界杯每队 26 人大名单（11 首发 + 15 替补）；数据源维基百科 "2026 FIFA World Cup squads" 页。

## 目标

2026 世界杯 48 队每队 26 人真实大名单（首发 11 + 替补 15），球员数据区分首发/替补；前端按首发/替补分组展示，贴近真实比赛（替补可上场）。

## 用户故事

作为球迷用户，我希望球队详情页看到真实 26 人大名单（首发与替补分开展示），以便了解球队阵容配置。

## 范围

- players 表新增 `is_starter INTEGER NOT NULL DEFAULT 0`（旧库 ALTER 兼容）
- `Player` interface + OpenAPI Player schema 新增 `isStarter: boolean`
- seed：世界杯 48 队真实 26 人名单（维基 squads 页解析；首发 11 人 is_starter=1）
- 现有虚构演示队红狼（team 1）保持 11 人（无真实名单，is_starter=1）；Brazil 等真实队替换为 26 人真实名单
- 前端：球队详情页 + 比赛详情页球队卡球员区按"首发 / 替补"分组展示（替补折叠或标签）
- 契约测试 + 组件测试

## 非目标

- 比赛级换人事件（谁换谁、第几分钟）——超出课程范围，无此数据模型
- 球衣号码/位置之外的球员详情（生日、身高、俱乐部）
- 红狼等虚构队扩充到 26 人（无真实数据源）

## 业务规则

- BR-01：`is_starter` 仅 0/1；真实队 seed 首发恰 11 人、替补 15 人、合计 26 人。
- BR-02：虚构演示队（红狼）保持 11 人全部首发（is_starter=1）；`UNIQUE(team_id, number)` 约束不变。
- BR-03：球员排序——首发在前（GK→DF→MF→FW→号码），替补在后（同位置排序）；接口返回顺序即展示顺序。
- BR-04：seed 幂等（players 表空时插入）；真实名单替换旧 Brazil 11 人（旧库已存在 players 的巴西 11 人需清旧插新——按 team_id 更新策略）。
- BR-05：数据来源维基 squads 页（代理抓取 wikitext 解析），48 队名单完整性校验（每队 26 人、位置合法、号码唯一）。

## Contract 影响

- 结论：变更（兼容性扩展）。
- 理由：`Player` schema 新增可选字段 `isStarter`（默认 false 语义由后端填充），既有消费者不受影响。
- OpenAPI operation：`Player` schema（被 GET /api/players、/api/teams/{id} 引用）。
- 迁移 / 废弃安排：新列可空/默认 0，向后兼容。

## 验收标准

- **AC-01**：`GET /api/teams/{id}`（世界杯真实队，如 Brazil）players 共 26 人，isStarter=true 恰 11 人；红狼（team 1）仍 11 人全首发。
- **AC-02**：`GET /api/players?teamId=`（真实队）返回按首发在前、位置分组、号码排序；含 isStarter 字段。
- **AC-03**：世界杯 48 队每队 26 人（数据一致性脚本断言：48×26、每队首发 11、号码唯一）。
- **AC-04**：前端球队详情页球员区显示"首发（11）/ 替补（15）"分组，首发默认展开、替补可折叠；比赛详情页球队卡同样分组。
- **AC-05**：旧库升级（已有 players 数据）后 is_starter 列存在且默认 0；Brazil 旧 11 人被真实 26 人替换（幂等）。

## 验证映射

| AC       | 验证方式            | 命令或可复现步骤                                                           | 结果 / 证据 |
| -------- | ------------------- | -------------------------------------------------------------------------- | ----------- |
| AC-01/02 | API / Contract Test | `npm run test --workspace backend`（teams-players.api.test.mts，全量 111） | 通过        |
| AC-03    | 数据一致性脚本      | `node scripts/verify-squad-data.mjs`（10/10：48×26、首发 11、号码唯一）    | 通过        |
| AC-04    | 前端组件测试        | `npm run test --workspace frontend`（team-detail 分组用例，全量 148）      | 通过        |
| AC-05    | Migration 幂等      | teams-players AC-07（seed 幂等 1259 行两次启动不变）+ ALTER 守卫           | 通过        |
| 全量     | npm run check       | lint + format + test + build                                               | 通过        |

## 验收记录

- 实现计划：spec 直接实现。提交区间（dev）：后端 `26a5057`（is_starter 列 + 48 队真实 26 人 seed + verify 脚本）、守卫修复 `04a2b47`（合并 `f2406ee`，空库/最小结构库兼容）、前端 `24f3207`（首发/替补分组展示 + PlayerGrid/PlayerRowList）。
- 数据源：维基 squads 页（48×26=1248 人）+ 分组页 lineup（每队小组赛首战首发 11）。解析要点：`nat fs g player` 模板、lineup 表格含 subon 替补标记（首发=无 subon）、RWB/LWB 三字母位置、disambig 名字归一化、Curaçao 重音队名归一化。
- 语义：`is_starter` = 球队级"小组赛首战首发"快照；比赛级首发见 014（match_lineups）。
- `npm run check`：通过（前端 148 + 后端 111 + build + format:check）。verify 10/10。
- 人工验收：待执行（球队详情页首发/替补分组观感）。
- 已知限制：无换人事件模型；虚构队红狼保持 11 人（is_starter 全 1）；巴西旧 11 人被真实 26 人替换（自愈逻辑按队检查数量）。

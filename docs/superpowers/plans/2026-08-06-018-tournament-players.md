# 018：赛事级球员模型——实施计划

> Spec：`specs/018-tournament-players.md`（已定稿）。执行：subagent-driven（后端 + 前端并行）。
> 用户已确认：旧库直接重建（无迁移）；combobox 摘要全显示；编辑改名不查重；级联顺序 match_lineups → tournament_players → players。

## 后端要点（subagent A）

1. **DDL**（database.service.ts）：`players` 表重建为档案（id, name, created_at）；新表 `tournament_players`（tournament_id/team_id/player_id/number/position/is_starter/created_at + UNIQUE(tournament_id, team_id, number) + player_id 索引）。旧库检测：players 有 team_id 列 → 视为旧结构，**直接 DROP 旧 players 后按新结构重建**（用户确认无迁移）。
2. **seed 重建**：squadSeed 数据（1248 世界杯 + 红狼 11）——**每个 rows 行建一个档案**（重名如巴西两个 Danilo 各建档案，符合"宁可多档案"）+ tournament_players 关联行（世界杯挂 tournament_id=2、红狼挂 tournament_id=1，含 number/position/is_starter）。自愈逻辑改按 (tournament_id, team_id) 计数 tournament_players（期望值不变：红狼 11、世界杯各 26）。014 lineup seed 名字解析改：`SELECT p.id FROM players p JOIN tournament_players tp ON tp.player_id = p.id WHERE tp.tournament_id = 2 AND p.name = ? AND tp.team_id IN (?, ?) LIMIT 1`。
3. **015 PlayerAdminService 改造**：createPlayer 必带 tournamentId（404 校验赛事存在）+ teamId + 可选 playerId（复用档案：传 playerId 则只建关联行并校验档案存在；不传则新建档案）；号码冲突按 (tournament_id, team_id, number)；PATCH 拒绝 tournamentId/teamId 变更（改 name 直接改档案名）；删除级联顺序 match_lineups → tournament_players → players（409 PLAYER_IN_USE 默认 + ?cascade=1）。
4. **016 importPlayers**：条目加 `id` 键（-1=新建档案；数字=复用 + 校验①档案存在 ②name 与档案名一致，否则该条 error"档案不存在"/"id 与名字不匹配"整体 400）；幂等 (tournament_id, team_id, number)；导入条目加 `tournamentName`（必填，库内存在）。
5. **014 LineupService.updateLineup 校验**：playerId 须存在 tournament_players 行 (match.tournament_id, match.home_team_id, player_id) 或 (match.tournament_id, match.away_team_id, player_id)，否则 400 PLAYER_NOT_IN_MATCH。getLineup JOIN 不变（match_lineups → players）。
6. **浏览端**：
   - `GET /api/players`：teamId 单独 → 关联行列表不去重（每条含 tournamentId + tournamentName + teamId + teamName + number/position/isStarter + playerId + name）；tournamentId+teamId → 该赛事该队关联行；q → 全局档案模糊搜 + 每个档案完整 summary 数组（即使不传 q 也带 summary）。
   - `GET /api/teams/:id`：players 改为按赛事分组 `[{ tournamentId, tournamentName, players: [...] }]`。
7. **OpenAPI**：Player 语义调整（关联行视角 + tournamentId）、TeamDetail.players 分组结构、GET /api/players 参数（q/tournamentId/teamId）与响应、015/016 请求体变化、级联警告描述。
8. **测试**：teams-players.api.test.mts、team-player-crud.api.test.mts、import.api.test.mts、lineup.api.test.mts、worldcup-real-data 相关断言全量更新（seed 数量/结构变化）；新增 AC-01..AC-09 用例。

## 前端要点（subagent B，按契约 mock 开发）

1. `frontend/src/lib/types.ts`：Player 结构（+tournamentId）、TeamDetail.players 改为分组结构 `{ tournamentId, tournamentName, players: Player[] }[]`、PlayersSearchResult（q 搜索带 summary）。
2. **球队详情页**（teams/[id]/page.tsx）：球员区按赛事分组（组标题"赛事名 · N 人"），**移除首发/替补分组**（PlayerGrid 位置分组保留在组内？——按 spec：组内显示球员徽章（号码+名字+位置），不再分首发/替补）。
3. **比赛详情页**（matches/[id]/page.tsx）：球队卡球员名单 = 该场比赛赛事的名单（TeamDetail.players 分组里取 match.tournamentId 那组）；该场首发（014 lineup）展示逻辑不变。
4. **admin 球队管理页**（admin/teams/page.tsx）：球员列表显示**档案 id**；建球员弹窗改 combobox：输入名字 → `GET /api/players?q=` 列同名档案（摘要：赛事/队伍/号码/位置）+ 底部"新增球员"；选档案 → 提交带 playerId；选新增 → 不带 playerId；编辑弹窗（号码/位置/首发，不含赛事/队伍变更）。
5. 组件测试更新 + 新增（team-detail 按赛事分组、admin-teams combobox、match-detail 赛事名单）。

## 派发说明

- 后端 subagent 与前端 subagent 并行（前端按契约 mock，不依赖后端运行）。
- prompt 必须含：超时指示（禁止全量测试、单文件优先、长命令显式 timeout）；TDD（RED→GREEN 证据）；测试前 `npm run build --workspace backend`；只改自己领域文件、禁止 git 操作。
- 完成后主 agent：format + 全量 check + 分块提交 + push dev。

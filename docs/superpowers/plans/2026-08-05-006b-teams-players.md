# 006b 球队归属、球员与球队卡 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 球队按赛事归属（多对多）+ 球员数据（2 演示队各 11 人）+ 比赛详情页球队卡（赛事/战绩/球员）。

**Architecture:** 新增 `tournament_teams` 关联表与 `players` 表（database.service.ts 幂等段）；`TeamService.findById` 保持轻量、新增 `findDetail` 聚合（tournaments + players）；`/api/teams/{id}` 响应增强为 TeamDetail，新增 `/api/tournaments/{id}/teams` 与 `/api/players?teamId=`；前端三处 UI（球队详情页球员区、比赛详情页球队卡、/teams 赛事筛选）走 Open Design。

**Tech Stack:** Midway.js + node:sqlite + Next.js 16 + vitest + node --test + OpenAPI 3.1。

## Global Constraints

- 分层铁则：Controller 仅协议转换；Service 业务 + 参数化 SQL；Entity 持久化。
- `TeamService.findById` 保持返回轻量 `Team`（收藏校验/列表依赖），新增 `findDetail(id): TeamDetail`——轻量/聚合分离，详情变重不得污染轻量路径。
- Team schema 不动；新增 `TeamDetail extends Team { tournaments: Tournament[]; players: Player[] }`、`Player`、`PlayerPosition`。
- players.position 枚举 `GK/DF/MF/FW`；排序 `CASE position WHEN 'GK' THEN 0 WHEN 'DF' THEN 1 WHEN 'MF' THEN 2 WHEN 'FW' THEN 3 END, number`。
- 近期战绩不建端点：前端复用 `/api/matches?teamId=&status=finished&pageSize=3`。
- seed 幂等：`INSERT OR IGNORE`；tournament_teams 教学队 1-4→赛事 1、世界杯队 5-52→赛事 2；players 红狼(1)+巴西(5) 各 11 人。
- 建表追加到 `database.service.ts` 幂等段（无 migration 目录）。
- UI 任务全部走 Open Design（OD MCP 在主 agent 可用；subagent 不可用——UI 任务 Inline 执行）。
- 测试：后端 HTTP 契约（spawn 真实后端 + fetch）；前端 vitest + 原生 fetch spy。
- 提交 Conventional Commits；`npm run format` 于提交前。
- 既有测试不得回归（AC-08）。

---

### Task 1: 数据模型（tournament_teams + players 表 + seed + 类型 + TeamService.findDetail）

**Files:**

- Modify: `backend/src/entity/database.service.ts`（建表段追加 2 表 + seed 段追加关联与球员）
- Modify: `backend/src/interface.ts`（追加 PlayerPosition/Player/TeamDetail）
- Modify: `backend/src/entity/team.service.ts`（新增 findDetail + findByTournament）
- Modify: `backend/src/entity/tournament.service.ts`（新增 findTeamsByTournament）

**Interfaces:**

- Consumes: `DatabaseService.database`；`Tournament`/`Team`/`Player` 类型。
- Produces:
  - `type PlayerPosition = "GK" | "DF" | "MF" | "FW"`
  - `interface Player { id: number; teamId: number; name: string; position: PlayerPosition; number: number; createdAt: string }`
  - `interface TeamDetail extends Team { tournaments: Tournament[]; players: Player[] }`
  - `TeamService.findDetail(id: number): TeamDetail`（404 TEAM_NOT_FOUND 不变；tournaments 按 id 升序、players 按位置排序）
  - `TeamService.findByTournament(tournamentId: number, page: number, pageSize: number): { data: Team[]; pagination: { page; pageSize; total } }`（tournament_teams JOIN teams）
  - `TournamentService.findTeamsByTournament(tournamentId: number, page: number, pageSize: number): { data: Team[]; pagination }`（内部调 TeamService.findByTournament 或直接查库——**决定：TournamentService 持有 TeamService 依赖并委托**，保持"赛事校验 + 球队查询"分层）

- [ ] **Step 1: 建表 + seed + 类型 + Service 实现（TDD 说明）**

> 仓库无 Service 级单测（AGENTS.md 关键决策），本任务的 TDD 载体在 Task 2 的 HTTP 契约测试。本步骤直接实现。

`backend/src/entity/database.service.ts` 在 favorites 建表段（第 109 行 `db.exec` 后）追加：

```ts
db.exec(`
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
`);
```

seed 追加（在世界杯 tournament 2 插入块之后，文件末尾 `db.exec` 追加独立幂等块）：

```ts
const ttCount = (
  db.prepare("SELECT COUNT(*) AS n FROM tournament_teams").get() as {
    n: number;
  }
).n;
if (ttCount === 0) {
  db.exec(`
    INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id)
    SELECT 1, id FROM teams WHERE id BETWEEN 1 AND 4;
    INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id)
    SELECT 2, id FROM teams WHERE id BETWEEN 5 AND 52;
  `);
}
const playerCount = (
  db.prepare("SELECT COUNT(*) AS n FROM players").get() as { n: number }
).n;
if (playerCount === 0) {
  db.exec(`
    INSERT INTO players (team_id, name, position, number) VALUES
      (1, '阿力', 'GK', 1),
      (1, '赵盾', 'DF', 2),
      (1, '钱峰', 'DF', 3),
      (1, '孙固', 'DF', 4),
      (1, '李卫', 'DF', 5),
      (1, '周中', 'MF', 6),
      (1, '吴边', 'MF', 7),
      (1, '郑前', 'MF', 8),
      (1, '王锋', 'FW', 9),
      (1, '冯远', 'FW', 10),
      (1, '陈越', 'FW', 11),
      (5, 'Alisson', 'GK', 1),
      (5, 'Danilo', 'DF', 2),
      (5, 'Marquinhos', 'DF', 3),
      (5, 'Thiago Silva', 'DF', 4),
      (5, 'Alex Sandro', 'DF', 6),
      (5, 'Casemiro', 'MF', 5),
      (5, 'Paqueta', 'MF', 8),
      (5, 'Fred', 'MF', 17),
      (5, 'Neymar', 'FW', 10),
      (5, 'Vinicius Jr', 'FW', 7),
      (5, 'Rodrygo', 'FW', 11);
  `);
}
```

`backend/src/interface.ts` 末尾追加：

```ts
export type PlayerPosition = "GK" | "DF" | "MF" | "FW";

export interface Player {
  id: number;
  teamId: number;
  name: string;
  position: PlayerPosition;
  number: number;
  createdAt: string;
}

export interface TeamDetail extends Team {
  tournaments: Tournament[];
  players: Player[];
}
```

`backend/src/entity/team.service.ts` 追加（保留 findById 轻量不变）：

```ts
type PlayerRow = {
  id: number;
  team_id: number;
  name: string;
  position: string;
  number: number;
  created_at: string;
};

function mapPlayer(row: PlayerRow): Player {
  return {
    id: row.id,
    teamId: row.team_id,
    name: row.name,
    position: row.position as PlayerPosition,
    number: row.number,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
  };
}

findDetail(id: number): TeamDetail {
  const team = this.findById(id);
  const tournamentRows = this.database.database
    .prepare(
      `SELECT t.id, t.name, t.year, t.country, t.created_at
       FROM tournament_teams tt
       JOIN tournaments t ON t.id = tt.tournament_id
       WHERE tt.team_id = ? ORDER BY t.id`,
    )
    .all(id) as Array<{
    id: number;
    name: string;
    year: string;
    country: string | null;
    created_at: string;
  }>;
  const tournaments: Tournament[] = tournamentRows.map((r) => ({
    id: r.id,
    name: r.name,
    year: r.year,
    country: r.country,
    createdAt: new Date(`${r.created_at.replace(" ", "T")}Z`).toISOString(),
  }));
  const playerRows = this.database.database
    .prepare(
      `SELECT id, team_id, name, position, number, created_at
       FROM players WHERE team_id = ?
       ORDER BY CASE position WHEN 'GK' THEN 0 WHEN 'DF' THEN 1 WHEN 'MF' THEN 2 WHEN 'FW' THEN 3 END, number`,
    )
    .all(id) as PlayerRow[];
  return { ...team, tournaments, players: playerRows.map(mapPlayer) };
}

findByTournament(
  tournamentId: number,
  page: number,
  pageSize: number,
): { data: Team[]; pagination: { page: number; pageSize: number; total: number } } {
  const pSize = Math.min(pageSize, 100);
  const total = (
    this.database.database
      .prepare(
        "SELECT COUNT(*) AS n FROM tournament_teams WHERE tournament_id = ?",
      )
      .get(tournamentId) as { n: number }
  ).n;
  const rows = this.database.database
    .prepare(
      `SELECT te.id, te.name, te.short_name, te.logo_url, te.created_at
       FROM tournament_teams tt
       JOIN teams te ON te.id = tt.team_id
       WHERE tt.tournament_id = ?
       ORDER BY te.id LIMIT ? OFFSET ?`,
    )
    .all(tournamentId, pSize, (page - 1) * pSize) as TeamRow[];
  return {
    data: rows.map(mapTeam),
    pagination: { page, pageSize: pSize, total },
  };
}
```

`backend/src/entity/tournament.service.ts` 追加（注入 TeamService 委托）：

```ts
import { TeamService } from "./team.service";
import { Team } from "../interface";

@Inject()
teamService: TeamService;

findTeamsByTournament(
  tournamentId: number,
  page: number,
  pageSize: number,
): { data: Team[]; pagination: { page: number; pageSize: number; total: number } } {
  this.findById(tournamentId); // 404 校验赛事存在
  return this.teamService.findByTournament(tournamentId, page, pageSize);
}
```

- [ ] **Step 2: 编译验证**

Run: `npm run build --workspace backend; npm run lint --workspace backend`
Expected: PASS。

- [ ] **Step 3: Commit**

```bash
git add backend/src/entity/database.service.ts backend/src/interface.ts backend/src/entity/team.service.ts backend/src/entity/tournament.service.ts
git commit -m "feat(backend): add tournament_teams and players tables with seed"
```

---

### Task 2: 后端端点（Controller + HTTP 契约测试）

**Files:**

- Modify: `backend/src/controller/browse.controller.ts`（/api/teams/:id 增强 + 2 新端点）
- Modify: `backend/test/browse.api.test.mts`（TeamDetail 断言）
- Create: `backend/test/teams-players.api.test.mts`（tournament teams + players 契约测试）

**Interfaces:**

- Consumes: `TeamService.findDetail`、`TournamentService.findTeamsByTournament`（Task 1）；`parseId`/`invalidQuery`。
- Produces: 3 个 HTTP 行为：
  - `GET /api/teams/:id` → `{ data: TeamDetail }`
  - `GET /api/tournaments/:id/teams?page=&pageSize=` → `{ data: Team[]; pagination }`
  - `GET /api/players?teamId=` → `{ data: Player[] }`

- [ ] **Step 1: 写失败的 HTTP 契约测试**

创建 `backend/test/teams-players.api.test.mts`（复用 startServer/stopServer 模式，从 `admin.match.api.test.mts` 复制骨架）：

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";

const BACKEND_DIR = join(import.meta.dirname, "..");
let server: ChildProcess | null = null;
let baseUrl = "";
let dbPath = "";

async function startServer(): Promise<void> {
  const port = String(7900 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "006b-"));
  dbPath = join(dbDir, "test.sqlite");
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      COOKIE_SECURE: "false",
      BACKEND_PORT: port,
      DATABASE_PATH: dbPath,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", () => {});
  server.stderr?.on("data", () => {});
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  throw new Error("backend did not become healthy");
}

function stopServer(): void {
  if (server) {
    server.kill("SIGTERM");
    server = null;
  }
  if (dbPath) {
    try {
      rmSync(dbPath, { force: true });
    } catch {}
    dbPath = "";
  }
}

test("AC-01/AC-02: GET /api/teams/:id returns TeamDetail with tournaments and players", async () => {
  await startServer();
  try {
    const r1 = await fetch(`${baseUrl}/api/teams/1`);
    assert.equal(r1.status, 200);
    const t1 = (await r1.json()).data;
    assert.equal(t1.name, "红狼");
    assert.equal(t1.shortName, "RED");
    assert.ok(Array.isArray(t1.tournaments));
    assert.ok(t1.tournaments.some((t: { id: number }) => t.id === 1));
    assert.ok(Array.isArray(t1.players));
    assert.equal(t1.players.length, 11);
    assert.equal(t1.players[0].position, "GK");
    assert.equal(t1.players[1].position, "DF");
    const r5 = await fetch(`${baseUrl}/api/teams/5`);
    const t5 = (await r5.json()).data;
    assert.ok(t5.tournaments.some((t: { id: number }) => t.id === 2));
    assert.equal(t5.players.length, 11);
    const r6 = await fetch(`${baseUrl}/api/teams/6`);
    const t6 = (await r6.json()).data;
    assert.deepEqual(t6.players, []);
  } finally {
    stopServer();
  }
});

test("AC-03: GET /api/teams/999 returns 404", async () => {
  await startServer();
  try {
    const r = await fetch(`${baseUrl}/api/teams/999`);
    assert.equal(r.status, 404);
    assert.equal((await r.json()).error.code, "TEAM_NOT_FOUND");
  } finally {
    stopServer();
  }
});

test("AC-04: GET /api/tournaments/:id/teams paginates", async () => {
  await startServer();
  try {
    const r1 = await fetch(`${baseUrl}/api/tournaments/1/teams`);
    assert.equal(r1.status, 200);
    const b1 = await r1.json();
    assert.equal(b1.pagination.total, 4);
    assert.equal(b1.data.length, 4);
    assert.equal(b1.data[0].name, "红狼");
    const r2 = await fetch(
      `${baseUrl}/api/tournaments/2/teams?page=1&pageSize=12`,
    );
    const b2 = await r2.json();
    assert.equal(b2.pagination.total, 48);
    assert.equal(b2.data.length, 12);
  } finally {
    stopServer();
  }
});

test("AC-05: tournament teams 404 and 400", async () => {
  await startServer();
  try {
    const notFound = await fetch(`${baseUrl}/api/tournaments/999/teams`);
    assert.equal(notFound.status, 404);
    assert.equal((await notFound.json()).error.code, "TOURNAMENT_NOT_FOUND");
    const bad = await fetch(`${baseUrl}/api/tournaments/abc/teams`);
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, "INVALID_QUERY");
  } finally {
    stopServer();
  }
});

test("AC-06: GET /api/players?teamId= sorted by position", async () => {
  await startServer();
  try {
    const ok = await fetch(`${baseUrl}/api/players?teamId=1`);
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.data.length, 11);
    assert.equal(body.data[0].position, "GK");
    assert.deepEqual(
      body.data.slice(1, 5).map((p: { position: string }) => p.position),
      ["DF", "DF", "DF", "DF"],
    );
    const empty = await fetch(`${baseUrl}/api/players?teamId=6`);
    assert.equal((await empty.json()).data.length, 0);
    const missing = await fetch(`${baseUrl}/api/players`);
    assert.equal(missing.status, 400);
    const bad = await fetch(`${baseUrl}/api/players?teamId=abc`);
    assert.equal(bad.status, 400);
  } finally {
    stopServer();
  }
});

test("AC-07: seed idempotent across two starts", async () => {
  await startServer();
  const p1 = server;
  const r1 = await fetch(`${baseUrl}/api/teams/1`).then((r) => r.json());
  const players1 = r1.data.players.length;
  p1?.kill("SIGTERM");
  await new Promise((res) => setTimeout(res, 500));
  await startServer();
  try {
    const r2 = await fetch(`${baseUrl}/api/teams/1`).then((r) => r.json());
    assert.equal(r2.data.players.length, players1);
    const tt = await fetch(`${baseUrl}/api/tournaments/1/teams`).then((r) =>
      r.json(),
    );
    assert.equal(tt.pagination.total, 4);
  } finally {
    stopServer();
  }
});
```

注意：AC-07 测试手动 kill 再 startServer——`startServer` 内部复用全局 `server` 变量，第二次调用会覆盖；测试内先存 `p1` 再 kill 再 start 即可（与 browse.api 幂等测试模式一致）。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm run build --workspace backend; npm run test --workspace backend`
Expected: FAIL — `/api/tournaments/1/teams` 404、`/api/players` 404、`/api/teams/1` 无 tournaments/players 字段。

- [ ] **Step 3: Controller 实现**

`backend/src/controller/browse.controller.ts`：

```ts
@Get("/tournaments/:id/teams")
async listTournamentTeams(
  @Param() params: { id: string },
  @Query() query: Record<string, string | string[] | undefined>,
) {
  const id = parseId(params.id, "赛事");
  const filters = parseTeamFilters(query);
  return this.tournamentService.findTeamsByTournament(id, filters.page, filters.pageSize);
}

@Get("/teams/:id")
async getTeam(@Param() params: { id: string }) {
  return { data: this.teamService.findDetail(parseId(params.id, "球队")) };
}

@Get("/players")
async listPlayers(
  @Query() query: Record<string, string | string[] | undefined>,
) {
  const teamIdRaw = single(query, "teamId");
  if (teamIdRaw === undefined) throw invalidQuery("teamId 必填");
  const teamId = Number(teamIdRaw);
  if (!Number.isInteger(teamId) || teamId < 1) {
    throw invalidQuery("teamId 必须为正整数");
  }
  return { data: this.teamService.listPlayers(teamId) };
}
```

`backend/src/entity/team.service.ts` 追加 `listPlayers`：

```ts
listPlayers(teamId: number): Player[] {
  const rows = this.database.database
    .prepare(
      `SELECT id, team_id, name, position, number, created_at
       FROM players WHERE team_id = ?
       ORDER BY CASE position WHEN 'GK' THEN 0 WHEN 'DF' THEN 1 WHEN 'MF' THEN 2 WHEN 'FW' THEN 3 END, number`,
    )
    .all(teamId) as PlayerRow[];
  return rows.map(mapPlayer);
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npm run build --workspace backend; npm run test --workspace backend`
Expected: PASS — 76 旧 + teams-players.api.test.mts 6 个全过。

- [ ] **Step 5: 既有测试兼容检查**

Run: `npm run test --workspace backend`（重点看 browse.api.test.mts 的 AC-13 `/api/teams/4` 与 favorite.api 的 team 收藏断言——TeamDetail 扩展不影响既有断言，因为原字段全保留）
Expected: 全过。

- [ ] **Step 6: Commit**

```bash
git add backend/src/controller/browse.controller.ts backend/src/entity/team.service.ts backend/test/teams-players.api.test.mts
git commit -m "feat(backend): add tournament teams and players endpoints"
```

---

### Task 3: OpenAPI 契约更新

**Files:**

- Modify: `contracts/openapi.yaml`

**Interfaces:**

- Consumes: 既有 `Tournament`/`Team`/`Pagination`/`ErrorBody` schemas。
- Produces: `PlayerPosition`、`Player`、`TeamDetail` schemas + 2 个新 paths + `/api/teams/{id}` 响应改 TeamDetail。

- [ ] **Step 1: 追加 schemas**

`components/schemas` 末尾（`FavoriteStatus` 之后）追加：

```yaml
PlayerPosition:
  type: string
  enum: [GK, DF, MF, FW]
Player:
  type: object
  required: [id, teamId, name, position, number, createdAt]
  properties:
    id: { type: integer }
    teamId: { type: integer }
    name: { type: string }
    position: { $ref: "#/components/schemas/PlayerPosition" }
    number: { type: integer }
    createdAt: { type: string, format: date-time }
TeamDetail:
  allOf:
    - $ref: "#/components/schemas/Team"
    - type: object
      required: [tournaments, players]
      properties:
        tournaments:
          type: array
          items:
            $ref: "#/components/schemas/Tournament"
        players:
          type: array
          items:
            $ref: "#/components/schemas/Player"
```

- [ ] **Step 2: 追加 2 个 paths + 改 /api/teams/{id}**

`/api/tournaments/{id}` 之后追加：

```yaml
/api/tournaments/{id}/teams:
  get:
    operationId: listTournamentTeams
    summary: 赛事球队列表（分页）
    parameters:
      - name: id
        in: path
        required: true
        schema: { type: integer }
      - name: page
        in: query
        schema: { type: integer, minimum: 1, default: 1 }
      - name: pageSize
        in: query
        schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
    responses:
      "200":
        description: 赛事球队列表
        content:
          application/json:
            schema:
              type: object
              required: [data, pagination]
              properties:
                data:
                  type: array
                  items:
                    $ref: "#/components/schemas/Team"
                pagination:
                  $ref: "#/components/schemas/Pagination"
      "400":
        description: 非法 id / 分页参数
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      "404":
        description: 赛事不存在
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
```

`/api/players` 路径（加在 `/api/teams` 之前）：

```yaml
/api/players:
  get:
    operationId: listPlayers
    summary: 球队球员列表
    parameters:
      - name: teamId
        in: query
        required: true
        schema: { type: integer, minimum: 1 }
    responses:
      "200":
        description: 球员列表
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  type: array
                  items:
                    $ref: "#/components/schemas/Player"
      "400":
        description: 缺 teamId / 非法
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
```

`/api/teams/{id}` 响应 200 的 `data` 从 `$ref: Team` 改为 `$ref: TeamDetail`。

- [ ] **Step 3: 校验**

Run: `npx prettier --check contracts/openapi.yaml`
Expected: PASS（YAML 合法 + Prettier 风格）。

- [ ] **Step 4: Commit**

```bash
git add contracts/openapi.yaml
git commit -m "docs(openapi): declare TeamDetail, players and tournament teams endpoints"
```

---

### Task 4: 前端类型 + 球队详情页球员区（OD 设计，Inline）

**Files:**

- Modify: `frontend/src/lib/types.ts`（PlayerPosition/Player/TeamDetail）
- Create: `frontend/test/team-detail-page.test.tsx`（更新既有）
- Modify: `frontend/src/app/teams/[id]/page.tsx`（球员区 + 赛事 chips）

**Interfaces:**

- Consumes: `apiGet`（api.server）；`TeamDetail` 类型。
- Produces: 球队详情页渲染 `TeamDetail`（球员名单按位置分组 + 所属赛事 chips）。

> **OD 设计**：本任务 UI 必须先经 Open Design 设计（项目 `006b-teams-page-v2` 或复用现有项目），拿到设计稿后按稿实现。OD run 的 prompt 要点：球队详情页"球员名单"区（位置分组 + 号码 + 姓名 + 位置徽章，空态"暂无球员数据"）+"所属赛事"chips，风格延续平台（emerald-600、卡片 accent 条、暗色、无 emoji）。

- [ ] **Step 1: types.ts 追加**

`frontend/src/lib/types.ts` 末尾追加：

```ts
export type PlayerPosition = "GK" | "DF" | "MF" | "FW";

export interface Player {
  id: number;
  teamId: number;
  name: string;
  position: PlayerPosition;
  number: number;
  createdAt: string;
}

export interface TeamDetail extends Team {
  tournaments: Tournament[];
  players: Player[];
}
```

- [ ] **Step 2: 写失败的组件测试**

`frontend/test/team-detail-page.test.tsx`（既有文件更新——它 mock `@/lib/api.server` 的 apiGet 返回 `{ data: Team }`，需改为返回 TeamDetail 并断言新区）：

```tsx
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/api.server", () => ({ apiGet: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/components/FavoriteButton", () => ({ FavoriteButton: () => null }));
vi.mock("@/components/MatchListSection", () => ({
  MatchListSection: () => <div>比赛列表</div>,
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

import { apiGet } from "@/lib/api.server";

const detail = {
  id: 1,
  name: "红狼",
  shortName: "RED",
  logoUrl: null,
  createdAt: "2026-07-01T00:00:00.000Z",
  tournaments: [
    {
      id: 1,
      name: "示例超级杯",
      year: "2026",
      country: "CN",
      createdAt: "2026-07-01T00:00:00.000Z",
    },
  ],
  players: [
    {
      id: 1,
      teamId: 1,
      name: "阿力",
      position: "GK",
      number: 1,
      createdAt: "2026-07-01T00:00:00.000Z",
    },
    {
      id: 2,
      teamId: 1,
      name: "赵盾",
      position: "DF",
      number: 2,
      createdAt: "2026-07-01T00:00:00.000Z",
    },
  ],
};

describe("teams/[id] page", () => {
  test("AC-F1: shows player list grouped by position", async () => {
    vi.mocked(apiGet).mockResolvedValue({ data: detail });
    const Page = (await import("@/app/teams/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getByText("球员名单")).toBeInTheDocument();
    expect(screen.getByText("门将")).toBeInTheDocument();
    expect(screen.getByText("后卫")).toBeInTheDocument();
    expect(screen.getByText("阿力")).toBeInTheDocument();
    expect(screen.getByText("赵盾")).toBeInTheDocument();
  });

  test("AC-F2: shows tournament chips linking to tournament page", async () => {
    vi.mocked(apiGet).mockResolvedValue({ data: detail });
    const Page = (await import("@/app/teams/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getByRole("link", { name: /示例超级杯/ })).toHaveAttribute(
      "href",
      "/tournaments/1",
    );
  });

  test("AC-F1: empty players shows placeholder", async () => {
    vi.mocked(apiGet).mockResolvedValue({
      data: { ...detail, players: [] },
    });
    const Page = (await import("@/app/teams/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "6" }) }));
    expect(screen.getByText("暂无球员数据")).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: 运行测试确认失败**

Run: `npm run test --workspace frontend -- test/team-detail-page.test.tsx`
Expected: FAIL — 页面无球员区。

- [ ] **Step 4: OD 设计（Inline，主 agent）**

- `open-design_create_project` 创建项目（如 `006b-team-detail`）
- `open-design_start_run` 设计球队详情页球员区 + 赛事 chips（prompt 描述：红狼队 11 人按位置分组展示、空态、赛事 chip 跳转、平台设计语言）
- 轮询 `get_run` 至 succeeded，`get_artifact` 取产物

- [ ] **Step 5: 实现页面**

`frontend/src/app/teams/[id]/page.tsx`（按 OD 设计稿实现；核心结构）：

```tsx
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGet } from "@/lib/api.server";
import { ApiError } from "@/lib/api-error";
import type { TeamDetail } from "@/lib/types";
import { MatchListSection } from "@/components/MatchListSection";
import { FavoriteButton } from "@/components/FavoriteButton";
import { Skeleton } from "@/components/Skeleton";
import { focusRing } from "@/lib/focus-ring";

const POSITION_LABELS: Record<string, string> = {
  GK: "门将",
  DF: "后卫",
  MF: "中场",
  FW: "前锋",
};
const POSITION_ORDER = ["GK", "DF", "MF", "FW"];

export default async function TeamDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let team: TeamDetail;
  try {
    const res = await apiGet<{ data: TeamDetail }>(`/api/teams/${id}`, {
      revalidate: 30,
    });
    team = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const playersByPosition = POSITION_ORDER.map((pos) => ({
    pos,
    players: team.players.filter((p) => p.position === pos),
  })).filter((g) => g.players.length > 0);
  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <header className="mb-10 border-b border-slate-200 pb-8 dark:border-slate-800">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
              {team.name}
            </h1>
            <p className="mt-2 text-slate-600 dark:text-slate-400">
              简称：{team.shortName}
              {team.logoUrl && ` · 徽标：${team.logoUrl}`}
            </p>
            {team.tournaments.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {team.tournaments.map((t) => (
                  <Link
                    key={t.id}
                    href={`/tournaments/${t.id}`}
                    className={`rounded-full border border-emerald-600/30 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:bg-emerald-500/20 ${focusRing}`}
                  >
                    {t.name} · {t.year}
                  </Link>
                ))}
              </div>
            )}
          </div>
          <FavoriteButton type="team" targetId={team.id} />
        </div>
      </header>

      <section aria-labelledby="players-heading" className="mb-10">
        <h2
          id="players-heading"
          className="mb-6 text-2xl font-bold text-slate-900 dark:text-white"
        >
          球员名单
        </h2>
        {team.players.length === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400">
            暂无球员数据
          </p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {playersByPosition.map((group) => (
              <div key={group.pos}>
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {POSITION_LABELS[group.pos]}
                </h3>
                <ul className="space-y-2">
                  {group.players.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <span className="w-8 text-right font-mono text-sm font-semibold text-slate-400">
                        {p.number}
                      </span>
                      <span className="font-medium text-slate-900 dark:text-white">
                        {p.name}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="matches-heading">
        <h2
          id="matches-heading"
          className="mb-6 text-2xl font-bold text-slate-900 dark:text-white"
        >
          比赛
        </h2>
        <Suspense
          fallback={
            <div className="grid gap-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          }
        >
          <MatchListSection teamId={id} />
        </Suspense>
      </section>
    </main>
  );
}
```

- [ ] **Step 6: 运行测试**

Run: `npm run test --workspace frontend -- test/team-detail-page.test.tsx`
Expected: PASS。

- [ ] **Step 7: Commit**

```bash
git add frontend/src/lib/types.ts frontend/src/app/teams/[id]/page.tsx frontend/test/team-detail-page.test.tsx
git commit -m "feat(frontend): add OD-designed player roster to team detail page"
```

---

### Task 5: 比赛详情页球队卡（OD 设计，Inline）

**Files:**

- Modify: `frontend/src/app/matches/[id]/page.tsx`（球队卡 + 球员 + 战绩）
- Modify: `frontend/test/match-detail-page.test.tsx`（球队卡断言）

**Interfaces:**

- Consumes: `TeamDetail`（Task 4 类型）；`apiGet`；`Match`。
- Produces: 比赛详情页两队信息卡（队名链接 + 赛事 chips + 近期 3 场战绩 W/D/L + 球员名单）。

> **OD 设计**：先经 Open Design 设计比赛详情页球队卡布局（两队并排卡片 + 战绩徽章 + 球员紧凑列表），按稿实现。

- [ ] **Step 1: 写失败的组件测试**

`frontend/test/match-detail-page.test.tsx` 更新：既有测试 mock 的 team 响应需改为 TeamDetail 形状；新增球队卡断言：

```tsx
test("AC-F3: shows team cards with tournaments, form and players", async () => {
  vi.mocked(apiGet)
    .mockResolvedValueOnce({
      data: {
        id: 1,
        tournamentId: 1,
        homeTeamId: 1,
        awayTeamId: 2,
        kickoffAt: "2026-08-01T10:00:00Z",
        status: "finished",
        homeScore: 2,
        awayScore: 1,
        stage: "Group A",
        round: "1",
        createdAt: "2026-07-01T00:00:00Z",
      },
    })
    .mockResolvedValueOnce({
      data: {
        id: 1,
        name: "红狼",
        shortName: "RED",
        logoUrl: null,
        createdAt: "2026-07-01T00:00:00.000Z",
        tournaments: [
          {
            id: 1,
            name: "示例超级杯",
            year: "2026",
            country: "CN",
            createdAt: "",
          },
        ],
        players: [
          {
            id: 1,
            teamId: 1,
            name: "阿力",
            position: "GK",
            number: 1,
            createdAt: "",
          },
        ],
      },
    })
    .mockResolvedValueOnce({
      data: {
        id: 2,
        name: "蓝鹰",
        shortName: "BLU",
        logoUrl: null,
        createdAt: "2026-07-01T00:00:00.000Z",
        tournaments: [
          {
            id: 1,
            name: "示例超级杯",
            year: "2026",
            country: "CN",
            createdAt: "",
          },
        ],
        players: [],
      },
    });
  // 战绩：两队各 3 场 finished
  vi.mocked(apiGet).mockResolvedValueOnce({
    data: [
      {
        id: 3,
        tournamentId: 1,
        homeTeamId: 1,
        awayTeamId: 3,
        kickoffAt: "",
        status: "finished",
        homeScore: 2,
        awayScore: 0,
        stage: null,
        round: null,
        createdAt: "",
      },
    ],
    pagination: { page: 1, pageSize: 3, total: 3 },
  });
  vi.mocked(apiGet).mockResolvedValueOnce({
    data: [],
    pagination: { page: 1, pageSize: 3, total: 0 },
  });
  const Page = (await import("@/app/matches/[id]/page")).default;
  render(await Page({ params: Promise.resolve({ id: "1" }) }));
  expect(screen.getByRole("link", { name: /红狼/ })).toBeInTheDocument();
  expect(screen.getByText("示例超级杯")).toBeInTheDocument();
  expect(screen.getByText("阿力")).toBeInTheDocument();
  expect(screen.getByText("胜")).toBeInTheDocument();
});
```

（注：既有 match-detail-page.test.tsx 的 2 个旧用例的 team mock 需补 `tournaments: []` / `players: []` 字段，否则 TS 报错。此测试对战绩的 mock 数量需与页面实际请求次数精确匹配——见 Step 3 实现。）

- [ ] **Step 2: 运行测试确认失败**

Run: `npm run test --workspace frontend -- test/match-detail-page.test.tsx`
Expected: FAIL — 页面无球队卡。

- [ ] **Step 3: OD 设计 + 实现**

- OD run prompt：比赛详情页球队卡（两队并排、队名链接、赛事 chips、近期 3 场 W/D/L 战绩徽章、球员紧凑列表）
- 实现核心（页面拉数据改为 TeamDetail + 两队战绩）：

```tsx
// matches/[id]/page.tsx 改造要点
const [homeRes, awayRes] = await Promise.all([
  apiGet<{ data: TeamDetail }>(`/api/teams/${match.homeTeamId}`, {
    revalidate: 30,
  }),
  apiGet<{ data: TeamDetail }>(`/api/teams/${match.awayTeamId}`, {
    revalidate: 30,
  }),
]);
const [homeFormRes, awayFormRes] = await Promise.all([
  apiGet<MatchListResponse>(
    `/api/matches?teamId=${match.homeTeamId}&status=finished&pageSize=3`,
    { revalidate: 30 },
  ),
  apiGet<MatchListResponse>(
    `/api/matches?teamId=${match.awayTeamId}&status=finished&pageSize=3`,
    { revalidate: 30 },
  ),
]);
// form: 每场 homeTeamId===teamId ? homeScore-awayScore 计算 W/D/L
```

- [ ] **Step 4: 运行测试 + build + lint**

Run: `npm run test --workspace frontend; npm run build --workspace frontend; npm run lint --workspace frontend`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/matches/[id]/page.tsx frontend/test/match-detail-page.test.tsx
git commit -m "feat(frontend): add OD-designed team cards to match detail page"
```

---

### Task 6: /teams 列表赛事筛选（OD 设计，Inline）

**Files:**

- Modify: `frontend/src/app/teams/page.tsx`（赛事下拉 + tournamentId URL 参数）
- Modify: `frontend/test/teams-page.test.tsx`（筛选断言）

**Interfaces:**

- Consumes: `Tournament` 类型；`/api/tournaments` 与 `/api/tournaments/{id}/teams`。
- Produces: /teams 列表页赛事筛选（下拉 + URL `tournamentId` 同步；未选显示全部）。

> **OD 设计**：先 OD 设计赛事筛选器（下拉样式与积分榜/对阵图一致），按稿实现。

- [ ] **Step 1: 写失败的测试**

`frontend/test/teams-page.test.tsx` 追加：

```tsx
test("赛事下拉筛选调用 /api/tournaments/{id}/teams", async () => {
  const calls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("/api/tournaments")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: 1,
                name: "示例超级杯",
                year: "2026",
                country: "CN",
                createdAt: "",
              },
              {
                id: 2,
                name: "2026 世界杯",
                year: "2026",
                country: "US",
                createdAt: "",
              },
            ],
          }),
        } as unknown as Response);
      }
      if (url.includes("tournamentId=1")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: 1,
                name: "红狼",
                shortName: "RED",
                logoUrl: null,
                createdAt: "",
              },
            ],
            pagination: { page: 1, pageSize: 12, total: 1 },
          }),
        } as unknown as Response);
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          data: [
            {
              id: 5,
              name: "Brazil",
              shortName: "BRA",
              logoUrl: null,
              createdAt: "",
            },
          ],
          pagination: { page: 1, pageSize: 12, total: 1 },
        }),
      } as unknown as Response);
    },
  );
  render(wrap(<TeamsPage />));
  await screen.findByText("Brazil");
  await userEvent.selectOptions(screen.getByLabelText("选择赛事"), "1");
  await waitFor(() =>
    expect(calls.some((c) => c.includes("/api/tournaments/1/teams"))).toBe(
      true,
    ),
  );
  expect(await screen.findByText("红狼")).toBeInTheDocument();
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm run test --workspace frontend -- test/teams-page.test.tsx`
Expected: FAIL — 无赛事下拉。

- [ ] **Step 3: OD 设计 + 实现**

- OD run prompt：/teams 页赛事筛选下拉（与积分榜/对阵图风格一致）
- 实现核心：

```tsx
// 追加状态
const tournamentId = searchParams.get("tournamentId") ?? undefined;
const [tournaments, setTournaments] = useState<Tournament[]>([]);
// effect：加载赛事列表（仅一次）
useEffect(() => {
  fetch("/api/tournaments")
    .then((r) => r.json())
    .then((b: { data: Tournament[] }) => setTournaments(b.data))
    .catch(() => {});
}, []);
// 数据端点切换
const endpoint = tournamentId
  ? `/api/tournaments/${tournamentId}/teams?${qs}`
  : `/api/teams?${qs}`;
// 下拉 onChange → router.push(`?tournamentId=${v}`)（清 page）
// 卡片右下角标赛事名（由下拉选中值显示在副标题）
```

- [ ] **Step 4: 运行测试 + build + lint**

Run: `npm run test --workspace frontend; npm run build --workspace frontend; npm run lint --workspace frontend`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/teams/page.tsx frontend/test/teams-page.test.tsx
git commit -m "feat(frontend): add OD-designed tournament filter to teams page"
```

---

### Task 7: 全量验证 + 收尾

**Files:**

- Modify: `specs/006b-teams-players.md`（验证映射更新）
- Modify: `AGENTS.md`（handoff 更新）

- [ ] **Step 1: 全量 check**

Run: `npm run check`
Expected: 全部通过（lint + format + test + build）。

- [ ] **Step 2: spec 验证映射更新**

`specs/006b-teams-players.md` 验证映射"待验证"→"通过"，验收记录节填实现计划路径与提交区间。

- [ ] **Step 3: AGENTS.md handoff 更新**

006b 条目（tournament_teams/players 表、TeamDetail、3 端点、3 处 UI OD 设计）+ 关键决策（轻量/聚合分离、多对多关联、位置排序、战绩读时计算）。

- [ ] **Step 4: Commit**

```bash
git add specs/006b-teams-players.md AGENTS.md
git commit -m "docs: mark 006b teams-players verified and update handoff"
```

---

## Self-Review 结果

- **Spec 覆盖**：AC-01..08 后端（Task 1 数据模型 + Task 2 契约测试逐条映射）+ AC-F1..F5 前端（Task 4/5/6）。BR-01..09 全部有实现任务。AC-08 回归在 Task 2 Step 5 显式检查。
- **占位符扫描**：无 TBD；Task 4/5/6 的 OD 设计步骤为流程描述（非代码占位），实现代码已给出核心结构。
- **类型一致性**：`PlayerPosition`/`Player`/`TeamDetail` 三处（interface.ts/types.ts/OpenAPI）形状一致；`findDetail`/`findByTournament`/`findTeamsByTournament`/`listPlayers` 签名跨任务一致；`POSITION_ORDER` 与后端 SQL CASE 排序一致。
- **已知风险**：Task 5 测试的 apiGet mock 次数必须与页面实际请求精确匹配（页面拉 match + 2 TeamDetail + 2 form = 5 次）——实现时若请求数变化需同步调整测试；Task 2 AC-07 的 startServer 复用全局 server 变量需注意 kill 顺序（已在测试内处理）。
- **执行分工**：Task 1/2/3 无 UI（subagent）；Task 4/5/6 有 UI（Inline + OD，主 agent 执行）。

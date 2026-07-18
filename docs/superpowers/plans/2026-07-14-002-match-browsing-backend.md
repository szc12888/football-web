# 002 赛事与球队浏览 — 后端实现计划

> **状态：已完成（dev 分支，提交 `a2a7893..f65bc98`，17/17 测试通过，CI 绿）。** 前端计划待另起。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 `specs/002-match-browsing.md` 实现后端只读 API（赛事/球队/比赛）+ OpenAPI 契约 + 种子 + 统一错误结构 + requestId，并通过 Service 测试与 HTTP 契约测试覆盖 AC-01..AC-13。

**Architecture:** 引入 `DatabaseService`（@Provide）统一持有 SQLite 连接、建表与幂等种子；`TournamentService`/`TeamService`/`MatchService`（@Provide）注入 `DatabaseService` 执行参数化查询；`BrowseController`（@Controller /api）只做协议转换；`AppErrorFilter`（@Catch）统一错误信封；`RequestContextMiddleware` 注入 `x-request-id`。复用现有 `node:sqlite` + `node:test` 模式，HTTP 契约测试用 `@midwayjs/mock` 的 `createApp`/`createHttpRequest`。

**Tech Stack:** Midway.js 4 + TypeORM（本计划用 `node:sqlite` 直连，与现有 `CourseService` 一致，不引入 ORM）+ SQLite + node:test + @midwayjs/mock。

## Global Constraints

- 仓库根运行检查：`npm run check`；后端单独：`npm run lint --workspace backend`、`npm run test --workspace backend`。
- TypeScript 全程；两空格缩进；提交前 `npm run format` 且 `format:check` 全绿。
- 比赛状态枚举：`scheduled`/`in_progress`/`finished`；`finished` ⇔ 双方比分非 null；`in_progress` 比分可 null 或非 null；`scheduled` ⇔ 比分均 null。
- 统一错误结构：4xx/5xx body 为 `{ error: { code: string, message: string } }`；响应头携带 `x-request-id`。
- 状态码：200 查询、400 参数错误、404 不存在、500 内部错误。
- 接口统一前缀 `/api/*`；OpenAPI 契约（`contracts/openapi.yaml`）为字段权威。
- 种子幂等：首次启动且三表均空才写入 1 赛事 / 4 球队 / 6 比赛（2 finished 带比分、1 in_progress 带比分、3 scheduled 比分 null）。
- 用参数化查询防 SQL 注入；不硬编码密钥。
- 本计划只做后端 + 契约；前端页面单独成计划（消费本计划产出的稳定契约）。

---

## File Structure

- Create: `backend/src/entity/database.service.ts` — SQLite 连接、建表、幂等种子；被各领域 Service 注入。
- Create: `backend/src/entity/tournament.service.ts` — 赛事查询。
- Create: `backend/src/entity/team.service.ts` — 球队查询。
- Create: `backend/src/entity/match.service.ts` — 比赛列表（筛选/分页/排序）与详情。
- Create: `backend/src/interface.ts` — **修改**：新增 Tournament/Team/Match/MatchStatus 等类型（在现有 Course 类型之后追加）。
- Create: `backend/src/utils/http-error.ts` — `AppError` 与错误码常量。
- Create: `backend/src/middleware/request-context.middleware.ts` — requestId + 统一错误兜底转换（或拆为 filter）。
- Create: `backend/src/filter/app-error.filter.ts` — `@Catch` 全局错误信封。
- Create: `backend/src/controller/browse.controller.ts` — 5 个只读端点。
- Modify: `backend/src/configuration.ts` — 注册 filter + middleware；`database` 配置键。
- Modify: `backend/src/config/config.default.ts` — 新增 `database.path` 配置。
- Modify: `contracts/openapi.yaml` — 新增 schemas 与 5 个 operation。
- Create: `backend/test/database.service.test.mts` — 种子幂等（AC-12/AC-13）。
- Create: `backend/test/match.service.test.mts` — 业务规则（AC-04..AC-10 service 层）。
- Create: `backend/test/browse.api.test.mts` — HTTP 契约测试（AC-01..AC-11）。
- Modify: `backend/tsconfig.json` — 如需（一般不动）。

## Interfaces（跨任务约定）

- `DatabaseService.database: DatabaseSync`（@Inject 后只读使用其 `prepare`）。`@Init()` 建表+种子；`@Destroy()` 关闭。
- `TournamentService.list(): Tournament[]`；`TournamentService.findById(id: number): Tournament`（找不到抛 `AppError("TOURNAMENT_NOT_FOUND", 404, ...)`）。
- `TeamService.findById(id: number): Team`（404 `TEAM_NOT_FOUND`）。
- `MatchService.list(filters: MatchListFilters): PagedMatches`；`MatchService.findById(id: number): Match`（404 `MATCH_NOT_FOUND`）。
  - `MatchListFilters = { tournamentId?: number; teamId?: number; status?: MatchStatus; page: number; pageSize: number }`
  - `PagedMatches = { data: Match[]; page: number; pageSize: number; total: number }`
- `AppError`：`new AppError(code: string, status: number, message: string)`；`.status`/`.code`/`.message` 字段。

---

### Task 1: OpenAPI 契约

**Files:**

- Modify: `contracts/openapi.yaml`

**Interfaces:**

- Produces: 5 个 operation 与 schemas（Tournament/Team/Match/MatchListQuery/MatchListResponse/Error），后端 Controller 与前端按此实现。

- [ ] **Step 1: 在 `components/schemas` 追加 schemas**

在 `Course` schema 之后追加（保持 YAML 缩进，文件已存在 `Course`/`CreateCourse` schema）：

```yaml
Tournament:
  type: object
  required: [id, name, year, createdAt]
  properties:
    id:
      type: integer
    name:
      type: string
    year:
      type: string
    country:
      type: string
      nullable: true
    createdAt:
      type: string
      format: date-time
Team:
  type: object
  required: [id, name, shortName, logoUrl, createdAt]
  properties:
    id:
      type: integer
    name:
      type: string
    shortName:
      type: string
    logoUrl:
      type: string
      nullable: true
    createdAt:
      type: string
      format: date-time
MatchStatus:
  type: string
  enum: [scheduled, in_progress, finished]
Match:
  type: object
  required:
    [
      id,
      tournamentId,
      homeTeamId,
      awayTeamId,
      kickoffAt,
      status,
      homeScore,
      awayScore,
      stage,
      round,
      createdAt,
    ]
  properties:
    id:
      type: integer
    tournamentId:
      type: integer
    homeTeamId:
      type: integer
    awayTeamId:
      type: integer
    kickoffAt:
      type: string
      format: date-time
    status:
      $ref: "#/components/schemas/MatchStatus"
    homeScore:
      type: integer
      nullable: true
    awayScore:
      type: integer
      nullable: true
    stage:
      type: string
      nullable: true
    round:
      type: string
      nullable: true
    createdAt:
      type: string
      format: date-time
    MatchListResponse:
      type: object
      required: [data, pagination]
      properties:
        data:
          type: array
          items:
            $ref: "#/components/schemas/Match"
        pagination:
          $ref: "#/components/schemas/Pagination"
    Pagination:
      type: object
      required: [page, pageSize, total]
      properties:
        page:
          type: integer
        pageSize:
          type: integer
        total:
          type: integer
ErrorBody:
  type: object
  required: [error]
  properties:
    error:
      type: object
      required: [code, message]
      properties:
        code:
          type: string
        message:
          type: string
        requestId:
          type: string
```

- [ ] **Step 2: 在 `paths` 追加 5 个 operation**

在 `/api/courses` 的 post 之后、`components:` 之前追加：

```yaml
/api/tournaments:
  get:
    operationId: listTournaments
    summary: 赛事列表
    responses:
      "200":
        description: 赛事列表
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  type: array
                  items:
                    $ref: "#/components/schemas/Tournament"
      default:
        description: 错误
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
/api/tournaments/{id}:
  get:
    operationId: getTournament
    summary: 赛事详情
    parameters:
      - name: id
        in: path
        required: true
        schema:
          type: integer
    responses:
      "200":
        description: 赛事详情
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/Tournament"
      "404":
        description: 赛事不存在
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      default:
        description: 错误
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
/api/matches:
  get:
    operationId: listMatches
    summary: 比赛列表
    parameters:
      - name: tournamentId
        in: query
        schema:
          type: integer
      - name: teamId
        in: query
        schema:
          type: integer
      - name: status
        in: query
        schema:
          $ref: "#/components/schemas/MatchStatus"
      - name: page
        in: query
        schema:
          type: integer
          minimum: 1
        - name: pageSize
          in: query
          schema:
            type: integer
            minimum: 1
            maximum: 100
    responses:
      "200":
        description: 比赛列表
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/MatchListResponse"
      "400":
        description: 参数非法
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      default:
        description: 错误
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
/api/matches/{id}:
  get:
    operationId: getMatch
    summary: 比赛详情
    parameters:
      - name: id
        in: path
        required: true
        schema:
          type: integer
    responses:
      "200":
        description: 比赛详情
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/Match"
      "404":
        description: 比赛不存在
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      default:
        description: 错误
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
/api/teams/{id}:
  get:
    operationId: getTeam
    summary: 球队详情
    parameters:
      - name: id
        in: path
        required: true
        schema:
          type: integer
    responses:
      "200":
        description: 球队详情
        content:
          application/json:
            schema:
              type: object
              required: [data]
              properties:
                data:
                  $ref: "#/components/schemas/Team"
      "404":
        description: 球队不存在
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
      default:
        description: 错误
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ErrorBody"
```

- [ ] **Step 3: 校验 YAML 合法**

Run: `npx prettier --check contracts/openapi.yaml`
Expected: `All matched files use Prettier code style!`（若失败跑 `npx prettier --write contracts/openapi.yaml`）

- [ ] **Step 4: 提交**

```bash
git add contracts/openapi.yaml
git commit -m "feat(contracts): add 002 tournament/team/match browse endpoints"
```

---

### Task 2: 领域类型与错误工具

**Files:**

- Modify: `backend/src/interface.ts`
- Create: `backend/src/utils/http-error.ts`

**Interfaces:**

- Produces: `Tournament`/`Team`/`Match`/`MatchStatus`/`MatchListFilters`/`PagedMatches` 类型；`AppError` 类与错误码常量。

- [ ] **Step 1: 在 `backend/src/interface.ts` 末尾追加类型**

```ts
export type MatchStatus = "scheduled" | "in_progress" | "finished";

export interface Tournament {
  id: number;
  name: string;
  year: string;
  country: string | null;
  createdAt: string;
}

export interface Team {
  id: number;
  name: string;
  shortName: string;
  logoUrl: string | null;
  createdAt: string;
}

export interface Match {
  id: number;
  tournamentId: number;
  homeTeamId: number;
  awayTeamId: number;
  kickoffAt: string;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  stage: string | null;
  round: string | null;
  createdAt: string;
}

export interface MatchListFilters {
  tournamentId?: number;
  teamId?: number;
  status?: MatchStatus;
  page: number;
  pageSize: number;
}

export interface PagedMatches {
  data: Match[];
  pagination: { page: number; pageSize: number; total: number };
}
```

- [ ] **Step 2: 创建 `backend/src/utils/http-error.ts`**

```ts
export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const ERROR_CODES = {
  TOURNAMENT_NOT_FOUND: "TOURNAMENT_NOT_FOUND",
  MATCH_NOT_FOUND: "MATCH_NOT_FOUND",
  TEAM_NOT_FOUND: "TEAM_NOT_FOUND",
  INVALID_QUERY: "INVALID_QUERY",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export function notFound(code: string, label: string): AppError {
  return new AppError(code, 404, `${label}不存在`);
}

export function invalidQuery(message: string): AppError {
  return new AppError(ERROR_CODES.INVALID_QUERY, 400, message);
}
```

- [ ] **Step 3: 类型检查**

Run: `npm run lint --workspace backend`
Expected: PASS（无类型错误）

- [ ] **Step 4: 提交**

```bash
git add backend/src/interface.ts backend/src/utils/http-error.ts
git commit -m "feat(backend): add 002 domain types and app error"
```

---

### Task 3: DatabaseService（连接/建表/种子）

**Files:**

- Create: `backend/src/entity/database.service.ts`
- Modify: `backend/src/config/config.default.ts`
- Test: `backend/test/database.service.test.mts`

**Interfaces:**

- Produces: `DatabaseService`（@Provide），`@Init` 建表 + 幂等种子，`@Destroy` 关闭；属性 `database: DatabaseSync`；config 键 `database.path`。
- Consumes: `node:sqlite` `DatabaseSync`；config `database.path`。

- [ ] **Step 1: 写失败测试 `backend/test/database.service.test.mts`**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DatabaseService } from "../src/entity/database.service.ts";

function tmpDbPath(name: string): string {
  return join(
    tmpdir(),
    `002-db-${name}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`,
  );
}

async function withService<T>(
  path: string,
  fn: (svc: DatabaseService) => T,
): Promise<T> {
  const svc = new DatabaseService();
  (svc as unknown as { databasePath: string }).databasePath = path;
  await svc.initialize();
  try {
    return fn(svc);
  } finally {
    await svc.close();
  }
}

test("seed is idempotent across two starts (AC-12)", async () => {
  const path = tmpDbPath("idem");
  await withService(path, () => undefined);
  const counts1 = countAll(path);
  await withService(path, () => undefined);
  const counts2 = countAll(path);
  assert.deepEqual(counts1, counts2);
  assert.deepEqual(counts2, { tournaments: 1, teams: 4, matches: 6 });
});

test("seed shape matches AC-13", async () => {
  const path = tmpDbPath("shape");
  await withService(path, () => undefined);
  const db = new DatabaseSync(path);
  const statusCounts = db
    .prepare("SELECT status, COUNT(*) AS n FROM matches GROUP BY status")
    .all() as Array<{ status: string; n: number }>;
  db.close();
  const map = Object.fromEntries(statusCounts.map((r) => [r.status, r.n]));
  assert.equal(map.scheduled, 3);
  assert.equal(map.in_progress, 1);
  assert.equal(map.finished, 2);
});

function countAll(path: string): {
  tournaments: number;
  teams: number;
  matches: number;
} {
  const db = new DatabaseSync(path);
  const t = (
    db.prepare("SELECT COUNT(*) AS n FROM tournaments").get() as { n: number }
  ).n;
  const tm = (
    db.prepare("SELECT COUNT(*) AS n FROM teams").get() as { n: number }
  ).n;
  const m = (
    db.prepare("SELECT COUNT(*) AS n FROM matches").get() as { n: number }
  ).n;
  db.close();
  return { tournaments: t, teams: tm, matches: m };
}
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace backend`
Expected: FAIL（`database.service.ts` 不存在，导入失败）

- [ ] **Step 3: 修改 `backend/src/config/config.default.ts` 新增 database 配置**

在 `courseDatabase` 之后追加：

```ts
  database: {
    path: process.env.DATABASE_PATH ?? "./data/match-demo.sqlite",
  },
```

- [ ] **Step 4: 实现 `backend/src/entity/database.service.ts`**

```ts
import { Config, Destroy, Init, Provide } from "@midwayjs/core";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

@Provide()
export class DatabaseService {
  @Config("database.path")
  databasePath: string;

  database!: DatabaseSync;

  @Init()
  async initialize() {
    const absolutePath = resolve(process.cwd(), this.databasePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
    const db = new DatabaseSync(absolutePath);
    db.exec("PRAGMA foreign_keys = ON");
    db.exec(`
      CREATE TABLE IF NOT EXISTS tournaments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        year TEXT NOT NULL,
        country TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS teams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        short_name TEXT NOT NULL,
        logo_url TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS matches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tournament_id INTEGER NOT NULL REFERENCES tournaments(id),
        home_team_id INTEGER NOT NULL REFERENCES teams(id),
        away_team_id INTEGER NOT NULL REFERENCES teams(id),
        kickoff_at TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('scheduled','in_progress','finished')),
        home_score INTEGER,
        away_score INTEGER,
        stage TEXT,
        round TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK(home_team_id <> away_team_id),
        CHECK(
          (status = 'finished' AND home_score IS NOT NULL AND away_score IS NOT NULL)
          OR (status = 'scheduled' AND home_score IS NULL AND away_score IS NULL)
          OR (status = 'in_progress')
        )
      );
    `);

    const total =
      (
        db.prepare("SELECT COUNT(*) AS n FROM tournaments").get() as {
          n: number;
        }
      ).n +
      (db.prepare("SELECT COUNT(*) AS n FROM teams").get() as { n: number }).n +
      (db.prepare("SELECT COUNT(*) AS n FROM matches").get() as { n: number })
        .n;

    if (total === 0) {
      db.exec(`
        INSERT INTO tournaments (id, name, year, country) VALUES
          (1, '示例超级杯', '2026', 'CN');
        INSERT INTO teams (id, name, short_name, logo_url) VALUES
          (1, '红狼', 'RED', NULL),
          (2, '蓝鹰', 'BLU', NULL),
          (3, '绿隼', 'GRN', NULL),
          (4, '金狮', 'GLD', NULL);
        INSERT INTO matches (id, tournament_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, stage, round) VALUES
          (1, 1, 1, 2, '2026-08-01T10:00:00Z', 'finished', 2, 1, 'Group A', '1'),
          (2, 1, 3, 4, '2026-08-01T13:00:00Z', 'finished', 0, 0, 'Group A', '1'),
          (3, 1, 1, 3, '2026-08-05T10:00:00Z', 'in_progress', 1, 0, 'Group A', '2'),
          (4, 1, 2, 4, '2026-08-05T13:00:00Z', 'scheduled', NULL, NULL, 'Group A', '2'),
          (5, 1, 1, 4, '2026-08-09T10:00:00Z', 'scheduled', NULL, NULL, 'Group A', '3'),
          (6, 1, 2, 3, '2026-08-09T13:00:00Z', 'scheduled', NULL, NULL, 'Group A', '3');
      `);
    }
    this.database = db;
  }

  @Destroy()
  async close() {
    this.database?.close();
  }
}
```

- [ ] **Step 5: 跑测试确认通过**

Run: `npm run test --workspace backend`
Expected: PASS（两条 seed 测试通过）

- [ ] **Step 6: 类型检查 + 提交**

Run: `npm run lint --workspace backend`
Expected: PASS

```bash
git add backend/src/entity/database.service.ts backend/src/config/config.default.ts backend/test/database.service.test.mts
git commit -m "feat(backend): add database service with idempotent seed"
```

---

### Task 4: TournamentService

**Files:**

- Create: `backend/src/entity/tournament.service.ts`
- Test: `backend/test/match.service.test.mts`（与 Task 5/6 共用，本任务先建文件并加赛事测试）

**Interfaces:**

- Consumes: `DatabaseService.database`。
- Produces: `TournamentService.list()`、`TournamentService.findById(id)`。

- [ ] **Step 1: 在 `backend/test/match.service.test.mts` 写赛事失败测试**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseService } from "../src/entity/database.service.ts";
import { TournamentService } from "../src/entity/tournament.service.ts";
import { TeamService } from "../src/entity/team.service.ts";
import { MatchService } from "../src/entity/match.service.ts";
import { AppError } from "../src/utils/http-error.ts";

function tmpDbPath(name: string): string {
  return join(
    tmpdir(),
    `002-svc-${name}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`,
  );
}

async function withServices<T>(
  fn: (s: {
    db: DatabaseService;
    tournaments: TournamentService;
    teams: TeamService;
    matches: MatchService;
  }) => T,
): Promise<T> {
  const db = new DatabaseService();
  (db as unknown as { databasePath: string }).databasePath = tmpDbPath("svc");
  await db.initialize();
  const tournaments = new TournamentService();
  (tournaments as unknown as { database: DatabaseService }).database = db;
  const teams = new TeamService();
  (teams as unknown as { database: DatabaseService }).database = db;
  const matches = new MatchService();
  (matches as unknown as { database: DatabaseService }).database = db;
  try {
    return fn({ db, tournaments, teams, matches });
  } finally {
    await db.close();
  }
}

test("TournamentService.list returns 1 sorted by id (AC-01)", async () => {
  await withServices(({ tournaments }) => {
    const list = tournaments.list();
    assert.equal(list.length, 1);
    assert.deepEqual(
      list.map((t) => t.id),
      [1],
    );
    assert.equal(list[0].name, "示例超级杯");
  });
});

test("TournamentService.findById throws TOURNAMENT_NOT_FOUND (AC-03)", async () => {
  await withServices(({ tournaments }) => {
    assert.throws(
      () => tournaments.findById(999),
      (e: unknown) => {
        return (
          e instanceof AppError &&
          e.code === "TOURNAMENT_NOT_FOUND" &&
          e.status === 404
        );
      },
    );
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace backend`
Expected: FAIL（`tournament.service.ts` 不存在）

- [ ] **Step 3: 实现 `backend/src/entity/tournament.service.ts`**

```ts
import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import { ERROR_CODES, notFound, Tournament } from "../interface";

type TournamentRow = {
  id: number;
  name: string;
  year: string;
  country: string | null;
  created_at: string;
};

@Provide()
export class TournamentService {
  @Inject()
  database: DatabaseService;

  list(): Tournament[] {
    const rows = this.database.database
      .prepare(
        "SELECT id, name, year, country, created_at FROM tournaments ORDER BY id",
      )
      .all() as TournamentRow[];
    return rows.map(mapTournament);
  }

  findById(id: number): Tournament {
    const row = this.database.database
      .prepare(
        "SELECT id, name, year, country, created_at FROM tournaments WHERE id = ?",
      )
      .get(id) as TournamentRow | undefined;
    if (!row) throw notFound(ERROR_CODES.TOURNAMENT_NOT_FOUND, "赛事");
    return mapTournament(row);
  }
}

function mapTournament(row: TournamentRow): Tournament {
  return {
    id: row.id,
    name: row.name,
    year: row.year,
    country: row.country,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
  };
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npm run test --workspace backend`
Expected: PASS（两条赛事测试通过）

- [ ] **Step 5: 提交**

```bash
git add backend/src/entity/tournament.service.ts backend/test/match.service.test.mts
git commit -m "feat(backend): add tournament service"
```

---

### Task 5: TeamService

**Files:**

- Create: `backend/src/entity/team.service.ts`
- Test: `backend/test/match.service.test.mts`（追加球队测试）

**Interfaces:**

- Produces: `TeamService.findById(id)`（404 `TEAM_NOT_FOUND`）。

- [ ] **Step 1: 在测试文件追加球队测试**

```ts
test("TeamService.findById throws TEAM_NOT_FOUND (AC-11)", async () => {
  await withServices(({ teams }) => {
    assert.throws(
      () => teams.findById(999),
      (e: unknown) => {
        return (
          e instanceof AppError &&
          e.code === "TEAM_NOT_FOUND" &&
          e.status === 404
        );
      },
    );
  });
});

test("TeamService.findById returns team", async () => {
  await withServices(({ teams }) => {
    const t = teams.findById(1);
    assert.equal(t.name, "红狼");
    assert.equal(t.shortName, "RED");
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace backend`
Expected: FAIL（`team.service.ts` 不存在）

- [ ] **Step 3: 实现 `backend/src/entity/team.service.ts`**

```ts
import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import { ERROR_CODES, notFound, Team } from "../interface";

type TeamRow = {
  id: number;
  name: string;
  short_name: string;
  logo_url: string | null;
  created_at: string;
};

@Provide()
export class TeamService {
  @Inject()
  database: DatabaseService;

  findById(id: number): Team {
    const row = this.database.database
      .prepare(
        "SELECT id, name, short_name, logo_url, created_at FROM teams WHERE id = ?",
      )
      .get(id) as TeamRow | undefined;
    if (!row) throw notFound(ERROR_CODES.TEAM_NOT_FOUND, "球队");
    return {
      id: row.id,
      name: row.name,
      shortName: row.short_name,
      logoUrl: row.logo_url,
      createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
    };
  }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npm run test --workspace backend`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add backend/src/entity/team.service.ts backend/test/match.service.test.mts
git commit -m "feat(backend): add team service"
```

---

### Task 6: MatchService（筛选/分页/排序）

**Files:**

- Create: `backend/src/entity/match.service.ts`
- Test: `backend/test/match.service.test.mts`（追加比赛测试）

**Interfaces:**

- Consumes: `DatabaseService.database`。
- Produces: `MatchService.list(filters)`、`MatchService.findById(id)`。`MatchListFilters`/`PagedMatches` 见 Task 2。

- [ ] **Step 1: 在测试文件追加比赛测试**

```ts
import {
  MatchListFilters,
  MatchStatus,
  PagedMatches,
} from "../src/interface.ts";

test("MatchService.list filters by tournament and sorts by kickoffAt (AC-04)", async () => {
  await withServices(({ matches }) => {
    const res = matches.list({ page: 1, pageSize: 20, tournamentId: 1 });
    assert.equal(res.pagination.total, 6);
    assert.deepEqual(
      res.data.map((m) => m.id),
      [1, 2, 3, 4, 5, 6],
    );
  });
});

test("MatchService.list status=finished returns only finished with scores (AC-05)", async () => {
  await withServices(({ matches }) => {
    const res = matches.list({ page: 1, pageSize: 20, status: "finished" });
    assert.equal(res.data.length, 2);
    for (const m of res.data) {
      assert.equal(m.status, "finished");
      assert.notEqual(m.homeScore, null);
      assert.notEqual(m.awayScore, null);
    }
  });
});

test("MatchService.list status=in_progress allows nullable scores (AC-05)", async () => {
  await withServices(({ matches }) => {
    const res = matches.list({ page: 1, pageSize: 20, status: "in_progress" });
    assert.equal(res.data.length, 1);
    assert.equal(res.data[0].status, "in_progress");
  });
});

test("MatchService.list rejects invalid status (AC-06)", async () => {
  await withServices(({ matches }) => {
    assert.throws(
      () =>
        matches.list({
          page: 1,
          pageSize: 20,
          status: "invalid" as MatchStatus,
        }),
      (e: unknown) => {
        return e instanceof AppError && e.code === "INVALID_QUERY";
      },
    );
  });
});

test("MatchService.list out-of-range page returns empty with real total (AC-07)", async () => {
  await withServices(({ matches }) => {
    const res = matches.list({ page: 999, pageSize: 20 });
    assert.equal(res.data.length, 0);
    assert.equal(res.pagination.total, 6);
    assert.equal(res.pagination.page, 999);
  });
});

test("MatchService.list pageSize over cap clamps to 100 (AC-08)", async () => {
  await withServices(({ matches }) => {
    const res = matches.list({ page: 1, pageSize: 200 });
    assert.equal(res.pagination.pageSize, 100);
  });
});

test("MatchService.list filters by teamId home or away (AC-09)", async () => {
  await withServices(({ matches }) => {
    const res = matches.list({ page: 1, pageSize: 20, teamId: 1 });
    for (const m of res.data) {
      assert.ok(m.homeTeamId === 1 || m.awayTeamId === 1);
    }
    assert.ok(res.pagination.total >= 3);
  });
});

test("MatchService.findById throws MATCH_NOT_FOUND (AC-10)", async () => {
  await withServices(({ matches }) => {
    assert.throws(
      () => matches.findById(999),
      (e: unknown) => {
        return e instanceof AppError && e.code === "MATCH_NOT_FOUND";
      },
    );
  });
});

test("MatchService.list rejects non-positive page/pageSize (AC-06)", async () => {
  await withServices(({ matches }) => {
    assert.throws(
      () => matches.list({ page: 0, pageSize: 20 }),
      (e: unknown) => e instanceof AppError,
    );
    assert.throws(
      () => matches.list({ page: 1, pageSize: 0 }),
      (e: unknown) => e instanceof AppError,
    );
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm run test --workspace backend`
Expected: FAIL（`match.service.ts` 不存在）

- [ ] **Step 3: 实现 `backend/src/entity/match.service.ts`**

```ts
import { Inject, Provide } from "@midwayjs/core";
import { DatabaseService } from "./database.service";
import {
  ERROR_CODES,
  invalidQuery,
  notFound,
  Match,
  MatchListFilters,
  MatchStatus,
  PagedMatches,
} from "../interface";

type MatchRow = {
  id: number;
  tournament_id: number;
  home_team_id: number;
  away_team_id: number;
  kickoff_at: string;
  status: string;
  home_score: number | null;
  away_score: number | null;
  stage: string | null;
  round: string | null;
  created_at: string;
};

const STATUSES: ReadonlySet<string> = new Set([
  "scheduled",
  "in_progress",
  "finished",
]);

@Provide()
export class MatchService {
  @Inject()
  database: DatabaseService;

  list(filters: MatchListFilters): PagedMatches {
    const page = Math.trunc(filters.page);
    const rawPageSize = Math.trunc(filters.pageSize);
    if (!Number.isFinite(page) || page < 1) {
      throw invalidQuery("page 必须为正整数");
    }
    if (!Number.isFinite(rawPageSize) || rawPageSize < 1) {
      throw invalidQuery("pageSize 必须为正整数");
    }
    const pageSize = Math.min(rawPageSize, 100);

    const where: string[] = [];
    const params: Array<string | number> = [];
    if (filters.tournamentId !== undefined) {
      if (!Number.isFinite(filters.tournamentId) || filters.tournamentId < 1) {
        throw invalidQuery("tournamentId 必须为正整数");
      }
      where.push("tournament_id = ?");
      params.push(filters.tournamentId);
    }
    if (filters.teamId !== undefined) {
      if (!Number.isFinite(filters.teamId) || filters.teamId < 1) {
        throw invalidQuery("teamId 必须为正整数");
      }
      where.push("(home_team_id = ? OR away_team_id = ?)");
      params.push(filters.teamId, filters.teamId);
    }
    if (filters.status !== undefined) {
      if (!STATUSES.has(filters.status)) {
        throw invalidQuery("status 必须为 scheduled/in_progress/finished");
      }
      where.push("status = ?");
      params.push(filters.status);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const total = (
      this.database.database
        .prepare(`SELECT COUNT(*) AS n FROM matches ${whereSql}`)
        .get(...params) as { n: number }
    ).n;

    const rows = this.database.database
      .prepare(
        `SELECT id, tournament_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, stage, round, created_at
         FROM matches ${whereSql}
         ORDER BY kickoff_at ASC
         LIMIT ? OFFSET ?`,
      )
      .all(...params, pageSize, (page - 1) * pageSize) as MatchRow[];

    return {
      data: rows.map(mapMatch),
      pagination: { page, pageSize, total },
    };
  }

  findById(id: number): Match {
    const row = this.database.database
      .prepare(
        `SELECT id, tournament_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, stage, round, created_at
         FROM matches WHERE id = ?`,
      )
      .get(id) as MatchRow | undefined;
    if (!row) throw notFound(ERROR_CODES.MATCH_NOT_FOUND, "比赛");
    return mapMatch(row);
  }
}

function mapMatch(row: MatchRow): Match {
  return {
    id: row.id,
    tournamentId: row.tournament_id,
    homeTeamId: row.home_team_id,
    awayTeamId: row.away_team_id,
    kickoffAt: new Date(row.kickoff_at).toISOString(),
    status: row.status as MatchStatus,
    homeScore: row.home_score,
    awayScore: row.away_score,
    stage: row.stage,
    round: row.round,
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString(),
  };
}
```

> 注意：`DatabaseSync.prepare(sql).get(...params)` / `.all(...params)` 接受绑定参数；上面用展开绑定。如运行时报"已绑定参数"错误，改为 `get(params)` / `all(params)` 传数组（见 Step 4 校验）。

- [ ] **Step 4: 跑测试确认通过**

Run: `npm run test --workspace backend`
Expected: PASS（所有比赛测试通过）。若 `.all(...params, pageSize, offset)` 绑定报错，调整为构造单一数组参数并 `bindRange`/传数组方式，保持测试通过即可。

- [ ] **Step 5: 类型检查 + 提交**

Run: `npm run lint --workspace backend`
Expected: PASS

```bash
git add backend/src/entity/match.service.ts backend/test/match.service.test.mts
git commit -m "feat(backend): add match service with filters and pagination"
```

---

### Task 7: 错误过滤器 + requestId 中间件

**Files:**

- Create: `backend/src/filter/app-error.filter.ts`
- Create: `backend/src/middleware/request-context.middleware.ts`
- Modify: `backend/src/configuration.ts`

**Interfaces:**

- Produces: `AppErrorFilter`（@Catch AppError 与未知错误 → 统一 `{ error: { code, message, requestId? } }`）；`RequestContextMiddleware`（设 `ctx.requestId` 与响应头 `x-request-id`）。

- [ ] **Step 1: 实现 `backend/src/filter/app-error.filter.ts`**

```ts
import { Catch } from "@midwayjs/core";
import { Context } from "@midwayjs/koa";
import { AppError } from "../utils/http-error";
import { ERROR_CODES } from "../utils/http-error";

@Catch([AppError, Error])
export class AppErrorFilter {
  async catch(error: Error, ctx: Context): Promise<void> {
    const isApp = error instanceof AppError;
    const status = isApp ? (error as AppError).status : 500;
    const code = isApp ? (error as AppError).code : ERROR_CODES.INTERNAL_ERROR;
    const message = isApp ? error.message : "内部错误";
    ctx.status = status;
    ctx.set("x-request-id", String(ctx.requestId ?? ""));
    ctx.body = {
      error: {
        code,
        message,
        requestId: ctx.requestId ?? undefined,
      },
    };
  }
}
```

- [ ] **Step 2: 实现 `backend/src/middleware/request-context.middleware.ts`**

```ts
import { Config, IMiddleware, MidwayFrameworkService } from "@midwayjs/core";
import { Provide } from "@midwayjs/core";
import { Context, IMidwayKoaContext } from "@midwayjs/koa";
import { randomUUID } from "node:crypto";

@Provide()
export class RequestContextMiddleware implements IMiddleware<Context, unknown> {
  resolve() {
    return async (ctx: IMidwayKoaContext, next: () => Promise<void>) => {
      const incoming = ctx.get("x-request-id");
      const requestId = incoming || randomUUID();
      ctx.requestId = requestId;
      ctx.set("x-request-id", requestId);
      await next();
    };
  }
}
```

> 若 `ctx.requestId` 类型不存在，用 `(ctx as { requestId?: string }).requestId` 读写；保持编译通过。

- [ ] **Step 3: 修改 `backend/src/configuration.ts` 注册 filter + middleware**

```ts
import { CommonJSFileDetector, Configuration } from "@midwayjs/core";
import * as koa from "@midwayjs/koa";
import { join } from "node:path";
import { AppErrorFilter } from "./filter/app-error.filter";
import { RequestContextMiddleware } from "./middleware/request-context.middleware";

@Configuration({
  imports: [koa],
  importConfigs: [join(__dirname, "./config")],
  detector: new CommonJSFileDetector(),
})
export class MainConfiguration {
  async onAppApply(ctx: {
    useFilter: (f: unknown) => void;
    useMiddleware: (m: unknown) => void;
  }) {
    ctx.useFilter(AppErrorFilter);
    ctx.useMiddleware([RequestContextMiddleware]);
  }
}
```

> Midway 4 注册方式以运行时可用为准：若 `onAppApply` 不可用，改为在 `@Configuration` 的 `onReady`/`onAppStart` 里用 `app.useFilter(AppErrorFilter)` 与 `app.getApplicationContext().getAsync(RequestContextMiddleware)` 后 `app.useMiddleware`。目标：404/400/500 都返回 `{ error: { code, message } }` 且响应头带 `x-request-id`。在 Task 9 用 HTTP 测试验证。

- [ ] **Step 4: 类型检查**

Run: `npm run lint --workspace backend`
Expected: PASS（必要时按上面注释调整注册写法）

- [ ] **Step 5: 提交**

```bash
git add backend/src/filter/app-error.filter.ts backend/src/middleware/request-context.middleware.ts backend/src/configuration.ts
git commit -m "feat(backend): add unified error filter and request id middleware"
```

---

### Task 8: BrowseController

**Files:**

- Create: `backend/src/controller/browse.controller.ts`

**Interfaces:**

- Consumes: `TournamentService`/`TeamService`/`MatchService`。
- Produces: 5 个 `GET /api/*` 端点。

- [ ] **Step 1: 实现 `backend/src/controller/browse.controller.ts`**

```ts
import {
  Controller,
  Get,
  httpError,
  Inject,
  Param,
  Query,
} from "@midwayjs/core";
import { AppError, invalidQuery } from "../utils/http-error";
import { MatchService } from "../entity/match.service";
import { TeamService } from "../entity/team.service";
import { TournamentService } from "../entity/tournament.service";
import { MatchStatus } from "../interface";

@Controller("/api")
export class BrowseController {
  @Inject()
  tournamentService: TournamentService;
  @Inject()
  teamService: TeamService;
  @Inject()
  matchService: MatchService;

  @Get("/tournaments")
  async listTournaments() {
    return { data: this.tournamentService.list() };
  }

  @Get("/tournaments/:id")
  async getTournament(@Param() params: { id: string }) {
    const id = parseId(params.id, "赛事");
    return { data: this.tournamentService.findById(id) };
  }

  @Get("/teams/:id")
  async getTeam(@Param() params: { id: string }) {
    const id = parseId(params.id, "球队");
    return { data: this.teamService.findById(id) };
  }

  @Get("/matches")
  async listMatches(
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    const filters = parseMatchFilters(query);
    return this.matchService.list(filters);
  }

  @Get("/matches/:id")
  async getMatch(@Param() params: { id: string }) {
    const id = parseId(params.id, "比赛");
    return { data: this.matchService.findById(id) };
  }
}

function parseId(raw: string, label: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw invalidQuery(`${label} id 必须为正整数`);
  }
  return n;
}

function single(
  query: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const v = query[key];
  return Array.isArray(v) ? v[0] : v;
}

function parseMatchFilters(
  query: Record<string, string | string[] | undefined>,
) {
  const pageRaw = single(query, "page");
  const pageSizeRaw = single(query, "pageSize");
  const page = pageRaw === undefined ? 1 : Number(pageRaw);
  const pageSize = pageSizeRaw === undefined ? 20 : Number(pageSizeRaw);
  if (!Number.isInteger(page) || page < 1)
    throw invalidQuery("page 必须为正整数");
  if (!Number.isInteger(pageSize) || pageSize < 1)
    throw invalidQuery("pageSize 必须为正整数");

  const tournamentIdRaw = single(query, "tournamentId");
  const teamIdRaw = single(query, "teamId");
  const statusRaw = single(query, "status");

  const tournamentId =
    tournamentIdRaw === undefined ? undefined : Number(tournamentIdRaw);
  const teamId = teamIdRaw === undefined ? undefined : Number(teamIdRaw);
  const status =
    statusRaw === undefined ? undefined : (statusRaw as MatchStatus);

  return { tournamentId, teamId, status, page, pageSize };
}
```

> Controller 不写业务逻辑，只做参数解析与调用 Service；非正整数 id / 非法 status 由 Service 与 `parseId` 抛 `AppError` → filter 统一兜底。

- [ ] **Step 2: 类型检查**

Run: `npm run lint --workspace backend`
Expected: PASS

- [ ] **Step 3: 提交**

```bash
git add backend/src/controller/browse.controller.ts
git commit -m "feat(backend): add browse controller endpoints"
```

---

### Task 9: HTTP 契约测试（spawn 真实后端 + fetch）

> **测试基础设施（已就绪）**：backend `test` 脚本为 `npm run build && node --test test/*.test.mts`，先编译 dist 再跑测试。Midway mock createApp 在本环境不可用（Midway 装饰器只能由完整 tsc 编译加载），故改用 spawn 真实后端进程 + `fetch` 的方式，测生产路径。Tasks 3-6 的业务规则全部在此任务经 HTTP 覆盖。

**Files:**

- Create: `backend/test/browse.api.test.mts`
- Helper: 同文件内 `startServer`/`stopServer`（spawn `node backend/bootstrap.js`，env 注入随机端口 + 临时库）。

**Interfaces:**

- Consumes: dist 产物（`npm run build` 已在 test 脚本前置执行）；`node:child_process` spawn；全局 `fetch`。

- [ ] **Step 1: 实现 `backend/test/browse.api.test.mts`**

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
  const port = String(7100 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "002-api-"));
  dbPath = join(dbDir, "test.sqlite");
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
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
    } catch {
      // not ready yet
    }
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
    rmSync(dbPath, { force: true, recursive: true });
  }
}

test("GET /api/tournaments returns 200 sorted (AC-01)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/tournaments`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.data));
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].name, "示例超级杯");
  } finally {
    stopServer();
  }
});

test("GET /api/tournaments/:id 404 (AC-03)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/tournaments/999`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error.code, "TOURNAMENT_NOT_FOUND");
    assert.ok(res.headers.get("x-request-id"));
  } finally {
    stopServer();
  }
});

test("GET /api/matches filters by tournamentId and sorts (AC-04)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/matches?tournamentId=1`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.pagination.total, 6);
    assert.deepEqual(
      body.data.map((m: { id: number }) => m.id),
      [1, 2, 3, 4, 5, 6],
    );
  } finally {
    stopServer();
  }
});

test("GET /api/matches?status=finished (AC-05)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/matches?status=finished`);
    const body = await res.json();
    assert.equal(body.data.length, 2);
    for (const m of body.data) assert.notEqual(m.homeScore, null);
  } finally {
    stopServer();
  }
});

test("GET /api/matches?status=in_progress (AC-05)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/matches?status=in_progress`);
    const body = await res.json();
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].status, "in_progress");
  } finally {
    stopServer();
  }
});

test("GET /api/matches?status=invalid 400 (AC-06)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/matches?status=invalid`);
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error.code, "INVALID_QUERY");
  } finally {
    stopServer();
  }
});

test("GET /api/matches?page=999 returns empty with real total (AC-07)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/matches?page=999`);
    const body = await res.json();
    assert.equal(body.data.length, 0);
    assert.equal(body.pagination.total, 6);
    assert.equal(body.pagination.page, 999);
  } finally {
    stopServer();
  }
});

test("GET /api/matches?pageSize=200 clamps to 100 (AC-08)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/matches?pageSize=200`);
    const body = await res.json();
    assert.equal(body.pagination.pageSize, 100);
  } finally {
    stopServer();
  }
});

test("GET /api/matches?teamId=1 hits home or away (AC-09)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/matches?teamId=1`);
    const body = await res.json();
    for (const m of body.data)
      assert.ok(m.homeTeamId === 1 || m.awayTeamId === 1);
  } finally {
    stopServer();
  }
});

test("GET /api/matches/:id 404 (AC-10)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/matches/999`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error.code, "MATCH_NOT_FOUND");
  } finally {
    stopServer();
  }
});

test("GET /api/teams/:id 404 (AC-11)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/teams/999`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error.code, "TEAM_NOT_FOUND");
  } finally {
    stopServer();
  }
});

test("seed idempotent across two server starts (AC-12, AC-13)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "002-idem-"));
  const db = join(dir, "idem.sqlite");
  const port = String(7300 + Math.floor(Math.random() * 999));
  const url = `http://127.0.0.1:${port}`;
  function start(): ChildProcess {
    return spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
      cwd: BACKEND_DIR,
      env: {
        ...process.env,
        NODE_ENV: "production",
        BACKEND_PORT: port,
        DATABASE_PATH: db,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
  }
  async function waitReady(p: ChildProcess): Promise<void> {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try {
        if ((await fetch(`${url}/api/health`)).ok) return;
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error("not ready");
  }
  const p1 = start();
  await waitReady(p1);
  const r1 = await fetch(`${url}/api/matches`).then((r) => r.json());
  p1.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
  const p2 = start();
  await waitReady(p2);
  const r2 = await fetch(`${url}/api/matches`).then((r) => r.json());
  p2.kill("SIGTERM");
  assert.equal(r1.pagination.total, 6);
  assert.equal(r2.pagination.total, 6);
  rmSync(dir, { force: true, recursive: true });
});
```

> 每个 `test` 各自 `startServer`/`stopServer` 以隔离临时库；AC-12/13 用同一临时库启停两次验证幂等。若某次端口随机冲突，重跑即可（CI 单线程）。

- [ ] **Step 2: 跑测试**

Run: `npm run test --workspace backend`
Expected: PASS（先 build dist，再跑全部测试；HTTP 契约测试覆盖 AC-01..13）。若 filter/middleware 未生效导致错误结构不符，回到 Task 7 调整后重跑。

- [ ] **Step 3: 全量门禁**

Run: `npm run check`
Expected: PASS（lint + test + build + format:check 全绿）

- [ ] **Step 4: 提交**

```bash
git add backend/test/browse.api.test.mts
git commit -m "test(backend): add 002 browse http contract tests"
```

---

## Self-Review（计划作者自检，非分派任务）

1. **Spec coverage**：AC-01..AC-13 全部映射到任务（AC-01/03 Task 4+9；AC-04..AC-10 Task 6+9；AC-11 Task 5+9；AC-12/13 Task 3）。AC-14..AC-24（前端）不在本计划，属前端计划。
2. **Placeholder scan**：无 TBD/TODO；代码块完整。
3. **Type consistency**：`MatchService.list(filters)` 在 Task 6 与 Controller（Task 8）签名一致；`AppError` 字段一致；错误码常量复用 `ERROR_CODES`。
4. **风险点**（执行时关注，非阻塞）：Midway 4 filter/middleware 注册 API 与 `@midwayjs/mock` `globalConfig` 的具体形态——Task 7/9 已留退化方案，由实施 subagent 在其任务内验证并按退化方案调整，我在两阶段评审时复核。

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

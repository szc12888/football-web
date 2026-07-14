### Task 9: HTTP 契约测试

**Files:**

- Create: `backend/test/browse.api.test.mts`

**Interfaces:**

- Consumes: `@midwayjs/mock` `createApp`/`createHttpRequest`/`close`；`globalConfig` 覆盖 `database.path` 指向临时库。

- [ ] **Step 1: 实现 `backend/test/browse.api.test.mts`**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp, createHttpRequest, close } from "@midwayjs/mock";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rmSync } from "node:fs";

function tmpDbPath(): string {
  return join(
    tmpdir(),
    `002-api-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`,
  );
}

async function withApp<T>(
  fn: (request: ReturnType<typeof createHttpRequest>) => Promise<T>,
): Promise<T> {
  const dbPath = tmpDbPath();
  const app = await createApp(join(process.cwd(), "src"), {
    globalConfig: { database: { path: dbPath } },
  });
  try {
    return await fn(createHttpRequest(app));
  } finally {
    await close(app);
    rmSync(dbPath, { force: true });
  }
}

test("GET /api/tournaments returns 200 sorted (AC-01)", async () => {
  await withApp(async (request) => {
    const res = await request.get("/api/tournaments").expect(200);
    assert.ok(Array.isArray(res.body.data));
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.data[0].name, "示例超级杯");
  });
});

test("GET /api/tournaments/:id 404 (AC-03)", async () => {
  await withApp(async (request) => {
    const res = await request.get("/api/tournaments/999").expect(404);
    assert.equal(res.body.error.code, "TOURNAMENT_NOT_FOUND");
  });
});

test("GET /api/matches filters by tournamentId and sorts (AC-04)", async () => {
  await withApp(async (request) => {
    const res = await request
      .get("/api/matches")
      .query({ tournamentId: 1 })
      .expect(200);
    assert.equal(res.body.pagination.total, 6);
    assert.deepEqual(
      res.body.data.map((m: { id: number }) => m.id),
      [1, 2, 3, 4, 5, 6],
    );
  });
});

test("GET /api/matches?status=finished (AC-05)", async () => {
  await withApp(async (request) => {
    const res = await request
      .get("/api/matches")
      .query({ status: "finished" })
      .expect(200);
    assert.equal(res.body.data.length, 2);
    for (const m of res.body.data) assert.notEqual(m.homeScore, null);
  });
});

test("GET /api/matches?status=invalid 400 (AC-06)", async () => {
  await withApp(async (request) => {
    const res = await request
      .get("/api/matches")
      .query({ status: "invalid" })
      .expect(400);
    assert.equal(res.body.error.code, "INVALID_QUERY");
  });
});

test("GET /api/matches?page=999 returns empty with real total (AC-07)", async () => {
  await withApp(async (request) => {
    const res = await request
      .get("/api/matches")
      .query({ page: 999 })
      .expect(200);
    assert.equal(res.body.data.length, 0);
    assert.equal(res.body.pagination.total, 6);
    assert.equal(res.body.pagination.page, 999);
  });
});

test("GET /api/matches?pageSize=200 clamps to 100 (AC-08)", async () => {
  await withApp(async (request) => {
    const res = await request
      .get("/api/matches")
      .query({ pageSize: 200 })
      .expect(200);
    assert.equal(res.body.pagination.pageSize, 100);
  });
});

test("GET /api/matches?teamId=1 hits home or away (AC-09)", async () => {
  await withApp(async (request) => {
    const res = await request
      .get("/api/matches")
      .query({ teamId: 1 })
      .expect(200);
    for (const m of res.body.data)
      assert.ok(m.homeTeamId === 1 || m.awayTeamId === 1);
  });
});

test("GET /api/matches/:id 404 (AC-10)", async () => {
  await withApp(async (request) => {
    const res = await request.get("/api/matches/999").expect(404);
    assert.equal(res.body.error.code, "MATCH_NOT_FOUND");
  });
});

test("GET /api/teams/:id 404 (AC-11)", async () => {
  await withApp(async (request) => {
    const res = await request.get("/api/teams/999").expect(404);
    assert.equal(res.body.error.code, "TEAM_NOT_FOUND");
  });
});

test("responses carry x-request-id header", async () => {
  await withApp(async (request) => {
    const res = await request.get("/api/tournaments").expect(200);
    assert.ok(res.headers["x-request-id"]);
  });
});
```

> 若 `createApp(baseDir, { globalConfig })` 在当前 Midway 4 版本下不可用，改为设置环境变量 `DATABASE_PATH` 指向临时库后再 `createApp`：`process.env.DATABASE_PATH = dbPath; const app = await createApp(...)`。保持测试可独立运行并通过。

- [ ] **Step 2: 跑测试**

Run: `npm run test --workspace backend`
Expected: PASS（所有 HTTP 契约测试通过）。若 filter/middleware 注册未生效导致错误结构不符，回到 Task 7 调整注册方式后重跑。

- [ ] **Step 3: 全量门禁**

Run: `npm run check`
Expected: PASS（lint + test + build + format:check 全绿）

- [ ] **Step 4: 提交**

```bash
git add backend/test/browse.api.test.mts
git commit -m "test(backend): add 002 browse api contract tests"
```

---

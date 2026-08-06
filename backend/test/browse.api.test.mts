import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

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

function safeRemove(p: string): void {
  // Best-effort cleanup; Windows may briefly hold the sqlite handle after
  // kill, so swallow EPERM — temp files live in os.tmpdir() and are disposable.
  try {
    rmSync(p, { force: true, recursive: true });
  } catch {
    // ignore
  }
}

function stopServer(): void {
  if (server) {
    server.kill("SIGTERM");
    server = null;
  }
  if (dbPath) {
    safeRemove(dbPath);
    dbPath = "";
  }
}

test("GET /api/tournaments returns 200 sorted (AC-01)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/tournaments`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 1);
    assert.equal(body.data[0].name, "示例超级杯");
  } finally {
    stopServer();
  }
});

test("GET /api/tournaments?q= filters by name (012 AC-02)", async () => {
  await startServer();
  try {
    const res = await fetch(
      `${baseUrl}/api/tournaments?q=${encodeURIComponent("世界杯")}`,
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].name, "2026 世界杯");
    const none = await fetch(
      `${baseUrl}/api/tournaments?q=${encodeURIComponent("不存在的赛事")}`,
    );
    const noneBody = await none.json();
    assert.equal(noneBody.data.length, 0);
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
    assert.equal(body.pagination.total, 10);
    assert.deepEqual(
      body.data.map((m: { id: number }) => m.id),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    );
  } finally {
    stopServer();
  }
});

test("GET /api/matches?status=finished (AC-05)", async () => {
  await startServer();
  try {
    const res = await fetch(
      `${baseUrl}/api/matches?status=finished&tournamentId=1`,
    );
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
    const res = await fetch(`${baseUrl}/api/matches?page=999&tournamentId=1`);
    const body = await res.json();
    assert.equal(body.data.length, 0);
    assert.equal(body.pagination.total, 10);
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

test("GET /api/matches?id= filters by match id (012 AC-01)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/matches?id=83`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].id, 83);
    assert.equal(body.pagination.total, 1);
    // 不存在 id → 空列表
    const missing = await fetch(`${baseUrl}/api/matches?id=99999`);
    const missingBody = await missing.json();
    assert.equal(missingBody.data.length, 0);
    assert.equal(missingBody.pagination.total, 0);
    // 非法 id → 400
    const bad = await fetch(`${baseUrl}/api/matches?id=abc`);
    assert.equal(bad.status, 400);
    // 与其他过滤组合
    const combo = await fetch(`${baseUrl}/api/matches?id=83&status=finished`);
    assert.equal(combo.status, 200);
    const comboBody = await combo.json();
    assert.equal(comboBody.data.length, 1);
    assert.equal(comboBody.data[0].status, "finished");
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

test("seed includes 4 teams (AC-13): /api/teams/4 ok, /api/teams/53 not found", async () => {
  await startServer();
  try {
    const ok = await fetch(`${baseUrl}/api/teams/4`);
    assert.equal(ok.status, 200);
    const okBody = await ok.json();
    assert.equal(okBody.data.name, "金狮");
    const missing = await fetch(`${baseUrl}/api/teams/53`);
    assert.equal(missing.status, 404);
    const missingBody = await missing.json();
    assert.equal(missingBody.error.code, "TEAM_NOT_FOUND");
  } finally {
    stopServer();
  }
});

test("GET /api/nonexistent returns ROUTE_NOT_FOUND envelope (unified error)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/nonexistent`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error.code, "ROUTE_NOT_FOUND");
    assert.ok(res.headers.get("x-request-id"));
  } finally {
    stopServer();
  }
});

test("empty tournaments list returns 200 data:[] (AC-02)", async () => {
  // Pre-populate only a team row (no tournament/match) so the seed guard
  // (total === 0 across 3 tables) is skipped and tournaments stays empty.
  const dir = mkdtempSync(join(tmpdir(), "002-empty-"));
  const dbPath = join(dir, "empty.sqlite");
  const setup = new DatabaseSync(dbPath);
  setup.exec(`
    CREATE TABLE tournaments (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, year TEXT NOT NULL, country TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE teams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, short_name TEXT NOT NULL, logo_url TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE matches (id INTEGER PRIMARY KEY AUTOINCREMENT, tournament_id INTEGER NOT NULL, home_team_id INTEGER NOT NULL, away_team_id INTEGER NOT NULL, kickoff_at TEXT NOT NULL, status TEXT NOT NULL, home_score INTEGER, away_score INTEGER, stage TEXT, round TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO teams (id, name, short_name, logo_url) VALUES (1, '孤立队', 'ISO', NULL);
  `);
  setup.close();

  const port = String(7400 + Math.floor(Math.random() * 999));
  const url = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      BACKEND_PORT: port,
      DATABASE_PATH: dbPath,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  proc.stdout?.on("data", () => {});
  proc.stderr?.on("data", () => {});
  try {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try {
        if ((await fetch(`${url}/api/health`)).ok) break;
      } catch {
        // not ready
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    const res = await fetch(`${url}/api/tournaments`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.data, []);
  } finally {
    proc.kill("SIGTERM");
    safeRemove(dir);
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
      } catch {
        // not ready
      }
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
  assert.equal(r1.pagination.total, 114);
  assert.equal(r2.pagination.total, 114);
  safeRemove(dir);
});

test("GET /api/teams returns 200 paged with team fields (006-teams)", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/teams?page=1&pageSize=10`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.pagination.page >= 1);
    assert.ok(body.pagination.total >= 52);
    assert.equal(body.data.length, 10);
    const first = body.data[0];
    assert.ok(first.id >= 1);
    assert.equal(typeof first.name, "string");
    assert.equal(typeof first.shortName, "string");
    assert.ok("createdAt" in first);
    assert.ok(!("passwordHash" in first));
  } finally {
    stopServer();
  }
});

test("GET /api/teams validates page params (006-teams)", async () => {
  await startServer();
  try {
    const bad = await fetch(`${baseUrl}/api/teams?page=0`);
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, "INVALID_QUERY");
    const badSize = await fetch(`${baseUrl}/api/teams?pageSize=abc`);
    assert.equal(badSize.status, 400);
  } finally {
    stopServer();
  }
});

test("GET /api/teams?q= filters by name or shortName (006-teams)", async () => {
  await startServer();
  try {
    const byName = await fetch(
      `${baseUrl}/api/teams?q=Brazil&pageSize=50`,
    ).then((r) => r.json());
    assert.ok(byName.pagination.total >= 1);
    assert.ok(
      byName.data.some((t: { name: string }) => t.name.includes("Brazil")),
    );
    const byShort = await fetch(`${baseUrl}/api/teams?q=ARG&pageSize=50`).then(
      (r) => r.json(),
    );
    assert.ok(byShort.pagination.total >= 1);
    assert.ok(
      byShort.data.some((t: { shortName: string }) =>
        t.shortName.toUpperCase().includes("ARG"),
      ),
    );
    const noHit = await fetch(`${baseUrl}/api/teams?q=zzzznotexist`).then((r) =>
      r.json(),
    );
    assert.equal(noHit.pagination.total, 0);
    assert.equal(noHit.data.length, 0);
  } finally {
    stopServer();
  }
});

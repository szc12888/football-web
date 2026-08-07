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
  const port = String(8000 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "007-pred-"));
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

function extractCookie(setCookie: string | null): string {
  return setCookie ? setCookie.split(";")[0] : "";
}

async function loginAs(username: string, password: string): Promise<string> {
  const r = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(r.status, 200);
  return extractCookie(r.headers.get("set-cookie"));
}

function putPrediction(cookie: string, matchId: number, body: unknown) {
  return fetch(`${baseUrl}/api/me/predictions/${matchId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
}

function getPrediction(cookie: string, matchId: number) {
  return fetch(`${baseUrl}/api/me/predictions/${matchId}`, {
    headers: { Cookie: cookie },
  });
}

function countPredictions(): number {
  const db = new DatabaseSync(dbPath);
  const n = (
    db.prepare("SELECT COUNT(*) AS n FROM predictions").get() as { n: number }
  ).n;
  db.close();
  return n;
}

function seedPrediction(
  userId: number,
  matchId: number,
  hs: number,
  as_: number,
): void {
  const db = new DatabaseSync(dbPath);
  db.prepare(
    `INSERT INTO predictions (user_id, match_id, home_score, away_score)
     VALUES (?, ?, ?, ?)`,
  ).run(userId, matchId, hs, as_);
  db.close();
}

// 需要可预测（scheduled 且 kickoff 在未来）的比赛 id。教学赛事 match 4 是 scheduled kickoff 2026-08-05T13:00Z。
// 注意：测试跑在 2026-08-05 之后时该比赛已"开赛"。为稳定，直接在测试内用 DatabaseSync 把某场比赛的 kickoff_at 改到未来再测。
function makePredictable(matchId: number): void {
  const db = new DatabaseSync(dbPath);
  db.prepare(
    "UPDATE matches SET kickoff_at = '2999-01-01T00:00:00Z', status = 'scheduled' WHERE id = ?",
  ).run(matchId);
  db.close();
}

test("AC-01: unauthenticated requests return 401", async () => {
  await startServer();
  try {
    const put = await putPrediction("", 5, { homeScore: 2, awayScore: 1 });
    assert.equal(put.status, 401);
    const get = await getPrediction("", 5);
    assert.equal(get.status, 401);
    const list = await fetch(`${baseUrl}/api/me/predictions`);
    assert.equal(list.status, 401);
    const stats = await fetch(`${baseUrl}/api/me/predictions/stats`);
    assert.equal(stats.status, 401);
  } finally {
    stopServer();
  }
});

test("AC-02: invalid scores return 400", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    for (const body of [
      { homeScore: -1, awayScore: 1 },
      { homeScore: 100, awayScore: 1 },
      { homeScore: 1.5, awayScore: 1 },
      { homeScore: 1, awayScore: "abc" },
      { homeScore: "2", awayScore: 1 },
      { homeScore: null, awayScore: 1 },
      { homeScore: true, awayScore: 1 },
    ]) {
      const r = await putPrediction(cookie, 5, body);
      assert.equal(r.status, 400);
      assert.equal((await r.json()).error.code, "INVALID_QUERY");
    }
  } finally {
    stopServer();
  }
});

test("AC-03: nonexistent match returns 404", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const r = await putPrediction(cookie, 999, { homeScore: 2, awayScore: 1 });
    assert.equal(r.status, 404);
    assert.equal((await r.json()).error.code, "MATCH_NOT_FOUND");
  } finally {
    stopServer();
  }
});

test("AC-04/AC-05: upsert creates then overwrites single row", async () => {
  await startServer();
  try {
    makePredictable(5);
    const cookie = await loginAs("alice", "alice12345");
    const r1 = await putPrediction(cookie, 5, { homeScore: 2, awayScore: 1 });
    assert.equal(r1.status, 200);
    const b1 = await r1.json();
    assert.equal(b1.data.homeScore, 2);
    assert.equal(b1.data.awayScore, 1);
    const r2 = await putPrediction(cookie, 5, { homeScore: 3, awayScore: 0 });
    assert.equal(r2.status, 200);
    const b2 = await r2.json();
    assert.equal(b2.data.homeScore, 3);
    assert.equal(countPredictions(), 1);
  } finally {
    stopServer();
  }
});

test("AC-06: locked match returns 409", async () => {
  await startServer();
  try {
    // match 3 是 in_progress（开赛锁定）
    const cookie = await loginAs("alice", "alice12345");
    const r = await putPrediction(cookie, 3, { homeScore: 1, awayScore: 0 });
    assert.equal(r.status, 409);
    assert.equal((await r.json()).error.code, "PREDICTION_LOCKED");
  } finally {
    stopServer();
  }
});

test("AC-07/AC-08: hit/miss/directionHit on finished match", async () => {
  await startServer();
  try {
    // match 1 finished 2:1
    const cookie = await loginAs("alice", "alice12345");
    // alice 是 seed 顺序中第二个用户（id=2，admin 为 id=1），种子直接插给 alice
    seedPrediction(2, 1, 2, 1); // 完全一致 → hit
    const hitRes = await getPrediction(cookie, 1);
    const hit = (await hitRes.json()).data;
    assert.equal(hit.result, "hit");
    assert.equal(hit.directionHit, true);
    seedPrediction(2, 2, 1, 1); // 预测 1:1，实际 0:0 → miss 但方向（平）一致
    const missRes = await getPrediction(cookie, 2);
    const miss = (await missRes.json()).data;
    assert.equal(miss.result, "miss");
    assert.equal(miss.directionHit, true);
  } finally {
    stopServer();
  }
});

test("AC-09/AC-10: pending and null result", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    seedPrediction(2, 4, 1, 1); // match 4 scheduled → pending
    const pendingRes = await getPrediction(cookie, 4);
    assert.equal((await pendingRes.json()).data.result, "pending");
    const nullRes = await getPrediction(cookie, 6); // 未预测
    const b = (await nullRes.json()).data;
    assert.equal(b.prediction, null);
    assert.equal(b.result, null);
  } finally {
    stopServer();
  }
});

test("AC-11: list sorted by updated_at desc", async () => {
  await startServer();
  try {
    makePredictable(5);
    makePredictable(6);
    const cookie = await loginAs("alice", "alice12345");
    await putPrediction(cookie, 5, { homeScore: 1, awayScore: 1 });
    await new Promise((r) => setTimeout(r, 1100)); // 确保 updated_at 有差异
    await putPrediction(cookie, 6, { homeScore: 2, awayScore: 0 });
    const list = await (
      await fetch(`${baseUrl}/api/me/predictions`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(list.pagination.total, 2);
    assert.equal(list.data[0].matchId, 6); // 最新在前
    assert.ok(list.data[0].homeTeam.name);
    assert.ok(list.data[0].awayTeam.name);
    assert.ok(list.data[0].match);
  } finally {
    stopServer();
  }
});

test("AC-12: result filter works at SQL level", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    seedPrediction(2, 1, 2, 1); // finished 2:1 → hit
    seedPrediction(2, 2, 1, 1); // 预测 1:1，实际 0:0 → miss
    seedPrediction(2, 4, 1, 1); // scheduled → pending
    const hit = await (
      await fetch(`${baseUrl}/api/me/predictions?result=hit`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(hit.pagination.total, 1);
    assert.equal(hit.data[0].matchId, 1);
    const pend = await (
      await fetch(`${baseUrl}/api/me/predictions?result=pending`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(pend.pagination.total, 1);
    assert.equal(pend.data[0].matchId, 4);
    const bad = await fetch(`${baseUrl}/api/me/predictions?result=abc`, {
      headers: { Cookie: cookie },
    });
    assert.equal(bad.status, 400);
  } finally {
    stopServer();
  }
});

test("AC-13: user isolation", async () => {
  await startServer();
  try {
    makePredictable(5);
    const alice = await loginAs("alice", "alice12345");
    const bob = await loginAs("bob", "bob12345");
    await putPrediction(alice, 5, { homeScore: 2, awayScore: 1 });
    const bobList = await (
      await fetch(`${baseUrl}/api/me/predictions`, {
        headers: { Cookie: bob },
      })
    ).json();
    assert.equal(bobList.pagination.total, 0);
  } finally {
    stopServer();
  }
});

test("AC-14: predictions table empty on first start", async () => {
  await startServer();
  try {
    assert.equal(countPredictions(), 0);
  } finally {
    stopServer();
  }
});

test("AC-15: stats counts hit/miss/pending from single SQL", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    // match 1 finished 2:1 → 预测 2:1 = hit
    seedPrediction(2, 1, 2, 1);
    // match 2 finished 0:0 → 预测 1:1 = miss
    seedPrediction(2, 2, 1, 1);
    // match 4 scheduled → pending
    seedPrediction(2, 4, 1, 1);
    const r = await fetch(`${baseUrl}/api/me/predictions/stats`, {
      headers: { Cookie: cookie },
    });
    assert.equal(r.status, 200);
    assert.deepEqual((await r.json()).data, {
      total: 3,
      hit: 1,
      miss: 1,
      pending: 1,
    });
  } finally {
    stopServer();
  }
});

test("AC-16: stats returns all zeroes without predictions", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const r = await fetch(`${baseUrl}/api/me/predictions/stats`, {
      headers: { Cookie: cookie },
    });
    assert.equal(r.status, 200);
    assert.deepEqual((await r.json()).data, {
      total: 0,
      hit: 0,
      miss: 0,
      pending: 0,
    });
  } finally {
    stopServer();
  }
});

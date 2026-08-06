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
  const dbDir = mkdtempSync(join(tmpdir(), "014-lineup-"));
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

async function startAndStop(dbPath: string): Promise<void> {
  const port = String(9000 + Math.floor(Math.random() * 999));
  const proc = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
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
  proc.stdout?.on("data", () => {});
  proc.stderr?.on("data", () => {});
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (r.ok) break;
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  proc.kill("SIGTERM");
  await new Promise((res) => setTimeout(res, 500));
}

function countRows(dbPath: string, table: string): number {
  const db = new DatabaseSync(dbPath);
  const n = (
    db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }
  ).n;
  db.close();
  return n;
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

function getLineup(matchId: number) {
  return fetch(`${baseUrl}/api/matches/${matchId}/lineup`);
}

function putLineup(cookie: string, matchId: number, body: unknown) {
  return fetch(`${baseUrl}/api/admin/matches/${matchId}/lineup`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
}

test("AC-01: real world cup group match returns 22 seeded starters", async () => {
  await startServer();
  try {
    const r = await getLineup(11); // 墨西哥 vs 南非（揭幕战）
    assert.equal(r.status, 200);
    const b = (await r.json()).data;
    assert.equal(b.matchStatus, "finished");
    assert.equal(b.starters.length, 22);
    const home = b.starters.filter((p) => p.teamId === 35);
    const away = b.starters.filter((p) => p.teamId === 43);
    assert.equal(home.length, 11);
    assert.equal(away.length, 11);
    // 018：starters 为关联行视角 Player，携带 tournamentId
    assert.equal(home[0].tournamentId, 2);
    assert.equal(away[0].tournamentId, 2);
    // 位置排序：GK 在最前；与维基真实首发一致
    assert.equal(home[0].position, "GK");
    assert.ok(home.some((p) => p.name === "Raúl Rangel"));
    assert.ok(away.some((p) => p.name === "Ronwen Williams"));
    // 完整 Player 字段
    for (const p of b.starters) {
      assert.equal(typeof p.id, "number");
      assert.equal(typeof p.teamId, "number");
      assert.equal(typeof p.tournamentId, "number");
      assert.equal(typeof p.name, "string");
      assert.equal(typeof p.position, "string");
      assert.equal(typeof p.number, "number");
      assert.equal(typeof p.isStarter, "boolean");
      assert.equal(typeof p.createdAt, "string");
    }
    // 未设定比赛（淘汰赛无 seed）返回空数组
    const empty = await getLineup(83);
    assert.equal(empty.status, 200);
    assert.deepEqual((await empty.json()).data.starters, []);
    // 不存在比赛 404
    const nf = await getLineup(999);
    assert.equal(nf.status, 404);
    assert.equal((await nf.json()).error.code, "MATCH_NOT_FOUND");
    // seed 总量：72 场 × 22
    assert.equal(countRows(dbPath, "match_lineups"), 1584);
  } finally {
    stopServer();
  }
});

test("AC-02: PUT requires admin and updates a scheduled match", async () => {
  await startServer();
  try {
    const anon = await putLineup("", 5, { starterPlayerIds: [1] });
    assert.equal(anon.status, 401);
    const alice = await loginAs("alice", "alice12345");
    const forbidden = await putLineup(alice, 5, { starterPlayerIds: [1] });
    assert.equal(forbidden.status, 403);
    const admin = await loginAs("admin", "admin12345");
    // match 5 scheduled（红狼 1 vs 金狮 4），红狼 11 名球员 id 1-11
    const r = await putLineup(admin, 5, { starterPlayerIds: [1, 2, 3] });
    assert.equal(r.status, 200);
    const b = (await r.json()).data;
    assert.equal(b.starters.length, 3);
    const g = (await (await getLineup(5)).json()).data;
    assert.deepEqual(new Set(g.starters.map((p) => p.id)), new Set([1, 2, 3]));
    assert.equal(g.matchStatus, "scheduled");
  } finally {
    stopServer();
  }
});

test("AC-03: PUT on in_progress/finished match returns 409", async () => {
  await startServer();
  try {
    const admin = await loginAs("admin", "admin12345");
    const inProgress = await putLineup(admin, 3, { starterPlayerIds: [1] });
    assert.equal(inProgress.status, 409);
    assert.equal((await inProgress.json()).error.code, "MATCH_LINEUP_LOCKED");
    const finished = await putLineup(admin, 1, { starterPlayerIds: [1] });
    assert.equal(finished.status, 409);
    assert.equal((await finished.json()).error.code, "MATCH_LINEUP_LOCKED");
  } finally {
    stopServer();
  }
});

test("AC-04: PUT validation - foreign player / duplicates / count / elements", async () => {
  await startServer();
  try {
    const admin = await loginAs("admin", "admin12345");
    // 不属于该场（id 12 属 Czech 队，非红狼/金狮）
    const foreign = await putLineup(admin, 5, { starterPlayerIds: [1, 2, 12] });
    assert.equal(foreign.status, 400);
    assert.equal((await foreign.json()).error.code, "PLAYER_NOT_IN_MATCH");
    // 重复 id 去重后生效
    const dup = await putLineup(admin, 5, {
      starterPlayerIds: [1, 1, 2, 2, 3, 3],
    });
    assert.equal(dup.status, 200);
    assert.equal((await dup.json()).data.starters.length, 3);
    // 去重后 > 11 → 400
    const twelve = await putLineup(admin, 5, {
      starterPlayerIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    });
    assert.equal(twelve.status, 400);
    assert.equal((await twelve.json()).error.code, "INVALID_LINEUP");
    // 非法元素（非正整数）
    for (const bad of [[0], [-1], [1.5], ["1"], [null], [true]]) {
      const r = await putLineup(admin, 5, { starterPlayerIds: bad });
      assert.equal(r.status, 400);
      assert.equal((await r.json()).error.code, "INVALID_LINEUP");
    }
    // 非数组
    const notArray = await putLineup(admin, 5, { starterPlayerIds: "abc" });
    assert.equal(notArray.status, 400);
  } finally {
    stopServer();
  }
});

test("018 AC-07: PUT 引用跨赛事球员 → 400 PLAYER_NOT_IN_MATCH", async () => {
  await startServer();
  try {
    const admin = await loginAs("admin", "admin12345");
    // match 5 属赛事 1（红狼 vs 金狮）；取世界杯（赛事 2）球员 id
    const wc = await fetch(`${baseUrl}/api/players?tournamentId=2&teamId=35`);
    assert.equal(wc.status, 200);
    const wcb = (await wc.json()) as { data: Array<{ playerId: number }> };
    assert.ok(wcb.data.length > 0);
    const wcPlayerId = wcb.data[0].playerId;

    // 赛事 1 的比赛中混入赛事 2 的球员 → 400
    const r = await putLineup(admin, 5, { starterPlayerIds: [1, wcPlayerId] });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).error.code, "PLAYER_NOT_IN_MATCH");

    // 球员所属 (赛事, 队伍) 校验通过：红狼球员 id 1-3 仍可正常写入
    const ok = await putLineup(admin, 5, { starterPlayerIds: [1, 2, 3] });
    assert.equal(ok.status, 200);
  } finally {
    stopServer();
  }
});

test("AC-05: PUT replaces old lineup entirely (no leftover)", async () => {
  await startServer();
  try {
    const admin = await loginAs("admin", "admin12345");
    await putLineup(admin, 5, { starterPlayerIds: [1, 2, 3] });
    const r2 = await putLineup(admin, 5, { starterPlayerIds: [4, 5] });
    assert.equal(r2.status, 200);
    const g = (await (await getLineup(5)).json()).data;
    assert.deepEqual(new Set(g.starters.map((p) => p.id)), new Set([4, 5]));
    // 空列表清空（0-11 允许）
    const clear = await putLineup(admin, 5, { starterPlayerIds: [] });
    assert.equal(clear.status, 200);
    assert.deepEqual((await clear.json()).data.starters, []);
    assert.deepEqual((await (await getLineup(5)).json()).data.starters, []);
  } finally {
    stopServer();
  }
});

test("AC-07: lineup seed idempotent across two starts", async () => {
  const dbDir = mkdtempSync(join(tmpdir(), "014-seed-"));
  const dbPath = join(dbDir, "seed.sqlite");
  try {
    await startAndStop(dbPath);
    assert.equal(countRows(dbPath, "match_lineups"), 1584);
    await startAndStop(dbPath);
    assert.equal(countRows(dbPath, "match_lineups"), 1584);
  } finally {
    try {
      rmSync(dbDir, { force: true, recursive: true });
    } catch {}
  }
});

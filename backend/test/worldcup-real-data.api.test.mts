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

async function startServer(dbOverride?: string): Promise<string> {
  const port = String(8000 + Math.floor(Math.random() * 999));
  const path =
    dbOverride ?? join(mkdtempSync(join(tmpdir(), "011-wcup-")), "test.sqlite");
  dbPath = path;
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      COOKIE_SECURE: "false",
      BACKEND_PORT: port,
      DATABASE_PATH: path,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", () => {});
  server.stderr?.on("data", () => {});
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return path;
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  throw new Error("backend did not become healthy");
}

function stopServer(keepDb = false): void {
  if (server) {
    server.kill("SIGTERM");
    server = null;
  }
  if (dbPath && !keepDb) {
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

// 直接改库造点球数据（Task 2 才更新 seed，本测试不依赖新 seed）。
// 语义：home_score/away_score = 含加时最终比分，点球大战进球不计入。
function updateMatchWithPenalty(
  matchId: number,
  homeScore: number,
  awayScore: number,
  winnerTeamId: number,
  homePen: number,
  awayPen: number,
): void {
  const db = new DatabaseSync(dbPath);
  db.prepare(
    `UPDATE matches SET status = 'finished', home_score = ?, away_score = ?,
       penalty_winner_team_id = ?, penalty_home_score = ?, penalty_away_score = ?
     WHERE id = ?`,
  ).run(homeScore, awayScore, winnerTeamId, homePen, awayPen, matchId);
  db.close();
}

// 开赛后 PUT /api/me/predictions 会 409 PREDICTION_LOCKED，
// 与 predictions.api.test.mts AC-07 相同：finished 比赛直插 predictions 表。
function seedPrediction(
  userId: number,
  matchId: number,
  homeScore: number,
  awayScore: number,
): void {
  const db = new DatabaseSync(dbPath);
  db.prepare(
    `INSERT INTO predictions (user_id, match_id, home_score, away_score)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, match_id) DO UPDATE SET
       home_score = excluded.home_score, away_score = excluded.away_score`,
  ).run(userId, matchId, homeScore, awayScore);
  db.close();
}

function tableColumns(path: string): string[] {
  const db = new DatabaseSync(path);
  const cols = (
    db.prepare("PRAGMA table_info(matches)").all() as Array<{ name: string }>
  ).map((c) => c.name);
  db.close();
  return cols;
}

test("AC-01: penalty shootout columns exposed on match detail, null on regular matches", async () => {
  await startServer();
  try {
    // 示例杯 match 1（finished 2:1）→ 改为 1:1 点球 3:4（主队晋级）
    updateMatchWithPenalty(1, 1, 1, 1, 3, 4);
    const r = await fetch(`${baseUrl}/api/matches/1`);
    assert.equal(r.status, 200);
    const d = (await r.json()).data;
    assert.equal(d.penaltyWinnerTeamId, d.homeTeamId);
    assert.equal(d.penaltyWinnerTeamId, 1);
    assert.equal(d.penaltyHomeScore, 3);
    assert.equal(d.penaltyAwayScore, 4);
    // 常规比赛（match 2）三字段 null
    const r2 = await fetch(`${baseUrl}/api/matches/2`);
    assert.equal(r2.status, 200);
    const d2 = (await r2.json()).data;
    assert.equal(d2.penaltyWinnerTeamId, null);
    assert.equal(d2.penaltyHomeScore, null);
    assert.equal(d2.penaltyAwayScore, null);
    // bracket 端点同样携带 penalty 字段（示例杯 Semifinals match 7 → 点球）
    updateMatchWithPenalty(7, 1, 1, 1, 3, 4);
    const br = await fetch(`${baseUrl}/api/bracket?tournamentId=1`);
    assert.equal(br.status, 200);
    const bracket = (await br.json()).data as Array<{
      label: string;
      matches: Array<{
        id: number;
        penaltyWinnerTeamId: number | null;
        penaltyHomeScore: number | null;
        penaltyAwayScore: number | null;
      }>;
    }>;
    const sf = bracket.find((r) => r.label === "Semifinals");
    assert.ok(sf, "Semifinals round present");
    const m7 = sf!.matches.find((m) => m.id === 7);
    assert.ok(m7, "match 7 in bracket");
    assert.equal(m7!.penaltyWinnerTeamId, 1);
    assert.equal(m7!.penaltyHomeScore, 3);
    assert.equal(m7!.penaltyAwayScore, 4);
  } finally {
    stopServer();
  }
});

test("AC-05: prediction hit compares only final score, ignoring shootout", async () => {
  await startServer();
  try {
    // match 1 → 1:1 点球 3:4（主队 home_team_id=1 为点球负者，away 队晋级）
    // 已知：示例杯 match 1 home=1(红狼) away=2(蓝鹰)；updateMatchWithPenalty(1,1,1,2,3,4)
    updateMatchWithPenalty(1, 1, 1, 2, 3, 4);
    const cookie = await loginAs("alice", "alice12345");
    // ① 预测 1:1 → hit（比分命中）；方向=平 ≠ 点球胜者方向 → directionHit=false
    seedPrediction(2, 1, 1, 1);
    const res1 = await (
      await fetch(`${baseUrl}/api/me/predictions/1`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(res1.data.result, "hit");
    assert.equal(res1.data.directionHit, false);
    // ② 预测 0:2（away 胜 = 点球晋级方）→ miss + directionHit=true（猜对晋级方）
    seedPrediction(2, 1, 0, 2);
    const res2 = await (
      await fetch(`${baseUrl}/api/me/predictions/1`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(res2.data.result, "miss");
    assert.equal(res2.data.directionHit, true);
    // ③ 预测 3:0（home 胜 ≠ 点球晋级方）→ miss + directionHit=false
    seedPrediction(2, 1, 3, 0);
    const res3 = await (
      await fetch(`${baseUrl}/api/me/predictions/1`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(res3.data.result, "miss");
    assert.equal(res3.data.directionHit, false);
  } finally {
    stopServer();
  }
});

test("AC-08: legacy matches table without penalty columns is upgraded idempotently", async () => {
  const dbDir = mkdtempSync(join(tmpdir(), "011-wcup-"));
  const legacyPath = join(dbDir, "legacy.sqlite");
  const legacy = new DatabaseSync(legacyPath);
  legacy.exec(`
    CREATE TABLE tournaments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      year TEXT NOT NULL,
      country TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      logo_url TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE matches (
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
  legacy.close();
  try {
    await startServer(legacyPath);
    const cols1 = tableColumns(legacyPath);
    assert.ok(cols1.includes("penalty_winner_team_id"));
    assert.ok(cols1.includes("penalty_home_score"));
    assert.ok(cols1.includes("penalty_away_score"));
    stopServer(true);
    // 二次启动幂等：列已存在则不再重复 ALTER
    await startServer(legacyPath);
    const cols2 = tableColumns(legacyPath);
    assert.ok(cols2.includes("penalty_winner_team_id"));
    assert.ok(cols2.includes("penalty_home_score"));
    assert.ok(cols2.includes("penalty_away_score"));
    stopServer(true);
  } finally {
    stopServer(true);
    // 服务进程可能尚未完全释放句柄，Windows 下递归删除偶发 EPERM；临时目录交给系统回收即可
    try {
      rmSync(dbDir, { recursive: true, force: true });
    } catch {}
  }
});

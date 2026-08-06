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
    const r11 = await fetch(`${baseUrl}/api/teams/11`);
    const t11 = (await r11.json()).data;
    assert.equal(t11.name, "Brazil");
    assert.ok(t11.tournaments.some((t: { id: number }) => t.id === 2));
    // 013：真实世界杯队 26 人大名单（11 首发 + 15 替补）
    assert.equal(t11.players.length, 26);
    assert.equal(t11.players.filter((p) => p.isStarter).length, 11);
    assert.ok(t11.players.slice(0, 11).every((p) => p.isStarter));
    assert.ok(t11.players.slice(11).every((p) => !p.isStarter));
    const r6 = await fetch(`${baseUrl}/api/teams/6`);
    const t6 = (await r6.json()).data;
    assert.equal(t6.name, "Argentina");
    assert.equal(t6.players.length, 26);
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
    const empty = await fetch(`${baseUrl}/api/players?teamId=5`);
    // 013：Algeria 真实 26 人（不再是空队）
    assert.equal((await empty.json()).data.length, 26);
    // 排序：首发在前
    const arg = await fetch(`${baseUrl}/api/players?teamId=6`);
    const argBody = await arg.json();
    assert.equal(argBody.data.length, 26);
    assert.ok(
      argBody.data
        .slice(0, 11)
        .every((p: { isStarter: boolean }) => p.isStarter),
    );
    assert.ok(
      argBody.data.slice(11).every((p: { isStarter: boolean }) => !p.isStarter),
    );
    const missing = await fetch(`${baseUrl}/api/players`);
    assert.equal(missing.status, 400);
    const bad = await fetch(`${baseUrl}/api/players?teamId=abc`);
    assert.equal(bad.status, 400);
  } finally {
    stopServer();
  }
});

async function startAndStop(dbPath: string): Promise<void> {
  const port = String(7900 + Math.floor(Math.random() * 999));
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
  const url = `http://127.0.0.1:${port}/api/health`;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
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

function createdAtSnapshot(dbPath: string): string[] {
  const db = new DatabaseSync(dbPath);
  const rows = db
    .prepare("SELECT created_at FROM players ORDER BY id")
    .all() as Array<{ created_at: string }>;
  db.close();
  return rows.map((r) => r.created_at);
}

test("AC-07: seed idempotent across two starts", async () => {
  const dbDir = mkdtempSync(join(tmpdir(), "006b-seed-"));
  const dbPath = join(dbDir, "seed.sqlite");
  try {
    await startAndStop(dbPath);
    const players1 = countRows(dbPath, "players");
    const tt1 = countRows(dbPath, "tournament_teams");
    // 013：红狼 11 + 世界杯 48×26 = 1259
    assert.equal(players1, 1259);
    assert.equal(tt1, 52);
    const createdAt1 = createdAtSnapshot(dbPath);
    await startAndStop(dbPath);
    assert.equal(countRows(dbPath, "players"), players1);
    assert.equal(countRows(dbPath, "tournament_teams"), tt1);
    // 回归：seed 幂等必须"零改动"——若自愈条件误判（如按行数比较单行
    // 大字符串恒为 1）会每启动重插全队，created_at 全部刷新，此处抓出。
    assert.deepEqual(createdAtSnapshot(dbPath), createdAt1);
  } finally {
    try {
      rmSync(dbDir, { force: true, recursive: true });
    } catch {}
  }
});

test("AC-09: legacy db (011-era) upgrades on startup", async () => {
  // 模拟 013 之前的旧库：players 表无 is_starter 列（matches 已带 penalty 列，
  // 即 011 之后 013 之前的状态）。此前 DatabaseService.initialize 会在此类库上
  // 因 squad seed INSERT 引用 is_starter 而启动失败
  // （"table players has no column named is_starter"，后端无法启动）。
  const dbDir = mkdtempSync(join(tmpdir(), "013-legacy-"));
  const dbPath = join(dbDir, "legacy.sqlite");
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE tournaments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, year TEXT NOT NULL,
      country TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, short_name TEXT NOT NULL,
      logo_url TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT, tournament_id INTEGER NOT NULL REFERENCES tournaments(id),
      home_team_id INTEGER NOT NULL REFERENCES teams(id), away_team_id INTEGER NOT NULL REFERENCES teams(id),
      kickoff_at TEXT NOT NULL, status TEXT NOT NULL,
      home_score INTEGER, away_score INTEGER,
      penalty_winner_team_id INTEGER NULL, penalty_home_score INTEGER NULL, penalty_away_score INTEGER NULL,
      stage TEXT, round TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE players (
      id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER NOT NULL REFERENCES teams(id),
      name TEXT NOT NULL, position TEXT NOT NULL, number INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO tournaments (id, name, year, country) VALUES (1, '示例超级杯', '2026', 'CN');
    INSERT INTO teams (id, name, short_name) VALUES
      (1, '红狼', 'RED'), (5, 'Algeria', 'ALG'), (6, 'Argentina', 'ARG'),
      (7, 'Australia', 'AUS'), (8, 'Austria', 'AUT');
    INSERT INTO matches (id, tournament_id, home_team_id, away_team_id, kickoff_at, status, stage, round) VALUES
      (1, 1, 1, 5, '2026-08-01T10:00:00Z', 'scheduled', 'Group A', '1');
    INSERT INTO players (team_id, name, position, number) VALUES
      (1, '旧球员一号', 'GK', 1), (1, '旧球员二号', 'FW', 9);
  `);
  db.close();
  try {
    await startAndStop(dbPath);
    const upgraded = new DatabaseSync(dbPath);
    const playerCols = (
      upgraded.prepare("PRAGMA table_info(players)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    const matchCols = (
      upgraded.prepare("PRAGMA table_info(matches)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    assert.ok(playerCols.includes("is_starter"), "players.is_starter added");
    assert.ok(
      matchCols.includes("penalty_winner_team_id"),
      "matches penalty columns retained",
    );
    upgraded.close();
  } finally {
    try {
      rmSync(dbDir, { force: true, recursive: true });
    } catch {}
  }
});

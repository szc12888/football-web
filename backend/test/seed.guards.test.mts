import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const BACKEND_DIR = join(import.meta.dirname, "..");

async function startBackend(dbPath: string): Promise<number> {
  const port = String(7600 + Math.floor(Math.random() * 300));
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
  const deadline = Date.now() + 20000;
  const url = `http://127.0.0.1:${port}/api/health`;
  let healthy = false;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) {
        healthy = true;
        break;
      }
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  proc.kill("SIGTERM");
  await new Promise((res) => setTimeout(res, 600));
  assert.equal(
    healthy,
    true,
    `backend must be healthy after restart (port ${port})`,
  );
  return port;
}

function openDb(dbPath: string): DatabaseSync {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON");
  return db;
}

function count(db: DatabaseSync, sql: string, ...args: unknown[]): number {
  return (db.prepare(sql).get(...args) as { n: number }).n;
}

// 模拟 017c 删除赛事的级联清理（顺序与 tournament.admin.service 一致）
function deleteTournament(db: DatabaseSync, tournamentId: number): void {
  db.prepare(
    "DELETE FROM match_lineups WHERE match_id IN (SELECT id FROM matches WHERE tournament_id = ?)",
  ).run(tournamentId);
  db.prepare(
    "DELETE FROM predictions WHERE match_id IN (SELECT id FROM matches WHERE tournament_id = ?)",
  ).run(tournamentId);
  db.prepare(
    "DELETE FROM comments WHERE match_id IN (SELECT id FROM matches WHERE tournament_id = ?)",
  ).run(tournamentId);
  db.prepare(
    "DELETE FROM match_result_log WHERE match_id IN (SELECT id FROM matches WHERE tournament_id = ?)",
  ).run(tournamentId);
  db.prepare(
    "DELETE FROM favorites WHERE target_type = 'match' AND target_id IN (SELECT id FROM matches WHERE tournament_id = ?)",
  ).run(tournamentId);
  db.prepare("DELETE FROM matches WHERE tournament_id = ?").run(tournamentId);
  db.prepare("DELETE FROM tournament_players WHERE tournament_id = ?").run(
    tournamentId,
  );
  db.prepare("DELETE FROM tournament_teams WHERE tournament_id = ?").run(
    tournamentId,
  );
  db.prepare("DELETE FROM tournaments WHERE id = ?").run(tournamentId);
}

test("AC-01: deleting demo tournament then restarting keeps deletion, no FK crash", async () => {
  const dbDir = mkdtempSync(join(tmpdir(), "021-guard-a-"));
  const dbPath = join(dbDir, "seed.sqlite");
  try {
    await startBackend(dbPath);
    const db = openDb(dbPath);
    assert.equal(count(db, "SELECT COUNT(*) AS n FROM tournaments"), 2);
    deleteTournament(db, 1);
    db.close();

    await startBackend(dbPath);

    const db2 = openDb(dbPath);
    assert.equal(
      count(db2, "SELECT COUNT(*) AS n FROM matches WHERE tournament_id = 1"),
      0,
      "deleted tournament matches must not be restored",
    );
    assert.equal(
      count(
        db2,
        "SELECT COUNT(*) AS n FROM tournament_players WHERE tournament_id = 1",
      ),
      0,
      "deleted squad links must not be restored",
    );
    assert.equal(
      count(db2, "SELECT COUNT(*) AS n FROM tournaments WHERE id = 1"),
      0,
      "tournament itself must stay deleted",
    );
    db2.close();
  } finally {
    try {
      rmSync(dbDir, { recursive: true, force: true });
    } catch {}
  }
});

test("AC-02: deleting both tournaments keeps teams, restart stays healthy and empty", async () => {
  const dbDir = mkdtempSync(join(tmpdir(), "021-guard-b-"));
  const dbPath = join(dbDir, "seed.sqlite");
  try {
    await startBackend(dbPath);
    const db = openDb(dbPath);
    deleteTournament(db, 1);
    deleteTournament(db, 2);
    const teamsLeft = count(db, "SELECT COUNT(*) AS n FROM teams");
    db.close();

    await startBackend(dbPath);

    const db2 = openDb(dbPath);
    assert.equal(
      count(db2, "SELECT COUNT(*) AS n FROM tournaments"),
      0,
      "both tournaments must stay deleted",
    );
    assert.equal(
      count(db2, "SELECT COUNT(*) AS n FROM matches"),
      0,
      "knockout fill must not recreate matches without its tournament",
    );
    assert.equal(
      count(db2, "SELECT COUNT(*) AS n FROM teams"),
      teamsLeft,
      "teams are untouched",
    );
    db2.close();
  } finally {
    try {
      rmSync(dbDir, { recursive: true, force: true });
    } catch {}
  }
});

test("AC-03: fully empty database still rebuilds complete demo data", async () => {
  const dbDir = mkdtempSync(join(tmpdir(), "021-guard-c-"));
  const dbPath = join(dbDir, "seed.sqlite");
  try {
    await startBackend(dbPath);

    const db = openDb(dbPath);
    assert.equal(count(db, "SELECT COUNT(*) AS n FROM tournaments"), 2);
    assert.equal(count(db, "SELECT COUNT(*) AS n FROM teams"), 52);
    assert.equal(count(db, "SELECT COUNT(*) AS n FROM matches"), 114);
    assert.equal(
      count(db, "SELECT COUNT(*) AS n FROM tournament_players"),
      1259,
    );
    assert.equal(count(db, "SELECT COUNT(*) AS n FROM match_lineups"), 1584);
    db.close();
  } finally {
    try {
      rmSync(dbDir, { recursive: true, force: true });
    } catch {}
  }
});

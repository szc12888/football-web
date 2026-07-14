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
  assert.equal(r1.pagination.total, 6);
  assert.equal(r2.pagination.total, 6);
  safeRemove(dir);
});

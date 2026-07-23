import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const BACKEND_DIR = join(import.meta.dirname, "..");
let server: ChildProcess | null = null;
let baseUrl = "";
let dbPath = "";

async function startServer(): Promise<void> {
  const port = String(7600 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "004-admin-"));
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

async function patchMatch(
  cookie: string,
  id: number,
  body: unknown,
): Promise<Response> {
  return fetch(`${baseUrl}/api/admin/matches/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
}

function queryLogs(matchId: number): Array<Record<string, unknown>> {
  const db = new DatabaseSync(dbPath);
  const rows = db
    .prepare("SELECT * FROM match_result_log WHERE match_id = ? ORDER BY id")
    .all(matchId) as Array<Record<string, unknown>>;
  db.close();
  return rows;
}

test("AC-01: unauthenticated PATCH returns 401", async () => {
  await startServer();
  try {
    const r = await patchMatch("", 4, { status: "in_progress" });
    assert.equal(r.status, 401);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "UNAUTHORIZED");
  } finally {
    stopServer();
  }
});

test("AC-02: non-admin PATCH returns 403", async () => {
  await startServer();
  try {
    const userCookie = await loginAs("alice", "alice12345");
    const r = await patchMatch(userCookie, 4, { status: "in_progress" });
    assert.equal(r.status, 403);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "FORBIDDEN");
  } finally {
    stopServer();
  }
});

test("AC-03: scheduled -> in_progress (start) writes log", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await patchMatch(adminCookie, 4, { status: "in_progress" });
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: {
        status: string;
        homeScore: number | null;
        awayScore: number | null;
      };
    };
    assert.equal(b.data.status, "in_progress");
    assert.equal(b.data.homeScore, null);
    assert.equal(b.data.awayScore, null);
  } finally {
    stopServer();
  }
  const logs = queryLogs(4);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].old_status, "scheduled");
  assert.equal(logs[0].new_status, "in_progress");
  assert.equal(logs[0].operator_id, 1);
  assert.ok(logs[0].created_at);
});

test("AC-04: in_progress score update (status omitted)", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await patchMatch(adminCookie, 3, { homeScore: 2, awayScore: 1 });
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: { status: string; homeScore: number; awayScore: number };
    };
    assert.equal(b.data.status, "in_progress");
    assert.equal(b.data.homeScore, 2);
    assert.equal(b.data.awayScore, 1);
  } finally {
    stopServer();
  }
  const logs = queryLogs(3);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].new_home_score, 2);
  assert.equal(logs[0].new_away_score, 1);
});

test("AC-05: in_progress -> finished with scores", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await patchMatch(adminCookie, 3, {
      status: "finished",
      homeScore: 2,
      awayScore: 1,
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: { status: string; homeScore: number; awayScore: number };
    };
    assert.equal(b.data.status, "finished");
    assert.equal(b.data.homeScore, 2);
    assert.equal(b.data.awayScore, 1);
  } finally {
    stopServer();
  }
  const logs = queryLogs(3);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].new_status, "finished");
});

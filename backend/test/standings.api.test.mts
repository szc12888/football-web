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
  const port = String(7800 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "005a-standings-"));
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
      rmSync(dbPath, { force: true, recursive: true });
    } catch {}
  }
}

test("AC-01: standings calculate points and GD correctly", async () => {
  await startServer();
  try {
    const r = await fetch(
      `${baseUrl}/api/standings?tournamentId=1&stage=Group+A`,
    );
    assert.equal(r.status, 200);
    const b = (await r.json()) as { data: Array<Record<string, unknown>> };
    assert.ok(b.data.length > 0, "should have standings rows");
    for (const row of b.data) {
      assert.equal(typeof row.rank, "number");
      assert.equal(typeof row.points, "number");
      assert.equal(typeof row.goalDiff, "number");
      assert.equal(typeof row.teamName, "string");
      assert.equal(row.won * 3 + row.drawn, row.points as number);
      assert.equal(
        (row.goalsFor as number) - (row.goalsAgainst as number),
        row.goalDiff as number,
      );
    }
    // verify sorted: points desc
    for (let i = 1; i < b.data.length; i++) {
      const prev = b.data[i - 1];
      const curr = b.data[i];
      const prevPts = prev.points as number,
        currPts = curr.points as number;
      const prevGD = prev.goalDiff as number,
        currGD = curr.goalDiff as number;
      assert.ok(
        prevPts > currPts || (prevPts === currPts && prevGD >= currGD),
        `row ${i} not sorted properly`,
      );
    }
  } finally {
    stopServer();
  }
});

test("AC-02: tied ranking - same pts/GD/GF produce equal ranks with skip", async () => {
  await startServer();
  try {
    const r = await fetch(
      `${baseUrl}/api/standings?tournamentId=1&stage=Group+A`,
    );
    const b = (await r.json()) as { data: Array<Record<string, unknown>> };
    const ranks = b.data.map((r) => r.rank as number);
    for (let i = 1; i < b.data.length; i++) {
      const prev = b.data[i - 1];
      const curr = b.data[i];
      const same =
        prev.points === curr.points &&
        prev.goalDiff === curr.goalDiff &&
        prev.goalsFor === curr.goalsFor;
      if (same) {
        assert.equal(curr.rank, prev.rank, "tied teams must have same rank");
      } else {
        assert.ok(curr.rank > prev.rank, "rank must increase for non-tied");
      }
    }
  } finally {
    stopServer();
  }
});

test("AC-03: no finished matches returns empty array", async () => {
  await startServer();
  try {
    const r = await fetch(
      `${baseUrl}/api/standings?tournamentId=1&stage=EmptyGroup`,
    );
    assert.equal(r.status, 200);
    const b = (await r.json()) as { data: unknown[] };
    assert.deepEqual(b.data, []);
  } finally {
    stopServer();
  }
});

test("AC-04: missing tournamentId returns 400", async () => {
  await startServer();
  try {
    const r = await fetch(`${baseUrl}/api/standings?stage=Group+A`);
    assert.equal(r.status, 400);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "INVALID_QUERY");
  } finally {
    stopServer();
  }
});

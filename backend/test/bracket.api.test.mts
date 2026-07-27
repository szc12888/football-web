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
  const dbDir = mkdtempSync(join(tmpdir(), "005b-bracket-"));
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

interface BracketMatch {
  id: number;
  tournamentId: number;
  homeTeamId: number;
  awayTeamId: number;
  homeTeamName: string;
  awayTeamName: string;
  homeScore: number | null;
  awayScore: number | null;
  status: string;
  round: string;
  stage: string;
  kickoffAt: string;
}

interface BracketRound {
  label: string;
  matches: BracketMatch[];
}

test("AC-01: bracket returns correct knockout groups (Semifinals/Final/Third Place)", async () => {
  await startServer();
  try {
    const r = await fetch(`${baseUrl}/api/bracket?tournamentId=1`);
    assert.equal(r.status, 200);
    const b = (await r.json()) as { data: BracketRound[] };
    assert.ok(Array.isArray(b.data), "data should be an array");
    assert.ok(b.data.length > 0, "should have bracket rounds");

    const labels = b.data.map((r) => r.label).sort();
    assert.deepEqual(labels, ["Final", "Semifinals", "Third Place"]);

    for (const round of b.data) {
      assert.ok(round.label.length > 0, "round must have a label");
      assert.ok(Array.isArray(round.matches), "round matches must be an array");
      assert.ok(round.matches.length > 0, "each round should have matches");
      for (const m of round.matches) {
        assert.equal(typeof m.id, "number");
        assert.equal(m.tournamentId, 1);
        assert.equal(typeof m.homeTeamId, "number");
        assert.equal(typeof m.awayTeamId, "number");
        assert.equal(typeof m.homeTeamName, "string");
        assert.ok(m.homeTeamName.length > 0);
        assert.equal(typeof m.awayTeamName, "string");
        assert.ok(m.awayTeamName.length > 0);
        assert.equal(typeof m.status, "string");
        assert.equal(typeof m.round, "string");
        assert.ok(
          ["Semifinals", "Final", "Third Place"].includes(m.stage),
          `stage ${m.stage} should be a knockout stage`,
        );
        assert.equal(typeof m.kickoffAt, "string");
      }
    }

    // Semifinals should have 2 matches
    const semi = b.data.find((r) => r.label === "Semifinals");
    assert.ok(semi, "should have Semifinals round");
    assert.equal(semi!.matches.length, 2, "Semifinals should have 2 matches");

    // Final and Third Place should each have 1 match
    const final = b.data.find((r) => r.label === "Final");
    assert.ok(final, "should have Final round");
    assert.equal(final!.matches.length, 1, "Final should have 1 match");

    const third = b.data.find((r) => r.label === "Third Place");
    assert.ok(third, "should have Third Place round");
    assert.equal(third!.matches.length, 1, "Third Place should have 1 match");
  } finally {
    stopServer();
  }
});

test("AC-02: no knockout matches returns empty array", async () => {
  await startServer();
  try {
    const r = await fetch(`${baseUrl}/api/bracket?tournamentId=999`);
    assert.equal(r.status, 200);
    const b = (await r.json()) as { data: BracketRound[] };
    assert.deepEqual(b.data, []);
  } finally {
    stopServer();
  }
});

test("AC-03: missing tournamentId returns 400", async () => {
  await startServer();
  try {
    const r = await fetch(`${baseUrl}/api/bracket`);
    assert.equal(r.status, 400);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "INVALID_QUERY");
  } finally {
    stopServer();
  }
});

test("AC-04: non-existent tournament returns empty array", async () => {
  await startServer();
  try {
    const r = await fetch(`${baseUrl}/api/bracket?tournamentId=999999`);
    assert.equal(r.status, 200);
    const b = (await r.json()) as { data: BracketRound[] };
    assert.deepEqual(b.data, []);
  } finally {
    stopServer();
  }
});

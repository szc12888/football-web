import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const BACKEND_DIR = join(import.meta.dirname, "..");

async function startAndStop(dbPath: string): Promise<void> {
  const port = String(7500 + Math.floor(Math.random() * 999));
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

function countUsers(dbPath: string): number {
  const db = new DatabaseSync(dbPath);
  const n = (
    db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }
  ).n;
  db.close();
  return n;
}

test("AC-16: seed users idempotent across two server starts", async () => {
  const dbDir = mkdtempSync(join(tmpdir(), "003-seedu-"));
  const dbPath = join(dbDir, "seed.sqlite");
  try {
    await startAndStop(dbPath);
    assert.equal(countUsers(dbPath), 4);

    await startAndStop(dbPath);
    assert.equal(
      countUsers(dbPath),
      4,
      "second start must not duplicate users",
    );
  } finally {
    try {
      rmSync(dbPath, { force: true, recursive: true });
    } catch {}
  }
});

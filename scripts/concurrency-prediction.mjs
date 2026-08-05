// 007 并发一致性验证脚本
// 用法：node scripts/concurrency-prediction.mjs
// 场景1：10 并发 PUT 同用户同场（scheduled）→ 数据库仅 1 条 + 全部 200 + 无 500
// 场景2：开赛后（in_progress）10 并发 PUT → 全部 409 + 无新增
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const BACKEND_DIR = join(import.meta.dirname, "..", "backend");
const CONCURRENCY = 10;

function startBackend() {
  const port = String(8300 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "007-conc-"));
  const dbPath = join(dbDir, "conc.sqlite");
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
  return { proc, port, dbPath, baseUrl: `http://127.0.0.1:${port}` };
}

async function waitReady(baseUrl) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("backend not ready");
}

function extractCookie(setCookie) {
  return setCookie ? setCookie.split(";")[0] : "";
}

async function login(baseUrl, username, password) {
  const r = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (r.status !== 200) throw new Error("login failed");
  return extractCookie(r.headers.get("set-cookie"));
}

function countRows(dbPath, matchId) {
  const db = new DatabaseSync(dbPath);
  const n = db
    .prepare("SELECT COUNT(*) AS n FROM predictions WHERE match_id = ?")
    .get(matchId).n;
  db.close();
  return n;
}

function makePredictable(dbPath, matchId) {
  const db = new DatabaseSync(dbPath);
  db.prepare(
    "UPDATE matches SET kickoff_at = '2999-01-01T00:00:00Z', status = 'scheduled' WHERE id = ?",
  ).run(matchId);
  db.close();
}

function makeLocked(dbPath, matchId) {
  const db = new DatabaseSync(dbPath);
  db.prepare(
    "UPDATE matches SET kickoff_at = '2000-01-01T00:00:00Z', status = 'in_progress' WHERE id = ?",
  ).run(matchId);
  db.close();
}

async function runScenario(baseUrl, cookie, matchId, body, expectStatus) {
  const results = await Promise.all(
    Array.from({ length: CONCURRENCY }, () =>
      fetch(`${baseUrl}/api/me/predictions/${matchId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify(body),
      }),
    ),
  );
  const statuses = results.map((r) => r.status);
  const bodies = await Promise.all(
    results.map((r) => r.json().catch(() => ({}))),
  );
  return { statuses, bodies };
}

async function main() {
  const { proc, port, dbPath, baseUrl } = startBackend();
  const results = { scenario1: null, scenario2: null, pass: true };
  try {
    await waitReady(baseUrl);
    const cookie = await login(baseUrl, "alice", "alice12345");

    // 场景1：scheduled 可预测，10 并发
    makePredictable(dbPath, 5);
    const s1 = await runScenario(
      baseUrl,
      cookie,
      5,
      { homeScore: 2, awayScore: 1 },
      200,
    );
    const rows1 = countRows(dbPath, 5);
    const s1All200 = s1.statuses.every((s) => s === 200);
    const s1No500 = s1.statuses.every((s) => s < 500);
    results.scenario1 = {
      concurrency: CONCURRENCY,
      statuses: s1.statuses,
      dbRows: rows1,
      all200: s1All200,
      no500: s1No500,
    };
    if (!(s1All200 && s1No500 && rows1 === 1)) results.pass = false;

    // 场景2：开赛锁定，10 并发
    makeLocked(dbPath, 6);
    const s2 = await runScenario(
      baseUrl,
      cookie,
      6,
      { homeScore: 1, awayScore: 0 },
      409,
    );
    const rows2 = countRows(dbPath, 6);
    const s2All409 = s2.statuses.every((s) => s === 409);
    const s2Codes = s2.bodies.map((b) => b.error?.code);
    const s2AllLocked = s2Codes.every((c) => c === "PREDICTION_LOCKED");
    results.scenario2 = {
      concurrency: CONCURRENCY,
      statuses: s2.statuses,
      codes: s2Codes,
      dbRows: rows2,
      all409: s2All409,
      allLockedCode: s2AllLocked,
    };
    if (!(s2All409 && s2AllLocked && rows2 === 0)) results.pass = false;

    console.log("=== 007 并发一致性验证结果 ===");
    console.log(JSON.stringify(results, null, 2));
    console.log(results.pass ? "RESULT: PASS" : "RESULT: FAIL");
    process.exitCode = results.pass ? 0 : 1;
  } finally {
    proc.kill("SIGTERM");
    try {
      rmSync(dbPath, { force: true });
    } catch {}
  }
}

main().catch((e) => {
  console.error("SCRIPT ERROR:", e);
  process.exitCode = 1;
});

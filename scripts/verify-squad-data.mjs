// 013 数据验证：spawn 后端 → 断言 48 队 × 26 人、首发 11、红狼 11
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BACKEND_DIR = join(import.meta.dirname, "..", "backend");
const dbDir = mkdtempSync(join(tmpdir(), "013-verify-"));
const dbPath = join(dbDir, "test.sqlite");
const port = String(8000 + Math.floor(Math.random() * 999));
const baseUrl = `http://127.0.0.1:${port}`;

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failed++;
    console.error(`FAIL ${name}`);
  }
}

const server = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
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
server.stderr?.on("data", () => {});
try {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) break;
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  // 巴西（team 11）
  const brazil = (await (await fetch(`${baseUrl}/api/teams/11`)).json()).data;
  check("Brazil 26 players", brazil.players.length === 26);
  check(
    "Brazil 11 starters",
    brazil.players.filter((p) => p.isStarter).length === 11,
  );
  check(
    "Brazil starters first",
    brazil.players.slice(0, 11).every((p) => p.isStarter),
  );
  // 红狼（team 1）11 人全首发
  const wolf = (await (await fetch(`${baseUrl}/api/teams/1`)).json()).data;
  check("红狼 11 players", wolf.players.length === 11);
  check(
    "红狼 all starters",
    wolf.players.every((p) => p.isStarter),
  );
  // 阿根廷（team 6）
  const arg = (await (await fetch(`${baseUrl}/api/teams/6`)).json()).data;
  check("Argentina 26 players", arg.players.length === 26);
  // 全量统计（48 世界杯队）
  let total = 0,
    starters = 0,
    okTeams = 0;
  for (let id = 5; id <= 52; id++) {
    const t = (await (await fetch(`${baseUrl}/api/teams/${id}`)).json()).data;
    total += t.players.length;
    starters += t.players.filter((p) => p.isStarter).length;
    if (
      t.players.length === 26 &&
      t.players.filter((p) => p.isStarter).length === 11
    )
      okTeams++;
  }
  check("48 teams x 26 = 1248 players", total === 1248);
  check("48 x 11 = 528 starters", starters === 528);
  check("all 48 teams valid", okTeams === 48);
  // players 端点
  const pl = (await (await fetch(`${baseUrl}/api/players?teamId=11`)).json())
    .data;
  check(
    "players endpoint has isStarter",
    pl.length === 26 && typeof pl[0].isStarter === "boolean",
  );
} finally {
  server.kill("SIGTERM");
  try {
    rmSync(dbDir, { recursive: true, force: true });
  } catch {}
}
console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

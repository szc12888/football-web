// 014 数据验证：spawn 后端 → 断言 72 场小组赛全部 22 行首发、
// 11 主 11 客、球员属对应队、无重复、位置排序正确
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BACKEND_DIR = join(import.meta.dirname, "..", "backend");
const dbDir = mkdtempSync(join(tmpdir(), "014-verify-"));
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

  // 揭幕战墨西哥 vs 南非（match 11）字段/排序抽查
  const first = (await (await fetch(`${baseUrl}/api/matches/11/lineup`)).json())
    .data;
  check("match 11 has 22 starters", first.starters.length === 22);
  check("match 11 first is GK", first.starters[0].position === "GK");
  check(
    "match 11 includes Raúl Rangel",
    first.starters.some((p) => p.name === "Raúl Rangel"),
  );
  check(
    "match 11 includes Ronwen Williams",
    first.starters.some((p) => p.name === "Ronwen Williams"),
  );

  // 全量 72 场
  let okMatches = 0;
  let totalRows = 0;
  for (let id = 11; id <= 82; id++) {
    const match = (await (await fetch(`${baseUrl}/api/matches/${id}`)).json())
      .data;
    const lineup = (
      await (await fetch(`${baseUrl}/api/matches/${id}/lineup`)).json()
    ).data;
    const starters = lineup.starters;
    totalRows += starters.length;
    const homeCount = starters.filter(
      (p) => p.teamId === match.homeTeamId,
    ).length;
    const awayCount = starters.filter(
      (p) => p.teamId === match.awayTeamId,
    ).length;
    const allBelong = starters.every(
      (p) => p.teamId === match.homeTeamId || p.teamId === match.awayTeamId,
    );
    const noDup = new Set(starters.map((p) => p.id)).size === starters.length;
    const orderOk = starters.every((p, i) => {
      const rank = { GK: 0, DF: 1, MF: 2, FW: 3 };
      return i === 0 || rank[p.position] >= rank[starters[i - 1].position];
    });
    if (
      starters.length === 22 &&
      homeCount === 11 &&
      awayCount === 11 &&
      allBelong &&
      noDup &&
      orderOk
    )
      okMatches++;
  }
  check("all 72 group matches have 22 starters", okMatches === 72);
  check("total lineup rows = 72 x 22 = 1584", totalRows === 1584);

  // 淘汰赛无 seed → 空数组
  const ko = (await (await fetch(`${baseUrl}/api/matches/83/lineup`)).json())
    .data;
  check("knockout match 83 has empty lineup", ko.starters.length === 0);
} finally {
  server.kill("SIGTERM");
  try {
    rmSync(dbDir, { recursive: true, force: true });
  } catch {}
}
console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

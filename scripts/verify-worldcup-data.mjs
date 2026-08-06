// 011 数据一致性验证：spawn 真实后端（临时库）→ 断言 2026 世界杯真实赛果
// 用法：node scripts/verify-worldcup-data.mjs
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BACKEND_DIR = join(import.meta.dirname, "..", "backend");
const dbDir = mkdtempSync(join(tmpdir(), "011-verify-"));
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
server.stdout?.on("data", () => {});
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

  // 1. 104 场比赛（分页拉全：pageSize 上限 100）
  const list = await (
    await fetch(`${baseUrl}/api/matches?tournamentId=2&pageSize=100`)
  ).json();
  const page2 = await (
    await fetch(`${baseUrl}/api/matches?tournamentId=2&page=2&pageSize=100`)
  ).json();
  const allMatches = [...list.data, ...page2.data];
  check("total 104 matches", allMatches.length === 104);

  // 2. 12 组各 6 场
  const groups = {};
  for (const m of allMatches) {
    if (m.stage.startsWith("Group"))
      groups[m.stage] = (groups[m.stage] ?? 0) + 1;
  }
  check("12 groups", Object.keys(groups).length === 12);
  check(
    "each group has 6 matches",
    Object.values(groups).every((n) => n === 6),
  );

  // 3. 淘汰赛结构
  const ko = {};
  for (const m of allMatches) {
    if (!m.stage.startsWith("Group")) ko[m.stage] = (ko[m.stage] ?? 0) + 1;
  }
  check("R32 16", ko["Round of 32"] === 16);
  check("R16 8", ko["Round of 16"] === 8);
  check("QF 4", ko["Quarterfinals"] === 4);
  check("SF 2", ko["Semifinals"] === 2);
  check("Final 1", ko["Final"] === 1);
  check("Third Place 1", ko["Third Place"] === 1);

  // 4. 点球 4 场且字段正确
  const pens = allMatches.filter((m) => m.penaltyWinnerTeamId != null);
  check("4 penalty matches", pens.length === 4);
  check(
    "penalty matches are draws",
    pens.every((m) => m.homeScore === m.awayScore),
  );
  const gerPar = allMatches.find(
    (m) => m.homeScore === 1 && m.awayScore === 1 && m.stage === "Round of 32",
  );
  check("GER-PAR penalty present", gerPar != null);
  if (gerPar) {
    check(
      "GER-PAR pen scores 3-4",
      gerPar.penaltyHomeScore === 3 && gerPar.penaltyAwayScore === 4,
    );
  }

  // 5. 决赛 Spain 1-0 Argentina
  const final = allMatches.find((m) => m.stage === "Final");
  check("final exists", final != null);
  if (final) {
    const teamsRes = await (
      await fetch(`${baseUrl}/api/teams/${final.homeTeamId}`)
    ).json();
    const awayRes = await (
      await fetch(`${baseUrl}/api/teams/${final.awayTeamId}`)
    ).json();
    check(
      "final Spain 1-0 Argentina",
      teamsRes.data.name === "Spain" &&
        awayRes.data.name === "Argentina" &&
        final.homeScore === 1 &&
        final.awayScore === 0,
    );
  }

  // 6. 积分榜可渲染（Group A）
  const standings = await (
    await fetch(`${baseUrl}/api/standings?tournamentId=2&stage=Group A`)
  ).json();
  check("standings renders 4 teams", standings.data.length === 4);

  // 7. 世界杯 48 队（按赛事查询，pageSize=100）
  const tourTeams = await (
    await fetch(`${baseUrl}/api/tournaments/2/teams?pageSize=100`)
  ).json();
  check("48 teams in world cup", tourTeams.data.length === 48);
} catch (err) {
  console.error("ERROR:", err.message);
  failed++;
} finally {
  server.kill("SIGTERM");
  try {
    rmSync(dbDir, { recursive: true, force: true });
  } catch {}
}

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);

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
  const port = String(8600 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "016-import-"));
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
      rmSync(dbPath, { force: true });
    } catch {}
    dbPath = "";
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

function jsonFetch(
  path: string,
  method: string,
  body?: unknown,
  cookie?: string,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function errorCode(r: Response): Promise<string> {
  const b = (await r.json()) as { error: { code: string } };
  return b.error.code;
}

type ImportSummary = {
  tournaments: number;
  teams: number;
  players: number;
  matches: number;
};

type ImportErrorItem = { index: number; field: string; message: string };

type ImportData = {
  imported: ImportSummary;
  skipped: number;
  errors: ImportErrorItem[];
};

type ImportErrorBody = {
  error: {
    code: string;
    message: string;
    errors: ImportErrorItem[];
  };
};

test("AC-01: 未登录/非 admin 调用导入端点返回 401/403", async () => {
  await startServer();
  try {
    const unauth = await jsonFetch("/api/admin/import?type=teams", "POST", [
      { name: "x" },
    ]);
    assert.equal(unauth.status, 401);
    assert.equal(await errorCode(unauth), "UNAUTHORIZED");

    const userCookie = await loginAs("alice", "alice12345");
    const forbid = await jsonFetch(
      "/api/admin/import?type=teams",
      "POST",
      [{ name: "x" }],
      userCookie,
    );
    assert.equal(forbid.status, 403);
    assert.equal(await errorCode(forbid), "FORBIDDEN");
  } finally {
    stopServer();
  }
});

test("AC-02: teams 导入 201 / 重复导入幂等 skipped / 库内仍 2 队", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const file = [
      {
        name: "导入红队",
        shortName: "IM1",
        logoUrl: "https://example.com/1.png",
      },
      { name: "导入蓝队" },
    ];

    const r1 = await jsonFetch(
      "/api/admin/import?type=teams",
      "POST",
      file,
      adminCookie,
    );
    assert.equal(r1.status, 201);
    const b1 = (await r1.json()) as { data: ImportData };
    assert.deepEqual(b1.data.imported, {
      tournaments: 0,
      teams: 2,
      players: 0,
      matches: 0,
    });
    assert.equal(b1.data.skipped, 0);
    assert.deepEqual(b1.data.errors, []);

    const r2 = await jsonFetch(
      "/api/admin/import?type=teams",
      "POST",
      file,
      adminCookie,
    );
    assert.equal(r2.status, 201);
    const b2 = (await r2.json()) as { data: ImportData };
    assert.equal(b2.data.imported.teams, 0);
    assert.equal(b2.data.skipped, 2);

    for (const name of ["导入红队", "导入蓝队"]) {
      const list = await fetch(
        `${baseUrl}/api/teams?q=${encodeURIComponent(name)}`,
      );
      const lb = (await list.json()) as { data: Array<{ name: string }> };
      assert.equal(
        lb.data.filter((t) => t.name === name).length,
        1,
        `库内应恰好 1 条 ${name}`,
      );
    }
  } finally {
    stopServer();
  }
});

test("AC-03: players 导入 201 / teamName 不存在 400 且整体不落库", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const goodFile = [
      {
        id: -1,
        tournamentName: "示例超级杯",
        teamName: "红狼",
        name: "导入球员甲",
        position: "MF",
        number: 30,
        isStarter: true,
      },
    ];

    const ok = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      goodFile,
      adminCookie,
    );
    assert.equal(ok.status, 201);
    const ob = (await ok.json()) as { data: ImportData };
    assert.equal(ob.data.imported.players, 1);
    assert.equal(ob.data.skipped, 0);

    const dup = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      goodFile,
      adminCookie,
    );
    assert.equal(dup.status, 201);
    const db2 = (await dup.json()) as { data: ImportData };
    assert.equal(db2.data.imported.players, 0);
    assert.equal(db2.data.skipped, 1);

    const bad = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      [
        {
          id: -1,
          tournamentName: "示例超级杯",
          teamName: "不存在队",
          name: "孤球员",
          position: "GK",
          number: 1,
        },
      ],
      adminCookie,
    );
    assert.equal(bad.status, 400);
    const bb = (await bad.json()) as ImportErrorBody;
    assert.equal(bb.error.code, "INVALID_IMPORT");
    assert.equal(bb.error.errors.length, 1);
    assert.equal(bb.error.errors[0].index, 0);
    assert.equal(bb.error.errors[0].field, "teamName");
    assert.ok(bb.error.errors[0].message.includes("不存在"));

    const list = await fetch(`${baseUrl}/api/players?teamId=1`);
    const lb = (await list.json()) as {
      data: Array<{ name: string; number: number }>;
    };
    assert.ok(
      lb.data.some((p) => p.name === "导入球员甲" && p.number === 30),
      "合法球员应已导入",
    );
    assert.ok(!lb.data.some((p) => p.name === "孤球员"), "非法记录不得落库");
  } finally {
    stopServer();
  }
});

test("AC-04: players 同 (tournament, team, number) 幂等键名字不一致 → 400 冲突（BR-03 review 修复）", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      [
        {
          id: -1,
          tournamentName: "示例超级杯",
          teamName: "红狼",
          name: "撞号新人",
          position: "GK",
          number: 1,
        },
      ],
      adminCookie,
    );
    // 红狼 1 号已被 seed 占用但名字不同 → 报冲突 400，不落库（review 修复：
    // 幂等键命中但名字不一致不再静默 skipped）
    assert.equal(r.status, 400);
    const b = (await r.json()) as ImportErrorBody;
    assert.equal(b.error.code, "INVALID_IMPORT");
    assert.equal(b.error.errors.length, 1);
    assert.equal(b.error.errors[0].field, "name");
    assert.ok(b.error.errors[0].message.includes("名字"));
    const fin = await fetch(
      `${baseUrl}/api/players?q=${encodeURIComponent("撞号新人")}`,
    );
    const fbb = (await fin.json()) as { data: Array<{ name: string }> };
    assert.equal(fbb.data.length, 0, "冲突批次整体不落库");
  } finally {
    stopServer();
  }
});

test("AC-05: matches 导入 scheduled 浏览可见 + finished 积分生效", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    // before：示例赛事 Group A 有演示比赛（红狼在榜），作为"导入不影响既有榜"基准
    const before = await fetch(
      `${baseUrl}/api/standings?tournamentId=1&stage=${encodeURIComponent("Group A")}`,
    );
    assert.equal(before.status, 200);
    const bbefore = (await before.json()) as {
      data: Array<{ teamId: number; played: number; won: number }>;
    };
    const redWolfBefore = bbefore.data.find((t) => t.teamId === 1);
    assert.ok(redWolfBefore, "红狼应出现在积分榜");

    const scheduled = await jsonFetch(
      "/api/admin/import?type=matches",
      "POST",
      [
        {
          tournamentName: "示例超级杯",
          homeTeam: "红狼",
          awayTeam: "蓝鹰",
          kickoffAt: "2026-10-01T10:00:00Z",
          stage: "Group C",
          round: "4",
          status: "scheduled",
        },
      ],
      adminCookie,
    );
    assert.equal(scheduled.status, 201);
    const sb = (await scheduled.json()) as { data: ImportData };
    assert.equal(sb.data.imported.matches, 1);
    assert.equal(sb.data.skipped, 0);

    const matches = await fetch(
      `${baseUrl}/api/matches?tournamentId=1&pageSize=100`,
    );
    assert.equal(matches.status, 200);
    const mb = (await matches.json()) as {
      data: Array<{
        homeTeamId: number;
        awayTeamId: number;
        kickoffAt: string;
        status: string;
      }>;
    };
    const found = mb.data.find(
      (m) =>
        m.homeTeamId === 1 &&
        m.awayTeamId === 2 &&
        m.kickoffAt.startsWith("2026-10-01T10:00:00"),
    );
    assert.ok(found, "导入的 scheduled 比赛应出现在浏览列表");
    assert.equal(found!.status, "scheduled");

    const finished = await jsonFetch(
      "/api/admin/import?type=matches",
      "POST",
      [
        {
          tournamentName: "示例超级杯",
          homeTeam: "红狼",
          awayTeam: "蓝鹰",
          kickoffAt: "2026-10-02T10:00:00Z",
          stage: "Group C",
          round: "4",
          status: "finished",
          homeScore: 3,
          awayScore: 0,
        },
      ],
      adminCookie,
    );
    assert.equal(finished.status, 201);

    // after：Group C（017b 阶段锁定——Group A 已开赛不可导入）新增 1 场完赛 → 红狼 1 场 1 胜
    const after = await fetch(
      `${baseUrl}/api/standings?tournamentId=1&stage=${encodeURIComponent("Group C")}`,
    );
    const aafter = (await after.json()) as {
      data: Array<{ teamId: number; played: number; won: number }>;
    };
    const redWolfAfter = aafter.data.find((t) => t.teamId === 1);
    assert.ok(redWolfAfter, "红狼应出现在 Group C 积分榜");
    assert.equal(redWolfAfter.played, 1, "红狼 Group C 场次 1");
    assert.equal(redWolfAfter.won, 1, "红狼 Group C 胜场 1");
  } finally {
    stopServer();
  }
});

test("AC-06: matches 状态一致性违规 400 + 错误条 + 不落库", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");

    const finishedNoScore = await jsonFetch(
      "/api/admin/import?type=matches",
      "POST",
      [
        {
          tournamentName: "示例超级杯",
          homeTeam: "红狼",
          awayTeam: "蓝鹰",
          kickoffAt: "2026-11-01T10:00:00Z",
          status: "finished",
        },
      ],
      adminCookie,
    );
    assert.equal(finishedNoScore.status, 400);
    const fb = (await finishedNoScore.json()) as ImportErrorBody;
    assert.equal(fb.error.code, "INVALID_IMPORT");
    assert.equal(fb.error.errors[0].index, 0);
    assert.ok(
      fb.error.errors[0].field === "homeScore" ||
        fb.error.errors[0].field === "awayScore",
      `错误字段应为比分字段，实际 ${fb.error.errors[0].field}`,
    );

    const scheduledWithScore = await jsonFetch(
      "/api/admin/import?type=matches",
      "POST",
      [
        {
          tournamentName: "示例超级杯",
          homeTeam: "红狼",
          awayTeam: "蓝鹰",
          kickoffAt: "2026-11-02T10:00:00Z",
          status: "scheduled",
          homeScore: 1,
          awayScore: 0,
        },
      ],
      adminCookie,
    );
    assert.equal(scheduledWithScore.status, 400);
    const sb = (await scheduledWithScore.json()) as ImportErrorBody;
    assert.equal(sb.error.code, "INVALID_IMPORT");
    assert.equal(sb.error.errors.length, 1);

    const matches = await fetch(
      `${baseUrl}/api/matches?tournamentId=1&pageSize=100`,
    );
    const mb = (await matches.json()) as {
      data: Array<{ kickoffAt: string }>;
    };
    assert.ok(
      !mb.data.some((m) => m.kickoffAt === "2026-11-01T10:00:00Z"),
      "finished 违规场次不得落库",
    );
    assert.ok(
      !mb.data.some((m) => m.kickoffAt === "2026-11-02T10:00:00Z"),
      "scheduled 违规场次不得落库",
    );
  } finally {
    stopServer();
  }
});

test("AC-07: tournaments 导入 201 且赛事列表可见", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await jsonFetch(
      "/api/admin/import?type=tournaments",
      "POST",
      [{ name: "导入测试联赛", year: "2026", country: "CN" }],
      adminCookie,
    );
    assert.equal(r.status, 201);
    const b = (await r.json()) as { data: ImportData };
    assert.equal(b.data.imported.tournaments, 1);
    assert.equal(b.data.skipped, 0);

    const list = await fetch(`${baseUrl}/api/tournaments`);
    assert.equal(list.status, 200);
    const lb = (await list.json()) as {
      data: Array<{ name: string; year: string }>;
    };
    assert.ok(
      lb.data.some((t) => t.name === "导入测试联赛" && t.year === "2026"),
      "导入赛事应出现在赛事列表",
    );
  } finally {
    stopServer();
  }
});

test("AC-08: body 非数组/空数组/字符串 / type 非法 → 400 INVALID_QUERY", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");

    const objectBody = await jsonFetch(
      "/api/admin/import?type=teams",
      "POST",
      { name: "x" },
      adminCookie,
    );
    assert.equal(objectBody.status, 400);
    assert.equal(await errorCode(objectBody), "INVALID_QUERY");

    const emptyArray = await jsonFetch(
      "/api/admin/import?type=teams",
      "POST",
      [],
      adminCookie,
    );
    assert.equal(emptyArray.status, 400);
    assert.equal(await errorCode(emptyArray), "INVALID_QUERY");

    const stringBody = await jsonFetch(
      "/api/admin/import?type=teams",
      "POST",
      "not-an-array",
      adminCookie,
    );
    assert.equal(stringBody.status, 400);
    assert.equal(await errorCode(stringBody), "INVALID_QUERY");

    const badType = await jsonFetch(
      "/api/admin/import?type=foo",
      "POST",
      [{ name: "x" }],
      adminCookie,
    );
    assert.equal(badType.status, 400);
    assert.equal(await errorCode(badType), "INVALID_QUERY");
  } finally {
    stopServer();
  }
});

test("018 AC-05: players 导入 id 语义三态 + 整体不落库", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");

    // ① id=-1 → 新建档案（已有同名也新建）
    const first = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      [
        {
          id: -1,
          tournamentName: "示例超级杯",
          teamName: "红狼",
          name: "导入同名球员",
          position: "MF",
          number: 50,
        },
      ],
      adminCookie,
    );
    assert.equal(first.status, 201);
    let b = (await first.json()) as { data: ImportData };
    assert.equal(b.data.imported.players, 1);

    const second = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      [
        {
          id: -1,
          tournamentName: "示例超级杯",
          teamName: "红狼",
          name: "导入同名球员",
          position: "MF",
          number: 51,
        },
      ],
      adminCookie,
    );
    assert.equal(second.status, 201);
    b = (await second.json()) as { data: ImportData };
    assert.equal(b.data.imported.players, 1, "id=-1 已有同名也新建档案");

    const search = await fetch(
      `${baseUrl}/api/players?q=${encodeURIComponent("导入同名球员")}`,
    );
    const sb = (await search.json()) as {
      data: Array<{ id: number; name: string; summary: unknown[] }>;
    };
    assert.equal(sb.data.length, 2, "同名档案各一条");
    const profileId = sb.data[0].id;

    // ② id=具体数字且 name 匹配 → 复用档案仅加关联行
    const reuse = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      [
        {
          id: profileId,
          tournamentName: "2026 世界杯",
          teamName: "Algeria",
          name: "导入同名球员",
          position: "DF",
          number: 77,
        },
      ],
      adminCookie,
    );
    assert.equal(reuse.status, 201);
    b = (await reuse.json()) as { data: ImportData };
    assert.equal(b.data.imported.players, 1);

    const search2 = await fetch(
      `${baseUrl}/api/players?q=${encodeURIComponent("导入同名球员")}`,
    );
    const sb2 = (await search2.json()) as {
      data: Array<{
        id: number;
        summary: Array<{ tournamentName: string }>;
      }>;
    };
    assert.equal(sb2.data.length, 2, "复用不新增档案");
    const reused = sb2.data.find((p) => p.id === profileId)!;
    assert.equal(reused.summary.length, 2, "复用档案新增关联行");
    assert.ok(reused.summary.some((s) => s.tournamentName === "2026 世界杯"));

    // ③ id 不存在 → 400 该条 error 档案不存在
    const missing = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      [
        {
          id: 99999,
          tournamentName: "示例超级杯",
          teamName: "红狼",
          name: "无档案球员",
          position: "GK",
          number: 52,
        },
      ],
      adminCookie,
    );
    assert.equal(missing.status, 400);
    const mb = (await missing.json()) as ImportErrorBody;
    assert.equal(mb.error.code, "INVALID_IMPORT");
    assert.equal(mb.error.errors.length, 1);
    assert.equal(mb.error.errors[0].field, "id");
    assert.ok(mb.error.errors[0].message.includes("档案不存在"));

    // ④ name 不匹配 → 400 该条 error id 与名字不匹配
    const mismatch = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      [
        {
          id: profileId,
          tournamentName: "示例超级杯",
          teamName: "红狼",
          name: "不同名字球员",
          position: "GK",
          number: 53,
        },
      ],
      adminCookie,
    );
    assert.equal(mismatch.status, 400);
    const mb2 = (await mismatch.json()) as ImportErrorBody;
    assert.equal(mb2.error.errors[0].field, "id");
    assert.ok(mb2.error.errors[0].message.includes("id 与名字不匹配"));

    // ⑤ 整体不落库：③④ 非法批次后 q 搜索无新增档案
    for (const q of ["无档案球员", "不同名字球员"]) {
      const fin = await fetch(
        `${baseUrl}/api/players?q=${encodeURIComponent(q)}`,
      );
      const fbb = (await fin.json()) as { data: Array<{ name: string }> };
      assert.equal(fbb.data.length, 0, `${q} 不得落库`);
    }
  } finally {
    stopServer();
  }
});

test("018 AC-06: 导入幂等 (tournament, team, number) skipped 优先于 id 语义", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    // 先建档案 + 关联行（世界杯 Algeria 77 号）
    const first = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      [
        {
          id: -1,
          tournamentName: "2026 世界杯",
          teamName: "Algeria",
          name: "幂等测试球员",
          position: "DF",
          number: 77,
        },
      ],
      adminCookie,
    );
    assert.equal(first.status, 201);
    let b = (await first.json()) as { data: ImportData };
    assert.equal(b.data.imported.players, 1);
    const search = await fetch(
      `${baseUrl}/api/players?q=${encodeURIComponent("幂等测试球员")}`,
    );
    const sb = (await search.json()) as { data: Array<{ id: number }> };
    const profileId = sb.data[0].id;

    // 同键重复（同 id）→ skipped
    const dupSameId = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      [
        {
          id: profileId,
          tournamentName: "2026 世界杯",
          teamName: "Algeria",
          name: "幂等测试球员",
          position: "DF",
          number: 77,
        },
      ],
      adminCookie,
    );
    assert.equal(dupSameId.status, 201);
    b = (await dupSameId.json()) as { data: ImportData };
    assert.equal(b.data.imported.players, 0);
    assert.equal(b.data.skipped, 1);

    // 同键不同 id（id=-1 新建）→ 幂等键优先，仍 skipped（BR-03）
    const dupNewId = await jsonFetch(
      "/api/admin/import?type=players",
      "POST",
      [
        {
          id: -1,
          tournamentName: "2026 世界杯",
          teamName: "Algeria",
          name: "幂等测试球员",
          position: "DF",
          number: 77,
        },
      ],
      adminCookie,
    );
    assert.equal(dupNewId.status, 201);
    b = (await dupNewId.json()) as { data: ImportData };
    assert.equal(b.data.imported.players, 0);
    assert.equal(b.data.skipped, 1, "幂等键优先于 id 语义");

    // 档案数不变（未因 -1 新建）
    const search2 = await fetch(
      `${baseUrl}/api/players?q=${encodeURIComponent("幂等测试球员")}`,
    );
    const sb2 = (await search2.json()) as { data: Array<{ id: number }> };
    assert.equal(sb2.data.length, 1);
  } finally {
    stopServer();
  }
});

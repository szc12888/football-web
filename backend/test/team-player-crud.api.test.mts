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
  const port = String(8500 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "015-crud-"));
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

test("AC-01: 未登录/非 admin 调用 CRUD 端点返回 401/403", async () => {
  await startServer();
  try {
    const unauthCreate = await jsonFetch("/api/admin/teams", "POST", {
      name: "x",
    });
    assert.equal(unauthCreate.status, 401);
    assert.equal(await errorCode(unauthCreate), "UNAUTHORIZED");

    const unauthDelete = await jsonFetch("/api/admin/players/1", "DELETE");
    assert.equal(unauthDelete.status, 401);

    const userCookie = await loginAs("alice", "alice12345");
    const forbidTeam = await jsonFetch(
      "/api/admin/teams",
      "POST",
      { name: "x" },
      userCookie,
    );
    assert.equal(forbidTeam.status, 403);
    assert.equal(await errorCode(forbidTeam), "FORBIDDEN");

    const forbidPlayer = await jsonFetch(
      "/api/admin/players",
      "POST",
      { tournamentId: 1, teamId: 1, name: "x", position: "GK", number: 99 },
      userCookie,
    );
    assert.equal(forbidPlayer.status, 403);

    const forbidDelete = await jsonFetch(
      "/api/admin/teams/1",
      "DELETE",
      undefined,
      userCookie,
    );
    assert.equal(forbidDelete.status, 403);
  } finally {
    stopServer();
  }
});

test("AC-02: admin 创建球队 201 且公开列表可见", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await jsonFetch(
      "/api/admin/teams",
      "POST",
      {
        name: "测试新军",
        shortName: "TST",
        logoUrl: "https://example.com/l.png",
      },
      adminCookie,
    );
    assert.equal(r.status, 201);
    const b = (await r.json()) as {
      data: {
        id: number;
        name: string;
        shortName: string;
        logoUrl: string | null;
      };
    };
    assert.ok(b.data.id > 0);
    assert.equal(b.data.name, "测试新军");
    assert.equal(b.data.shortName, "TST");
    assert.equal(b.data.logoUrl, "https://example.com/l.png");

    const list = await fetch(
      `${baseUrl}/api/teams?q=${encodeURIComponent("测试新军")}`,
    );
    assert.equal(list.status, 200);
    const lb = (await list.json()) as {
      data: Array<{ id: number; name: string }>;
    };
    assert.ok(lb.data.some((t) => t.id === b.data.id && t.name === "测试新军"));
  } finally {
    stopServer();
  }
});

test("AC-03: 重复队名创建 409 / PATCH 改名撞名 409", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const first = await jsonFetch(
      "/api/admin/teams",
      "POST",
      { name: "撞名测试队" },
      adminCookie,
    );
    assert.equal(first.status, 201);

    const dup = await jsonFetch(
      "/api/admin/teams",
      "POST",
      { name: "撞名测试队" },
      adminCookie,
    );
    assert.equal(dup.status, 409);
    assert.equal(await errorCode(dup), "TEAM_NAME_TAKEN");

    const second = await jsonFetch(
      "/api/admin/teams",
      "POST",
      { name: "撞名测试二队" },
      adminCookie,
    );
    assert.equal(second.status, 201);
    const sb = (await second.json()) as { data: { id: number } };
    const rename = await jsonFetch(
      `/api/admin/teams/${sb.data.id}`,
      "PATCH",
      { name: "撞名测试队" },
      adminCookie,
    );
    assert.equal(rename.status, 409);
    assert.equal(await errorCode(rename), "TEAM_NAME_TAKEN");
  } finally {
    stopServer();
  }
});

test("AC-04: PATCH 更新球队且公开端点反映", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const created = await jsonFetch(
      "/api/admin/teams",
      "POST",
      { name: "改名测试队" },
      adminCookie,
    );
    assert.equal(created.status, 201);
    const cb = (await created.json()) as { data: { id: number } };

    const r = await jsonFetch(
      `/api/admin/teams/${cb.data.id}`,
      "PATCH",
      { shortName: "REN" },
      adminCookie,
    );
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: { id: number; name: string; shortName: string };
    };
    assert.equal(b.data.id, cb.data.id);
    assert.equal(b.data.name, "改名测试队");
    assert.equal(b.data.shortName, "REN");

    const detail = await fetch(`${baseUrl}/api/teams/${cb.data.id}`);
    assert.equal(detail.status, 200);
    const db = (await detail.json()) as {
      data: { name: string; shortName: string };
    };
    assert.equal(db.data.name, "改名测试队");
    assert.equal(db.data.shortName, "REN");
  } finally {
    stopServer();
  }
});

test("AC-05: DELETE 未被引用球队 204 / 被引用球队 409", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const created = await jsonFetch(
      "/api/admin/teams",
      "POST",
      { name: "待删测试队" },
      adminCookie,
    );
    assert.equal(created.status, 201);
    const cb = (await created.json()) as { data: { id: number } };

    const del = await jsonFetch(
      `/api/admin/teams/${cb.data.id}`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(del.status, 204);

    const list = await fetch(
      `${baseUrl}/api/teams?q=${encodeURIComponent("待删测试队")}`,
    );
    const lb = (await list.json()) as { data: Array<{ id: number }> };
    assert.ok(!lb.data.some((t) => t.id === cb.data.id));

    const usedByMatch = await jsonFetch(
      "/api/admin/teams/1",
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(usedByMatch.status, 409);
    assert.equal(await errorCode(usedByMatch), "TEAM_IN_USE");

    const usedByTournament = await jsonFetch(
      "/api/admin/teams/5",
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(usedByTournament.status, 409);
    assert.equal(await errorCode(usedByTournament), "TEAM_IN_USE");
  } finally {
    stopServer();
  }
});

test("AC-06: 创建球员 201 / 列表可见 / 同 (赛事,队,号码) 冲突 409", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "测试球员甲",
        position: "MF",
        number: 30,
        isStarter: true,
      },
      adminCookie,
    );
    assert.equal(r.status, 201);
    const b = (await r.json()) as {
      data: {
        id: number;
        tournamentId: number;
        teamId: number;
        name: string;
        position: string;
        number: number;
        isStarter: boolean;
      };
    };
    assert.ok(b.data.id > 0);
    assert.equal(b.data.tournamentId, 1);
    assert.equal(b.data.teamId, 1);
    assert.equal(b.data.name, "测试球员甲");
    assert.equal(b.data.position, "MF");
    assert.equal(b.data.number, 30);
    assert.equal(b.data.isStarter, true);

    const list = await fetch(`${baseUrl}/api/players?teamId=1`);
    assert.equal(list.status, 200);
    const lb = (await list.json()) as {
      data: Array<{
        playerId: number;
        tournamentId: number;
        tournamentName: string;
        teamId: number;
        teamName: string;
        name: string;
        number: number;
      }>;
    };
    assert.ok(
      lb.data.some(
        (p) =>
          p.playerId === b.data.id &&
          p.name === "测试球员甲" &&
          p.number === 30,
      ),
    );
    // 018：关联行视角含赛事名/队名（BR-07）
    assert.ok(
      lb.data.some(
        (p) =>
          p.playerId === b.data.id &&
          p.tournamentName === "示例超级杯" &&
          p.teamName === "红狼",
      ),
    );

    const dup = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "测试球员乙",
        position: "FW",
        number: 30,
      },
      adminCookie,
    );
    assert.equal(dup.status, 409);
    assert.equal(await errorCode(dup), "PLAYER_NUMBER_TAKEN");

    // 018：号码冲突按 (tournament, team, number)——跨赛事同号不冲突（AC-04）
    const cross = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 2,
        teamId: 5,
        name: "跨赛事同号球员",
        position: "FW",
        number: 99,
      },
      adminCookie,
    );
    assert.equal(cross.status, 201);
  } finally {
    stopServer();
  }
});

test("AC-07: PATCH 球员更新 / 换赛事或换队 400", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const created = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "更新测试球员",
        position: "DF",
        number: 31,
      },
      adminCookie,
    );
    assert.equal(created.status, 201);
    const cb = (await created.json()) as { data: { id: number } };

    const r = await jsonFetch(
      `/api/admin/players/${cb.data.id}`,
      "PATCH",
      { number: 32, position: "FW" },
      adminCookie,
    );
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: {
        id: number;
        name: string;
        summary: Array<{
          tournamentId: number;
          teamId: number;
          position: string;
          number: number;
        }>;
      };
    };
    assert.equal(b.data.id, cb.data.id);
    assert.equal(b.data.name, "更新测试球员");
    assert.equal(b.data.summary.length, 1);
    assert.equal(b.data.summary[0].position, "FW");
    assert.equal(b.data.summary[0].number, 32);
    assert.equal(b.data.summary[0].tournamentId, 1);
    assert.equal(b.data.summary[0].teamId, 1);

    const moveTeam = await jsonFetch(
      `/api/admin/players/${cb.data.id}`,
      "PATCH",
      { teamId: 2 },
      adminCookie,
    );
    assert.equal(moveTeam.status, 400);
    assert.equal(await errorCode(moveTeam), "INVALID_QUERY");

    // 018：PATCH 拒绝 tournamentId/teamId 变更（BR-04）
    const moveTournament = await jsonFetch(
      `/api/admin/players/${cb.data.id}`,
      "PATCH",
      { tournamentId: 2 },
      adminCookie,
    );
    assert.equal(moveTournament.status, 400);
    assert.equal(await errorCode(moveTournament), "INVALID_QUERY");

    const sameTeam = await jsonFetch(
      `/api/admin/players/${cb.data.id}`,
      "PATCH",
      { teamId: 1 },
      adminCookie,
    );
    assert.equal(sameTeam.status, 400, "018 简化决策：PATCH 带 teamId 即拒绝");
  } finally {
    stopServer();
  }
});

test("AC-08: DELETE 球员 未引用 204 / 被引用 409 / cascade=1 级联清除", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");

    const created = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "孤立测试球员",
        position: "GK",
        number: 33,
      },
      adminCookie,
    );
    assert.equal(created.status, 201);
    const cb = (await created.json()) as { data: { id: number } };
    // 018：创建即产生关联行 → 默认删除 409（无 cascade）；cascade=1 才 204
    const blockedIsolated = await jsonFetch(
      `/api/admin/players/${cb.data.id}`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(blockedIsolated.status, 409);
    assert.equal(await errorCode(blockedIsolated), "PLAYER_IN_USE");
    const del = await jsonFetch(
      `/api/admin/players/${cb.data.id}?cascade=1`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(del.status, 204);

    const lineup = await fetch(`${baseUrl}/api/matches/11/lineup`);
    assert.equal(lineup.status, 200);
    const lb = (await lineup.json()) as {
      data: { starters: Array<{ id: number }> };
    };
    assert.equal(lb.data.starters.length, 22);
    const starterId = lb.data.starters[0].id;
    assert.ok(starterId > 0);

    const blocked = await jsonFetch(
      `/api/admin/players/${starterId}`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(blocked.status, 409);
    const bb = (await blocked.json()) as {
      error: { code: string; message: string };
    };
    assert.equal(bb.error.code, "PLAYER_IN_USE");
    assert.ok(bb.error.message.includes("首发"));

    const cascaded = await jsonFetch(
      `/api/admin/players/${starterId}?cascade=1`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(cascaded.status, 204);

    const after = await fetch(`${baseUrl}/api/matches/11/lineup`);
    const ab = (await after.json()) as {
      data: { starters: Array<{ id: number }> };
    };
    assert.equal(ab.data.starters.length, 21);
    assert.ok(!ab.data.starters.some((p) => p.id === starterId));

    const gone = await jsonFetch(
      `/api/admin/players/${starterId}`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(gone.status, 404);
    assert.equal(await errorCode(gone), "PLAYER_NOT_FOUND");
  } finally {
    stopServer();
  }
});

test("AC-09: 字段校验 400", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");

    const badTeamNames = ["", "   ", "x".repeat(101)];
    for (const name of badTeamNames) {
      const r = await jsonFetch(
        "/api/admin/teams",
        "POST",
        { name },
        adminCookie,
      );
      assert.equal(r.status, 400, `team name ${JSON.stringify(name)} -> 400`);
      assert.equal(await errorCode(r), "INVALID_QUERY");
    }

    const badNumbers = [0, 100, 1.5, "5"];
    for (const number of badNumbers) {
      const r = await jsonFetch(
        "/api/admin/players",
        "POST",
        {
          tournamentId: 1,
          teamId: 1,
          name: "校验球员",
          position: "GK",
          number,
        },
        adminCookie,
      );
      assert.equal(r.status, 400, `number ${JSON.stringify(number)} -> 400`);
      assert.equal(await errorCode(r), "INVALID_QUERY");
    }

    const badPosition = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "校验球员",
        position: "XX",
        number: 34,
      },
      adminCookie,
    );
    assert.equal(badPosition.status, 400);
    assert.equal(await errorCode(badPosition), "INVALID_QUERY");

    const emptyPlayerName = await jsonFetch(
      "/api/admin/players",
      "POST",
      { tournamentId: 1, teamId: 1, name: "", position: "GK", number: 34 },
      adminCookie,
    );
    assert.equal(emptyPlayerName.status, 400);

    // 018：tournamentId 必填且必须为正整数
    const missingTournament = await jsonFetch(
      "/api/admin/players",
      "POST",
      { teamId: 1, name: "校验球员", position: "GK", number: 34 },
      adminCookie,
    );
    assert.equal(missingTournament.status, 400);
    const badTournament = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: "x",
        teamId: 1,
        name: "校验球员",
        position: "GK",
        number: 34,
      },
      adminCookie,
    );
    assert.equal(badTournament.status, 400);
    const badPlayerId = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        playerId: "x",
        name: "校验球员",
        position: "GK",
        number: 34,
      },
      adminCookie,
    );
    assert.equal(badPlayerId.status, 400);

    const emptyTeamPatch = await jsonFetch(
      "/api/admin/teams/1",
      "PATCH",
      {},
      adminCookie,
    );
    assert.equal(emptyTeamPatch.status, 400);

    const emptyPlayerPatch = await jsonFetch(
      "/api/admin/players/1",
      "PATCH",
      {},
      adminCookie,
    );
    assert.equal(emptyPlayerPatch.status, 400);
  } finally {
    stopServer();
  }
});

test("AC-10: 不存在的 id 返回 404", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");

    const teamPatch = await jsonFetch(
      "/api/admin/teams/99999",
      "PATCH",
      { name: "不存在" },
      adminCookie,
    );
    assert.equal(teamPatch.status, 404);
    assert.equal(await errorCode(teamPatch), "TEAM_NOT_FOUND");

    const teamDelete = await jsonFetch(
      "/api/admin/teams/99999",
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(teamDelete.status, 404);
    assert.equal(await errorCode(teamDelete), "TEAM_NOT_FOUND");

    const playerPatch = await jsonFetch(
      "/api/admin/players/99999",
      "PATCH",
      { name: "不存在" },
      adminCookie,
    );
    assert.equal(playerPatch.status, 404);
    assert.equal(await errorCode(playerPatch), "PLAYER_NOT_FOUND");

    const playerDelete = await jsonFetch(
      "/api/admin/players/99999",
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(playerDelete.status, 404);
    assert.equal(await errorCode(playerDelete), "PLAYER_NOT_FOUND");

    const playerForMissingTeam = await jsonFetch(
      "/api/admin/players",
      "POST",
      { tournamentId: 1, teamId: 99999, name: "x", position: "GK", number: 1 },
      adminCookie,
    );
    assert.equal(playerForMissingTeam.status, 404);
    assert.equal(await errorCode(playerForMissingTeam), "TEAM_NOT_FOUND");

    // 018：tournamentId 不存在 404 TOURNAMENT_NOT_FOUND
    const playerForMissingTournament = await jsonFetch(
      "/api/admin/players",
      "POST",
      { tournamentId: 99999, teamId: 1, name: "x", position: "GK", number: 1 },
      adminCookie,
    );
    assert.equal(playerForMissingTournament.status, 404);
    assert.equal(
      await errorCode(playerForMissingTournament),
      "TOURNAMENT_NOT_FOUND",
    );

    // 018：playerId 指向的档案不存在 404 PLAYER_NOT_FOUND
    const playerForMissingProfile = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        playerId: 99999,
        name: "x",
        position: "GK",
        number: 1,
      },
      adminCookie,
    );
    assert.equal(playerForMissingProfile.status, 404);
    assert.equal(await errorCode(playerForMissingProfile), "PLAYER_NOT_FOUND");
  } finally {
    stopServer();
  }
});

test("018 AC-03: 选已有档案只建关联行（档案数不变）/ 不传 playerId 新建档案 +1", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const first = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "复用档案球员",
        position: "MF",
        number: 40,
      },
      adminCookie,
    );
    assert.equal(first.status, 201);
    const fb = (await first.json()) as { data: { id: number } };
    const profileId = fb.data.id;

    // 复用档案：同档案加入世界杯 Algeria（tournament 2, team 5）
    const reuse = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 2,
        teamId: 5,
        playerId: profileId,
        name: "复用档案球员",
        position: "MF",
        number: 40,
      },
      adminCookie,
    );
    assert.equal(reuse.status, 201);
    const rb = (await reuse.json()) as {
      data: { id: number; tournamentId: number };
    };
    assert.equal(rb.data.id, profileId, "复用档案 id 不变");
    assert.equal(rb.data.tournamentId, 2);

    // 档案数不变：q 搜索仍 1 条档案，summary 变 2 条
    const search = await fetch(
      `${baseUrl}/api/players?q=${encodeURIComponent("复用档案球员")}`,
    );
    const sb = (await search.json()) as {
      data: Array<{ id: number; summary: unknown[] }>;
    };
    assert.equal(sb.data.length, 1, "复用不产生新档案");
    assert.equal(sb.data[0].id, profileId);
    assert.equal(sb.data[0].summary.length, 2);

    // 不传 playerId → 新建档案 +1 且关联行 +1
    const fresh = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "复用档案球员",
        position: "FW",
        number: 41,
      },
      adminCookie,
    );
    assert.equal(fresh.status, 201);
    const frb = (await fresh.json()) as { data: { id: number } };
    assert.notEqual(frb.data.id, profileId);
    const search2 = await fetch(
      `${baseUrl}/api/players?q=${encodeURIComponent("复用档案球员")}`,
    );
    const sb2 = (await search2.json()) as { data: Array<{ id: number }> };
    assert.equal(sb2.data.length, 2, "同名档案各建一条");
  } finally {
    stopServer();
  }
});

test("018 AC-08: 删除被赛事名单引用的档案默认 409 / cascade=1 级联清除", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const created = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "仅关联行球员",
        position: "GK",
        number: 42,
      },
      adminCookie,
    );
    assert.equal(created.status, 201);
    const cb = (await created.json()) as { data: { id: number } };

    // 无 match_lineups 引用、但有 tournament_players 关联行 → 默认 409
    const blocked = await jsonFetch(
      `/api/admin/players/${cb.data.id}`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(blocked.status, 409);
    const bb = (await blocked.json()) as {
      error: { code: string; message: string };
    };
    assert.equal(bb.error.code, "PLAYER_IN_USE");
    assert.ok(bb.error.message.includes("历史首发"), "message 应含级联警告");

    const cascaded = await jsonFetch(
      `/api/admin/players/${cb.data.id}?cascade=1`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(cascaded.status, 204);

    const gone = await jsonFetch(
      `/api/admin/players/${cb.data.id}`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(gone.status, 404);
    assert.equal(await errorCode(gone), "PLAYER_NOT_FOUND");

    // 关联行同步清除
    const list = await fetch(`${baseUrl}/api/players?teamId=1&tournamentId=1`);
    const lb = (await list.json()) as { data: Array<{ playerId: number }> };
    assert.ok(!lb.data.some((p) => p.playerId === cb.data.id));
  } finally {
    stopServer();
  }
});

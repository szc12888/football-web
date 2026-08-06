// 017b 契约测试：阶段锁定 + stage 枚举 + 晋级过滤 + 管理球队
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
  const port = String(7900 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "017b-"));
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
  const deadline = Date.now() + 20000;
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

async function loginAs(username: string, password: string): Promise<string> {
  const r = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(r.status, 200);
  return r.headers.get("set-cookie") ?? "";
}

async function jsonFetch(
  path: string,
  method: string,
  body: unknown,
  cookie?: string,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

type Team = { id: number; name: string };

test("017b: AC-01 admin tournament teams management", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    // 401 / 403
    assert.equal(
      (await jsonFetch("/api/admin/tournaments/2/teams", "GET", undefined))
        .status,
      401,
    );
    const userCookie = await loginAs("alice", "alice12345");
    assert.equal(
      (
        await jsonFetch(
          "/api/admin/tournaments/2/teams",
          "GET",
          undefined,
          userCookie,
        )
      ).status,
      403,
    );
    // GET 世界杯已选 48 队
    const list = await jsonFetch(
      "/api/admin/tournaments/2/teams",
      "GET",
      undefined,
      adminCookie,
    );
    assert.equal(list.status, 200);
    const lb = (await list.json()) as { data: Team[] };
    assert.equal(lb.data.length, 48);
    // 新建赛事（无比赛）→ 全量替换 [5, 6] → 200 且 2 队
    const created = await jsonFetch(
      "/api/admin/tournaments",
      "POST",
      { name: "017b 测试赛事" },
      adminCookie,
    );
    const cb = (await created.json()) as { data: { id: number } };
    const tid = cb.data.id;
    const put = await jsonFetch(
      `/api/admin/tournaments/${tid}/teams`,
      "PUT",
      { teamIds: [5, 6] },
      adminCookie,
    );
    assert.equal(put.status, 200);
    const pb = (await put.json()) as { data: Team[] };
    assert.equal(pb.data.length, 2);
    // 移除未被引用的队（6 不在该新赛事比赛中）→ 200 剩 1 队
    const shrink = await jsonFetch(
      `/api/admin/tournaments/${tid}/teams`,
      "PUT",
      { teamIds: [5] },
      adminCookie,
    );
    assert.equal(shrink.status, 200);
    // 球队不存在 404
    const bad = await jsonFetch(
      `/api/admin/tournaments/${tid}/teams`,
      "PUT",
      { teamIds: [99999] },
      adminCookie,
    );
    assert.equal(bad.status, 404);
    // 世界杯移除被比赛引用的球队（6 在世界杯比赛里）→ 409 TEAM_IN_USE
    const removed = await jsonFetch(
      "/api/admin/tournaments/2/teams",
      "PUT",
      { teamIds: [5] },
      adminCookie,
    );
    assert.equal(removed.status, 409);
  } finally {
    stopServer();
  }
});

test("017b: AC-02/03/04 qualified-teams candidates", async () => {
  await startServer();
  try {
    // 世界杯（tournament 2）全部 finished：Round of 32 = 48 队（赛事球队）
    const r32 = (
      await (
        await fetch(
          `${baseUrl}/api/tournaments/2/qualified-teams?stage=${encodeURIComponent("Round of 32")}`,
        )
      ).json()
    ).data;
    assert.equal(r32.teams.length, 48);
    assert.equal(r32.pendingCount, 0);
    // Round of 16 候选 = 32 强胜者 16 队
    const r16 = (
      await (
        await fetch(
          `${baseUrl}/api/tournaments/2/qualified-teams?stage=${encodeURIComponent("Round of 16")}`,
        )
      ).json()
    ).data;
    assert.equal(r16.teams.length, 16);
    // 点球胜者判定：Paraguay 点球胜 Germany → 在 16 强候选里
    const names = r16.teams.map((t: Team) => t.name);
    assert.ok(names.includes("Paraguay") && !names.includes("Germany"));
    // Quarterfinals = 8 队
    const qf = (
      await (
        await fetch(
          `${baseUrl}/api/tournaments/2/qualified-teams?stage=${encodeURIComponent("Quarterfinals")}`,
        )
      ).json()
    ).data;
    assert.equal(qf.teams.length, 8);
    // Final = 半决赛胜者（Spain/Argentina）
    const fin = (
      await (
        await fetch(`${baseUrl}/api/tournaments/2/qualified-teams?stage=Final`)
      ).json()
    ).data;
    assert.deepEqual(fin.teams.map((t: Team) => t.name).sort(), [
      "Argentina",
      "Spain",
    ]);
    // Third Place = 半决赛败者（France/England）
    const third = (
      await (
        await fetch(
          `${baseUrl}/api/tournaments/2/qualified-teams?stage=${encodeURIComponent("Third Place")}`,
        )
      ).json()
    ).data;
    assert.deepEqual(third.teams.map((t: Team) => t.name).sort(), [
      "England",
      "France",
    ]);
    // 非法 stage → 空候选
    const unknown = (
      await (
        await fetch(`${baseUrl}/api/tournaments/2/qualified-teams?stage=XX`)
      ).json()
    ).data;
    assert.equal(unknown.teams.length, 0);
  } finally {
    stopServer();
  }
});

test("017b: AC-05/06 createMatch stage enum and stage lock", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const create = (body: unknown) =>
      jsonFetch("/api/admin/matches", "POST", body, adminCookie);
    // 小组赛自由文本 → 201
    const group = await create({
      tournamentId: 1,
      homeTeamId: 1,
      awayTeamId: 2,
      kickoffAt: "2030-01-01T10:00:00Z",
      stage: "小组赛 A 组",
    });
    assert.equal(group.status, 201);
    // 淘汰赛枚举大小写不精确 → 400
    const badStage = await create({
      tournamentId: 1,
      homeTeamId: 1,
      awayTeamId: 2,
      kickoffAt: "2030-01-02T10:00:00Z",
      stage: "round of 16",
    });
    assert.equal(badStage.status, 400);
    // 阶段锁定：Group A（示例赛事已有 in_progress/finished）→ 409
    const locked = await create({
      tournamentId: 1,
      homeTeamId: 1,
      awayTeamId: 2,
      kickoffAt: "2030-01-03T10:00:00Z",
      stage: "Group A",
    });
    assert.equal(locked.status, 409);
    // 其他 stage（未开赛）→ 201（Group B 无比赛）
    const other = await create({
      tournamentId: 1,
      homeTeamId: 3,
      awayTeamId: 4,
      kickoffAt: "2030-01-04T10:00:00Z",
      stage: "Group B",
    });
    assert.equal(other.status, 201);
    // 无 stage 桶：示例赛事 Semifinals 是 scheduled（未开赛）→ 新建带 stage 的比赛 OK；
    // 再建无 stage：示例赛事无 in_progress/finished 的无 stage 比赛 → 201
    const noStage = await create({
      tournamentId: 1,
      homeTeamId: 1,
      awayTeamId: 3,
      kickoffAt: "2030-01-05T10:00:00Z",
    });
    assert.equal(noStage.status, 201);
  } finally {
    stopServer();
  }
});

test("017b: AC-07 import matches stage enum and lock", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    // stage 非法（淘汰赛枚举大小写错误）→ 整体 400 + 该条 error
    const bad = await jsonFetch(
      "/api/admin/import?type=matches",
      "POST",
      [
        {
          tournamentName: "2026 世界杯",
          homeTeam: "Mexico",
          awayTeam: "Algeria",
          kickoffAt: "2031-01-01T10:00:00Z",
          stage: "quarterfinals",
        },
      ],
      adminCookie,
    );
    assert.equal(bad.status, 400);
    // 已开赛 stage（世界杯 Quarterfinals 已 finished）→ 400
    const locked = await jsonFetch(
      "/api/admin/import?type=matches",
      "POST",
      [
        {
          tournamentName: "2026 世界杯",
          homeTeam: "Mexico",
          awayTeam: "Algeria",
          kickoffAt: "2031-01-02T10:00:00Z",
          stage: "Quarterfinals",
        },
      ],
      adminCookie,
    );
    assert.equal(locked.status, 400);
    // 未开赛 stage（新小组赛文本）→ 201
    const ok = await jsonFetch(
      "/api/admin/import?type=matches",
      "POST",
      [
        {
          tournamentName: "2026 世界杯",
          homeTeam: "Mexico",
          awayTeam: "Algeria",
          kickoffAt: "2031-01-03T10:00:00Z",
          stage: "2031 预选赛",
        },
      ],
      adminCookie,
    );
    assert.equal(ok.status, 201);
  } finally {
    stopServer();
  }
});

test("017c: delete match removes its data without touching teams/players", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const userCookie = await loginAs("alice", "alice12345");
    // 401 / 403
    assert.equal(
      (await jsonFetch("/api/admin/matches/1", "DELETE", undefined)).status,
      401,
    );
    assert.equal(
      (await jsonFetch("/api/admin/matches/1", "DELETE", undefined, userCookie))
        .status,
      403,
    );
    // 建一场比赛 + 给它加评论/预测/首发，验证删除后全清
    const created = await jsonFetch(
      "/api/admin/matches",
      "POST",
      {
        tournamentId: 1,
        homeTeamId: 1,
        awayTeamId: 2,
        kickoffAt: "2032-01-01T10:00:00Z",
        stage: "测试组",
      },
      adminCookie,
    );
    assert.equal(created.status, 201);
    const mb = (await created.json()) as { data: { id: number } };
    const mid = mb.data.id;
    // 首发（红狼 11 人都在 tournament 1）
    const players = (await (await fetch(`${baseUrl}/api/teams/1`)).json()).data;
    const wolfGroup = players.players.find(
      (g: { tournamentId: number }) => g.tournamentId === 1,
    );
    const pids = wolfGroup.players.slice(0, 3).map((p: { id: number }) => p.id);
    const put = await jsonFetch(
      `/api/admin/matches/${mid}/lineup`,
      "PUT",
      { starterPlayerIds: pids },
      adminCookie,
    );
    assert.equal(put.status, 200);
    // 评论（alice 登录）
    const comment = await jsonFetch(
      `/api/matches/${mid}/comments`,
      "POST",
      { content: "删除测试评论" },
      userCookie,
    );
    assert.equal(comment.status, 201);
    // 预测
    const pred = await jsonFetch(
      `/api/me/predictions/${mid}`,
      "PUT",
      { homeScore: 1, awayScore: 0 },
      userCookie,
    );
    assert.equal(pred.status, 200);
    // 收藏
    const fav = await jsonFetch(
      `/api/me/favorites/match/${mid}`,
      "PUT",
      undefined,
      userCookie,
    );
    assert.equal(fav.status, 200);

    // 删除比赛 → 204
    const del = await jsonFetch(
      `/api/admin/matches/${mid}`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(del.status, 204);
    // 比赛不存在 → 详情与评论端点 404
    assert.equal((await fetch(`${baseUrl}/api/matches/${mid}`)).status, 404);
    assert.equal(
      (await fetch(`${baseUrl}/api/matches/${mid}/comments`)).status,
      404,
    );
    // 球队/球员不受影响
    const team = (await (await fetch(`${baseUrl}/api/teams/1`)).json()).data;
    assert.ok(team.players.length >= 1);
    // 删除不存在的比赛 → 404
    assert.equal(
      (
        await jsonFetch(
          `/api/admin/matches/99999`,
          "DELETE",
          undefined,
          adminCookie,
        )
      ).status,
      404,
    );
  } finally {
    stopServer();
  }
});

test("017c: delete tournament removes matches and links, keeps teams and players", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    // 建赛事 + 管理球队 + 建比赛 + 建球员（挂该赛事）
    const created = await jsonFetch(
      "/api/admin/tournaments",
      "POST",
      { name: "017c 待删赛事" },
      adminCookie,
    );
    const tb = (await created.json()) as { data: { id: number } };
    const tid = tb.data.id;
    await jsonFetch(
      `/api/admin/tournaments/${tid}/teams`,
      "PUT",
      { teamIds: [1, 2] },
      adminCookie,
    );
    const m = await jsonFetch(
      "/api/admin/matches",
      "POST",
      {
        tournamentId: tid,
        homeTeamId: 1,
        awayTeamId: 2,
        kickoffAt: "2033-01-01T10:00:00Z",
        stage: "组一",
      },
      adminCookie,
    );
    assert.equal(m.status, 201);
    // 球员：新建档案 + 关联该赛事（红狼 1 号已被占，用 40 号）
    const p = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: tid,
        teamId: 1,
        name: "017c球员",
        position: "FW",
        number: 40,
      },
      adminCookie,
    );
    assert.equal(p.status, 201);

    // 删除赛事 → 204
    const del = await jsonFetch(
      `/api/admin/tournaments/${tid}`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(del.status, 204);
    // 赛事不存在；其比赛也删了（通过公开列表确认无该赛事比赛）
    assert.equal(
      (await fetch(`${baseUrl}/api/tournaments/${tid}`)).status,
      404,
    );
    const matches = await (
      await fetch(`${baseUrl}/api/matches?tournamentId=${tid}&pageSize=100`)
    ).json();
    assert.equal(matches.data.length, 0);
    // 球队/球员档案保留（红狼还在；017c球员档案还在）
    const team = (await (await fetch(`${baseUrl}/api/teams/1`)).json()).data;
    assert.ok(team.name === "红狼");
    const search = await (
      await fetch(`${baseUrl}/api/players?q=${encodeURIComponent("017c球员")}`)
    ).json();
    assert.equal(search.data.length, 1, "球员档案保留");
    // 删除不存在的赛事 → 404
    assert.equal(
      (
        await jsonFetch(
          `/api/admin/tournaments/99999`,
          "DELETE",
          undefined,
          adminCookie,
        )
      ).status,
      404,
    );
  } finally {
    stopServer();
  }
});

test("017c: patch tournament updates name/year/country", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const userCookie = await loginAs("alice", "alice12345");
    const created = await jsonFetch(
      "/api/admin/tournaments",
      "POST",
      { name: "017c 更新赛事" },
      adminCookie,
    );
    const tb = (await created.json()) as { data: { id: number } };
    const tid = tb.data.id;
    // 401 / 403
    assert.equal(
      (
        await jsonFetch(`/api/admin/tournaments/${tid}`, "PATCH", {
          year: "2030",
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await jsonFetch(
          `/api/admin/tournaments/${tid}`,
          "PATCH",
          { year: "2030" },
          userCookie,
        )
      ).status,
      403,
    );
    // 部分更新 → 200
    const patched = await jsonFetch(
      `/api/admin/tournaments/${tid}`,
      "PATCH",
      { year: "2030", country: "CN" },
      adminCookie,
    );
    assert.equal(patched.status, 200);
    const pb = (await patched.json()) as {
      data: { year: string; country: string };
    };
    assert.equal(pb.data.year, "2030");
    assert.equal(pb.data.country, "CN");
    // 改名撞名 → 409
    const clash = await jsonFetch(
      `/api/admin/tournaments/${tid}`,
      "PATCH",
      { name: "示例超级杯" },
      adminCookie,
    );
    assert.equal(clash.status, 409);
    // 空 body → 400；不存在 → 404
    assert.equal(
      (
        await jsonFetch(
          `/api/admin/tournaments/${tid}`,
          "PATCH",
          {},
          adminCookie,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await jsonFetch(
          `/api/admin/tournaments/99999`,
          "PATCH",
          { year: "2030" },
          adminCookie,
        )
      ).status,
      404,
    );
  } finally {
    stopServer();
  }
});

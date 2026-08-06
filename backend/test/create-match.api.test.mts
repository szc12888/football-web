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
  const port = String(8800 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "017-create-match-"));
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

async function createTournament(
  adminCookie: string,
  name: string,
): Promise<number> {
  const r = await jsonFetch(
    "/api/admin/tournaments",
    "POST",
    { name, year: "2027", country: "CN" },
    adminCookie,
  );
  assert.equal(r.status, 201);
  const b = (await r.json()) as { data: { id: number } };
  return b.data.id;
}

const KICKOFF = "2026-12-01T10:00:00Z";

test("AC-01: 未登录/非 admin 调用新建赛事与比赛端点返回 401/403", async () => {
  await startServer();
  try {
    const unauthTournament = await jsonFetch("/api/admin/tournaments", "POST", {
      name: "x",
    });
    assert.equal(unauthTournament.status, 401);
    assert.equal(await errorCode(unauthTournament), "UNAUTHORIZED");

    const unauthMatch = await jsonFetch("/api/admin/matches", "POST", {
      tournamentId: 1,
      homeTeamId: 1,
      awayTeamId: 2,
      kickoffAt: KICKOFF,
    });
    assert.equal(unauthMatch.status, 401);
    assert.equal(await errorCode(unauthMatch), "UNAUTHORIZED");

    const userCookie = await loginAs("alice", "alice12345");
    const forbidTournament = await jsonFetch(
      "/api/admin/tournaments",
      "POST",
      { name: "x" },
      userCookie,
    );
    assert.equal(forbidTournament.status, 403);
    assert.equal(await errorCode(forbidTournament), "FORBIDDEN");

    const forbidMatch = await jsonFetch(
      "/api/admin/matches",
      "POST",
      { tournamentId: 1, homeTeamId: 1, awayTeamId: 2, kickoffAt: KICKOFF },
      userCookie,
    );
    assert.equal(forbidMatch.status, 403);
    assert.equal(await errorCode(forbidMatch), "FORBIDDEN");
  } finally {
    stopServer();
  }
});

test("AC-02: admin 创建赛事 201 且公开列表可见 / 重名 409 / name 校验 400", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await jsonFetch(
      "/api/admin/tournaments",
      "POST",
      { name: "017 测试杯", year: "2027", country: "CN" },
      adminCookie,
    );
    assert.equal(r.status, 201);
    const b = (await r.json()) as {
      data: {
        id: number;
        name: string;
        year: string;
        country: string | null;
      };
    };
    assert.ok(b.data.id > 2);
    assert.equal(b.data.name, "017 测试杯");
    assert.equal(b.data.year, "2027");
    assert.equal(b.data.country, "CN");

    const list = await fetch(
      `${baseUrl}/api/tournaments?q=${encodeURIComponent("017 测试杯")}`,
    );
    assert.equal(list.status, 200);
    const lb = (await list.json()) as { data: Array<{ id: number }> };
    assert.ok(lb.data.some((t) => t.id === b.data.id));

    const dup = await jsonFetch(
      "/api/admin/tournaments",
      "POST",
      { name: "017 测试杯" },
      adminCookie,
    );
    assert.equal(dup.status, 409);
    assert.equal(await errorCode(dup), "TOURNAMENT_NAME_TAKEN");

    for (const bad of ["", "   ", "x".repeat(101)]) {
      const r2 = await jsonFetch(
        "/api/admin/tournaments",
        "POST",
        { name: bad },
        adminCookie,
      );
      assert.equal(
        r2.status,
        400,
        `tournament name ${JSON.stringify(bad)} -> 400`,
      );
      assert.equal(await errorCode(r2), "INVALID_QUERY");
    }
  } finally {
    stopServer();
  }
});

test("AC-03: admin 创建比赛 201 scheduled 且赛程列表可见", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const tid = await createTournament(adminCookie, "017 比赛可见杯");

    const r = await jsonFetch(
      "/api/admin/matches",
      "POST",
      {
        tournamentId: tid,
        homeTeamId: 1,
        awayTeamId: 2,
        kickoffAt: KICKOFF,
        stage: "Group Z",
        round: "1",
      },
      adminCookie,
    );
    assert.equal(r.status, 201);
    const b = (await r.json()) as {
      data: {
        id: number;
        tournamentId: number;
        homeTeamId: number;
        awayTeamId: number;
        kickoffAt: string;
        status: string;
        homeScore: number | null;
        awayScore: number | null;
        stage: string | null;
        round: string | null;
      };
    };
    assert.ok(b.data.id > 114);
    assert.equal(b.data.tournamentId, tid);
    assert.equal(b.data.homeTeamId, 1);
    assert.equal(b.data.awayTeamId, 2);
    assert.equal(b.data.kickoffAt, new Date(KICKOFF).toISOString());
    assert.equal(b.data.status, "scheduled");
    assert.equal(b.data.homeScore, null);
    assert.equal(b.data.awayScore, null);
    assert.equal(b.data.stage, "Group Z");
    assert.equal(b.data.round, "1");

    const list = await fetch(
      `${baseUrl}/api/matches?tournamentId=${tid}&page=1&pageSize=50`,
    );
    assert.equal(list.status, 200);
    const lb = (await list.json()) as {
      data: Array<{ id: number; status: string }>;
      pagination: { total: number };
    };
    assert.equal(lb.pagination.total, 1);
    assert.equal(lb.data[0].id, b.data.id);
    assert.equal(lb.data[0].status, "scheduled");
  } finally {
    stopServer();
  }
});

test("AC-04: 同 (tournamentId, homeTeamId, awayTeamId, kickoffAt) 重复 409", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const tid = await createTournament(adminCookie, "017 重复校验杯");

    const first = await jsonFetch(
      "/api/admin/matches",
      "POST",
      { tournamentId: tid, homeTeamId: 1, awayTeamId: 2, kickoffAt: KICKOFF },
      adminCookie,
    );
    assert.equal(first.status, 201);

    const dup = await jsonFetch(
      "/api/admin/matches",
      "POST",
      { tournamentId: tid, homeTeamId: 1, awayTeamId: 2, kickoffAt: KICKOFF },
      adminCookie,
    );
    assert.equal(dup.status, 409);
    assert.equal(await errorCode(dup), "MATCH_DUPLICATE");

    const otherKickoff = await jsonFetch(
      "/api/admin/matches",
      "POST",
      {
        tournamentId: tid,
        homeTeamId: 1,
        awayTeamId: 2,
        kickoffAt: "2026-12-02T10:00:00Z",
      },
      adminCookie,
    );
    assert.equal(otherKickoff.status, 201);
  } finally {
    stopServer();
  }
});

test("AC-05: 校验矩阵——同队/kickoff 非法/status 非 scheduled 400、引用缺失 404", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const tid = await createTournament(adminCookie, "017 校验矩阵杯");

    const sameTeam = await jsonFetch(
      "/api/admin/matches",
      "POST",
      { tournamentId: tid, homeTeamId: 1, awayTeamId: 1, kickoffAt: KICKOFF },
      adminCookie,
    );
    assert.equal(sameTeam.status, 400);
    assert.equal(await errorCode(sameTeam), "INVALID_MATCH");

    for (const bad of ["2026-13-99T10:00:00Z", "not-a-date", ""]) {
      const r = await jsonFetch(
        "/api/admin/matches",
        "POST",
        { tournamentId: tid, homeTeamId: 1, awayTeamId: 2, kickoffAt: bad },
        adminCookie,
      );
      assert.equal(r.status, 400, `kickoffAt ${JSON.stringify(bad)} -> 400`);
      assert.equal(await errorCode(r), "INVALID_MATCH");
    }

    for (const status of ["in_progress", "finished"]) {
      const r = await jsonFetch(
        "/api/admin/matches",
        "POST",
        {
          tournamentId: tid,
          homeTeamId: 1,
          awayTeamId: 2,
          kickoffAt: KICKOFF,
          status,
        },
        adminCookie,
      );
      assert.equal(r.status, 400, `status ${status} -> 400`);
      assert.equal(await errorCode(r), "INVALID_MATCH");
    }

    const missingTournament = await jsonFetch(
      "/api/admin/matches",
      "POST",
      { tournamentId: 99999, homeTeamId: 1, awayTeamId: 2, kickoffAt: KICKOFF },
      adminCookie,
    );
    assert.equal(missingTournament.status, 404);
    assert.equal(await errorCode(missingTournament), "TOURNAMENT_NOT_FOUND");

    const missingHome = await jsonFetch(
      "/api/admin/matches",
      "POST",
      {
        tournamentId: tid,
        homeTeamId: 99999,
        awayTeamId: 2,
        kickoffAt: KICKOFF,
      },
      adminCookie,
    );
    assert.equal(missingHome.status, 404);
    assert.equal(await errorCode(missingHome), "TEAM_NOT_FOUND");

    const missingAway = await jsonFetch(
      "/api/admin/matches",
      "POST",
      {
        tournamentId: tid,
        homeTeamId: 1,
        awayTeamId: 99999,
        kickoffAt: KICKOFF,
      },
      adminCookie,
    );
    assert.equal(missingAway.status, 404);
    assert.equal(await errorCode(missingAway), "TEAM_NOT_FOUND");
  } finally {
    stopServer();
  }
});

test("AC-06: tournament_teams 自动关联 + 积分榜读时计算可见两队", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const tid = await createTournament(adminCookie, "017 积分榜杯");

    const created = await jsonFetch(
      "/api/admin/matches",
      "POST",
      {
        tournamentId: tid,
        homeTeamId: 1,
        awayTeamId: 2,
        kickoffAt: KICKOFF,
        stage: "Group Z",
      },
      adminCookie,
    );
    assert.equal(created.status, 201);
    const cb = (await created.json()) as { data: { id: number } };
    const matchId = cb.data.id;

    const teams = await fetch(
      `${baseUrl}/api/tournaments/${tid}/teams?page=1&pageSize=50`,
    );
    assert.equal(teams.status, 200);
    const tb = (await teams.json()) as {
      data: Array<{ id: number }>;
      pagination: { total: number };
    };
    const teamIds = tb.data.map((t) => t.id);
    assert.ok(teamIds.includes(1), "home team linked to tournament");
    assert.ok(teamIds.includes(2), "away team linked to tournament");

    const emptyStandings = await fetch(
      `${baseUrl}/api/standings?tournamentId=${tid}&stage=${encodeURIComponent("Group Z")}`,
    );
    assert.equal(emptyStandings.status, 200);
    const eb = (await emptyStandings.json()) as { data: unknown[] };
    assert.equal(eb.data.length, 0);

    const start = await jsonFetch(
      `/api/admin/matches/${matchId}`,
      "PATCH",
      { status: "in_progress", homeScore: 1, awayScore: 0 },
      adminCookie,
    );
    assert.equal(start.status, 200);
    const finish = await jsonFetch(
      `/api/admin/matches/${matchId}`,
      "PATCH",
      { status: "finished", homeScore: 2, awayScore: 1 },
      adminCookie,
    );
    assert.equal(finish.status, 200);

    const standings = await fetch(
      `${baseUrl}/api/standings?tournamentId=${tid}&stage=${encodeURIComponent("Group Z")}`,
    );
    assert.equal(standings.status, 200);
    const sb = (await standings.json()) as {
      data: Array<{
        teamId: number;
        teamName: string;
        played: number;
        points: number;
      }>;
    };
    assert.equal(sb.data.length, 2);
    const home = sb.data.find((r) => r.teamId === 1);
    const away = sb.data.find((r) => r.teamId === 2);
    assert.ok(home, "home team row present");
    assert.ok(away, "away team row present");
    assert.equal(home!.played, 1);
    assert.equal(home!.points, 3);
    assert.equal(away!.played, 1);
    assert.equal(away!.points, 0);
  } finally {
    stopServer();
  }
});

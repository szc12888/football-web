import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const BACKEND_DIR = join(import.meta.dirname, "..");
let server: ChildProcess | null = null;
let baseUrl = "";
let dbPath = "";

async function startServer(): Promise<void> {
  const port = String(8600 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "019b-admin-"));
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

/** 019b：直接读测试库取档案的关联行 id（契约测试内部手段，linkId 由 DB 分配）。 */
function linkIdsOfProfile(playerId: number): number[] {
  const db = new DatabaseSync(dbPath);
  try {
    const rows = db
      .prepare(
        "SELECT id FROM tournament_players WHERE player_id = ? ORDER BY id ASC",
      )
      .all(playerId) as Array<{ id: number }>;
    return rows.map((r) => r.id);
  } finally {
    db.close();
  }
}

test("019b AC-01: GET /api/admin/players 与 DELETE player-links 未登录 401 / 非 admin 403", async () => {
  await startServer();
  try {
    const unauthList = await jsonFetch("/api/admin/players", "GET");
    assert.equal(unauthList.status, 401);
    assert.equal(await errorCode(unauthList), "UNAUTHORIZED");

    const unauthLinkDelete = await jsonFetch(
      "/api/admin/player-links/1",
      "DELETE",
    );
    assert.equal(unauthLinkDelete.status, 401);
    assert.equal(await errorCode(unauthLinkDelete), "UNAUTHORIZED");

    const userCookie = await loginAs("alice", "alice12345");
    const forbidList = await jsonFetch(
      "/api/admin/players",
      "GET",
      undefined,
      userCookie,
    );
    assert.equal(forbidList.status, 403);
    assert.equal(await errorCode(forbidList), "FORBIDDEN");

    const forbidLinkDelete = await jsonFetch(
      "/api/admin/player-links/1",
      "DELETE",
      undefined,
      userCookie,
    );
    assert.equal(forbidLinkDelete.status, 403);
    assert.equal(await errorCode(forbidLinkDelete), "FORBIDDEN");
  } finally {
    stopServer();
  }
});

test("019b AC-02: admin players 分页 + q + photoUrl + summary 排序（tp.id DESC）", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const created = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "019b排序球员",
        position: "MF",
        number: 50,
        photoUrl: "https://example.com/a.png",
      },
      adminCookie,
    );
    assert.equal(created.status, 201);
    const cb = (await created.json()) as { data: { id: number } };
    const profileId = cb.data.id;

    // 复用档案：第二条关联行（tp.id 更大，summary 应排第一）
    const second = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 2,
        teamId: 5,
        playerId: profileId,
        name: "019b排序球员",
        position: "DF",
        number: 51,
      },
      adminCookie,
    );
    assert.equal(second.status, 201);

    // q 过滤 + photoUrl + summary 排序
    const list = await jsonFetch(
      `/api/admin/players?q=${encodeURIComponent("019b排序球员")}`,
      "GET",
      undefined,
      adminCookie,
    );
    assert.equal(list.status, 200);
    const lb = (await list.json()) as {
      data: Array<{
        id: number;
        name: string;
        photoUrl: string | null;
        summary: Array<{
          tournamentId: number;
          tournamentName: string;
          teamId: number;
          teamName: string;
          number: number;
          position: string;
          isStarter: boolean;
        }>;
      }>;
      pagination: { page: number; pageSize: number; total: number };
    };
    assert.equal(lb.data.length, 1);
    assert.equal(lb.data[0].id, profileId);
    assert.equal(lb.data[0].photoUrl, "https://example.com/a.png");
    assert.equal(lb.data[0].summary.length, 2, "两关联行都带出");
    assert.equal(
      lb.data[0].summary[0].tournamentId,
      2,
      "最新关联行（tp.id 大）在前",
    );
    assert.equal(lb.data[0].summary[0].number, 51);
    assert.equal(lb.data[0].summary[1].tournamentId, 1);
    assert.equal(lb.data[0].summary[1].number, 50);
    assert.equal(lb.pagination.total, 1);

    // 分页：pageSize 上限 100、total 全量
    const page = await jsonFetch(
      "/api/admin/players?page=1&pageSize=2",
      "GET",
      undefined,
      adminCookie,
    );
    assert.equal(page.status, 200);
    const pb = (await page.json()) as {
      data: unknown[];
      pagination: { page: number; pageSize: number; total: number };
    };
    assert.equal(pb.data.length, 2);
    assert.deepEqual(pb.pagination, { page: 1, pageSize: 2, total: 1260 });

    const page2 = await jsonFetch(
      "/api/admin/players?page=2&pageSize=2",
      "GET",
      undefined,
      adminCookie,
    );
    const pb2 = (await page2.json()) as { data: unknown[] };
    assert.equal(pb2.data.length, 2);
  } finally {
    stopServer();
  }
});

test("019b AC-03: createPlayer 带 photoUrl 201 返回 / updatePlayer 改 photoUrl 200", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const created = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "019b照片球员",
        position: "FW",
        number: 52,
        photoUrl: "https://example.com/p1.png",
      },
      adminCookie,
    );
    assert.equal(created.status, 201);
    const cb = (await created.json()) as {
      data: { id: number; photoUrl: string | null };
    };
    assert.equal(cb.data.photoUrl, "https://example.com/p1.png");

    const patch = await jsonFetch(
      `/api/admin/players/${cb.data.id}`,
      "PATCH",
      { photoUrl: "https://example.com/p2.png" },
      adminCookie,
    );
    assert.equal(patch.status, 200);
    const pb = (await patch.json()) as { data: { photoUrl: string | null } };
    assert.equal(pb.data.photoUrl, "https://example.com/p2.png");

    // null 清除照片
    const clear = await jsonFetch(
      `/api/admin/players/${cb.data.id}`,
      "PATCH",
      { photoUrl: null },
      adminCookie,
    );
    assert.equal(clear.status, 200);
    const clb = (await clear.json()) as { data: { photoUrl: string | null } };
    assert.equal(clb.data.photoUrl, null);

    // 再设回，供后续复用档案用例
    const again = await jsonFetch(
      `/api/admin/players/${cb.data.id}`,
      "PATCH",
      { photoUrl: "https://example.com/p3.png" },
      adminCookie,
    );
    assert.equal(again.status, 200);

    // 列表可见 photoUrl
    const list = await jsonFetch(
      `/api/admin/players?q=${encodeURIComponent("019b照片球员")}`,
      "GET",
      undefined,
      adminCookie,
    );
    const lb = (await list.json()) as {
      data: Array<{ photoUrl: string | null }>;
    };
    assert.equal(lb.data[0].photoUrl, "https://example.com/p3.png");
  } finally {
    stopServer();
  }
});

test("019b AC-04: 号码冲突 409 不受 photoUrl 影响", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const first = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "019b冲突甲",
        position: "GK",
        number: 53,
        photoUrl: "https://example.com/x.png",
      },
      adminCookie,
    );
    assert.equal(first.status, 201);

    const dup = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "019b冲突乙",
        position: "GK",
        number: 53,
        photoUrl: "https://example.com/y.png",
      },
      adminCookie,
    );
    assert.equal(dup.status, 409);
    assert.equal(await errorCode(dup), "PLAYER_NUMBER_TAKEN");
  } finally {
    stopServer();
  }
});

test("019b AC-05: 复用档案时传 photoUrl 写入档案", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const created = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "019b复用档案照片",
        position: "MF",
        number: 54,
      },
      adminCookie,
    );
    assert.equal(created.status, 201);
    const cb = (await created.json()) as {
      data: { id: number; photoUrl: string | null };
    };
    assert.equal(cb.data.photoUrl, null, "未传 photoUrl 默认 null");

    // 复用档案（playerId）+ photoUrl → 写档案
    const reuse = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 2,
        teamId: 5,
        playerId: cb.data.id,
        name: "019b复用档案照片",
        position: "MF",
        number: 55,
        photoUrl: "https://example.com/reuse.png",
      },
      adminCookie,
    );
    assert.equal(reuse.status, 201);
    const rb = (await reuse.json()) as {
      data: { id: number; photoUrl: string | null };
    };
    assert.equal(rb.data.id, cb.data.id);
    assert.equal(rb.data.photoUrl, "https://example.com/reuse.png");

    // 档案侧同步：admin 列表可见
    const list = await jsonFetch(
      `/api/admin/players?q=${encodeURIComponent("019b复用档案照片")}`,
      "GET",
      undefined,
      adminCookie,
    );
    const lb = (await list.json()) as {
      data: Array<{ photoUrl: string | null; summary: unknown[] }>;
    };
    assert.equal(lb.data[0].photoUrl, "https://example.com/reuse.png");
    assert.equal(lb.data[0].summary.length, 2);
  } finally {
    stopServer();
  }
});

test("019b AC-06: DELETE player-links 204 + 档案保留 + 不存在 404 + 首发不受影响", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const created = await jsonFetch(
      "/api/admin/players",
      "POST",
      {
        tournamentId: 1,
        teamId: 1,
        name: "019b删关联球员",
        position: "DF",
        number: 56,
      },
      adminCookie,
    );
    assert.equal(created.status, 201);
    const cb = (await created.json()) as { data: { id: number } };
    const links = linkIdsOfProfile(cb.data.id);
    assert.equal(links.length, 1);
    const linkId = links[0];

    const del = await jsonFetch(
      `/api/admin/player-links/${linkId}`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(del.status, 204);

    // 档案保留：无关联行仍可搜到
    const list = await jsonFetch(
      `/api/admin/players?q=${encodeURIComponent("019b删关联球员")}`,
      "GET",
      undefined,
      adminCookie,
    );
    const lb = (await list.json()) as {
      data: Array<{ id: number; name: string; summary: unknown[] }>;
    };
    assert.equal(lb.data.length, 1);
    assert.equal(lb.data[0].id, cb.data.id);
    assert.equal(lb.data[0].summary.length, 0, "关联行已删，档案保留");

    // 再次删除同一 linkId → 404 PLAYER_LINK_NOT_FOUND
    const again = await jsonFetch(
      `/api/admin/player-links/${linkId}`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(again.status, 404);
    assert.equal(await errorCode(again), "PLAYER_LINK_NOT_FOUND");

    // BR-05：删除关联行不影响 match_lineups 行（首发引用 player_id，与关联行独立）——
    // lineup 展示 JOIN 关联行会消失，但 match_lineups 表数据保留（不级联）
    const lineup = await fetch(`${baseUrl}/api/matches/11/lineup`);
    assert.equal(lineup.status, 200);
    const lbx = (await lineup.json()) as {
      data: { starters: Array<{ id: number }> };
    };
    const starterId = lbx.data.starters[0].id;
    const starterLinks = linkIdsOfProfile(starterId);
    assert.ok(starterLinks.length >= 1, "seed 首发球员有关联行");
    const starterLinkId = starterLinks[0];
    const delStarterLink = await jsonFetch(
      `/api/admin/player-links/${starterLinkId}`,
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(delStarterLink.status, 204);
    const db = new DatabaseSync(dbPath);
    let lineupRefs = 0;
    try {
      const row = db
        .prepare("SELECT COUNT(*) AS n FROM match_lineups WHERE player_id = ?")
        .get(starterId) as { n: number };
      lineupRefs = row.n;
    } finally {
      db.close();
    }
    assert.ok(lineupRefs >= 1, "match_lineups 引用行保留，不随关联行删除");

    // 非法 linkId 400
    const bad = await jsonFetch(
      "/api/admin/player-links/abc",
      "DELETE",
      undefined,
      adminCookie,
    );
    assert.equal(bad.status, 400);
    assert.equal(await errorCode(bad), "INVALID_QUERY");
  } finally {
    stopServer();
  }
});

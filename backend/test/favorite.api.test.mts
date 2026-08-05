import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const BACKEND_DIR = join(import.meta.dirname, "..");
let server: ChildProcess | null = null;
let baseUrl = "";
let dbPath = "";

async function startServer(): Promise<void> {
  const port = String(7800 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "006-fav-api-"));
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

function queryCount(): number {
  const db = new DatabaseSync(dbPath);
  const n = (
    db.prepare("SELECT COUNT(*) AS n FROM favorites").get() as { n: number }
  ).n;
  db.close();
  return n;
}

function seedFavorite(userId: number, type: string, targetId: number): void {
  const db = new DatabaseSync(dbPath);
  db.prepare(
    "INSERT INTO favorites (user_id, target_type, target_id) VALUES (?, ?, ?)",
  ).run(userId, type, targetId);
  db.close();
}

test("AC-01: 未登录调任意端点 401", async () => {
  await startServer();
  try {
    const put = await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "PUT",
    });
    assert.equal(put.status, 401);
    const del = await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "DELETE",
    });
    assert.equal(del.status, 401);
    const list = await fetch(`${baseUrl}/api/me/favorites?type=match`);
    assert.equal(list.status, 401);
    const isFav = await fetch(`${baseUrl}/api/me/favorites/match/1`);
    assert.equal(isFav.status, 401);
  } finally {
    stopServer();
  }
});

test("AC-02/AC-11: 非法 type 400", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const put = await fetch(`${baseUrl}/api/me/favorites/foo/1`, {
      method: "PUT",
      headers: { Cookie: cookie },
    });
    assert.equal(put.status, 400);
    const del = await fetch(`${baseUrl}/api/me/favorites/foo/1`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assert.equal(del.status, 400);
    const isFav = await fetch(`${baseUrl}/api/me/favorites/foo/1`, {
      headers: { Cookie: cookie },
    });
    assert.equal(isFav.status, 400);
  } finally {
    stopServer();
  }
});

test("AC-03: PUT 不存在的目标 404", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const r = await fetch(`${baseUrl}/api/me/favorites/match/99999`, {
      method: "PUT",
      headers: { Cookie: cookie },
    });
    assert.equal(r.status, 404);
    const body = await r.json();
    assert.equal(body.error.code, "FAVORITE_TARGET_NOT_FOUND");
  } finally {
    stopServer();
  }
});

test("AC-04: PUT 两次幂等 + 表 1 行", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const r1 = await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "PUT",
      headers: { Cookie: cookie },
    });
    assert.equal(r1.status, 200);
    const r2 = await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "PUT",
      headers: { Cookie: cookie },
    });
    assert.equal(r2.status, 200);
    assert.equal(queryCount(), 1);
    const b2 = await r2.json();
    assert.ok(b2.data.match, "响应带 match 对象");
  } finally {
    stopServer();
  }
});

test("AC-05: isFavorite true/false", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const before = await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      headers: { Cookie: cookie },
    });
    assert.equal((await before.json()).data.isFavorite, false);
    await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "PUT",
      headers: { Cookie: cookie },
    });
    const after = await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      headers: { Cookie: cookie },
    });
    assert.equal((await after.json()).data.isFavorite, true);
  } finally {
    stopServer();
  }
});

test("AC-06: DELETE 两次 204 无残留 + 未收藏 204", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "PUT",
      headers: { Cookie: cookie },
    });
    const d1 = await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assert.equal(d1.status, 204);
    const d2 = await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assert.equal(d2.status, 204);
    const d3 = await fetch(`${baseUrl}/api/me/favorites/match/2`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assert.equal(d3.status, 204, "未收藏也 204");
    assert.equal(queryCount(), 0);
  } finally {
    stopServer();
  }
});

test("AC-07/AC-08: 列表分页信封 + 时间倒序 + match 嵌套", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    for (const id of [1, 2, 3]) {
      await fetch(`${baseUrl}/api/me/favorites/match/${id}`, {
        method: "PUT",
        headers: { Cookie: cookie },
      });
    }
    const r = await fetch(
      `${baseUrl}/api/me/favorites?type=match&page=1&pageSize=2`,
      {
        headers: { Cookie: cookie },
      },
    );
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.pagination.page, 1);
    assert.equal(body.pagination.pageSize, 2);
    assert.equal(body.pagination.total, 3);
    assert.equal(body.data.length, 2);
    assert.equal(body.data[0].targetId, 3, "最新收藏在前");
    assert.ok(body.data[0].match, "元素带 match 对象");
    assert.equal(body.data[0].match.id, 3);
    assert.equal(
      body.data[0].match.status,
      "in_progress",
      "match 3 种子为 in_progress",
    );
    assert.equal(body.data[0].match.homeScore, 1, "in_progress 有实时比分");
    const direct = await (
      await fetch(`${baseUrl}/api/matches/3`)
    ).json();
    assert.equal(
      body.data[0].match.createdAt,
      direct.data.createdAt,
      "收藏列表 match.createdAt 与详情接口一致",
    );
  } finally {
    stopServer();
  }
});

test("AC-09: match/team 互不混入", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "PUT",
      headers: { Cookie: cookie },
    });
    await fetch(`${baseUrl}/api/me/favorites/team/1`, {
      method: "PUT",
      headers: { Cookie: cookie },
    });
    const matches = await (
      await fetch(`${baseUrl}/api/me/favorites?type=match`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(matches.data.length, 1);
    assert.equal(matches.data[0].targetType, "match");
    const teams = await (
      await fetch(`${baseUrl}/api/me/favorites?type=team`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(teams.data.length, 1);
    assert.equal(teams.data[0].targetType, "team");
    assert.ok(teams.data[0].team, "team 元素带 team 对象");
    const direct = await (
      await fetch(`${baseUrl}/api/teams/1`)
    ).json();
    assert.equal(
      teams.data[0].team.createdAt,
      direct.data.createdAt,
      "收藏列表 team.createdAt 与详情接口一致",
    );
  } finally {
    stopServer();
  }
});

test("AC-10: 缺 type 400", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const r = await fetch(`${baseUrl}/api/me/favorites`, {
      headers: { Cookie: cookie },
    });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).error.code, "INVALID_QUERY");
  } finally {
    stopServer();
  }
});

test("AC-12: alice/bob 收藏隔离", async () => {
  await startServer();
  try {
    const alice = await loginAs("alice", "alice12345");
    const bob = await loginAs("bob", "bob12345");
    await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "PUT",
      headers: { Cookie: alice },
    });
    await fetch(`${baseUrl}/api/me/favorites/match/2`, {
      method: "PUT",
      headers: { Cookie: bob },
    });
    const aliceList = await (
      await fetch(`${baseUrl}/api/me/favorites?type=match`, {
        headers: { Cookie: alice },
      })
    ).json();
    assert.equal(aliceList.pagination.total, 1);
    assert.equal(aliceList.data[0].targetId, 1);
  } finally {
    stopServer();
  }
});

test("AC-13: 取消后 total-1 + isFavorite false", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "PUT",
      headers: { Cookie: cookie },
    });
    await fetch(`${baseUrl}/api/me/favorites/match/1`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    const list = await (
      await fetch(`${baseUrl}/api/me/favorites?type=match`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(list.pagination.total, 0);
    const isFav = await (
      await fetch(`${baseUrl}/api/me/favorites/match/1`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(isFav.data.isFavorite, false);
  } finally {
    stopServer();
  }
});

test("AC-14: 首次启动 favorites 表 0 行 + 二次启动幂等", async () => {
  await startServer();
  try {
    assert.equal(queryCount(), 0, "首次启动表存在 0 行");
  } finally {
    stopServer();
  }
  await startServer();
  try {
    assert.equal(queryCount(), 0, "二次启动不报错");
  } finally {
    stopServer();
  }
});

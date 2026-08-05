import assert from "node:assert/strict";
import { after, test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const BACKEND_DIR = join(import.meta.dirname, "..");
let server: ChildProcess | null = null;
let baseUrl = "";
let dbPath = "";
let dbDir = "";

async function startServer(): Promise<void> {
  const port = String(8000 + Math.floor(Math.random() * 999));
  dbDir = mkdtempSync(join(tmpdir(), "008-comment-"));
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

after(() => stopServer());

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

function listComments(matchId: number, query = ""): Promise<Response> {
  return fetch(`${baseUrl}/api/matches/${matchId}/comments${query}`);
}

function postComment(
  cookie: string,
  matchId: number,
  body: unknown,
): Promise<Response> {
  return fetch(`${baseUrl}/api/matches/${matchId}/comments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify(body),
  });
}

function deleteComment(cookie: string, commentId: number): Promise<Response> {
  return fetch(`${baseUrl}/api/comments/${commentId}`, {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
}

test("AC-01: guest can read public comment list", async () => {
  await startServer(); // 共享 server：AC-01 启动，AC-13 结束
  const r = await listComments(1);
  assert.equal(r.status, 200);
  const body = (await r.json()) as {
    data: Array<{ content: string | null; author: { nickname: string } }>;
    pagination: { total: number };
  };
  assert.equal(body.pagination.total, 2); // seed 评论（match 1）
  assert.ok(body.data[0].author.nickname.length > 0);
  assert.ok(body.data[0].content);
});

test("AC-02: unauthenticated POST/DELETE returns 401", async () => {
  const p = await postComment("", 1, { content: "test" });
  assert.equal(p.status, 401);
  const d = await fetch(`${baseUrl}/api/comments/1`, { method: "DELETE" });
  assert.equal(d.status, 401);
});

test("AC-03: invalid content returns 400", async () => {
  const alice = await loginAs("alice", "alice12345");
  for (const body of [
    { content: "" },
    { content: "   " },
    { content: "x".repeat(501) },
    { content: 123 },
    {},
  ]) {
    const r = await postComment(alice, 1, body);
    assert.equal(r.status, 400);
    const j = await r.json();
    assert.equal(j.error.code, "INVALID_QUERY");
  }
});

test("AC-04: post succeeds with 201 and appears in list", async () => {
  const alice = await loginAs("alice", "alice12345");
  const r = await postComment(alice, 1, { content: "这场踢得漂亮" });
  assert.equal(r.status, 201);
  const body = (await r.json()) as {
    data: { id: number; author: { nickname: string }; content: string };
  };
  assert.equal(body.data.author.nickname, "爱丽丝");
  assert.equal(body.data.content, "这场踢得漂亮");
  const list = (await (await listComments(1)).json()) as {
    data: Array<{ id: number; content: string | null }>;
  };
  assert.equal(list.data[0].id, body.data.id); // 倒序最新在前
  assert.equal(list.data[0].content, "这场踢得漂亮");
});

test("AC-05: pagination envelope and pageSize cap", async () => {
  const alice = await loginAs("alice", "alice12345");
  // 造 3+ 条评论
  for (let i = 0; i < 3; i++) {
    await postComment(alice, 2, { content: `评论 ${i}` });
  }
  const r = await listComments(2, "?page=1&pageSize=2");
  assert.equal(r.status, 200);
  const body = (await r.json()) as {
    data: unknown[];
    pagination: { page: number; pageSize: number; total: number };
  };
  assert.equal(body.pagination.total, 4); // seed 1 条 + 新增 3 条
  assert.equal(body.pagination.pageSize, 2);
  assert.equal(body.data.length, 2);
  const cap = await listComments(2, "?page=1&pageSize=999");
  const capBody = (await cap.json()) as { pagination: { pageSize: number } };
  assert.equal(capBody.pagination.pageSize, 100);
});

test("AC-06: unknown match returns 404", async () => {
  const r = await listComments(999);
  assert.equal(r.status, 404);
  const j = await r.json();
  assert.equal(j.error.code, "MATCH_NOT_FOUND");
  const alice = await loginAs("alice", "alice12345");
  const p = await postComment(alice, 999, { content: "hi" });
  assert.equal(p.status, 404);
});

test("AC-07: author deletes own comment -> 204, list shows placeholder", async () => {
  const alice = await loginAs("alice", "alice12345");
  const created = (await (
    await postComment(alice, 1, { content: "待删除" })
  ).json()) as { data: { id: number } };
  const d = await deleteComment(alice, created.data.id);
  assert.equal(d.status, 204);
  const list = (await (await listComments(1)).json()) as {
    data: Array<{ id: number; isDeleted: boolean; content: string | null }>;
  };
  const item = list.data.find((c) => c.id === created.data.id);
  assert.ok(item);
  assert.equal(item.isDeleted, true);
  assert.equal(item.content, null);
});

test("AC-08: non-author cannot delete -> 403", async () => {
  const bob = await loginAs("bob", "bob12345");
  const d = await deleteComment(bob, 1); // seed 评论 1 作者 alice
  assert.equal(d.status, 403);
  const j = await d.json();
  assert.equal(j.error.code, "FORBIDDEN");
});

test("AC-09: admin can delete any comment -> 204", async () => {
  const admin = await loginAs("admin", "admin12345");
  const d = await deleteComment(admin, 2); // seed 评论 2 作者 bob
  assert.equal(d.status, 204);
});

test("AC-10: IDOR guard - non-author on deleted comment gets 403, author/admin get 204", async () => {
  const alice = await loginAs("alice", "alice12345");
  const bob = await loginAs("bob", "bob12345");
  const admin = await loginAs("admin", "admin12345");
  // alice 发评论 → alice 删
  const created = (await (
    await postComment(alice, 1, { content: "已删评论" })
  ).json()) as { data: { id: number } };
  await deleteComment(alice, created.data.id);
  // 非作者 bob 对已删评论：403（不是 204/404）
  const d = await deleteComment(bob, created.data.id);
  assert.equal(d.status, 403);
  // 本人 alice 对已删评论：204 幂等
  const again = await deleteComment(alice, created.data.id);
  assert.equal(again.status, 204);
  // admin 对已删评论：204 幂等
  const byAdmin = await deleteComment(admin, created.data.id);
  assert.equal(byAdmin.status, 204);
});

test("AC-11: unknown comment returns 404", async () => {
  const alice = await loginAs("alice", "alice12345");
  const r = await deleteComment(alice, 9999);
  assert.equal(r.status, 404);
  const j = await r.json();
  assert.equal(j.error.code, "COMMENT_NOT_FOUND");
});

test("AC-12: soft-delete keeps row and audit fields in DB", async () => {
  const alice = await loginAs("alice", "alice12345");
  const created = (await (
    await postComment(alice, 2, { content: "留痕验证" })
  ).json()) as { data: { id: number } };
  await deleteComment(alice, created.data.id);
  const db = new DatabaseSync(dbPath);
  const row = db
    .prepare(
      "SELECT content, is_deleted, deleted_by, deleted_at FROM comments WHERE id = ?",
    )
    .get(created.data.id) as {
    content: string;
    is_deleted: number;
    deleted_by: number;
    deleted_at: string;
  };
  db.close();
  assert.equal(row.content, "留痕验证"); // 原文保留库内
  assert.equal(row.is_deleted, 1);
  assert.ok(row.deleted_by > 0);
  assert.ok(row.deleted_at.length > 0);
});

test("AC-13: isolation - alice's comment only deletable by alice or admin; list identical for all", async () => {
  const alice = await loginAs("alice", "alice12345");
  const bob = await loginAs("bob", "bob12345");
  const created = (await (
    await postComment(alice, 1, { content: "隔离测试" })
  ).json()) as { data: { id: number } };
  const byBob = await deleteComment(bob, created.data.id);
  assert.equal(byBob.status, 403);
  const listA = await listComments(1);
  const listB = await listComments(1);
  const guest = await listComments(1);
  assert.equal(listA.status, 200);
  const ja = (await listA.json()) as { data: unknown[] };
  const jb = (await listB.json()) as { data: unknown[] };
  const jg = (await guest.json()) as { data: unknown[] };
  assert.equal(ja.data.length, jb.data.length);
  assert.equal(jb.data.length, jg.data.length);
  stopServer();
});

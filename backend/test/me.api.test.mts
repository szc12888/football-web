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
  const port = String(7300 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "003-me-"));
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
      rmSync(dbPath, { force: true, recursive: true });
    } catch {}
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

test("AC-07: unauthenticated PATCH /api/me/password and /api/me/profile return 401", async () => {
  await startServer();
  try {
    const p = await fetch(`${baseUrl}/api/me/password`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oldPassword: "x", newPassword: "y" }),
    });
    assert.equal(p.status, 401);
    const pr = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: "x" }),
    });
    assert.equal(pr.status, 401);
  } finally {
    stopServer();
  }
});

test("AC-08: wrong old password 401; success then old fails, new works", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");

    const bad = await fetch(`${baseUrl}/api/me/password`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        oldPassword: "wrong",
        newPassword: "newpass12345",
      }),
    });
    assert.equal(bad.status, 401);
    const bb = (await bad.json()) as { error: { code: string } };
    assert.equal(bb.error.code, "INVALID_CREDENTIALS");

    const ok = await fetch(`${baseUrl}/api/me/password`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        oldPassword: "alice12345",
        newPassword: "newpass12345",
      }),
    });
    assert.equal(ok.status, 200);

    const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "alice12345" }),
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "newpass12345" }),
    });
    assert.equal(newLogin.status, 200);
  } finally {
    stopServer();
  }
});

test("AC-09: PATCH /api/me/profile updates nickname", async () => {
  await startServer();
  try {
    const cookie = await loginAs("bob", "bob12345");
    const r = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ nickname: "鲍勃改名" }),
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as { data: { nickname: string } };
    assert.equal(b.data.nickname, "鲍勃改名");
  } finally {
    stopServer();
  }
});

test("AC-04: PATCH /api/me/profile updates bio", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const r = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ bio: "热爱足球十年的老球迷" }),
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as { data: { bio: string | null } };
    assert.equal(b.data.bio, "热爱足球十年的老球迷");
  } finally {
    stopServer();
  }
});

test("AC-04: empty bio clears to null", async () => {
  await startServer();
  try {
    const cookie = await loginAs("bob", "bob12345");
    const set = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ bio: "先写一段简介" }),
    });
    assert.equal(set.status, 200);
    const clear = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ bio: "" }),
    });
    assert.equal(clear.status, 200);
    const b = (await clear.json()) as { data: { bio: string | null } };
    assert.equal(b.data.bio, null);
  } finally {
    stopServer();
  }
});

test("AC-04: bio longer than 200 chars returns 400", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const r = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ bio: "足".repeat(201) }),
    });
    assert.equal(r.status, 400);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "INVALID_QUERY");
  } finally {
    stopServer();
  }
});

test("AC-04: PATCH /api/me/profile updates avatarUrl and null clears", async () => {
  await startServer();
  try {
    const cookie = await loginAs("bob", "bob12345");
    const set = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ avatarUrl: "/uploads/avatar-2-123.jpg" }),
    });
    assert.equal(set.status, 200);
    const setBody = (await set.json()) as {
      data: { avatarUrl: string | null };
    };
    assert.equal(setBody.data.avatarUrl, "/uploads/avatar-2-123.jpg");

    const clear = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ avatarUrl: null }),
    });
    assert.equal(clear.status, 200);
    const clearBody = (await clear.json()) as {
      data: { avatarUrl: string | null };
    };
    assert.equal(clearBody.data.avatarUrl, null);
  } finally {
    stopServer();
  }
});

test("AC-04: avatarUrl longer than 500 chars returns 400", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const r = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ avatarUrl: "a".repeat(501) }),
    });
    assert.equal(r.status, 400);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "INVALID_QUERY");
  } finally {
    stopServer();
  }
});

test("AC-04: non-string bio returns 400", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const r = await fetch(`${baseUrl}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ bio: 123 }),
    });
    assert.equal(r.status, 400);
  } finally {
    stopServer();
  }
});

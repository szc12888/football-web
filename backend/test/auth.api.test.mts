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
  const port = String(7200 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "003-auth-"));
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
  if (!setCookie) return "";
  return setCookie.split(";")[0];
}

test("AC-01: register returns 201 + UserProfile + Set-Cookie sid", async () => {
  await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "newuser1", password: "password12345" }),
    });
    assert.equal(res.status, 201);
    const setCookie = res.headers.get("set-cookie");
    assert.ok(setCookie?.includes("sid="));
    assert.ok(setCookie?.toLowerCase().includes("httponly"));
    const body = (await res.json()) as { data: Record<string, unknown> };
    assert.equal(body.data.username, "newuser1");
    assert.equal(body.data.role, "user");
    assert.equal(body.data.nickname, "newuser1");
    assert.ok(!("passwordHash" in body.data), "must not leak passwordHash");
  } finally {
    stopServer();
  }
});

test("AC-02: duplicate username returns 409 USERNAME_TAKEN", async () => {
  await startServer();
  try {
    await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "password12345" }),
    });
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "password12345" }),
    });
    assert.equal(res.status, 409);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, "USERNAME_TAKEN");
  } finally {
    stopServer();
  }
});

test("AC-03: invalid username and short password return 400", async () => {
  await startServer();
  try {
    const r1 = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "ab", password: "password12345" }),
    });
    assert.equal(r1.status, 400);
    const r2 = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "valid_user", password: "short" }),
    });
    assert.equal(r2.status, 400);
    const b2 = (await r2.json()) as { error: { code: string } };
    assert.equal(b2.error.code, "PASSWORD_TOO_WEAK");
  } finally {
    stopServer();
  }
});

test("AC-04: login success and wrong password return 200/401", async () => {
  await startServer();
  try {
    const ok = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "alice12345" }),
    });
    assert.equal(ok.status, 200);
    assert.ok(ok.headers.get("set-cookie")?.includes("sid="));
    const okBody = (await ok.json()) as { data: { username: string } };
    assert.equal(okBody.data.username, "alice");

    const bad = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "wrong-password" }),
    });
    assert.equal(bad.status, 401);
    const badBody = (await bad.json()) as { error: { code: string } };
    assert.equal(badBody.error.code, "INVALID_CREDENTIALS");

    const ghost = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "ghostuser", password: "anything" }),
    });
    assert.equal(ghost.status, 401);
  } finally {
    stopServer();
  }
});

test("AC-05: /api/auth/me returns 200 with cookie, 401 without", async () => {
  await startServer();
  try {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "alice12345" }),
    });
    const cookie = extractCookie(login.headers.get("set-cookie"));
    assert.ok(cookie);

    const withCookie = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(withCookie.status, 200);
    const wb = (await withCookie.json()) as { data: { username: string } };
    assert.equal(wb.data.username, "alice");

    const noCookie = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(noCookie.status, 401);
    const nb = (await noCookie.json()) as { error: { code: string } };
    assert.equal(nb.error.code, "UNAUTHORIZED");
  } finally {
    stopServer();
  }
});

test("AC-06: logout invalidates cookie, subsequent /api/auth/me returns 401", async () => {
  await startServer();
  try {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "alice12345" }),
    });
    const cookie = extractCookie(login.headers.get("set-cookie"));

    const logout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(logout.status, 204);

    // logout Set-Cookie expires the sid
    const logoutCookie = logout.headers.get("set-cookie");
    assert.ok(logoutCookie?.toLowerCase().includes("expires"));

    // Reuse the same sid cookie → should be invalid now
    const me = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(me.status, 401);
  } finally {
    stopServer();
  }
});

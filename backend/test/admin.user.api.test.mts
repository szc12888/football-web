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
  const port = String(7400 + Math.floor(Math.random() * 999));
  const dbDir = mkdtempSync(join(tmpdir(), "003-admin-"));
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

test("AC-10: unauthenticated 401, non-admin 403", async () => {
  await startServer();
  try {
    const noAuth = await fetch(`${baseUrl}/api/admin/users`);
    assert.equal(noAuth.status, 401);

    const userCookie = await loginAs("alice", "alice12345");
    const nonAdmin = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(nonAdmin.status, 403);
    const b = (await nonAdmin.json()) as { error: { code: string } };
    assert.equal(b.error.code, "FORBIDDEN");
  } finally {
    stopServer();
  }
});

test("AC-11: admin list returns paged users without passwordHash", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await fetch(`${baseUrl}/api/admin/users?page=1&pageSize=10`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: Array<Record<string, unknown>>;
      pagination: { page: number; pageSize: number; total: number };
    };
    assert.equal(b.data.length, 4);
    assert.equal(b.pagination.total, 4);
    for (const u of b.data) {
      assert.ok(!("passwordHash" in u), "must not leak passwordHash");
      assert.ok("role" in u && "isActive" in u);
    }
  } finally {
    stopServer();
  }
});

test("AC-12: role and active filters work", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await fetch(`${baseUrl}/api/admin/users?role=user&active=1`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as {
      data: Array<{ role: string; isActive: boolean }>;
    };
    for (const u of b.data) {
      assert.equal(u.role, "user");
      assert.equal(u.isActive, true);
    }
    // 3 users (alice/bob/carol), admin excluded
    assert.equal(b.data.length, 3);
  } finally {
    stopServer();
  }
});

test("AC-13: admin can change other's role; cannot change own role", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");

    // promote alice to admin
    const r = await fetch(`${baseUrl}/api/admin/users/2`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ role: "admin" }),
    });
    assert.equal(r.status, 200);
    const b = (await r.json()) as { data: { role: string } };
    assert.equal(b.data.role, "admin");

    // admin (id=1) tries to change own role → 403
    const self = await fetch(`${baseUrl}/api/admin/users/1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ role: "user" }),
    });
    assert.equal(self.status, 403);
    const sb = (await self.json()) as { error: { code: string } };
    assert.equal(sb.error.code, "SELF_ROLE_CHANGE_FORBIDDEN");
  } finally {
    stopServer();
  }
});

test("AC-14: admin resets user password; user can login with new password", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await fetch(`${baseUrl}/api/admin/users/3/password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ newPassword: "bob-new-pass" }),
    });
    assert.equal(r.status, 200);

    const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "bob", password: "bob-new-pass" }),
    });
    assert.equal(newLogin.status, 200);

    const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "bob", password: "bob12345" }),
    });
    assert.equal(oldLogin.status, 401);
  } finally {
    stopServer();
  }
});

test("AC-15: deactivating user invalidates existing sessions", async () => {
  await startServer();
  try {
    const userCookie = await loginAs("carol", "carol12345");
    const adminCookie = await loginAs("admin", "admin12345");

    // carol can access /api/auth/me
    const me1 = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(me1.status, 200);

    // admin deactivates carol (id=4)
    const r = await fetch(`${baseUrl}/api/admin/users/4`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(r.status, 200);

    // carol's existing session now invalid
    const me2 = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(me2.status, 401);

    // carol cannot login either
    const loginAttempt = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "carol", password: "carol12345" }),
    });
    assert.equal(loginAttempt.status, 403);
    const la = (await loginAttempt.json()) as { error: { code: string } };
    assert.equal(la.error.code, "USER_INACTIVE");
  } finally {
    stopServer();
  }
});

test("AC-Ad7: target user not found returns 404", async () => {
  await startServer();
  try {
    const adminCookie = await loginAs("admin", "admin12345");
    const r = await fetch(`${baseUrl}/api/admin/users/999`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(r.status, 404);
    const b = (await r.json()) as { error: { code: string } };
    assert.equal(b.error.code, "USER_NOT_FOUND");
  } finally {
    stopServer();
  }
});

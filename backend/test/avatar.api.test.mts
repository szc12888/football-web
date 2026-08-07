import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";

const BACKEND_DIR = join(import.meta.dirname, "..");
const UPLOADS_DIR = join(BACKEND_DIR, "data", "uploads");

let server: ChildProcess | null = null;
let baseUrl = "";
let dbPath = "";

async function startServer(): Promise<void> {
  const port = String(7600 + Math.floor(Math.random() * 199));
  const dbDir = mkdtempSync(join(tmpdir(), "020-avatar-"));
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
  try {
    rmSync(UPLOADS_DIR, { force: true, recursive: true });
  } catch {}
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

async function uploadAvatar(
  cookie: string | null,
  buffer: Buffer,
  mime: string,
  filename: string,
): Promise<Response> {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mime }), filename);
  return fetch(`${baseUrl}/api/me/avatar`, {
    method: "POST",
    headers: cookie ? { Cookie: cookie } : {},
    body: form,
  });
}

test("AC-03: 未登录上传头像返回 401", async () => {
  await startServer();
  try {
    const r = await uploadAvatar(
      null,
      Buffer.from([0xff, 0xd8, 0xff]),
      "image/jpeg",
      "a.jpg",
    );
    assert.equal(r.status, 401);
  } finally {
    stopServer();
  }
});

test("AC-03: 上传 jpg 返回 201，静态服务可访问，avatarUrl 写入 /api/auth/me", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const image = Buffer.from("fake-jpeg-content");
    const r = await uploadAvatar(cookie, image, "image/jpeg", "avatar.jpg");
    assert.equal(r.status, 201);
    const body = (await r.json()) as { data: { avatarUrl: string } };
    assert.match(body.data.avatarUrl, /^\/uploads\/avatar-\d+-\d+\.jpg$/);

    const imageRes = await fetch(`${baseUrl}${body.data.avatarUrl}`);
    assert.equal(imageRes.status, 200);
    assert.ok(
      (imageRes.headers.get("content-type") ?? "").startsWith("image/jpeg"),
    );
    const bytes = await imageRes.arrayBuffer();
    assert.equal(bytes.byteLength, image.length);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as {
      data: { avatarUrl: string | null };
    };
    assert.equal(meBody.data.avatarUrl, body.data.avatarUrl);
  } finally {
    stopServer();
  }
});

test("AC-03: 上传 png 也成功", async () => {
  await startServer();
  try {
    const cookie = await loginAs("bob", "bob12345");
    const r = await uploadAvatar(
      cookie,
      Buffer.from("fake-png"),
      "image/png",
      "b.png",
    );
    assert.equal(r.status, 201);
    const body = (await r.json()) as { data: { avatarUrl: string } };
    assert.match(body.data.avatarUrl, /^\/uploads\/avatar-\d+-\d+\.png$/);
    const imageRes = await fetch(`${baseUrl}${body.data.avatarUrl}`);
    assert.equal(imageRes.status, 200);
    assert.ok(
      (imageRes.headers.get("content-type") ?? "").startsWith("image/png"),
    );
  } finally {
    stopServer();
  }
});

test("AC-03: 缺少 file 字段返回 400", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const form = new FormData();
    form.append("other", "not-a-file");
    const r = await fetch(`${baseUrl}/api/me/avatar`, {
      method: "POST",
      headers: { Cookie: cookie },
      body: form,
    });
    assert.equal(r.status, 400);
    const body = (await r.json()) as { error: { code: string } };
    assert.equal(body.error.code, "INVALID_UPLOAD");
  } finally {
    stopServer();
  }
});

test("AC-03: 非图片 MIME 返回 400", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const r = await uploadAvatar(
      cookie,
      Buffer.from("plain text"),
      "text/plain",
      "x.txt",
    );
    assert.equal(r.status, 400);
    const body = (await r.json()) as { error: { code: string } };
    assert.equal(body.error.code, "INVALID_UPLOAD");
  } finally {
    stopServer();
  }
});

test("AC-03: 超过 2MB 返回 400", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const big = Buffer.alloc(2 * 1024 * 1024 + 1, 1);
    const r = await uploadAvatar(cookie, big, "image/jpeg", "big.jpg");
    assert.equal(r.status, 400);
    const body = (await r.json()) as { error: { code: string } };
    assert.equal(body.error.code, "INVALID_UPLOAD");
  } finally {
    stopServer();
  }
});

test("BR-04: 静态服务路径穿越与白名单防护均 404", async () => {
  await startServer();
  try {
    const traversal = await fetch(`${baseUrl}/uploads/../package.json`);
    assert.equal(traversal.status, 404);
    const encoded = await fetch(
      `${baseUrl}/uploads/avatar-1-2.jpg%2f..%2fpackage.json`,
    );
    assert.equal(encoded.status, 404);
    const wrongName = await fetch(`${baseUrl}/uploads/evil.txt`);
    assert.equal(wrongName.status, 404);
    const missing = await fetch(`${baseUrl}/uploads/avatar-1-2.jpg`);
    assert.equal(missing.status, 404);
    const dotSlash = await fetch(`${baseUrl}/uploads/avatar-1-2.jpg/../x.jpg`);
    assert.equal(dotSlash.status, 404);
  } finally {
    stopServer();
  }
});

test("AC-03: 换头像后旧文件被删除", async () => {
  await startServer();
  try {
    const cookie = await loginAs("alice", "alice12345");
    const first = await uploadAvatar(
      cookie,
      Buffer.from("first"),
      "image/jpeg",
      "1.jpg",
    );
    assert.equal(first.status, 201);
    const firstBody = (await first.json()) as { data: { avatarUrl: string } };

    const second = await uploadAvatar(
      cookie,
      Buffer.from("second"),
      "image/jpeg",
      "2.jpg",
    );
    assert.equal(second.status, 201);
    const secondBody = (await second.json()) as { data: { avatarUrl: string } };
    assert.notEqual(firstBody.data.avatarUrl, secondBody.data.avatarUrl);

    const oldRes = await fetch(`${baseUrl}${firstBody.data.avatarUrl}`);
    assert.equal(oldRes.status, 404);
    const newRes = await fetch(`${baseUrl}${secondBody.data.avatarUrl}`);
    assert.equal(newRes.status, 200);
  } finally {
    stopServer();
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const EXPECTED_TOOLS = [
  "football_list_tournaments",
  "football_get_tournament",
  "football_list_teams",
  "football_get_team",
  "football_list_matches",
  "football_get_match",
  "football_get_standings",
  "football_get_bracket",
  "football_list_players",
  "football_list_comments",
  "football_submit_prediction",
  "football_get_prediction",
  "football_list_my_predictions",
  "football_post_comment",
  "football_add_favorite",
  "football_remove_favorite",
  "football_get_me",
];

let server = null;
let msgId = 0;
const pending = new Map();

function startServer(env = {}) {
  server = spawn(process.execPath, ["scripts/football-mcp.mjs"], {
    cwd: process.cwd(),
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const lines = [];
  server.stdout?.on("data", (chunk) => {
    lines.push(String(chunk));
    let text = lines.join("");
    let idx;
    while ((idx = text.indexOf("\n")) >= 0) {
      const line = text.slice(0, idx);
      text = text.slice(idx + 1);
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
    lines.length = 0;
    lines.push(text);
  });
  server.stderr?.on("data", () => {});
}

function request(method, params) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, resolve);
    server?.stdin?.write(
      JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n",
    );
    const timer = setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`timeout waiting for ${method}`));
      }
    }, 5000);
    // resolve 后清理定时器，避免进程事件循环滞留
    const origResolve = resolve;
    pending.set(id, (msg) => {
      pending.delete(id);
      clearTimeout(timer);
      origResolve(msg);
    });
  });
}

function stopServer() {
  server?.kill("SIGTERM");
  server = null;
}

test("AC-01: tools/list returns exactly the 17 football tools", async () => {
  startServer();
  await request("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  });
  const result = await request("tools/list", {});
  const names = result?.result?.tools.map((t) => t.name) ?? [];
  assert.equal(names.length, 17);
  assert.deepEqual([...names].sort(), [...EXPECTED_TOOLS].sort());
  stopServer();
});

let backend = null;
let backendUrl = "";
let backendDbPath = "";
let backendDbDir = "";
const BACKEND_DIR = join(import.meta.dirname, "..", "backend");

async function startTestBackend() {
  const port = String(8000 + Math.floor(Math.random() * 999));
  backendDbDir = mkdtempSync(join(tmpdir(), "009-mcp-"));
  backendDbPath = join(backendDbDir, "test.sqlite");
  backendUrl = `http://127.0.0.1:${port}`;
  backend = spawn(process.execPath, [join(BACKEND_DIR, "bootstrap.js")], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      COOKIE_SECURE: "false",
      BACKEND_PORT: port,
      DATABASE_PATH: backendDbPath,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  backend.stdout?.on("data", () => {});
  backend.stderr?.on("data", () => {});
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${backendUrl}/api/health`);
      if (r.ok) return backendUrl;
    } catch {}
    await new Promise((res) => setTimeout(res, 150));
  }
  // 健康检查失败：清理子进程防孤立，再抛错
  backend?.kill("SIGTERM");
  backend = null;
  throw new Error("backend did not become healthy");
}

function stopTestBackend() {
  backend?.kill("SIGTERM");
  backend = null;
  if (backendDbDir) {
    try {
      rmSync(backendDbDir, { recursive: true, force: true });
    } catch {}
    backendDbDir = "";
    backendDbPath = "";
  }
}

async function callTool(name, args) {
  const msg = await request("tools/call", { name, arguments: args });
  return msg;
}

test("AC-02: public tools return data from real backend", async () => {
  const url = await startTestBackend();
  startServer({ MCP_BACKEND_URL: url });
  try {
    await request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test", version: "0" },
    });
    const tournaments = await callTool("football_list_tournaments", {});
    assert.equal(tournaments.error, undefined);
    const tournamentsText = tournaments.result?.content?.[0]?.text ?? "";
    assert.ok(Array.isArray(JSON.parse(tournamentsText).data));
    const match = await callTool("football_get_match", { id: 1 });
    assert.ok(
      match.result?.content?.[0]?.text.includes("matchId") ||
        match.result?.content?.[0]?.text.includes("id"),
    );
    const standings = await callTool("football_get_standings", {
      tournamentId: 1,
    });
    assert.ok(
      standings.result?.content?.[0]?.text.includes("rank") ||
        standings.result?.content?.[0]?.text.length > 0,
    );
    const notFound = await callTool("football_get_match", { id: 999 });
    assert.equal(notFound.result?.isError, true);
    assert.ok(notFound.result?.content?.[0]?.text.includes("MATCH_NOT_FOUND"));
    const missingArg = await callTool("football_get_match", {});
    assert.equal(missingArg.result?.isError, true);
  } finally {
    stopServer();
    stopTestBackend();
  }
});

test("AC-07: backend unreachable returns MCP_BACKEND_UNREACHABLE", async () => {
  startServer({ MCP_BACKEND_URL: "http://127.0.0.1:9" });
  try {
    await request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test", version: "0" },
    });
    const res = await callTool("football_list_tournaments", {});
    assert.equal(res.result?.isError, true);
    assert.ok(res.result?.content?.[0]?.text.includes("后端服务不可达"));
  } finally {
    stopServer();
  }
});

test("AC-03: login tools work with lazy auth (alice)", async () => {
  const url = await startTestBackend();
  startServer({
    MCP_BACKEND_URL: url,
    MCP_USERNAME: "alice",
    MCP_PASSWORD: "alice12345",
  });
  await request("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  });
  try {
    const me = await callTool("football_get_me", {});
    assert.equal(me.result?.isError, undefined);
    assert.ok(me.result?.content?.[0]?.text.includes("alice"));
    const prediction = await callTool("football_submit_prediction", {
      matchId: 5,
      homeScore: 2,
      awayScore: 1,
    });
    assert.equal(prediction.result?.isError, undefined);
    const myList = await callTool("football_list_my_predictions", {});
    assert.ok(
      myList.result?.content?.[0]?.text.includes("predictions") ||
        myList.result?.content?.[0]?.text.length > 0,
    );
    const comment = await callTool("football_post_comment", {
      id: 1,
      content: "MCP 测试评论",
    });
    assert.equal(comment.result?.isError, undefined);
    const fav = await callTool("football_add_favorite", {
      type: "match",
      id: 1,
    });
    assert.equal(fav.result?.isError, undefined);
    const favOff = await callTool("football_remove_favorite", {
      type: "match",
      id: 1,
    });
    assert.equal(favOff.result?.isError, undefined);
    const pred2 = await callTool("football_get_prediction", { matchId: 5 });
    assert.ok(pred2.result?.content?.[0]?.text.length > 0);
  } finally {
    stopServer();
    stopTestBackend();
  }
});

test("AC-04: wrong credentials -> MCP_AUTH_FAILED, no infinite retry", async () => {
  const url = await startTestBackend();
  startServer({
    MCP_BACKEND_URL: url,
    MCP_USERNAME: "alice",
    MCP_PASSWORD: "wrongpass",
  });
  await request("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  });
  try {
    const started = Date.now();
    const me = await callTool("football_get_me", {});
    assert.equal(me.result?.isError, true);
    assert.ok(
      me.result?.content?.[0]?.text.includes("MCP_AUTH_FAILED") ||
        me.result?.content?.[0]?.text.includes("登录失败"),
    );
    assert.ok(
      Date.now() - started < 5000,
      "must return quickly, no infinite loop",
    );
  } finally {
    stopServer();
    stopTestBackend();
  }
});

test("AC-10: missing credentials -> MCP_CREDENTIALS_NOT_CONFIGURED, public tools still work", async () => {
  const url = await startTestBackend();
  // 显式清空凭据：本机系统环境变量可能已配置 MCP_USERNAME/MCP_PASSWORD
  // （009 验收时设置），会污染"未配置凭据"场景
  startServer({ MCP_BACKEND_URL: url, MCP_USERNAME: "", MCP_PASSWORD: "" });
  await request("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  });
  try {
    const pub = await callTool("football_list_tournaments", {});
    assert.equal(pub.result?.isError, undefined);
    const me = await callTool("football_get_me", {});
    assert.equal(me.result?.isError, true);
    assert.ok(
      me.result?.content?.[0]?.text.includes(
        "MCP_CREDENTIALS_NOT_CONFIGURED",
      ) || me.result?.content?.[0]?.text.includes("未配置"),
    );
  } finally {
    stopServer();
    stopTestBackend();
  }
});

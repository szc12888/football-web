import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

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
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`timeout waiting for ${method}`));
      }
    }, 5000);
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

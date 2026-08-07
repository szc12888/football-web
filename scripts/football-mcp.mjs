import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const PAGE = {
  page: z.number().int().positive().optional().describe("页码，从 1 开始"),
  pageSize: z
    .number()
    .int()
    .positive()
    .max(100)
    .optional()
    .describe("每页条数，最大 100"),
};
const ID = (name = "id") =>
  z.number().int().positive().describe(`${name}，正整数`);

const BASE_URL = process.env.MCP_BACKEND_URL ?? "http://127.0.0.1:7001";
const USERNAME = process.env.MCP_USERNAME;
const PASSWORD = process.env.MCP_PASSWORD;

let cookie = null;

function mcpError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

async function login() {
  if (!USERNAME || !PASSWORD) {
    throw mcpError(
      "MCP_CREDENTIALS_NOT_CONFIGURED",
      "未配置 MCP_USERNAME/MCP_PASSWORD，无法执行登录操作，请参照 .env.example 配置",
    );
  }
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
  });
  if (!res.ok) {
    throw mcpError(
      "MCP_AUTH_FAILED",
      "登录失败，请检查 MCP_USERNAME/MCP_PASSWORD 配置",
    );
  }
  const setCookie = res.headers.get("set-cookie");
  cookie = setCookie ? setCookie.split(";")[0] : "";
}

async function request(path, { method = "GET", body, auth = false } = {}) {
  const doFetch = async (withCookie) => {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (withCookie) headers["Cookie"] = withCookie;
    return fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  };
  let res = await doFetch(cookie ?? undefined);
  if (res.status === 401 && auth) {
    // 401 重试：清旧 cookie → 重登 → 重试原请求（至多 1 次）
    cookie = null;
    await login();
    res = await doFetch(cookie);
  }
  return res;
}

async function callApi(path, { method = "GET", body, auth = false } = {}) {
  let res;
  try {
    res = await request(path, { method, body, auth });
  } catch (err) {
    if (
      err?.code === "MCP_CREDENTIALS_NOT_CONFIGURED" ||
      err?.code === "MCP_AUTH_FAILED"
    )
      throw err;
    throw mcpError(
      "MCP_BACKEND_UNREACHABLE",
      "后端服务不可达，请确认服务已启动（MCP_BACKEND_URL）",
    );
  }
  if (!res.ok) {
    const envelope = await res.json().catch(() => null);
    const code = envelope?.error?.code ?? `HTTP_${res.status}`;
    const message = envelope?.error?.message ?? "请求失败";
    const requestId = envelope?.error?.requestId ?? "unknown";
    throw mcpError(
      code,
      `调用失败：${message}（错误码 ${code}，requestId ${requestId}）`,
    );
  }
  return res.json().catch(() => null);
}

function wrap(fn) {
  return async (args) => {
    try {
      const data = await fn(args);
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    } catch (err) {
      // 错误码拼入输出文本，便于 Agent 程序化分支（MCP_AUTH_FAILED /
      // MCP_CREDENTIALS_NOT_CONFIGURED / MCP_BACKEND_UNREACHABLE / 后端业务码）
      const code = err?.code ? `（错误码 ${err.code}）` : "";
      return {
        content: [
          { type: "text", text: `${err?.message ?? String(err)}${code}` },
        ],
        isError: true,
      };
    }
  };
}

const server = new McpServer({ name: "football", version: "1.0.0" });

// 公开类 10 工具注册（真实后端调用）
server.registerTool(
  "football_list_tournaments",
  { description: "查询全部赛事列表", inputSchema: {} },
  wrap(async () => callApi("/api/tournaments")),
);

server.registerTool(
  "football_get_tournament",
  { description: "按 ID 查询单个赛事详情", inputSchema: { id: ID() } },
  wrap(async ({ id }) => callApi(`/api/tournaments/${id}`)),
);

server.registerTool(
  "football_list_teams",
  { description: "分页查询球队列表", inputSchema: { ...PAGE } },
  wrap(async (args) => callApi(`/api/teams${toQuery(args)}`)),
);

server.registerTool(
  "football_get_team",
  {
    description: "按 ID 查询球队详情（含赛事归属与球员）",
    inputSchema: { id: ID() },
  },
  wrap(async ({ id }) => callApi(`/api/teams/${id}`)),
);

server.registerTool(
  "football_list_matches",
  {
    description:
      "按条件分页查询比赛列表，支持 tournamentId/teamId/status/stage 过滤。注意：只有未开赛的比赛（status=scheduled 且开赛时间未到）才能预测比分；进行中与已结束的比赛不可预测（预测接口返回 409 PREDICTION_LOCKED）。查找当前可竞猜的比赛时请用 status=scheduled 过滤",
    inputSchema: {
      tournamentId: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("赛事 ID 过滤"),
      teamId: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("球队 ID 过滤（主队或客队）"),
      status: z
        .enum(["scheduled", "in_progress", "finished"])
        .optional()
        .describe("比赛状态"),
      stage: z.string().optional().describe("赛事阶段，如 Group A"),
      ...PAGE,
    },
  },
  wrap(async (args) => callApi(`/api/matches${toQuery(args)}`)),
);

server.registerTool(
  "football_get_match",
  { description: "按 ID 查询单场比赛详情", inputSchema: { id: ID() } },
  wrap(async ({ id }) => callApi(`/api/matches/${id}`)),
);

server.registerTool(
  "football_get_standings",
  {
    description: "查询积分榜（按赛事与小组阶段，两者必填）",
    inputSchema: {
      tournamentId: ID("tournamentId"),
      stage: z.string().describe("小组阶段，如 Group A"),
    },
  },
  wrap(async (args) => callApi(`/api/standings${toQuery(args)}`)),
);

server.registerTool(
  "football_get_bracket",
  {
    description: "查询淘汰赛对阵图（tournamentId 必填）",
    inputSchema: { tournamentId: ID("tournamentId") },
  },
  wrap(async (args) => callApi(`/api/bracket${toQuery(args)}`)),
);

server.registerTool(
  "football_list_players",
  { description: "按球队查询球员名单", inputSchema: { teamId: ID("teamId") } },
  wrap(async ({ teamId }) => callApi(`/api/players${toQuery({ teamId })}`)),
);

server.registerTool(
  "football_list_comments",
  {
    description: "分页查询比赛评论（公开）",
    inputSchema: { id: ID(), ...PAGE },
  },
  wrap(async ({ id, ...rest }) =>
    callApi(`/api/matches/${id}/comments${toQuery(rest)}`),
  ),
);

function toQuery(args) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(args)) {
    if (value !== undefined && value !== null) params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

// 登录类 7 工具注册（懒登录：auth: true → 401 时清 cookie 重登重试 1 次）
server.registerTool(
  "football_submit_prediction",
  {
    description: "提交/修改比分预测（需登录，开赛后锁定返回 409）",
    inputSchema: {
      matchId: ID("matchId"),
      homeScore: z
        .number()
        .int()
        .min(0)
        .max(99)
        .describe("主队预测进球数 0-99"),
      awayScore: z
        .number()
        .int()
        .min(0)
        .max(99)
        .describe("客队预测进球数 0-99"),
    },
  },
  wrap(async ({ matchId, homeScore, awayScore }) =>
    callApi(`/api/me/predictions/${matchId}`, {
      method: "PUT",
      body: { homeScore, awayScore },
      auth: true,
    }),
  ),
);

server.registerTool(
  "football_get_prediction",
  {
    description: "查询我的单场预测结果（需登录，含命中比对）",
    inputSchema: { matchId: ID("matchId") },
  },
  wrap(async ({ matchId }) =>
    callApi(`/api/me/predictions/${matchId}`, { auth: true }),
  ),
);

server.registerTool(
  "football_list_my_predictions",
  {
    description:
      "分页查询我的全部预测（需登录，result 可选过滤 hit/miss/pending）",
    inputSchema: {
      result: z
        .enum(["hit", "miss", "pending"])
        .optional()
        .describe("按预测结果过滤"),
      ...PAGE,
    },
  },
  wrap(async (args) =>
    callApi(`/api/me/predictions${toQuery(args)}`, { auth: true }),
  ),
);

server.registerTool(
  "football_post_comment",
  {
    description: "发布比赛评论（需登录，内容 1-500 字）",
    inputSchema: {
      id: ID(),
      content: z.string().min(1).max(500).describe("评论内容 1-500 字"),
    },
  },
  wrap(async ({ id, content }) =>
    callApi(`/api/matches/${id}/comments`, {
      method: "POST",
      body: { content },
      auth: true,
    }),
  ),
);

server.registerTool(
  "football_add_favorite",
  {
    description: "收藏比赛或球队（需登录，幂等）",
    inputSchema: {
      type: z.enum(["match", "team"]).describe("收藏类型"),
      id: ID(),
    },
  },
  wrap(async ({ type, id }) =>
    callApi(`/api/me/favorites/${type}/${id}`, { method: "PUT", auth: true }),
  ),
);

server.registerTool(
  "football_remove_favorite",
  {
    description: "取消收藏比赛或球队（需登录，幂等）",
    inputSchema: {
      type: z.enum(["match", "team"]).describe("收藏类型"),
      id: ID(),
    },
  },
  wrap(async ({ type, id }) =>
    callApi(`/api/me/favorites/${type}/${id}`, {
      method: "DELETE",
      auth: true,
    }),
  ),
);

server.registerTool(
  "football_get_me",
  { description: "查询当前登录用户信息（需登录）", inputSchema: {} },
  wrap(async () => callApi("/api/auth/me", { auth: true })),
);

await server.connect(new StdioServerTransport());

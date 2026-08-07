import Link from "next/link";
import { CodeBlock } from "@/components/CodeBlock";

const TOOLS: Array<{
  name: string;
  endpoint: string;
  auth: boolean;
  params: string;
}> = [
  {
    name: "football_list_tournaments",
    endpoint: "GET /api/tournaments",
    auth: false,
    params: "无",
  },
  {
    name: "football_get_tournament",
    endpoint: "GET /api/tournaments/{id}",
    auth: false,
    params: "id 必填",
  },
  {
    name: "football_list_teams",
    endpoint: "GET /api/teams",
    auth: false,
    params: "page/pageSize 可选",
  },
  {
    name: "football_get_team",
    endpoint: "GET /api/teams/{id}",
    auth: false,
    params: "id 必填",
  },
  {
    name: "football_list_matches",
    endpoint: "GET /api/matches",
    auth: false,
    params:
      "tournamentId/teamId/status/stage/page 可选；可竞猜（未开赛）比赛请用 status=scheduled 过滤，进行中/已结束不可预测（409）",
  },
  {
    name: "football_get_match",
    endpoint: "GET /api/matches/{id}",
    auth: false,
    params: "id 必填；返回含加时最终比分与点球信息（penalty* 字段）",
  },
  {
    name: "football_get_standings",
    endpoint: "GET /api/standings",
    auth: false,
    params: "tournamentId、stage 必填",
  },
  {
    name: "football_get_bracket",
    endpoint: "GET /api/bracket",
    auth: false,
    params: "tournamentId 必填",
  },
  {
    name: "football_list_players",
    endpoint: "GET /api/players",
    auth: false,
    params: "teamId 必填",
  },
  {
    name: "football_list_comments",
    endpoint: "GET /api/matches/{id}/comments",
    auth: false,
    params: "id 必填，page 可选",
  },
  {
    name: "football_submit_prediction",
    endpoint: "PUT /api/me/predictions/{matchId}",
    auth: true,
    params: "matchId、homeScore/awayScore(0-99) 必填",
  },
  {
    name: "football_get_prediction",
    endpoint: "GET /api/me/predictions/{matchId}",
    auth: true,
    params: "matchId 必填",
  },
  {
    name: "football_list_my_predictions",
    endpoint: "GET /api/me/predictions",
    auth: true,
    params: "result(hit/miss/pending)、page 可选",
  },
  {
    name: "football_post_comment",
    endpoint: "POST /api/matches/{id}/comments",
    auth: true,
    params: "id、content(1-500) 必填",
  },
  {
    name: "football_add_favorite",
    endpoint: "PUT /api/me/favorites/{type}/{id}",
    auth: true,
    params: "type(match/team)、id 必填",
  },
  {
    name: "football_remove_favorite",
    endpoint: "DELETE /api/me/favorites/{type}/{id}",
    auth: true,
    params: "type(match/team)、id 必填",
  },
  {
    name: "football_get_me",
    endpoint: "GET /api/auth/me",
    auth: true,
    params: "无",
  },
];

const EXAMPLES = [
  {
    q: "查一下 2026 世界杯的积分榜",
    tool: 'football_get_standings（tournamentId=2, stage="Group A"）',
  },
  { q: "巴西队有哪些球员", tool: "football_list_players（teamId=11）" },
  {
    q: "帮我预测红狼对蓝鹰 2:1",
    tool: "football_submit_prediction（matchId=1, homeScore=2, awayScore=1）",
  },
  {
    q: "发布评论：这场踢得漂亮",
    tool: 'football_post_comment（id=1, content="这场踢得漂亮"）',
  },
];

const BUSINESS_ERRORS = [
  ["MATCH_NOT_FOUND", "404", "比赛不存在"],
  ["INVALID_QUERY", "400", "参数非法"],
  ["PREDICTION_LOCKED", "409", "比赛已开始，预测已锁定"],
  ["COMMENT_NOT_FOUND", "404", "评论不存在"],
  ["FORBIDDEN", "403", "无权限（如删除他人评论）"],
  ["UNAUTHORIZED", "401", "未登录"],
];

const MCP_ERRORS = [
  [
    "MCP_CREDENTIALS_NOT_CONFIGURED",
    "未配置 MCP_USERNAME/MCP_PASSWORD，登录类工具不可用",
  ],
  ["MCP_AUTH_FAILED", "登录失败（凭据错误），重试有上限不会无限循环"],
  ["MCP_BACKEND_UNREACHABLE", "后端服务不可达，请确认服务已启动"],
];

export const metadata = {
  title: "MCP 接入 · 赛事平台",
};

export default function HelpMcpPage() {
  return (
    <main className="mx-auto max-w-[1080px] px-5 pb-12 pt-7 sm:px-6">
      <nav className="mb-4 text-sm text-slate-500 dark:text-slate-400">
        <Link
          href="/help"
          className="font-medium text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
        >
          帮助中心
        </Link>
        <span aria-hidden="true" className="mx-2">
          /
        </span>
        <span>MCP 接入</span>
      </nav>

      <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
        MCP 服务器接入
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">
        MCP（Model Context Protocol）让 AI 客户端通过标准化工具调用本平台 API。
        平台已封装 17 个工具（浏览 + 预测 + 评论 + 收藏），支持
        opencode、WorkBuddy 等客户端。 比赛数据为 2026
        世界杯真实赛果：比分均为含加时的最终比分，点球大战单独记录 （penalty*
        字段，仅点球决胜场次）。
      </p>

      <section className="mt-7 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
        <div className="px-6 pb-6 pt-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            1. 前置条件
          </h2>
          <ul className="mt-3 space-y-1.5 text-[13px] text-slate-600 dark:text-slate-300">
            <li>Node.js &gt;= 24（运行 MCP server 与后端）</li>
            <li>
              后端服务已启动（健康检查{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-slate-800">
                GET /api/health
              </code>
              ，默认 :7001）
            </li>
            <li>
              仓库根目录执行{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-slate-800">
                npm install
              </code>
              （含 @modelcontextprotocol/sdk）
            </li>
          </ul>
        </div>
      </section>

      <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
        <div className="px-6 pb-6 pt-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            2. 凭据配置
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
            登录类工具（预测 / 评论 /
            收藏）需要账号凭据，通过环境变量注入（示例值仅限演示环境）：
          </p>
          <div className="mt-3">
            <CodeBlock
              title=".env / 系统环境变量"
              code={
                "MCP_BACKEND_URL=http://127.0.0.1:7001\nMCP_USERNAME=alice\nMCP_PASSWORD=alice12345"
              }
            />
          </div>
          <p className="mt-2 text-[13px] text-slate-500 dark:text-slate-400">
            未配置凭据时：浏览类工具照常可用，登录类工具返回{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-slate-800">
              MCP_CREDENTIALS_NOT_CONFIGURED
            </code>
            。
          </p>
        </div>
      </section>

      <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
        <div className="px-6 pb-6 pt-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            3. 客户端配置
          </h2>
          <p className="mt-2 text-[13px] text-slate-500 dark:text-slate-400">
            凭据一律通过环境变量注入（
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-slate-800">
              MCP_BACKEND_URL
            </code>
            、
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-slate-800">
              MCP_USERNAME
            </code>
            、
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-slate-800">
              MCP_PASSWORD
            </code>
            ），配置中禁止写死账号密码。不同客户端的插值语法不同，按你的客户端选一段：
          </p>
          <div className="mt-3 space-y-4">
            <div>
              <p className="mb-1.5 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                opencode（语法{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] dark:bg-slate-800">
                  {"{env:VAR}"}
                </code>
                ；合并进 opencode.json，完整示例见
                docs/agent/opencode.football.example.json）
              </p>
              <CodeBlock
                title="opencode.json"
                code={`"football": {
  "type": "local",
  "command": ["node", "scripts/football-mcp.mjs"],
  "enabled": true,
  "environment": {
    "MCP_BACKEND_URL": "http://127.0.0.1:7001",
    "MCP_USERNAME": "{env:MCP_USERNAME}",
    "MCP_PASSWORD": "{env:MCP_PASSWORD}"
  }
}`}
              />
            </div>
            <div>
              <p className="mb-1.5 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                Claude Code（语法{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] dark:bg-slate-800">
                  {"${VAR}"}
                </code>
                ；写入项目根 .mcp.json）
              </p>
              <CodeBlock
                title=".mcp.json"
                code={`{
  "mcpServers": {
    "football": {
      "type": "stdio",
      "command": "node",
      "args": ["scripts/football-mcp.mjs"],
      "env": {
        "MCP_BACKEND_URL": "http://127.0.0.1:7001",
        "MCP_USERNAME": "\${MCP_USERNAME}",
        "MCP_PASSWORD": "\${MCP_PASSWORD}"
      }
    }
  }
}`}
              />
            </div>
            <div>
              <p className="mb-1.5 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                Codex（语法{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] dark:bg-slate-800">
                  {"${VAR}"}
                </code>
                ；写入 ~/.codex/config.toml）
              </p>
              <CodeBlock
                title="config.toml"
                code={`[mcp_servers.football]
command = "node"
args = ["scripts/football-mcp.mjs"]
env = { MCP_BACKEND_URL = "http://127.0.0.1:7001", MCP_USERNAME = "\${MCP_USERNAME}", MCP_PASSWORD = "\${MCP_PASSWORD}" }`}
              />
            </div>
          </div>
          <p className="mt-2 text-[13px] text-slate-500 dark:text-slate-400">
            WorkBuddy 或其他 MCP 客户端：添加 stdio server，命令{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-slate-800">
              node scripts/football-mcp.mjs
            </code>
            ，工作目录为仓库根，注入上述三个环境变量（按该客户端的环境变量展开语法）。重启客户端后工具列表出现{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-slate-800">
              football_*
            </code>{" "}
            系列 17 个工具。
          </p>
        </div>
      </section>

      <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
        <div className="px-6 pb-6 pt-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            4. 工具清单（17 个）
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <th className="py-2 pr-3 font-semibold">工具名</th>
                  <th className="py-2 pr-3 font-semibold">HTTP 接口</th>
                  <th className="py-2 pr-3 font-semibold">鉴权</th>
                  <th className="py-2 font-semibold">参数</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {TOOLS.map((tool) => (
                  <tr key={tool.name}>
                    <td className="py-2 pr-3 font-mono text-[12px] text-slate-900 dark:text-white">
                      {tool.name}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[12px] text-slate-500 dark:text-slate-400">
                      {tool.endpoint}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          tool.auth
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
                            : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                        }`}
                      >
                        {tool.auth ? "登录" : "公开"}
                      </span>
                    </td>
                    <td className="py-2 text-slate-600 dark:text-slate-300">
                      {tool.params}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
        <div className="px-6 pb-6 pt-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            5. 自然语言调用示例
          </h2>
          <ul className="mt-3 space-y-2">
            {EXAMPLES.map((example) => (
              <li
                key={example.q}
                className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800"
              >
                <p className="text-[13px] font-medium text-slate-900 dark:text-white">
                  「{example.q}」
                </p>
                <p className="mt-1 font-mono text-[12px] text-emerald-700 dark:text-emerald-400">
                  → {example.tool}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
        <div className="px-6 pb-6 pt-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            6. 错误码说明
          </h2>
          <p className="mt-2 text-[13px] text-slate-500 dark:text-slate-400">
            调用失败时返回{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-slate-800">
              isError: true
            </code>
            ，文本格式：
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-slate-800">
              调用失败：{`{message}（错误码 {code}，requestId {requestId}）`}
            </code>
            。
          </p>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                业务错误码
              </h3>
              <table className="mt-2 w-full text-left text-[13px]">
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {BUSINESS_ERRORS.map(([code, status, desc]) => (
                    <tr key={code}>
                      <td className="py-1.5 pr-3 font-mono text-[12px] text-slate-900 dark:text-white">
                        {code}
                      </td>
                      <td className="py-1.5 pr-3 text-slate-500 dark:text-slate-400">
                        {status}
                      </td>
                      <td className="py-1.5 text-slate-600 dark:text-slate-300">
                        {desc}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                MCP 错误码
              </h3>
              <table className="mt-2 w-full text-left text-[13px]">
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {MCP_ERRORS.map(([code, desc]) => (
                    <tr key={code}>
                      <td className="py-1.5 pr-3 font-mono text-[12px] text-slate-900 dark:text-white">
                        {code}
                      </td>
                      <td className="py-1.5 text-slate-600 dark:text-slate-300">
                        {desc}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
        <div className="px-6 pb-6 pt-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            7. 安全边界
          </h2>
          <ul className="mt-3 space-y-1.5 text-[13px] text-slate-600 dark:text-slate-300">
            <li>
              零凭据字面量：MCP server
              源码与配置文件不含密码，凭据仅经环境变量注入
            </li>
            <li>登录重试有上限：401 后自动重登并重试一次，不会无限循环</li>
            <li>
              错误信息只含业务 message、错误码与 requestId，不泄露服务端堆栈
            </li>
            <li>MCP 仅映射现有 HTTP 契约权限，不提供管理员写操作工具</li>
          </ul>
        </div>
      </section>
    </main>
  );
}

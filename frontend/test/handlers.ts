import { http, HttpResponse } from "msw";
import type { Match } from "@/lib/types";
import { SAMPLE_MATCHES, SAMPLE_TEAMS, SAMPLE_TOURNAMENT } from "./sample-data";

// jsdom 中组件用相对路径 fetch（解析为 `http://localhost/api/...`），
// 契约测试等场景可能用绝对 `http://localhost:7001/api/...`。
// 统一用 `*/api/...` 通配前缀，任意 host 都能命中（msw 的 `*` 匹配主机名部分）。
function paged(matches: Match[], page: number, pageSize: number) {
  const start = (page - 1) * pageSize;
  return HttpResponse.json({
    data: matches.slice(start, start + pageSize),
    pagination: { page, pageSize, total: matches.length },
  });
}

export const handlers = [
  http.get("*/api/tournaments", () =>
    HttpResponse.json({ data: [SAMPLE_TOURNAMENT] }),
  ),
  http.get("*/api/tournaments/stages", () =>
    HttpResponse.json({
      data: Array.from(
        new Set(SAMPLE_MATCHES.map((m) => m.stage).filter(Boolean)),
      ).sort(),
    }),
  ),
  http.get("*/api/tournaments/:id", ({ params }) => {
    const id = Number(params.id);
    if (id !== 1)
      return HttpResponse.json(
        { error: { code: "TOURNAMENT_NOT_FOUND", message: "赛事不存在" } },
        { status: 404 },
      );
    return HttpResponse.json({ data: SAMPLE_TOURNAMENT });
  }),
  http.get("*/api/tournaments/:id/teams", () =>
    HttpResponse.json({
      data: SAMPLE_TEAMS,
      pagination: { page: 1, pageSize: 100, total: SAMPLE_TEAMS.length },
    }),
  ),
  http.get("*/api/teams/:id", ({ params }) => {
    const t = SAMPLE_TEAMS.find((x) => x.id === Number(params.id));
    if (!t)
      return HttpResponse.json(
        { error: { code: "TEAM_NOT_FOUND", message: "球队不存在" } },
        { status: 404 },
      );
    return HttpResponse.json({ data: t });
  }),
  http.get("*/api/standings", () => HttpResponse.json({ data: [] })),
  http.get("*/api/matches", ({ request }) => {
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const tournamentId = url.searchParams.get("tournamentId");
    const teamId = url.searchParams.get("teamId");
    const page = Number(url.searchParams.get("page") ?? "1");
    const pageSize = Math.min(
      Number(url.searchParams.get("pageSize") ?? "20"),
      100,
    );
    let list = SAMPLE_MATCHES;
    if (tournamentId)
      list = list.filter((m) => m.tournamentId === Number(tournamentId));
    if (teamId)
      list = list.filter(
        (m) =>
          m.homeTeamId === Number(teamId) || m.awayTeamId === Number(teamId),
      );
    if (
      status &&
      status !== "scheduled" &&
      status !== "in_progress" &&
      status !== "finished"
    ) {
      return HttpResponse.json(
        { error: { code: "INVALID_QUERY", message: "status 非法" } },
        { status: 400 },
      );
    }
    if (status) list = list.filter((m) => m.status === status);
    return paged(list, page, pageSize);
  }),
  http.get("*/api/matches/:id", ({ params }) => {
    const m = SAMPLE_MATCHES.find((x) => x.id === Number(params.id));
    if (!m)
      return HttpResponse.json(
        { error: { code: "MATCH_NOT_FOUND", message: "比赛不存在" } },
        { status: 404 },
      );
    return HttpResponse.json({ data: m });
  }),
  http.get("*/api/matches/:id/comments", () =>
    HttpResponse.json({
      data: [],
      pagination: { page: 1, pageSize: 10, total: 0 },
    }),
  ),
];

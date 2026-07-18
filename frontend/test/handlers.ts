import { http, HttpResponse } from "msw";
import type { Match } from "@/lib/types";
import { SAMPLE_MATCHES, SAMPLE_TEAMS, SAMPLE_TOURNAMENT } from "./sample-data";

// In jsdom tests `@/lib/config`'s `API_BASE` evaluates to `""` (window exists),
// which yields a relative path that msw cannot match against the absolute
// fetch URLs used by tests. Use a test-local absolute base so handlers
// always intercept `http://localhost:7001/api/...` requests. The production
// config ternary is intentionally left untouched.
const API_BASE = process.env.BACKEND_INTERNAL_URL ?? "http://localhost:7001";

function paged(matches: Match[], page: number, pageSize: number) {
  const start = (page - 1) * pageSize;
  return HttpResponse.json({
    data: matches.slice(start, start + pageSize),
    pagination: { page, pageSize, total: matches.length },
  });
}

export const handlers = [
  http.get(`${API_BASE}/api/tournaments`, () =>
    HttpResponse.json({ data: [SAMPLE_TOURNAMENT] }),
  ),
  http.get(`${API_BASE}/api/tournaments/:id`, ({ params }) => {
    const id = Number(params.id);
    if (id !== 1)
      return HttpResponse.json(
        { error: { code: "TOURNAMENT_NOT_FOUND", message: "赛事不存在" } },
        { status: 404 },
      );
    return HttpResponse.json({ data: SAMPLE_TOURNAMENT });
  }),
  http.get(`${API_BASE}/api/teams/:id`, ({ params }) => {
    const t = SAMPLE_TEAMS.find((x) => x.id === Number(params.id));
    if (!t)
      return HttpResponse.json(
        { error: { code: "TEAM_NOT_FOUND", message: "球队不存在" } },
        { status: 404 },
      );
    return HttpResponse.json({ data: t });
  }),
  http.get(`${API_BASE}/api/matches`, ({ request }) => {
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
  http.get(`${API_BASE}/api/matches/:id`, ({ params }) => {
    const m = SAMPLE_MATCHES.find((x) => x.id === Number(params.id));
    if (!m)
      return HttpResponse.json(
        { error: { code: "MATCH_NOT_FOUND", message: "比赛不存在" } },
        { status: 404 },
      );
    return HttpResponse.json({ data: m });
  }),
];

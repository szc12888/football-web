import { Controller, Get, Inject, Param, Query } from "@midwayjs/core";
import { MatchService } from "../entity/match.service";
import { TeamService } from "../entity/team.service";
import { TournamentService } from "../entity/tournament.service";
import { QualifiedTeamsService } from "../service/qualified-teams.service";
import { invalidQuery } from "../utils/http-error";
import { MatchStatus } from "../interface";

@Controller("/api")
export class BrowseController {
  @Inject()
  tournamentService: TournamentService;
  @Inject()
  teamService: TeamService;
  @Inject()
  matchService: MatchService;
  @Inject()
  qualifiedTeamsService: QualifiedTeamsService;

  @Get("/tournaments")
  async listTournaments(@Query("q") q?: string) {
    return { data: this.tournamentService.list(q?.trim() || undefined) };
  }

  /** 017b BR-03：晋级候选过滤（公开）。stage 缺省或非法轮次 → 空候选。 */
  @Get("/tournaments/:id/qualified-teams")
  async getQualifiedTeams(
    @Param() params: { id: string },
    @Query("stage") stage?: string,
  ) {
    const id = parseId(params.id, "赛事");
    const s = (stage ?? "").trim();
    if (!s) return { data: { teams: [], pendingCount: 0, pendingMessage: "" } };
    return {
      data: this.qualifiedTeamsService.qualifiedTeams(id, s),
    };
  }

  @Get("/tournaments/:id")
  async getTournament(@Param() params: { id: string }) {
    return {
      data: this.tournamentService.findById(parseId(params.id, "赛事")),
    };
  }

  @Get("/tournaments/:id/teams")
  async listTournamentTeams(
    @Param() params: { id: string },
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    const id = parseId(params.id, "赛事");
    const filters = parseTeamFilters(query);
    return this.tournamentService.findTeamsByTournament(
      id,
      filters.page,
      filters.pageSize,
    );
  }

  @Get("/teams")
  async listTeams(
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    return this.teamService.list(parseTeamFilters(query));
  }

  @Get("/teams/:id")
  async getTeam(@Param() params: { id: string }) {
    return { data: this.teamService.findDetail(parseId(params.id, "球队")) };
  }

  @Get("/players")
  async listPlayers(
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    // 018 BR-07：teamId 单独 → 关联行列表（不去重）；tournamentId 须与 teamId 同传；
    // 均未传 → 档案列表（q 可选，每档案强制携带完整 summary）。
    const teamIdRaw = single(query, "teamId");
    const tournamentIdRaw = single(query, "tournamentId");
    if (teamIdRaw !== undefined) {
      const teamId = parseId(teamIdRaw, "teamId");
      let tournamentId: number | undefined;
      if (tournamentIdRaw !== undefined) {
        tournamentId = parseId(tournamentIdRaw, "tournamentId");
      }
      const qRaw = single(query, "q");
      const q = qRaw === undefined || qRaw === "" ? undefined : qRaw;
      // teamId + q：该队球员按名字过滤（首发编辑器"该队搜索复用"）
      return {
        data: this.teamService.listPlayerLinks(teamId, tournamentId, q),
      };
    }
    if (tournamentIdRaw !== undefined)
      throw invalidQuery("tournamentId 需与 teamId 同传");
    // 019a BR-02：档案模式分页（q 可选），信封 { data, pagination }
    return this.teamService.listPlayerProfiles(parseTeamFilters(query));
  }

  /** 019a BR-03：球员档案详情（公开）；不存在 404 PLAYER_NOT_FOUND。 */
  @Get("/players/:id")
  async getPlayer(@Param() params: { id: string }) {
    return {
      data: this.teamService.findPlayerProfile(parseId(params.id, "球员")),
    };
  }

  @Get("/matches")
  async listMatches(
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    return this.matchService.list(parseMatchFilters(query));
  }

  @Get("/matches/:id")
  async getMatch(@Param() params: { id: string }) {
    return { data: this.matchService.findById(parseId(params.id, "比赛")) };
  }
}

function parseId(raw: string, label: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw invalidQuery(`${label} id 必须为正整数`);
  }
  return n;
}

function single(
  query: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const v = query[key];
  return Array.isArray(v) ? v[0] : v;
}

function parseMatchFilters(
  query: Record<string, string | string[] | undefined>,
) {
  const pageRaw = single(query, "page");
  const pageSizeRaw = single(query, "pageSize");
  const page = pageRaw === undefined ? 1 : Number(pageRaw);
  const pageSize = pageSizeRaw === undefined ? 20 : Number(pageSizeRaw);
  if (!Number.isInteger(page) || page < 1)
    throw invalidQuery("page 必须为正整数");
  if (!Number.isInteger(pageSize) || pageSize < 1)
    throw invalidQuery("pageSize 必须为正整数");

  const tournamentIdRaw = single(query, "tournamentId");
  const teamIdRaw = single(query, "teamId");
  const statusRaw = single(query, "status");
  const stageRaw = single(query, "stage");
  const idRaw = single(query, "id");

  const tournamentId =
    tournamentIdRaw === undefined ? undefined : Number(tournamentIdRaw);
  const teamId = teamIdRaw === undefined ? undefined : Number(teamIdRaw);
  const status =
    statusRaw === undefined ? undefined : (statusRaw as MatchStatus);
  const stage = stageRaw === undefined ? undefined : stageRaw;
  const id = idRaw === undefined ? undefined : Number(idRaw);

  return { id, tournamentId, teamId, status, stage, page, pageSize };
}

function parseTeamFilters(
  query: Record<string, string | string[] | undefined>,
): { page: number; pageSize: number; q?: string } {
  const pageRaw = single(query, "page");
  const pageSizeRaw = single(query, "pageSize");
  const page = pageRaw === undefined ? 1 : Number(pageRaw);
  const pageSize = pageSizeRaw === undefined ? 20 : Number(pageSizeRaw);
  if (!Number.isInteger(page) || page < 1)
    throw invalidQuery("page 必须为正整数");
  if (!Number.isInteger(pageSize) || pageSize < 1)
    throw invalidQuery("pageSize 必须为正整数");
  const qRaw = single(query, "q");
  const q = qRaw === undefined || qRaw === "" ? undefined : qRaw;
  return { page, pageSize, q };
}

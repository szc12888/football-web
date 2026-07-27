import { Controller, Get, Inject, Query } from "@midwayjs/core";
import { StandingsService } from "../service/standings.service";
import { invalidQuery } from "../utils/http-error";

function single(
  query: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const v = query[key];
  return Array.isArray(v) ? v[0] : v;
}

@Controller("/api")
export class StandingsController {
  @Inject()
  standingsService: StandingsService;

  @Get("/standings")
  async getStandings(
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    const rawTid = single(query, "tournamentId");
    const stage = single(query, "stage");
    if (!rawTid) throw invalidQuery("tournamentId 必填");
    const tournamentId = Number(rawTid);
    if (!Number.isInteger(tournamentId) || tournamentId < 1)
      throw invalidQuery("tournamentId 必须为正整数");
    if (!stage) throw invalidQuery("stage 必填");
    return { data: this.standingsService.calculate(tournamentId, stage) };
  }

  @Get("/tournaments/stages")
  async getStages(
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    const rawTid = single(query, "tournamentId");
    if (!rawTid) throw invalidQuery("tournamentId 必填");
    const tournamentId = Number(rawTid);
    if (!Number.isInteger(tournamentId) || tournamentId < 1)
      throw invalidQuery("tournamentId 必须为正整数");
    const db = this.standingsService.database.database;
    const rows = db
      .prepare(
        "SELECT DISTINCT stage FROM matches WHERE tournament_id = ? ORDER BY stage",
      )
      .all(tournamentId) as { stage: string }[];
    return { data: rows.map((r) => r.stage) };
  }
}

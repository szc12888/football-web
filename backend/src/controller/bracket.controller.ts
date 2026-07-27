import { Controller, Get, Inject, Query } from "@midwayjs/core";
import { BracketService } from "../service/bracket.service";
import { invalidQuery } from "../utils/http-error";

function single(
  query: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const v = query[key];
  return Array.isArray(v) ? v[0] : v;
}

@Controller("/api")
export class BracketController {
  @Inject()
  bracketService: BracketService;

  @Get("/bracket")
  async getBracket(
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    const rawTid = single(query, "tournamentId");
    if (!rawTid) throw invalidQuery("tournamentId 必填");
    const tournamentId = Number(rawTid);
    if (!Number.isInteger(tournamentId) || tournamentId < 1)
      throw invalidQuery("tournamentId 必须为正整数");
    return { data: this.bracketService.build(tournamentId) };
  }
}

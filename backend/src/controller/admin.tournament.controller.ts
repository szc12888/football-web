import { Body, Controller, Inject, Post } from "@midwayjs/core";
import {
  TournamentAdminService,
  TournamentCreateInput,
} from "../service/tournament.admin.service";
import { type AuthedContext, requireRole } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";

function parseName(raw: unknown): string {
  if (typeof raw !== "string") throw invalidQuery("name 必须为字符串");
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 100)
    throw invalidQuery("赛事名需 1-100 字符");
  return trimmed;
}

function parseOptionalString(
  raw: unknown,
  label: string,
  maxLen: number,
): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") throw invalidQuery(`${label} 必须为字符串`);
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > maxLen)
    throw invalidQuery(`${label} 不能超过 ${maxLen} 字符`);
  return trimmed;
}

function parseTournamentCreateInput(body: unknown): TournamentCreateInput {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const result: TournamentCreateInput = { name: parseName(b.name) };
  const year = parseOptionalString(b.year, "year", 100);
  if (year !== null) result.year = year;
  const country = parseOptionalString(b.country, "country", 100);
  if (country !== null) result.country = country;
  return result;
}

@Controller("/api/admin/tournaments")
export class AdminTournamentController {
  @Inject()
  tournamentAdminService: TournamentAdminService;

  @Post("/")
  async create(ctx: AuthedContext, @Body() body: unknown) {
    requireRole(ctx, "admin");
    ctx.status = 201;
    return {
      data: this.tournamentAdminService.createTournament(
        parseTournamentCreateInput(body),
      ),
    };
  }
}

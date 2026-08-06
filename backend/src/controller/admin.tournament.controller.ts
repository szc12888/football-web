import {
  Body,
  Controller,
  Del,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
} from "@midwayjs/core";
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

function parseTeamIds(body: unknown): number[] {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.teamIds)) throw invalidQuery("teamIds 必须为数组");
  const ids: number[] = [];
  for (const item of b.teamIds) {
    if (!Number.isInteger(item) || (item as number) < 1)
      throw invalidQuery("teamIds 元素必须为正整数");
    ids.push(item as number);
  }
  return Array.from(new Set(ids));
}

function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) throw invalidQuery("id 必须为正整数");
  return id;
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

  /** 017b BR-05：该赛事已选球队（admin）。 */
  @Get("/:id/teams")
  async listTeams(ctx: AuthedContext, @Param("id") id: string) {
    requireRole(ctx, "admin");
    return {
      data: this.tournamentAdminService.listTournamentTeams(parseId(id)),
    };
  }

  /** 017b BR-05：全量替换赛事球队；移除被比赛引用的球队 → 409 TEAM_IN_USE。 */
  @Put("/:id/teams")
  async replaceTeams(
    ctx: AuthedContext,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    requireRole(ctx, "admin");
    return {
      data: this.tournamentAdminService.replaceTournamentTeams(
        parseId(id),
        parseTeamIds(body),
      ),
    };
  }

  /** 删除赛事（admin）：清理该赛事全部比赛数据与关联行，不影响球队/球员档案。 */
  @Del("/:id")
  async remove(ctx: AuthedContext, @Param("id") id: string) {
    requireRole(ctx, "admin");
    this.tournamentAdminService.removeTournament(parseId(id));
    ctx.status = 204;
    return null;
  }

  /** 部分更新赛事（admin）：name/year/country；改名撞名 409。 */
  @Patch("/:id")
  async update(
    ctx: AuthedContext,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    requireRole(ctx, "admin");
    const input = parseTournamentUpdateInput(body);
    return {
      data: this.tournamentAdminService.updateTournament(parseId(id), input),
    };
  }
}

function parseTournamentUpdateInput(
  body: unknown,
): Partial<TournamentCreateInput> {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  if (b.name === undefined && b.year === undefined && b.country === undefined)
    throw invalidQuery("至少传一个字段");
  const result: Partial<TournamentCreateInput> = {};
  if (b.name !== undefined) result.name = parseName(b.name);
  const year =
    b.year === undefined ? undefined : parseOptionalString(b.year, "year", 100);
  if (year !== undefined) result.year = year ?? undefined;
  const country =
    b.country === undefined
      ? undefined
      : parseOptionalString(b.country, "country", 100);
  if (country !== undefined) result.country = country ?? undefined;
  return result;
}

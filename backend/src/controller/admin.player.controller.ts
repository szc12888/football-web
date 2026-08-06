import {
  Body,
  Controller,
  Del,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from "@midwayjs/core";
import {
  PlayerAdminService,
  PlayerCreateInput,
  PlayerUpdateInput,
} from "../service/player.admin.service";
import { type AuthedContext, requireRole } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";
import type { PlayerPosition } from "../interface";

const POSITIONS = new Set(["GK", "DF", "MF", "FW"]);

function parsePlayerId(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("球员 id 必须为正整数");
  return n;
}

function parseLinkId(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("linkId 必须为正整数");
  return n;
}

function parseTeamId(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("teamId 必须为正整数");
  return n;
}

function parseTournamentId(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1)
    throw invalidQuery("tournamentId 必须为正整数");
  return n;
}

function parseProfileId(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1)
    throw invalidQuery("playerId 必须为正整数");
  return n;
}

function parseName(raw: unknown): string {
  if (typeof raw !== "string") throw invalidQuery("name 必须为字符串");
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 100)
    throw invalidQuery("球员名需 1-100 字符");
  return trimmed;
}

function parsePosition(raw: unknown): PlayerPosition {
  if (typeof raw !== "string" || !POSITIONS.has(raw))
    throw invalidQuery("position 必须为 GK/DF/MF/FW");
  return raw as PlayerPosition;
}

function parseNumber(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 1 || raw > 99)
    throw invalidQuery("number 必须为 1-99 整数");
  return raw;
}

function parseIsStarter(raw: unknown): boolean {
  if (typeof raw !== "boolean") throw invalidQuery("isStarter 必须为布尔");
  return raw;
}

/** 019b BR-08：photoUrl 可选、不校验格式（null 清除照片，>500 字符拒绝）。 */
function parsePhotoUrl(raw: unknown): string | null {
  if (raw === null) return null;
  if (typeof raw !== "string")
    throw invalidQuery("photoUrl 必须为字符串或 null");
  if (raw.length > 500) throw invalidQuery("photoUrl 不能超过 500 字符");
  return raw;
}

function parsePlayerCreateInput(body: unknown): PlayerCreateInput {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const result: PlayerCreateInput = {
    tournamentId: parseTournamentId(b.tournamentId),
    teamId: parseTeamId(b.teamId),
    name: parseName(b.name),
    position: parsePosition(b.position),
    number: parseNumber(b.number),
  };
  if (b.isStarter !== undefined) result.isStarter = parseIsStarter(b.isStarter);
  if (b.playerId !== undefined) result.playerId = parseProfileId(b.playerId);
  if (b.photoUrl !== undefined) result.photoUrl = parsePhotoUrl(b.photoUrl);
  return result;
}

function parsePlayerUpdateInput(body: unknown): PlayerUpdateInput {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const result: PlayerUpdateInput = {};
  if (b.tournamentId !== undefined)
    result.tournamentId = parseTournamentId(b.tournamentId);
  if (b.teamId !== undefined) result.teamId = parseTeamId(b.teamId);
  if (b.name !== undefined) result.name = parseName(b.name);
  if (b.position !== undefined) result.position = parsePosition(b.position);
  if (b.number !== undefined) result.number = parseNumber(b.number);
  if (b.isStarter !== undefined) result.isStarter = parseIsStarter(b.isStarter);
  if (b.photoUrl !== undefined) result.photoUrl = parsePhotoUrl(b.photoUrl);
  if (Object.keys(result).length === 0) throw invalidQuery("至少传一个字段");
  return result;
}

/** 019b BR-02：admin 档案列表分页参数（page/pageSize/q，规则同公开端点）。 */
function parsePlayerListFilters(
  query: Record<string, string | string[] | undefined>,
): { page: number; pageSize: number; q?: string } {
  const raw = (key: string): string | undefined => {
    const v = query[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const page = raw("page") === undefined ? 1 : Number(raw("page"));
  const pageSize = raw("pageSize") === undefined ? 20 : Number(raw("pageSize"));
  if (!Number.isInteger(page) || page < 1)
    throw invalidQuery("page 必须为正整数");
  if (!Number.isInteger(pageSize) || pageSize < 1)
    throw invalidQuery("pageSize 必须为正整数");
  const q = raw("q");
  return {
    page,
    pageSize,
    q: q === undefined || q === "" ? undefined : q,
  };
}

@Controller("/api/admin/players")
export class AdminPlayerController {
  @Inject()
  playerAdminService: PlayerAdminService;

  /** 019b BR-02：admin 全局档案列表（分页 + q），{ data, pagination }。 */
  @Get("/")
  async list(
    ctx: AuthedContext,
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    requireRole(ctx, "admin");
    return this.playerAdminService.listProfiles(parsePlayerListFilters(query));
  }

  @Post("/")
  async create(ctx: AuthedContext, @Body() body: unknown) {
    requireRole(ctx, "admin");
    ctx.status = 201;
    return {
      data: this.playerAdminService.createPlayer(parsePlayerCreateInput(body)),
    };
  }

  @Patch("/:id")
  async update(
    ctx: AuthedContext,
    @Param() params: { id: string },
    @Body() body: unknown,
  ) {
    requireRole(ctx, "admin");
    return {
      data: this.playerAdminService.updatePlayer(
        parsePlayerId(params.id),
        parsePlayerUpdateInput(body),
      ),
    };
  }

  @Del("/:id")
  async remove(ctx: AuthedContext, @Param() params: { id: string }) {
    requireRole(ctx, "admin");
    const cascadeRaw = ctx.query?.cascade as string | undefined;
    const cascade = cascadeRaw === "1" || cascadeRaw === "true";
    this.playerAdminService.removePlayer(parsePlayerId(params.id), cascade);
    ctx.status = 204;
  }
}

/** 019b BR-05：按关联行 id 移除单条参赛关联（档案保留；match_lineups 引用不受影响）。 */
@Controller("/api/admin/player-links")
export class AdminPlayerLinkController {
  @Inject()
  playerAdminService: PlayerAdminService;

  @Del("/:linkId")
  async remove(ctx: AuthedContext, @Param() params: { linkId: string }) {
    requireRole(ctx, "admin");
    this.playerAdminService.removeLink(parseLinkId(params.linkId));
    ctx.status = 204;
  }
}

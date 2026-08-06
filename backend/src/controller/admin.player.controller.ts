import {
  Body,
  Controller,
  Del,
  Inject,
  Param,
  Patch,
  Post,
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
  if (Object.keys(result).length === 0) throw invalidQuery("至少传一个字段");
  return result;
}

@Controller("/api/admin/players")
export class AdminPlayerController {
  @Inject()
  playerAdminService: PlayerAdminService;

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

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
  TeamAdminService,
  TeamCreateInput,
  TeamUpdateInput,
} from "../service/team.admin.service";
import { type AuthedContext, requireRole } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";

function parseTeamId(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("球队 id 必须为正整数");
  return n;
}

function parseName(raw: unknown): string {
  if (typeof raw !== "string") throw invalidQuery("name 必须为字符串");
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 100)
    throw invalidQuery("队名需 1-100 字符");
  return trimmed;
}

function parseShortName(raw: unknown): string {
  if (typeof raw !== "string") throw invalidQuery("shortName 必须为字符串");
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 20)
    throw invalidQuery("shortName 需 1-20 字符");
  return trimmed;
}

function parseLogoUrl(raw: unknown): string | null {
  if (raw === null) return null;
  if (typeof raw !== "string")
    throw invalidQuery("logoUrl 必须为字符串或 null");
  if (raw.length > 500) throw invalidQuery("logoUrl 不能超过 500 字符");
  return raw;
}

function parseTeamCreateInput(body: unknown): TeamCreateInput {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const result: TeamCreateInput = { name: parseName(b.name) };
  if (b.shortName !== undefined) result.shortName = parseShortName(b.shortName);
  if (b.logoUrl !== undefined) result.logoUrl = parseLogoUrl(b.logoUrl);
  return result;
}

function parseTeamUpdateInput(body: unknown): TeamUpdateInput {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const result: TeamUpdateInput = {};
  if (b.name !== undefined) result.name = parseName(b.name);
  if (b.shortName !== undefined) result.shortName = parseShortName(b.shortName);
  if (b.logoUrl !== undefined) result.logoUrl = parseLogoUrl(b.logoUrl);
  if (Object.keys(result).length === 0) throw invalidQuery("至少传一个字段");
  return result;
}

@Controller("/api/admin/teams")
export class AdminTeamController {
  @Inject()
  teamAdminService: TeamAdminService;

  @Post("/")
  async create(ctx: AuthedContext, @Body() body: unknown) {
    requireRole(ctx, "admin");
    ctx.status = 201;
    return {
      data: this.teamAdminService.createTeam(parseTeamCreateInput(body)),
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
      data: this.teamAdminService.updateTeam(
        parseTeamId(params.id),
        parseTeamUpdateInput(body),
      ),
    };
  }

  @Del("/:id")
  async remove(ctx: AuthedContext, @Param() params: { id: string }) {
    requireRole(ctx, "admin");
    this.teamAdminService.removeTeam(parseTeamId(params.id));
    ctx.status = 204;
  }
}

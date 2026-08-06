import {
  Body,
  Controller,
  Del,
  Inject,
  Param,
  Patch,
  Post,
} from "@midwayjs/core";
import { MatchService } from "../entity/match.service";
import { MatchResultService } from "../service/match.result.service";
import {
  MatchAdminService,
  MatchCreateInput,
} from "../service/match.admin.service";
import { type AuthedContext, requireRole } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";
import type { MatchResultInput, MatchStatus } from "../interface";

@Controller("/api/admin/matches")
export class AdminMatchController {
  @Inject()
  matchResultService: MatchResultService;
  @Inject()
  matchService: MatchService;
  @Inject()
  matchAdminService: MatchAdminService;

  @Post("/")
  async create(ctx: AuthedContext, @Body() body: unknown) {
    requireRole(ctx, "admin");
    ctx.status = 201;
    return {
      data: this.matchAdminService.createMatch(parseMatchCreateInput(body)),
    };
  }

  @Patch("/:id")
  async update(
    ctx: AuthedContext,
    @Param() params: { id: string },
    @Body() body: unknown,
  ) {
    const operator = requireRole(ctx, "admin");
    const id = parseMatchId(params.id);
    const input = parseResultInput(body);
    const match = this.matchResultService.applyResult(id, input, operator.id);
    return { data: match };
  }

  /** 删除比赛（admin）：清理该比赛全部依赖（首发/预测/评论/留痕/收藏），不影响球队球员。 */
  @Del("/:id")
  async remove(ctx: AuthedContext, @Param() params: { id: string }) {
    requireRole(ctx, "admin");
    this.matchAdminService.removeMatch(parseMatchId(params.id));
    ctx.status = 204;
    return null;
  }
}

function parseMatchId(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("比赛 id 必须为正整数");
  return n;
}

function parsePositiveId(raw: unknown, label: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1)
    throw invalidQuery(`${label} 必须为正整数`);
  return n;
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

function parseMatchCreateInput(body: unknown): MatchCreateInput {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const result: MatchCreateInput = {
    tournamentId: parsePositiveId(b.tournamentId, "tournamentId"),
    homeTeamId: parsePositiveId(b.homeTeamId, "homeTeamId"),
    awayTeamId: parsePositiveId(b.awayTeamId, "awayTeamId"),
    kickoffAt: b.kickoffAt as string,
  };
  if (b.status !== undefined) {
    if (typeof b.status !== "string") throw invalidQuery("status 必须为字符串");
    result.status = b.status;
  }
  const stage = parseOptionalString(b.stage, "stage", 100);
  if (stage !== null) result.stage = stage;
  const round = parseOptionalString(b.round, "round", 100);
  if (round !== null) result.round = round;
  return result;
}

function parseResultInput(body: unknown): MatchResultInput {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const result: MatchResultInput = {};
  if (b.status !== undefined) {
    if (
      b.status !== "scheduled" &&
      b.status !== "in_progress" &&
      b.status !== "finished"
    )
      throw invalidQuery("status 必须 scheduled/in_progress/finished");
    result.status = b.status as MatchStatus;
  }
  if (b.homeScore !== undefined) {
    if (
      typeof b.homeScore !== "number" ||
      !Number.isInteger(b.homeScore) ||
      b.homeScore < 0 ||
      b.homeScore > 99
    )
      throw invalidQuery("homeScore 必须为 0-99 整数");
    result.homeScore = b.homeScore;
  }
  if (b.awayScore !== undefined) {
    if (
      typeof b.awayScore !== "number" ||
      !Number.isInteger(b.awayScore) ||
      b.awayScore < 0 ||
      b.awayScore > 99
    )
      throw invalidQuery("awayScore 必须为 0-99 整数");
    result.awayScore = b.awayScore;
  }
  if (
    result.status === undefined &&
    result.homeScore === undefined &&
    result.awayScore === undefined
  )
    throw invalidQuery("至少传一个字段");
  return result;
}

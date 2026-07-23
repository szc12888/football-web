import { Body, Controller, Inject, Param, Patch } from "@midwayjs/core";
import { MatchService } from "../entity/match.service";
import { MatchResultService } from "../service/match.result.service";
import { type AuthedContext, requireRole } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";
import type { MatchResultInput, MatchStatus } from "../interface";

@Controller("/api/admin/matches")
export class AdminMatchController {
  @Inject()
  matchResultService: MatchResultService;
  @Inject()
  matchService: MatchService;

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
}

function parseMatchId(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("比赛 id 必须为正整数");
  return n;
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

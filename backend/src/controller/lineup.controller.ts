import { Body, Controller, Get, Inject, Param, Put } from "@midwayjs/core";
import { LineupService } from "../service/lineup.service";
import { type AuthedContext, requireRole } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";

function parseMatchId(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("比赛 id 必须为正整数");
  return n;
}

function parseStarterPlayerIds(body: unknown): number[] {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const starterPlayerIds = (body as Record<string, unknown>).starterPlayerIds;
  if (!Array.isArray(starterPlayerIds))
    throw invalidQuery("starterPlayerIds 必须为数组");
  return starterPlayerIds as number[];
}

@Controller("/api")
export class LineupController {
  @Inject()
  lineupService: LineupService;

  @Get("/matches/:id/lineup")
  async getLineup(@Param() params: { id: string }) {
    return { data: this.lineupService.getLineup(parseMatchId(params.id)) };
  }
}

@Controller("/api/admin/matches")
export class AdminLineupController {
  @Inject()
  lineupService: LineupService;

  @Put("/:id/lineup")
  async updateLineup(
    ctx: AuthedContext,
    @Param() params: { id: string },
    @Body() body: unknown,
  ) {
    requireRole(ctx, "admin");
    const matchId = parseMatchId(params.id);
    const starterPlayerIds = parseStarterPlayerIds(body);
    // 事务内全量替换后读取完整结构（含 matchStatus），与 GET 响应/MatchLineup schema 对齐
    this.lineupService.updateLineup(matchId, starterPlayerIds);
    return { data: this.lineupService.getLineup(matchId) };
  }
}

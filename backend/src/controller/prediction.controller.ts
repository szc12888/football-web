import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Put,
  Query,
} from "@midwayjs/core";
import { PredictionService } from "../service/prediction.service";
import { PredictionResultValue } from "../interface";
import { AuthedContext, requireUser } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";

const RESULT_VALUES: ReadonlySet<string> = new Set(["hit", "miss", "pending"]);

function parseScores(body: unknown): { homeScore: number; awayScore: number } {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const homeScore = b.homeScore;
  const awayScore = b.awayScore;
  if (
    typeof homeScore !== "number" ||
    typeof awayScore !== "number" ||
    !Number.isInteger(homeScore) ||
    homeScore < 0 ||
    homeScore > 99 ||
    !Number.isInteger(awayScore) ||
    awayScore < 0 ||
    awayScore > 99
  ) {
    throw invalidQuery("比分必须为 0-99 的整数");
  }
  return { homeScore, awayScore };
}

function parseMatchId(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("matchId 必须为正整数");
  return n;
}

function parseResult(
  raw: string | undefined,
): PredictionResultValue | undefined {
  if (raw === undefined) return undefined;
  if (!RESULT_VALUES.has(raw))
    throw invalidQuery("result 必须为 hit/miss/pending");
  return raw as PredictionResultValue;
}

@Controller("/api/me/predictions")
export class PredictionController {
  @Inject()
  predictionService: PredictionService;

  @Put("/:matchId")
  async upsert(
    ctx: AuthedContext,
    @Param() params: { matchId: string },
    @Body() body: unknown,
  ) {
    const user = requireUser(ctx);
    const matchId = parseMatchId(params.matchId);
    const { homeScore, awayScore } = parseScores(body);
    return {
      data: this.predictionService.upsert(
        user.id,
        matchId,
        homeScore,
        awayScore,
      ),
    };
  }

  @Get("/stats")
  async stats(ctx: AuthedContext) {
    const user = requireUser(ctx);
    return { data: this.predictionService.stats(user.id) };
  }

  @Get("/:matchId")
  async getOne(ctx: AuthedContext, @Param() params: { matchId: string }) {
    const user = requireUser(ctx);
    const matchId = parseMatchId(params.matchId);
    return { data: this.predictionService.getResult(user.id, matchId) };
  }

  @Get("/")
  async list(
    ctx: AuthedContext,
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    const user = requireUser(ctx);
    const pageRaw = query.page;
    const pageSizeRaw = query.pageSize;
    const page = pageRaw === undefined ? 1 : Number(pageRaw);
    const pageSize = pageSizeRaw === undefined ? 20 : Number(pageSizeRaw);
    if (!Number.isInteger(page) || page < 1)
      throw invalidQuery("page 必须为正整数");
    if (!Number.isInteger(pageSize) || pageSize < 1)
      throw invalidQuery("pageSize 必须为正整数");
    const result = parseResult(
      Array.isArray(query.result) ? query.result[0] : query.result,
    );
    return this.predictionService.list(user.id, page, pageSize, result);
  }
}

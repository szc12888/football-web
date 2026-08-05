import {
  Body,
  Controller,
  Del,
  Get,
  Inject,
  Param,
  Post,
  Query,
} from "@midwayjs/core";
import { CommentService } from "../service/comment.service";
import { PagedComments } from "../interface";
import { AuthedContext, requireUser } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";

function parsePositiveInt(raw: unknown, name: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw invalidQuery(`${name} 必须为正整数`);
  }
  return n;
}

function parsePage(raw: unknown): number {
  const n = Number(raw ?? 1);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("page 必须为正整数");
  return n;
}

function parsePageSize(raw: unknown): number {
  const n = Number(raw ?? 20);
  if (!Number.isInteger(n) || n < 1)
    throw invalidQuery("pageSize 必须为正整数");
  return Math.min(n, 100);
}

function parseContent(body: unknown): string {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const content = (body as Record<string, unknown>).content;
  if (typeof content !== "string") throw invalidQuery("评论内容必须为字符串");
  const trimmed = content.trim();
  if (trimmed.length < 1 || trimmed.length > 500) {
    throw invalidQuery("评论内容需 1-500 字");
  }
  return trimmed;
}

@Controller("/api")
export class CommentController {
  @Inject()
  commentService: CommentService;

  @Get("/matches/:matchId/comments")
  async list(
    @Param() params: { matchId: string },
    @Query("page") pageRaw?: unknown,
    @Query("pageSize") pageSizeRaw?: unknown,
  ): Promise<PagedComments> {
    const matchId = parsePositiveInt(params.matchId, "matchId");
    return this.commentService.list(
      matchId,
      parsePage(pageRaw),
      parsePageSize(pageSizeRaw),
    );
  }

  @Post("/matches/:matchId/comments")
  async create(
    ctx: AuthedContext,
    @Param() params: { matchId: string },
    @Body() body: unknown,
  ) {
    const user = requireUser(ctx);
    const matchId = parsePositiveInt(params.matchId, "matchId");
    const content = parseContent(body);
    ctx.status = 201;
    return {
      data: this.commentService.create(matchId, user.id, content),
    };
  }

  @Del("/comments/:commentId")
  async remove(ctx: AuthedContext, @Param() params: { commentId: string }) {
    const user = requireUser(ctx);
    const commentId = parsePositiveInt(params.commentId, "commentId");
    this.commentService.remove(commentId, user);
    ctx.status = 204;
  }
}

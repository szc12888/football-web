import { Body, Controller, Inject, Post } from "@midwayjs/core";
import { ImportService, type ImportType } from "../service/import.service";
import { type AuthedContext, requireRole } from "../utils/auth-context";
import { ERROR_CODES, invalidQuery } from "../utils/http-error";

const IMPORT_TYPES = new Set(["tournaments", "teams", "players", "matches"]);

/**
 * 赛事数据批量导入（admin，016）：POST /api/admin/import?type=...
 * 协议层职责：鉴权 + type 白名单 + body 数组校验；业务校验与事务在
 * ImportService。记录级校验失败 → 400 INVALID_IMPORT 携带错误清单
 * （标准错误信封 + errors 扩展），不落库。
 */
@Controller("/api/admin/import")
export class AdminImportController {
  @Inject()
  importService: ImportService;

  @Post("/")
  async import(ctx: AuthedContext, @Body() body: unknown) {
    requireRole(ctx, "admin");
    const type = ctx.query?.type as string | undefined;
    if (!type || !IMPORT_TYPES.has(type))
      throw invalidQuery("type 必须为 tournaments/teams/players/matches");
    if (!Array.isArray(body) || body.length === 0)
      throw invalidQuery("请求体必须为非空 JSON 数组");
    const result = this.importService.import(type as ImportType, body);
    if (result.errors.length > 0) {
      ctx.status = 400;
      ctx.body = {
        error: {
          code: ERROR_CODES.INVALID_IMPORT,
          message: "导入数据包含非法记录，未写入任何数据",
          requestId: ctx.get("x-request-id"),
          errors: result.errors,
        },
      };
      return;
    }
    ctx.status = 201;
    return {
      data: {
        imported: result.imported,
        skipped: result.skipped,
        errors: result.errors,
      },
    };
  }
}

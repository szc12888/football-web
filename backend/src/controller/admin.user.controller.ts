import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from "@midwayjs/core";
import { UserBizService } from "../service/user.service";
import { type AuthedContext, requireRole } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";
import type { Role } from "../interface";

@Controller("/api/admin/users")
export class AdminUserController {
  @Inject()
  userBizService: UserBizService;

  @Get("/", { middleware: [] })
  async list(
    ctx: AuthedContext,
    @Query() query: Record<string, string | string[] | undefined>,
  ) {
    requireRole(ctx, "admin");
    const filters = parseListFilters(query);
    return this.userBizService.listUsers(filters);
  }

  @Get("/:id", { middleware: [] })
  async getOne(ctx: AuthedContext, @Param() params: { id: string }) {
    requireRole(ctx, "admin");
    const id = parseUserIdParam(params.id);
    return { data: this.userBizService.getUser(id) };
  }

  @Patch("/:id", { middleware: [] })
  async update(
    ctx: AuthedContext,
    @Param() params: { id: string },
    @Body() body: unknown,
  ) {
    const operator = requireRole(ctx, "admin");
    const id = parseUserIdParam(params.id);
    const input = parseUpdateUserInput(body);
    return {
      data: this.userBizService.adminUpdateUser(id, input, operator.id),
    };
  }

  @Post("/:id/password", { middleware: [] })
  async resetPassword(
    ctx: AuthedContext,
    @Param() params: { id: string },
    @Body() body: unknown,
  ) {
    const operator = requireRole(ctx, "admin");
    const id = parseUserIdParam(params.id);
    const input = parseResetPasswordInput(body);
    return {
      data: this.userBizService.adminResetPassword(
        id,
        input.newPassword,
        operator.id,
      ),
    };
  }
}

function parseUserIdParam(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw invalidQuery("用户 id 必须为正整数");
  return n;
}

function parseListFilters(
  query: Record<string, string | string[] | undefined>,
): {
  page: number;
  pageSize: number;
  role?: Role;
  isActive?: boolean;
} {
  const single = (k: string) => {
    const v = query[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const page = Number(single("page") ?? "1");
  const pageSize = Number(single("pageSize") ?? "20");
  if (!Number.isInteger(page) || page < 1)
    throw invalidQuery("page 必须为正整数");
  if (!Number.isInteger(pageSize) || pageSize < 1)
    throw invalidQuery("pageSize 必须为正整数");
  const roleRaw = single("role");
  const role =
    roleRaw === undefined
      ? undefined
      : roleRaw === "user" || roleRaw === "admin"
        ? (roleRaw as Role)
        : (() => {
            throw invalidQuery("role 必须 user 或 admin");
          })();
  const activeRaw = single("active");
  const isActive =
    activeRaw === undefined
      ? undefined
      : activeRaw === "1" || activeRaw === "true"
        ? true
        : activeRaw === "0" || activeRaw === "false"
          ? false
          : (() => {
              throw invalidQuery("active 必须 0/1/true/false");
            })();
  return { page, pageSize: Math.min(pageSize, 100), role, isActive };
}

function parseUpdateUserInput(body: unknown): {
  role?: Role;
  isActive?: boolean;
  nickname?: string;
} {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const result: { role?: Role; isActive?: boolean; nickname?: string } = {};
  if (b.role !== undefined) {
    if (b.role !== "user" && b.role !== "admin")
      throw invalidQuery("role 必须 user 或 admin");
    result.role = b.role as Role;
  }
  if (b.isActive !== undefined) {
    if (typeof b.isActive !== "boolean")
      throw invalidQuery("isActive 必须为布尔");
    result.isActive = b.isActive;
  }
  if (b.nickname !== undefined) {
    if (typeof b.nickname !== "string")
      throw invalidQuery("nickname 必须为字符串");
    result.nickname = b.nickname;
  }
  return result;
}

function parseResetPasswordInput(body: unknown): { newPassword: string } {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  if (typeof b.newPassword !== "string")
    throw invalidQuery("newPassword 必须为字符串");
  return { newPassword: b.newPassword };
}

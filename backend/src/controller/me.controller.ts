import { Body, Controller, Inject, Patch } from "@midwayjs/core";
import { AuthService } from "../service/auth.service";
import { UserBizService } from "../service/user.service";
import { type AuthedContext, requireUser } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";

@Controller("/api/me")
export class MeController {
  @Inject()
  authService: AuthService;

  @Inject()
  userBizService: UserBizService;

  @Patch("/password")
  async changePassword(ctx: AuthedContext, @Body() body: unknown) {
    const user = requireUser(ctx);
    const input = parseChangePasswordInput(body);
    const updated = this.authService.changePassword(
      user.id,
      input.oldPassword,
      input.newPassword,
    );
    return { data: updated };
  }

  @Patch("/profile")
  async updateProfile(ctx: AuthedContext, @Body() body: unknown) {
    const user = requireUser(ctx);
    const input = parseUpdateProfileInput(body);
    const updated = this.userBizService.updateProfile(user.id, input);
    return { data: updated };
  }
}

function parseChangePasswordInput(body: unknown): {
  oldPassword: string;
  newPassword: string;
} {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  if (typeof b.oldPassword !== "string" || typeof b.newPassword !== "string") {
    throw invalidQuery("oldPassword 与 newPassword 必须为字符串");
  }
  return { oldPassword: b.oldPassword, newPassword: b.newPassword };
}

function parseUpdateProfileInput(body: unknown): { nickname?: string } {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  if (b.nickname !== undefined && typeof b.nickname !== "string") {
    throw invalidQuery("nickname 必须为字符串");
  }
  return { nickname: b.nickname as string | undefined };
}

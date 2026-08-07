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

function parseUpdateProfileInput(body: unknown): {
  nickname?: string;
  bio?: string | null;
  avatarUrl?: string | null;
} {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const result: {
    nickname?: string;
    bio?: string | null;
    avatarUrl?: string | null;
  } = {};
  if (b.nickname !== undefined) {
    if (typeof b.nickname !== "string") {
      throw invalidQuery("nickname 必须为字符串");
    }
    if (b.nickname.trim().length > 50) {
      throw invalidQuery("nickname 不能超过 50 字符");
    }
    result.nickname = b.nickname;
  }
  if (b.bio !== undefined) result.bio = parseBio(b.bio);
  if (b.avatarUrl !== undefined) result.avatarUrl = parseAvatarUrl(b.avatarUrl);
  return result;
}

/** 020 BR-02：bio 1-200 字，空串（或全空白）清除为 null。 */
function parseBio(raw: unknown): string | null {
  if (typeof raw !== "string") throw invalidQuery("bio 必须为字符串");
  const trimmed = raw.trim();
  if (trimmed.length > 200) throw invalidQuery("bio 不能超过 200 字符");
  return trimmed === "" ? null : trimmed;
}

/** 020：avatarUrl 协议白名单——仅 http/https 或 /uploads/ 开头（null 清除，>500 字符拒绝）。 */
function parseAvatarUrl(raw: unknown): string | null {
  if (raw === null) return null;
  if (typeof raw !== "string")
    throw invalidQuery("avatarUrl 必须为字符串或 null");
  if (raw.length > 500) throw invalidQuery("avatarUrl 不能超过 500 字符");
  // 防 javascript:/data: 等危险协议注入；空串不通过校验
  if (!/^(https?:\/\/|\/uploads\/)/.test(raw)) {
    throw invalidQuery("avatarUrl 仅支持 http/https 或 /uploads/ 开头的地址");
  }
  return raw;
}

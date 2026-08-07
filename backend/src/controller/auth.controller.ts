import { Body, Config, Controller, Get, Inject, Post } from "@midwayjs/core";
import type { IMidwayKoaContext } from "@midwayjs/koa";
import { AuthService } from "../service/auth.service";
import { rateLimitMiddleware } from "../middleware/rate-limit.middleware";
import { type AuthedContext, requireUser } from "../utils/auth-context";
import { invalidQuery } from "../utils/http-error";
import { toUserProfile } from "../entity/user.service";

interface AuthInput {
  username: string;
  password: string;
  nickname?: string;
}

function parseAuthInput(body: unknown): AuthInput {
  if (!body || typeof body !== "object") throw invalidQuery("请求体无效");
  const b = body as Record<string, unknown>;
  const username = b.username;
  const password = b.password;
  if (typeof username !== "string" || typeof password !== "string") {
    throw invalidQuery("username 与 password 必须为字符串");
  }
  if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) {
    throw invalidQuery("username 需 3-32 字符且仅含字母数字下划线");
  }
  const nickname =
    typeof b.nickname === "string" && b.nickname.trim()
      ? b.nickname.trim()
      : undefined;
  return { username, password, nickname };
}

function setSessionCookie(
  ctx: IMidwayKoaContext,
  cookieName: string,
  sid: string,
  maxAge: number,
  secure: boolean,
): void {
  ctx.cookies.set(cookieName, sid, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    maxAge,
    signed: false,
  });
}

@Controller("/api/auth")
export class AuthController {
  @Inject()
  authService: AuthService;

  @Config("auth")
  authConfig: {
    sessionTtlSeconds: number;
    cookieName: string;
    cookieOpts: { secure: boolean };
  };

  @Post("/register", { middleware: [rateLimitMiddleware()] })
  async register(ctx: IMidwayKoaContext, @Body() body: unknown) {
    const input = parseAuthInput(body);
    const result = this.authService.register(
      input.username,
      input.password,
      input.nickname,
    );
    setSessionCookie(
      ctx,
      this.authConfig.cookieName,
      result.sid,
      this.authConfig.sessionTtlSeconds * 1000,
      this.authConfig.cookieOpts.secure,
    );
    ctx.status = 201;
    return { data: result.user };
  }

  @Post("/login", { middleware: [rateLimitMiddleware()] })
  async login(ctx: IMidwayKoaContext, @Body() body: unknown) {
    const input = parseAuthInput(body);
    const result = this.authService.login(input.username, input.password);
    setSessionCookie(
      ctx,
      this.authConfig.cookieName,
      result.sid,
      this.authConfig.sessionTtlSeconds * 1000,
      this.authConfig.cookieOpts.secure,
    );
    return { data: result.user };
  }

  @Post("/logout")
  async logout(ctx: IMidwayKoaContext) {
    const sid = ctx.cookies.get(this.authConfig.cookieName, { signed: false });
    if (sid) this.authService.logout(sid);
    ctx.cookies.set(this.authConfig.cookieName, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: this.authConfig.cookieOpts.secure,
      signed: false,
      expires: new Date(0),
    });
    ctx.status = 204;
    return;
  }

  @Get("/me")
  async me(ctx: AuthedContext) {
    const user = requireUser(ctx);
    return { data: toUserProfile(user) };
  }
}

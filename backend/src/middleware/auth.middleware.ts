import { Provide, Inject } from "@midwayjs/core";
import { IMidwayKoaContext } from "@midwayjs/koa";
import type { DefaultState, Middleware } from "koa";
import { SessionService } from "../entity/session.service";
import type { User } from "../interface";

type AuthExt = { user: User | null };

@Provide()
export class AuthMiddleware {
  @Inject()
  sessionService: SessionService;

  resolve(): Middleware<DefaultState, IMidwayKoaContext> {
    return async (ctx, next) => {
      const authCtx = ctx as unknown as IMidwayKoaContext & AuthExt;
      const sid = ctx.cookies.get("sid", { signed: false });
      if (sid) {
        const result = this.sessionService.findUserBySid(sid);
        authCtx.user = result ? result.user : null;
      } else {
        authCtx.user = null;
      }
      await next();
    };
  }
}

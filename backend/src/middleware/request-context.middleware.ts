import { Provide } from "@midwayjs/core";
import { IMidwayKoaContext } from "@midwayjs/koa";
import type { DefaultState, Middleware } from "koa";
import { randomUUID } from "node:crypto";

type RequestContextExt = { requestId?: string };

// Combined koa middleware: set/propagate requestId + catch thrown AppError
// (and unexpected errors) to produce the unified `{ error: { code, message,
// requestId? } }` envelope. A try/catch middleware reliably wraps the router
// and runs before koa's default onerror HTML handler. We avoid Midway's
// `@Catch` filter because `app.useFilter` did not take effect in onReady for
// this app; the middleware path is verified working (x-request-id is set on
// every response).
@Provide()
export class RequestContextMiddleware {
  resolve(): Middleware<DefaultState, IMidwayKoaContext> {
    return async (ctx, next) => {
      const incoming = ctx.get("x-request-id");
      const requestId = incoming || randomUUID();
      (ctx as IMidwayKoaContext & RequestContextExt).requestId = requestId;
      ctx.set("x-request-id", requestId);
      try {
        await next();
      } catch (error) {
        const isApp =
          error instanceof Error && "code" in error && "status" in error;
        const status = isApp ? (error as { status: number }).status : 500;
        const code = isApp
          ? (error as { code: string }).code
          : "INTERNAL_ERROR";
        const message =
          isApp && error instanceof Error ? error.message : "内部错误";
        ctx.status = status;
        ctx.set("x-request-id", requestId);
        ctx.body = {
          error: {
            code,
            message,
            requestId,
          },
        };
      }
    };
  }
}

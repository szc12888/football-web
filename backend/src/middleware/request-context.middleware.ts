import { Provide } from "@midwayjs/core";
import { IMidwayKoaContext } from "@midwayjs/koa";
import type { DefaultState, Middleware } from "koa";
import { randomUUID } from "node:crypto";
import { AppError, ERROR_CODES } from "../utils/http-error";

type RequestContextExt = { requestId?: string };

// Combined koa middleware: set/propagate requestId + produce the unified
// `{ error: { code, message, requestId } }` envelope for 002's AppError-based
// errors and for route-not-found. We avoid Midway's `@Catch` filter because
// `app.useFilter` did not take effect at runtime in this app; this middleware
// is verified working (x-request-id is set on every response).
//
// Only AppError instances are formatted into the envelope. Other errors (e.g.
// Midway httpError thrown by legacy endpoints, or unexpected failures) are
// re-thrown so the framework's default handling is preserved — we do not leak
// foreign error codes into the unified envelope.
//
// Every request is logged (info; warn when the handler errored) with
// requestId + method + path + status + durationMs so a single requestId
// chains all related log lines (project observability rule).
@Provide()
export class RequestContextMiddleware {
  resolve(): Middleware<DefaultState, IMidwayKoaContext> {
    return async (ctx, next) => {
      const incoming = ctx.get("x-request-id");
      const requestId = incoming || randomUUID();
      (ctx as IMidwayKoaContext & RequestContextExt).requestId = requestId;
      ctx.set("x-request-id", requestId);
      const start = Date.now();
      const summary = (status: number) =>
        `[request] ${ctx.method} ${ctx.originalUrl} ${status} ${
          Date.now() - start
        }ms requestId=${requestId}`;
      try {
        await next();
      } catch (error) {
        if (error instanceof AppError) {
          ctx.status = error.status;
          ctx.body = {
            error: { code: error.code, message: error.message, requestId },
          };
          ctx.logger.warn(summary(ctx.status), {
            code: error.code,
            message: error.message,
          });
          return;
        }
        // Non-AppError with a 404 status (e.g. Midway's route-not-found):
        // normalize into the unified envelope so unknown routes are covered.
        const thrownStatus =
          error instanceof Error && "status" in error
            ? (error as { status: number }).status
            : undefined;
        if (thrownStatus === 404) {
          ctx.status = 404;
          ctx.body = {
            error: {
              code: ERROR_CODES.ROUTE_NOT_FOUND,
              message: "路由不存在",
              requestId,
            },
          };
          ctx.logger.warn(summary(ctx.status));
          return;
        }
        // Other non-AppError errors (e.g. Midway httpError from legacy
        // endpoints, unexpected failures): preserve framework default
        // handling — do not leak foreign error codes into the unified envelope.
        ctx.logger.error(
          summary(500),
          error instanceof Error
            ? { message: error.message, stack: error.stack }
            : { message: String(error) },
        );
        throw error;
      }
      // Plain 404 with empty body (no thrown error): also normalize.
      if (ctx.status === 404 && !ctx.body) {
        ctx.body = {
          error: {
            code: ERROR_CODES.ROUTE_NOT_FOUND,
            message: "路由不存在",
            requestId,
          },
        };
      }
      ctx.logger.info(summary(ctx.status));
    };
  }
}

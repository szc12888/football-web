import { CommonJSFileDetector, Configuration } from "@midwayjs/core";
import { IMidwayApplication } from "@midwayjs/core";
import * as koa from "@midwayjs/koa";
import { join } from "node:path";
import { RequestContextMiddleware } from "./middleware/request-context.middleware";
import { AuthMiddleware } from "./middleware/auth.middleware";

@Configuration({
  imports: [koa],
  importConfigs: [join(__dirname, "./config")],
  detector: new CommonJSFileDetector(),
})
export class MainConfiguration {
  async onReady(_container: unknown, app: IMidwayApplication) {
    // RequestContextMiddleware sets x-request-id and produces the unified
    // { error: { code, message, requestId } } envelope via try/catch around
    // next(). Its ctx type does not structurally match Midway's IMiddleware
    // generic, so cast at the registration boundary (framework typing gap).
    app.useMiddleware([
      RequestContextMiddleware,
      AuthMiddleware,
    ] as unknown as Parameters<typeof app.useMiddleware>[0]);
  }
}

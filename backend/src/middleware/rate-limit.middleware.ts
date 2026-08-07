import { IMidwayKoaContext } from "@midwayjs/koa";
import type { DefaultState, Middleware } from "koa";
import { rateLimited } from "../utils/http-error";

// 登录/注册 IP 限流：内存固定窗口（按 ctx.ip 计数）。
// 阈值经 AUTH_RATE_LIMIT 环境变量覆盖，默认 30 次/分钟；
// 进程内状态，重启即清零，仅用于演示规模防在线爆破弱口令。
const WINDOW_MS = 60 * 1000;
const DEFAULT_LIMIT = 30;
const envLimit = Number(process.env.AUTH_RATE_LIMIT);
// 非法配置（NaN/负数）时回退默认值，避免限流被配置错误绕过
const LIMIT =
  Number.isFinite(envLimit) && envLimit > 0 ? envLimit : DEFAULT_LIMIT;

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

export function rateLimitMiddleware(): Middleware<
  DefaultState,
  IMidwayKoaContext
> {
  return async (ctx, next) => {
    const now = Date.now();
    const bucket = buckets.get(ctx.ip);
    if (!bucket || bucket.resetAt <= now) {
      // 新窗口：直接放行并重置计数
      buckets.set(ctx.ip, { count: 1, resetAt: now + WINDOW_MS });
    } else if (bucket.count >= LIMIT) {
      throw rateLimited();
    } else {
      bucket.count += 1;
    }
    // 窗口过期条目仅在访问时被覆盖；当条目数异常膨胀时顺手清理过期项，
    // 避免长期运行的内存泄漏（正常量级下不触发）
    if (buckets.size > 10000) {
      for (const [key, b] of buckets) {
        if (b.resetAt <= now) buckets.delete(key);
      }
    }
    await next();
  };
}

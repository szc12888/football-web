import { MidwayConfig } from "@midwayjs/core";

export default {
  // cookie 签名密钥：默认值仅用于测试与开箱即用演示，
  // 生产环境必须经 COOKIE_SIGN_KEY 环境变量覆盖（见 .env.example / compose）。
  // 用 || 而非 ??：compose 未设置时注入的是空字符串，?? 不会回退会导致 Midway 启动失败
  keys: process.env.COOKIE_SIGN_KEY || "football-dev-key",
  koa: {
    port: Number(process.env.BACKEND_PORT ?? 7001),
  },
  // strict: false → JSON 标量（字符串/数字）body 也可解析进 controller，
  // 由业务层统一返回 INVALID_QUERY 信封，避免 bodyparser 直接抛 HTML 400
  bodyParser: {
    enable: true,
    strict: false,
  },
  database: {
    path: process.env.DATABASE_PATH ?? "./data/match-demo.sqlite",
  },
  auth: {
    sessionTtlSeconds: Number(process.env.SESSION_TTL_SECONDS ?? 7 * 24 * 3600),
    cookieName: process.env.SESSION_COOKIE_NAME ?? "sid",
    cookieOpts: {
      httpOnly: true,
      sameSite: "lax" as const,
      path: "/",
      secure:
        process.env.COOKIE_SECURE !== undefined
          ? process.env.COOKIE_SECURE === "true"
          : process.env.NODE_ENV === "production",
    },
  },
} as MidwayConfig;

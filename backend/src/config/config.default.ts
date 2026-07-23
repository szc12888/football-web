import { MidwayConfig } from "@midwayjs/core";

export default {
  keys: "course-demo-development-key",
  koa: {
    port: Number(process.env.BACKEND_PORT ?? 7001),
  },
  courseDatabase: {
    path: process.env.DATABASE_PATH ?? "./data/course-demo.sqlite",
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
      maxAge: Number(process.env.SESSION_TTL_SECONDS ?? 7 * 24 * 3600),
    },
  },
} as MidwayConfig;

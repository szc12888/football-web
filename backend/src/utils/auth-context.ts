import type { IMidwayKoaContext } from "@midwayjs/koa";
import type { Role, User } from "../interface";
import { unauthorized, forbidden } from "./http-error";

export type AuthedContext = IMidwayKoaContext & {
  user: User | null;
};

export function getUser(ctx: AuthedContext): User | null {
  return ctx.user;
}

export function requireUser(ctx: AuthedContext): User {
  if (!ctx.user) throw unauthorized();
  return ctx.user;
}

export function requireRole(ctx: AuthedContext, role: Role): User {
  const user = requireUser(ctx);
  if (user.role !== role) throw forbidden(`需要 ${role} 角色`);
  return user;
}

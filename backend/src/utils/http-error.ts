export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const ERROR_CODES = {
  TOURNAMENT_NOT_FOUND: "TOURNAMENT_NOT_FOUND",
  MATCH_NOT_FOUND: "MATCH_NOT_FOUND",
  TEAM_NOT_FOUND: "TEAM_NOT_FOUND",
  USER_NOT_FOUND: "USER_NOT_FOUND",
  INVALID_QUERY: "INVALID_QUERY",
  ROUTE_NOT_FOUND: "ROUTE_NOT_FOUND",
  INTERNAL_ERROR: "INTERNAL_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  USERNAME_TAKEN: "USERNAME_TAKEN",
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  USER_INACTIVE: "USER_INACTIVE",
  PASSWORD_TOO_WEAK: "PASSWORD_TOO_WEAK",
  SELF_ROLE_CHANGE_FORBIDDEN: "SELF_ROLE_CHANGE_FORBIDDEN",
} as const;

export function notFound(code: string, label: string): AppError {
  return new AppError(code, 404, `${label}不存在`);
}

export function invalidQuery(message: string): AppError {
  return new AppError(ERROR_CODES.INVALID_QUERY, 400, message);
}

export function unauthorized(message = "未登录"): AppError {
  return new AppError(ERROR_CODES.UNAUTHORIZED, 401, message);
}

export function forbidden(message = "无权限"): AppError {
  return new AppError(ERROR_CODES.FORBIDDEN, 403, message);
}

export function usernameTaken(): AppError {
  return new AppError(ERROR_CODES.USERNAME_TAKEN, 409, "用户名已存在");
}

export function invalidCredentials(): AppError {
  return new AppError(ERROR_CODES.INVALID_CREDENTIALS, 401, "用户名或密码错误");
}

export function userNotFound(): AppError {
  return new AppError(ERROR_CODES.USER_NOT_FOUND, 404, "用户不存在");
}

export function userInactive(): AppError {
  return new AppError(ERROR_CODES.USER_INACTIVE, 403, "账号已被停用");
}

export function passwordTooWeak(): AppError {
  return new AppError(ERROR_CODES.PASSWORD_TOO_WEAK, 400, "密码长度需 8-128");
}

export function selfRoleChangeForbidden(): AppError {
  return new AppError(
    ERROR_CODES.SELF_ROLE_CHANGE_FORBIDDEN,
    403,
    "不能修改自己的角色或激活状态",
  );
}

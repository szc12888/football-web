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
  INVALID_QUERY: "INVALID_QUERY",
  ROUTE_NOT_FOUND: "ROUTE_NOT_FOUND",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export function notFound(code: string, label: string): AppError {
  return new AppError(code, 404, `${label}不存在`);
}

export function invalidQuery(message: string): AppError {
  return new AppError(ERROR_CODES.INVALID_QUERY, 400, message);
}
